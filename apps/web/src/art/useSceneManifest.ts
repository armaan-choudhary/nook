import { useEffect, useState } from "react";
import type { BootstrapResponse } from "@/contracts/api";
import { DEFAULT_SCENE_MANIFEST, loadSceneManifest, type SceneManifest } from "./manifest";

export function useSceneManifest(bootstrap: BootstrapResponse | null) {
  const url = bootstrap?.manifestUrl;
  const revision = bootstrap?.artRevision;
  const [loaded, setLoaded] = useState<{ url: string; manifest: SceneManifest }>();

  useEffect(() => {
    if (!url || !revision) return;
    let current = true;
    void loadSceneManifest(url, revision).then(manifest => {
      if (current) setLoaded({ url, manifest });
    });
    return () => { current = false; };
  }, [url, revision]);

  return loaded && loaded.url === url && loaded.manifest.revision === revision
    ? loaded.manifest
    : DEFAULT_SCENE_MANIFEST;
}
