-- Nook schema for Supabase Postgres (and plain Postgres for integration tests).
-- Only the server-side service role / database connection accesses nook_records.

create table if not exists public.nook_records (
  pk text not null,
  sk text not null,
  revision bigint not null,
  data jsonb not null,
  expires_at_epoch bigint generated always as (
    case
      when jsonb_typeof(data -> 'expiresAtEpoch') = 'number'
        then (data ->> 'expiresAtEpoch')::bigint
      else null
    end
  ) stored,
  primary key (pk, sk)
);

-- Supports prefix-ordered queries (pk = ? AND sk LIKE prefix || '%') efficiently.
create index if not exists idx_nook_records_pk_sk_prefix
  on public.nook_records (pk, sk text_pattern_ops);

-- Supports media expiry cleanup queries without scanning unrelated records.
create index if not exists idx_nook_records_media_expiry
  on public.nook_records (expires_at_epoch)
  where pk like 'MEDIA#%' and sk = 'META' and expires_at_epoch is not null;

-- Lock down nook_records completely from client/anon/authenticated PostgREST roles.
alter table public.nook_records enable row level security;
revoke all on table public.nook_records from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table public.nook_records from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on table public.nook_records from authenticated';
  end if;
end $$;

-- Optional helper matching the opaque internal uid derived by the API:
-- sha256(auth.uid()::text) as lowercase hex.
-- Created only when Supabase Auth schema exists so this migration also runs in plain Postgres.
do $$
begin
  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'auth' and p.proname = 'uid'
  ) then
    execute $fn$
      create or replace function public.nook_realtime_topic()
      returns text
      language sql
      stable
      as $body$
        select 'nook:' || encode(sha256(convert_to(auth.uid()::text, 'UTF8')), 'hex');
      $body$;
    $fn$;
  end if;
end $$;

-- Create private Storage bucket for cleaned media derivatives only (when Storage is available).
do $$
begin
  if exists (
    select 1
    from information_schema.tables
    where table_schema = 'storage' and table_name = 'buckets'
  ) then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values (
      'nook-clean',
      'nook-clean',
      false,
      3145728,
      array['image/webp', 'audio/wav']
    )
    on conflict (id) do update
      set public = false,
          file_size_limit = excluded.file_size_limit,
          allowed_mime_types = excluded.allowed_mime_types;
  end if;
end $$;

-- Realtime private-channel authorization: authenticated users may only receive
-- opaque invalidation broadcasts on their own topic: nook:<sha256(auth.uid())>.
do $$
begin
  if exists (
    select 1
    from information_schema.tables
    where table_schema = 'realtime' and table_name = 'messages'
  ) then
    execute 'drop policy if exists nook_read_own_hints on realtime.messages';
    execute $policy$
      create policy nook_read_own_hints
        on realtime.messages
        for select
        to authenticated
        using (
          realtime.messages.extension = 'broadcast'
          and realtime.topic() = 'nook:' || encode(sha256(convert_to(auth.uid()::text, 'UTF8')), 'hex')
        )
    $policy$;
  end if;
end $$;
