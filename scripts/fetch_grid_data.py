"""Download the VALORANT part of the official hackathon GRID data repository.

The data is licensed for the hackathon only and must live OUTSIDE this project
repository. By default it goes to ../stl-hackathon-2026-grid-starter (sibling of
the project), or to STL_DATA_DIR / --dest if set.

Equivalent to a sparse git checkout of `meta val val-ability-supplements`, for
machines without git. Resumable: files already present with the right size are
skipped. Standard library only.

    python scripts/fetch_grid_data.py            # VALORANT + meta
    python scripts/fetch_grid_data.py --workers 16
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

REPO = "cloud9esports/stl-hackathon-2026-grid-starter"
BRANCH = "main"
FOLDERS = ("meta/", "val/", "val-ability-supplements/")
ROOT_FILES = ("README.md", "AGENTS.md", "LICENSE.md")
PROJECT_ROOT = Path(__file__).resolve().parent.parent


def default_dest() -> Path:
    env = os.environ.get("STL_DATA_DIR")
    return Path(env) if env else (PROJECT_ROOT.parent / "stl-hackathon-2026-grid-starter")


def list_files() -> list[tuple[str, int]]:
    url = f"https://api.github.com/repos/{REPO}/git/trees/{BRANCH}?recursive=1"
    req = urllib.request.Request(url, headers={"Accept": "application/vnd.github+json", "User-Agent": "grid-data-fetch"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        tree = json.load(resp)
    if tree.get("truncated"):
        raise SystemExit("GitHub tree listing was truncated; use git sparse checkout instead.")
    return [
        (item["path"], item["size"])
        for item in tree["tree"]
        if item["type"] == "blob" and (item["path"] in ROOT_FILES or item["path"].startswith(FOLDERS))
    ]


def fetch(path: str, size: int, dest: Path, retries: int = 4) -> tuple[str, str]:
    target = dest / path
    if target.exists() and target.stat().st_size == size:
        return path, "skipped"
    target.parent.mkdir(parents=True, exist_ok=True)
    url = f"https://raw.githubusercontent.com/{REPO}/{BRANCH}/{urllib.request.quote(path)}"
    tmp = target.with_suffix(target.suffix + ".part")
    for attempt in range(1, retries + 1):
        try:
            with urllib.request.urlopen(url, timeout=120) as resp, open(tmp, "wb") as out:
                while chunk := resp.read(1 << 20):
                    out.write(chunk)
            if tmp.stat().st_size != size:
                raise IOError(f"size mismatch {tmp.stat().st_size} != {size}")
            tmp.replace(target)
            return path, "downloaded"
        except Exception as exc:  # noqa: BLE001 - retry any network failure
            if attempt == retries:
                tmp.unlink(missing_ok=True)
                return path, f"FAILED: {exc}"
            time.sleep(2 * attempt)
    return path, "FAILED"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dest", type=Path, default=default_dest())
    ap.add_argument("--workers", type=int, default=12)
    args = ap.parse_args()

    dest = args.dest.resolve()
    if PROJECT_ROOT in dest.parents or dest == PROJECT_ROOT:
        raise SystemExit(f"Refusing to download into the project repository ({dest}). The data must live outside it.")

    files = list_files()
    total = sum(s for _, s in files)
    print(f"{len(files)} files, {total / 1e6:.0f} MB -> {dest}")
    done_bytes, failures = 0, []
    sizes = dict(files)
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = [pool.submit(fetch, p, s, dest) for p, s in files]
        for i, fut in enumerate(as_completed(futures), 1):
            path, status = fut.result()
            done_bytes += sizes[path]
            if status.startswith("FAILED"):
                failures.append((path, status))
            if i % 100 == 0 or i == len(files):
                print(f"  {i}/{len(files)} files, {done_bytes / 1e6:.0f}/{total / 1e6:.0f} MB", flush=True)
    for path, status in failures:
        print(f"{path}: {status}", file=sys.stderr)
    print("done" if not failures else f"{len(failures)} failures; re-run to resume")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
