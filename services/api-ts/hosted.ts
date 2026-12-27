import { configure, toFetchHandler } from "./app.js";
import { PostgresStore } from "./storage.js";

export function createHostedHandler(env: NodeJS.ProcessEnv): (req: Request) => Promise<Response> {
  const dbUrl = env.SUPABASE_DB_URL?.trim() ?? "";
  const secretRaw = env.LINK_SECRET?.trim() ?? "";
  if (!dbUrl) {
    throw new Error("Missing SUPABASE_DB_URL");
  }
  const secret = /^[0-9a-f]{64,}$/i.test(secretRaw)
    ? Buffer.from(secretRaw, "hex")
    : Buffer.from(secretRaw, "utf8");
  const store = new PostgresStore({
    connectionString: dbUrl,
    maxPoolSize: 3,
  });
  const api = configure(env, {
    store,
    secret,
  });
  return toFetchHandler(api);
}
