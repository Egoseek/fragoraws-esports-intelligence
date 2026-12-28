"""Refuse to commit licensed hackathon data, data extracts, exported reports, match plans or secrets.

The GRID data is licensed for the hackathon only: pushing it (or anything built from it)
to a repository is redistribution. Run this before every commit:

    python scripts/check_no_data.py            # staged files (git), else the working tree
    python scripts/check_no_data.py --all      # every tracked file (git), else the working tree

Exit code 1 means something must be unstaged or deleted before committing. Standard library only.
"""
from __future__ import annotations

import argparse
import os
import re
import subprocess
import sys
from fnmatch import fnmatch
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SKIP_DIRS = {".git", "node_modules", ".venv", "venv", ".next", "__pycache__", ".pytest_cache", ".ruff_cache",
             ".local", "out", ".idea"}
MAX_BYTES = 5 * 1024 * 1024
# The robot of the analysis: rendered films without any data, and the only large files that belong here.
ROBOT_FILMS = re.compile(r"frontend/public/robot/(performance|observe|compare)\.mp4")
MAX_FILM_BYTES = 16 * 1024 * 1024

# .pdf: reports and match plans saved from the app hold figures and names from the data.
DATA_EXT = (".zst", ".jsonl", ".parquet", ".sqlite", ".sqlite3", ".duckdb", ".dump", ".sql", ".sql.gz", ".backup",
            ".csv", ".tsv", ".xlsx", ".pdf")
DATA_PATHS = re.compile(r"(^|/)(stl-hackathon-2026-grid-starter|val-ability-supplements|val|meta|data|exports)/",
                        re.IGNORECASE)
DATA_NAMES = {"series.csv", "games.csv", "teams.csv", "players.csv", "tournaments.csv"}
# A raw feed line: one long JSON object carrying a series state.
FEED_LINE = re.compile(r'^\{.{2000,}"seriesState"')
# A report exported from the app (Markdown with a filled-in line about the figure check).
EXPORTED_REPORT = re.compile(r"_(Figure|Grounding) check: \d+ of \d+ figures")
# A match plan exported from the app (Markdown with a filled-in origin line).
EXPORTED_PLAN = re.compile(r"_Match plan from Fragora WS\..*(Made from licensed GRID data: do not publish\.|"
                           r"Fictional sample: all teams, players and results are invented\.)_\s*$")
TEXT_SNIFF_EXT = {".json", ".txt", ".log", ".csv", ".tsv", ".md", ".ndjson", ".out"}


def git_files(all_tracked: bool) -> list[str] | None:
    cmd = ["git", "ls-files"] if all_tracked else ["git", "diff", "--cached", "--name-only", "--diff-filter=ACMR"]
    try:
        out = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, check=True)
    except (OSError, subprocess.CalledProcessError):
        return None
    return [line for line in out.stdout.splitlines() if line.strip()]


def _ignore_rules() -> list[tuple[bool, str]]:
    path = ROOT / ".gitignore"
    rules = []
    for line in path.read_text(encoding="utf-8").splitlines() if path.exists() else []:
        line = line.strip()
        if line and not line.startswith("#"):
            rules.append((line.startswith("!"), line.lstrip("!")))
    return rules


def _ignored(rel: str, rules: list[tuple[bool, str]]) -> bool:
    """Approximate git's .gitignore matching (root file only) for machines without git."""
    parts = rel.split("/")
    result = False
    for negate, pat in rules:
        dir_only = pat.endswith("/")
        pat = pat.strip("/")
        if "/" in pat:  # anchored to the root: match a path prefix
            prefixes = ["/".join(parts[:i]) for i in range(1, len(parts) + (0 if dir_only else 1))]
            hit = any(fnmatch(p, pat) for p in prefixes)
        else:  # any component (directories only when the pattern ends with /)
            hit = any(fnmatch(c, pat) for c in (parts[:-1] if dir_only else parts))
        if hit:
            result = not negate
    return result


def tree_files() -> list[str]:
    """Files git would consider committing: the working tree minus .gitignore matches."""
    rules = _ignore_rules()
    files = []
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
        for f in filenames:
            rel = Path(dirpath, f).relative_to(ROOT).as_posix()
            if not _ignored(rel, rules):
                files.append(rel)
    return files


def check(rel: str) -> tuple[str, str] | None:
    """(level, reason) for a risky file, None when it is fine."""
    p = ROOT / rel
    name = p.name.lower()
    low = rel.lower()
    if name == ".env" or (name.startswith(".env.") and name != ".env.example"):
        return "FAIL", "secrets file (.env)"
    if low.endswith(DATA_EXT):
        return "FAIL", "data or database extract"
    if name in DATA_NAMES:
        return "FAIL", "copy of a GRID metadata table"
    if "/.idea/" in f"/{low}" and ("datasources" in low or name == "workspace.xml"):
        return "FAIL", "JetBrains file that belongs to one PC (it can hold a database connection)"
    if DATA_PATHS.search(low) and not low.startswith(("frontend/src/", "backend/app/", "backend/pipeline/")):
        return "FAIL", "inside a data directory"
    if not p.is_file():
        return None
    size = p.stat().st_size
    if size > (MAX_FILM_BYTES if ROBOT_FILMS.fullmatch(rel) else MAX_BYTES):
        return "FAIL", f"large file ({size / 1e6:.1f} MB): data extracts do not belong in the repository"
    if p.suffix.lower() in TEXT_SNIFF_EXT:
        try:
            with p.open("r", encoding="utf-8", errors="ignore") as fh:
                for i, line in enumerate(fh):
                    if FEED_LINE.match(line):
                        return "FAIL", "contains raw GRID feed lines"
                    if EXPORTED_REPORT.search(line):
                        return "FAIL", "scouting report exported from the app (derived from the data)"
                    if EXPORTED_PLAN.match(line):
                        return "FAIL", "match plan exported from the app (derived from the data)"
                    if i > 20000:
                        break
        except OSError:
            pass
    if p.suffix.lower() in {".png", ".jpg", ".jpeg", ".gif", ".webp", ".mp4"}:
        return "WARN", ("image or video: UI screenshots and charts may be committed (GRID starter README); "
                        "make sure it is not a picture of raw data files")
    return None


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--all", action="store_true", help="check every tracked file instead of the staged ones")
    args = ap.parse_args()

    files = git_files(args.all)
    source = ("tracked files" if args.all else "staged files") if files is not None else None
    if files is None:
        files, source = tree_files(), "working tree (git not available or not a repository)"
    fails = warns = 0
    for rel in files:
        res = check(rel)
        if res:
            level, reason = res
            fails += level == "FAIL"
            warns += level == "WARN"
            print(f"{level}  {rel}: {reason}")
    print(f"checked {len(files)} {source}: {fails} blocking, {warns} warnings")
    if fails:
        print("Do not commit. Unstage (git restore --staged <file>) or delete these files. If data was already "
              "committed, stop and do not push.", file=sys.stderr)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
