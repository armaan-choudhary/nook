"""Package just approved appearance IDs, without client asset paths."""

import json
import sys
from pathlib import Path

manifest = json.loads(
    Path("apps/web/public/art/Nook-Customization/manifest.json").read_text()
)
result = {
    group: sorted(k for k in manifest["assets"] if k.startswith(group + "/"))
    for group in ("trees", "pets", "toppers", "decor")
}
result["lights"] = sorted(manifest["lightLayers"])
result["anchors"] = sorted(manifest["layers"]["decor"]["anchors"])
path = Path("services/api/catalogue.json")
text = json.dumps(result, indent=2) + "\n"
if "--check" in sys.argv:
    if text != path.read_text():
        raise SystemExit("Stale appearance catalogue. Run make generate")
else:
    path.write_text(text)
