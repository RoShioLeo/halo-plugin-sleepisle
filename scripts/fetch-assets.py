"""Fetch only game assets from a pinned public tree; metadata is kept for provenance."""
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from urllib.request import Request, urlopen
import hashlib, json, time
root = Path(__file__).resolve().parents[1]
commit = "fe88bbbe96a35c8b97d200704e0a68f3f88ed76a"
paths = json.loads((root / "scripts/image-paths.json").read_text(encoding="utf-8"))
sleep_dex = "https://www.serebii.net/pokemonsleep/pokemon/"
sprite_sources = {
    "pokemon/growlithe-hisui.png": sleep_dex + "58-hisuiangrowlithe.png",
    "pokemon/growlithe-hisui_shiny.png": sleep_dex + "shiny/58-hisuiangrowlithe.png",
    "pokemon/arcanine-hisui.png": sleep_dex + "59-hisuianarcanine.png",
    "pokemon/arcanine-hisui_shiny.png": sleep_dex + "shiny/59-hisuianarcanine.png",
}
def fetch(relative):
    url = sprite_sources.get(relative, "https://raw.githubusercontent.com/nerolis-lab/nerolis-lab/" + commit + "/frontend/public/images/" + relative)
    target = root / "web/img" / relative
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists():
        data = target.read_bytes()
    else:
        for attempt in range(3):
            try:
                with urlopen(Request(url, headers={"User-Agent": "SleepIsle-asset-builder"}), timeout=35) as response:
                    data = response.read()
                if not data.startswith(b"\x89PNG\r\n\x1a\n"):
                    raise ValueError("Not a PNG: " + relative)
                target.write_bytes(data)
                break
            except Exception:
                if attempt == 2:
                    raise
                time.sleep(attempt + 1)
    return {"file":relative,"source":url,"bytes":len(data),"sha256":hashlib.sha256(data).hexdigest()}
results, failures = [], []
with ThreadPoolExecutor(max_workers=16) as pool:
    jobs = {pool.submit(fetch, p):p for p in paths}
    for job in as_completed(jobs):
        try: results.append(job.result())
        except Exception as exc: failures.append({"file":jobs[job],"error":str(exc)})
manifest = {"repository":"nerolis-lab/nerolis-lab","commit":commit,"files":sorted(results,key=lambda x:x["file"]),"failures":failures}
(root / "web/data/assets.json").write_text(json.dumps(manifest,ensure_ascii=False,separators=(",",":")),encoding="utf-8")
print(json.dumps({"downloaded":len(results),"failures":failures},ensure_ascii=False))
raise SystemExit(1 if failures else 0)
