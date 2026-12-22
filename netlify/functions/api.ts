/**
 * Netlify Functions v2 Fetch-style entry point serving all /v1/* routes.
 */
import { configure, toFetchHandler } from "../../services/api-ts/app.js";
import { PostgresStore } from "../../services/api-ts/storage.js";

let cachedFetchHandler: ((req: Request) => Promise<Response>) | null = null;

function getHandler(): (req: Request) => Promise<Response> {
  if (cachedFetchHandler) return cachedFetchHandler;
  const dbUrl = process.env.SUPABASE_DB_URL?.trim() ?? "";
  const secretRaw = process.env.LINK_SECRET?.trim() ?? "";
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
  const api = configure(process.env, {
    store,
    secret,
  });
  cachedFetchHandler = toFetchHandler(api);
  return cachedFetchHandler;
}

export default async function handler(request: Request): Promise<Response> {
  return getHandler()(request);
}

export const config = {
  path: "/v1/*",
};
