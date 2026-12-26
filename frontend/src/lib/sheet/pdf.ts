import { FACES, type Face, type FaceFiles } from "./faces";
import { lengthOf, widthOf, type Pen, type Spot } from "./pen";

/**
 * Writes a PDF with one page: real text in our typefaces (it can be selected and searched, and stays sharp on paper),
 * rectangles and paths. Only what our sheet needs, so the app does not carry a library for it.
 * The format is ISO 32000-1 (PDF 1.7).
 */

/** Names of the typefaces in the properties of the document. */
const NAMES: Record<Face, string> = {
  figure: "SpecialGothic-CondensedBold",
  wide: "SpecialGothic-ExpandedBold",
  bold: "SpecialGothic-SemiBold",
  text: "SpecialGothic-Regular",
  mono: "JetBrainsMono-Medium",
};

/* ───────────── what a font file says ───────────── */

function readFont(file: ArrayBuffer) {
  const v = new DataView(file);
  const tables = new Map<string, number>();
  for (let i = 0; i < v.getUint16(4); i++) {
    const at = 12 + i * 16;
    tables.set(String.fromCharCode(...new Uint8Array(file, at, 4)), v.getUint32(at + 8));
  }
  const [head, hhea, hmtx, cmap] = ["head", "hhea", "hmtx", "cmap"].map((name) => tables.get(name)!);
  /** Everything in thousandths of the size of the text. */
  const unit = 1000 / v.getUint16(head + 18);
  const metrics = v.getUint16(hhea + 34);

  // The table from letters to signs, in the format 4 for everything up to U+FFFF.
  let map = 0;
  for (let i = 0; i < v.getUint16(cmap + 2); i++) {
    const at = cmap + v.getUint32(cmap + 8 + i * 8);
    if (v.getUint16(at) === 4) map = at;
  }
  const parts = v.getUint16(map + 6) / 2;
  const signOf = (code: number): number => {
    for (let i = 0; i < parts; i++) {
      if (code > v.getUint16(map + 14 + i * 2)) continue;
      const from = v.getUint16(map + 16 + (parts + i) * 2);
      if (code < from) return 0;
      const delta = v.getUint16(map + 16 + (2 * parts + i) * 2);
      const at = map + 16 + (3 * parts + i) * 2;
      const offset = v.getUint16(at);
      if (!offset) return (code + delta) & 0xffff;
      const sign = v.getUint16(at + offset + (code - from) * 2);
      return sign ? (sign + delta) & 0xffff : 0;
    }
    return 0;
  };
  return {
    signOf,
    widthOf: (sign: number) => v.getUint16(hmtx + Math.min(sign, metrics - 1) * 4) * unit,
    box: [36, 38, 40, 42].map((at) => Math.round(v.getInt16(head + at) * unit)),
    up: Math.round(v.getInt16(hhea + 4) * unit),
    down: Math.round(v.getInt16(hhea + 6) * unit),
  };
}

/* ───────────── small helpers ───────────── */

const n = (v: number) => String(Math.round(v * 1000) / 1000);
const hex = (v: number) => v.toString(16).padStart(4, "0").toUpperCase();
const color = (c: string) => [1, 3, 5].map((i) => n(parseInt(c.slice(i, i + 2), 16) / 255)).join(" ");
/** A text for the properties of the document. */
const words = (s: string) => `<FEFF${[...Array(s.length).keys()].map((i) => hex(s.charCodeAt(i))).join("")}>`;

async function pack(data: Uint8Array<ArrayBuffer>): Promise<{ data: Uint8Array<ArrayBuffer>; filter: string }> {
  if (typeof CompressionStream === "undefined") return { data, filter: "" };
  const packed = new Blob([data]).stream().pipeThrough(new CompressionStream("deflate"));
  return { data: new Uint8Array(await new Response(packed).arrayBuffer()), filter: " /Filter /FlateDecode" };
}

/* ───────────── the document ───────────── */

