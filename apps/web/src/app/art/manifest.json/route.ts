import { DEFAULT_SCENE_MANIFEST } from "@/art/manifest";

export const dynamic = "force-static";

export function GET() {
  return Response.json(DEFAULT_SCENE_MANIFEST);
}
