"""Cut the sound of the robot into the parts that the website plays.

    python scripts/cut_robot_sound.py Scope-Original.wav

The sound was made for the long film of the robot, so every moment of it belongs to the same moment of the film. The
places of the cuts are the ones in frontend/src/lib/robot/score.ts, and a test compares the files with them. Each part
goes on for a moment after its end (TAIL), so that the next one can come in softly. Standard library only.
"""
from __future__ import annotations

import argparse
import random
import sys
import wave
from array import array
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "frontend" / "public" / "robot" / "sound"
PARTS = {"activation": (0.0, 2.8), "processing": (2.8, 5.4), "comparison": (5.4, 8.9), "completion": (8.9, 11.5)}
TAIL = 0.45


def read(path: Path) -> tuple[list[float], int, int]:
    """All samples from -1 to 1, the number of channels, and the samples in a second."""
    with wave.open(str(path), "rb") as file:
        channels, width, rate = file.getnchannels(), file.getsampwidth(), file.getframerate()
        raw = file.readframes(file.getnframes())
    if width not in (2, 3):
        sys.exit("Only sounds with 16 or 24 bits can be cut.")
    whole = 1 << (8 * width - 1)
    return ([int.from_bytes(raw[i:i + width], "little", signed=True) / whole for i in range(0, len(raw), width)],
            channels, rate)


def write(path: Path, samples: list[float], channels: int, rate: int) -> None:
    """16 bits are enough here. A very soft noise (dither) hides the rounding, and it is always the same one."""
    noise = random.Random(7)
    out = array("h", (max(-32768, min(32767, round(s * 32767 + noise.random() - noise.random()))) for s in samples))
    if sys.byteorder == "big":
        out.byteswap()
    with wave.open(str(path), "wb") as file:
        file.setnchannels(channels)
        file.setsampwidth(2)
        file.setframerate(rate)
        file.writeframes(out.tobytes())


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("sound", type=Path)
    samples, channels, rate = read(parser.parse_args().sound)
    OUT.mkdir(parents=True, exist_ok=True)
    for name, (start, end) in PARTS.items():
        first, last = round(start * rate), round((end + TAIL) * rate)
        part = samples[first * channels:last * channels]
        write(OUT / f"{name}.wav", part, channels, rate)
        print(f"{name}.wav  {start:5.2f} s to {end:5.2f} s, {len(part) / channels / rate:.2f} s long")


if __name__ == "__main__":
    main()