export function createPdf(files: FaceFiles, w: number, h: number): Pen & { finish(info: { title: string; subject: string }): Promise<Blob> } {
  const fonts = Object.fromEntries(FACES.map((face) => [face, readFont(files[face])])) as Record<Face, ReturnType<typeof readFont>>;
  /** The signs of each typeface that the page uses, and their letters. */
  const used = Object.fromEntries(FACES.map((face) => [face, new Map<number, string>()])) as Record<Face, Map<number, string>>;
  // The page counts from its upper left corner, a PDF from the lower left one.
  const page: string[] = [`1 0 0 -1 0 ${n(h)} cm`];

  const path = (d: string) =>
    d.replace(/([MLCZ])([^MLCZ]*)/g, (_, letter: string, rest: string) => {
      const numbers = rest.match(/-?[\d.]+/g) ?? [];
      if (letter === "Z") return "h ";
      const size = letter === "C" ? 6 : 2;
      let out = "";
      for (let i = 0; i + size <= numbers.length; i += size) out += `${numbers.slice(i, i + size).join(" ")} ${letter === "C" ? "c" : letter === "M" && !i ? "m" : "l"} `;
      return out;
    });
  const place = ({ x, y, scale = 1, mirror }: Spot) => `${n(mirror ? -scale : scale)} 0 0 ${n(scale)} ${n(x)} ${n(y)} cm`;

  return {
    rect: (x, y, width, height, c) => void page.push(`${color(c)} rg ${n(x)} ${n(y)} ${n(width)} ${n(height)} re f`),
    fill: (d, c, spot = { x: 0, y: 0 }) => void page.push(`q ${place(spot)} ${color(c)} rg ${path(d)}f* Q`),
    stroke: (d, c, width, spot = { x: 0, y: 0 }) => void page.push(`q ${place(spot)} ${color(c)} RG ${n(width / (spot.scale ?? 1))} w ${path(d)}S Q`),
    text(text, x, y, ink) {
      const font = fonts[ink.face];
      const letters = [...text];
      const signs = letters.map((letter) => font.signOf(letter.codePointAt(0)!));
      signs.forEach((sign, i) => used[ink.face].set(sign, letters[i]));
      // Each letter goes exactly to its place on the canvas, so the kerning is the same. A number moves the next letter back.
      let list = `<${hex(signs[0] ?? 0)}>`;
      let end = signs.length ? font.widthOf(signs[0]) : 0;
      for (let i = 1; i < signs.length; i++) {
        const wide = font.widthOf(signs[i]);
        const start = (lengthOf(letters.slice(0, i + 1).join(""), ink.face) + i * (ink.track ?? 0)) * 1000 - wide;
        if (Math.abs(end - start) >= 1) list += ` ${Math.round(end - start)} `;
        list += `<${hex(signs[i])}>`;
        end = Math.abs(end - start) >= 1 ? start + wide : end + wide;
      }
      const left = x - (ink.align === "right" ? 1 : ink.align === "center" ? 0.5 : 0) * widthOf(text, ink);
      page.push(`BT /${ink.face} ${n(ink.size)} Tf ${color(ink.color)} rg 1 0 0 -1 ${n(left)} ${n(y)} Tm [${list.replaceAll("><", "")}] TJ ET`);
    },

    async finish({ title, subject }) {
      const code = new TextEncoder();
      const parts: Uint8Array<ArrayBuffer>[] = [];
      const offsets: number[] = [];
      let length = 0;
      const add = (data: string | Uint8Array<ArrayBuffer>) => {
        const bytes = typeof data === "string" ? code.encode(data) : data;
        parts.push(bytes);
        length += bytes.length;
      };
      const object = (id: number, body: string, stream?: Uint8Array<ArrayBuffer>) => {
        offsets[id] = length;
        add(`${id} 0 obj\n${body}\n`);
        if (stream) {
          add("stream\n");
          add(stream);
          add("\nendstream\n");
        }
        add("endobj\n");
      };
      const stream = async (id: number, data: Uint8Array<ArrayBuffer>, more = "") => {
        const packed = await pack(data);
        object(id, `<< /Length ${packed.data.length}${packed.filter}${more} >>`, packed.data);
      };

      // The four bytes tell other programs that this is not only text.
      add("%PDF-1.7\n%");
      add(new Uint8Array([0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
      const faces = FACES.filter((face) => used[face].size);
      const idOf = (face: Face) => 6 + faces.indexOf(face) * 5;
      object(1, "<< /Type /Catalog /Pages 2 0 R /Lang (en-US) /ViewerPreferences << /DisplayDocTitle true >> >>");
      object(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
      object(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(w)} ${n(h)}] /Contents 4 0 R /Resources << /Font << ${faces.map((face) => `/${face} ${idOf(face)} 0 R`).join(" ")} >> >> >>`);
      await stream(4, code.encode(page.join("\n")));
      const now = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
      object(5, `<< /Title ${words(title)} /Subject ${words(subject)} /Creator (Cloud9 Esports Intelligence) /CreationDate (D:${now}Z) >>`);
      for (const face of faces) {
        const [id, font, name] = [idOf(face), fonts[face], NAMES[face]];
        const signs = [...used[face]].sort((a, b) => a[0] - b[0]);
        object(id, `<< /Type /Font /Subtype /Type0 /BaseFont /${name} /Encoding /Identity-H /DescendantFonts [${id + 1} 0 R] /ToUnicode ${id + 4} 0 R >>`);
        object(id + 1, `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /CIDToGIDMap /Identity /FontDescriptor ${id + 2} 0 R /W [${signs.map(([sign]) => `${sign} [${n(font.widthOf(sign))}]`).join(" ")}] >>`);
        object(id + 2, `<< /Type /FontDescriptor /FontName /${name} /Flags 4 /FontBBox [${font.box.join(" ")}] /ItalicAngle 0 /Ascent ${font.up} /Descent ${font.down} /CapHeight 700 /StemV 90 /FontFile2 ${id + 3} 0 R >>`);
        await stream(id + 3, new Uint8Array(files[face]), ` /Length1 ${files[face].byteLength}`);
        // Which letter each sign stands for, so that text can be copied and found. A block has at most 100 of them.
        const blocks: string[] = [];
        for (let i = 0; i < signs.length; i += 100) {
          const some = signs.slice(i, i + 100);
          blocks.push(`${some.length} beginbfchar\n${some.map(([sign, letter]) => `<${hex(sign)}> <${hex(letter.charCodeAt(0))}>`).join("\n")}\nendbfchar`);
        }
        await stream(id + 4, code.encode(`/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /${name} def /CMapType 2 def\n1 begincodespacerange <0000> <FFFF> endcodespacerange\n${blocks.join("\n")}\nendcmap CMapName currentdict /CMap defineresource pop end end`));
      }
      const start = length;
      const count = 6 + faces.length * 5;
      add(`xref\n0 ${count}\n0000000000 65535 f \n${Array.from({ length: count - 1 }, (_, i) => `${String(offsets[i + 1]).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${count} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${start}\n%%EOF\n`);
      return new Blob(parts, { type: "application/pdf" });
    },
  };
}
