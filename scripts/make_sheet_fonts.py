"""Makes the typefaces of saved results (picture and PDF): frontend/public/fonts/*.ttf.

The website itself gets its typeface from next/font. A PDF needs ordinary font files that can be put into it, so this
script takes fixed widths and weights out of the two variable typefaces and keeps only Latin letters. JetBrains Mono
also keeps Greek and Cyrillic, because a question to the assistant can be in any language: the other typefaces borrow
the letters that they do not have from it. Both are published under the SIL Open Font License 1.1, which stands next
to the results.

The results are in the repository. Run this only to change them:

    pip install fonttools
    python scripts/make_sheet_fonts.py
"""

from pathlib import Path
from urllib.request import urlopen

from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

SOURCE = "https://raw.githubusercontent.com/google/fonts/main/ofl/"
GOTHIC = ("specialgothic", "SpecialGothic%5Bwdth%2Cwght%5D.ttf")
MONO = ("jetbrainsmono", "JetBrainsMono%5Bwght%5D.ttf")
TARGET = Path(__file__).resolve().parent.parent / "frontend" / "public" / "fonts"

# Name of the file: the typeface, and its width and weight.
STYLES = {
    "sheet-figure": (GOTHIC, {"wdth": 75, "wght": 700}),
    "sheet-wide": (GOTHIC, {"wdth": 125, "wght": 700}),
    "sheet-bold": (GOTHIC, {"wdth": 100, "wght": 650}),
    "sheet-text": (GOTHIC, {"wdth": 100, "wght": 420}),
    "sheet-mono": (MONO, {"wght": 500}),
}

LETTERS = [*range(0x20, 0x7F), *range(0xA0, 0x180), *map(ord, "–—‘’“”•…−×→≥≤€")]
MORE_IN_MONO = [*range(0x370, 0x530), *map(ord, "ʻʼ←↑↓≈≠№")]


def fetch(folder: str, name: str) -> bytes:
    with urlopen(f"{SOURCE}{folder}/{name}", timeout=60) as answer:
        return answer.read()


def main() -> None:
    TARGET.mkdir(parents=True, exist_ok=True)
    cache = TARGET / ".source.ttf"
    for name, ((folder, file), place) in STYLES.items():
        cache.write_bytes(fetch(folder, file))
        font = instantiateVariableFont(TTFont(cache), place)
        options = Options()
        # Without ligatures every letter stays one sign, in the picture and in the PDF.
        options.layout_features = ["kern"]
        options.hinting = False
        options.notdef_outline = True
        options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
        subsetter = Subsetter(options)
        subsetter.populate(unicodes=LETTERS + (MORE_IN_MONO if folder == MONO[0] else []))
        subsetter.subset(font)
        for table in ("STAT", "MVAR", "DSIG", "gasp"):
            if table in font:
                del font[table]
        font.save(TARGET / f"{name}.ttf")
        print(name, (TARGET / f"{name}.ttf").stat().st_size, "bytes", len(font.getGlyphOrder()), "signs")
    cache.unlink()
    for folder in (GOTHIC[0], MONO[0]):
        (TARGET / f"{folder}-OFL.txt").write_bytes(fetch(folder, "OFL.txt"))


if __name__ == "__main__":
    main()
