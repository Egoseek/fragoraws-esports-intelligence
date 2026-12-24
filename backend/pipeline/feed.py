"""Low-level helpers for reading GRID files."""
import json
import re
from collections.abc import Iterator
from compression import zstd
from datetime import UTC, datetime
from pathlib import Path


def stream_jsonl_zst(path: Path) -> Iterator[dict]:
    """Yield one parsed JSON object per line, streaming (never decompresses to disk)."""
    with zstd.open(path, "rt", encoding="utf-8") as f:
        for line in f:
            if line.strip():
                yield json.loads(line)


def iso_to_ms(ts: str) -> int:
    """'2025-01-18T00:01:25.095Z' → epoch milliseconds."""
    return int(datetime.fromisoformat(ts).timestamp() * 1000)


def ms_to_dt(ms: int | None) -> datetime | None:
    return None if ms is None else datetime.fromtimestamp(ms / 1000, tz=UTC)


_DURATION_RE = re.compile(r"^P(?:T(?:(?P<h>\d+)H)?(?:(?P<m>\d+)M)?(?:(?P<s>[\d.]+)S)?)?$")


def iso_duration_ms(value: str | None) -> int | None:
    """'PT1H9M52.439S' → milliseconds. Returns None for missing/unknown formats."""
    if not value:
        return None
    m = _DURATION_RE.match(value)
    if not m:
        return None
    h, mi, s = int(m["h"] or 0), int(m["m"] or 0), float(m["s"] or 0)
    return int(round((h * 3600 + mi * 60 + s) * 1000))
