import { createHostedHandler } from "../services/api-ts/hosted.js";

let cached: ReturnType<typeof createHostedHandler> | undefined;

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    // Vercel can expose the rewritten function URL or the original request URL.
    const route = url.searchParams.get("__nook_route");
    url.searchParams.delete("__nook_route");
    if (url.pathname === "/api/nook" && route) url.pathname = "/v1/" + route;
    if (!url.pathname.startsWith("/v1/")) return new Response(null, { status: 404 });

    const headers = new Headers(request.headers);
    headers.set("x-forwarded-for", headers.get("x-vercel-forwarded-for") ?? "unknown");
    const domain = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
    cached ??= createHostedHandler({
      ...process.env,
      STAGE: "prod",
      SUPABASE_URL: process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL,
      WEB_ORIGIN: process.env.WEB_ORIGIN || (domain ? `https://${domain}` : undefined),
    });
    const forwarded = new Request(url, request);
    return cached(new Request(forwarded, { headers }));
  },
};
