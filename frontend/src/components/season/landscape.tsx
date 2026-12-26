"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { city, fir, forest, grove, ground, HIGH, house, mountains, stars, treeLights, WIDE, type House, type Layer, type Spot } from "@/lib/season/land";
import type { Style } from "@/lib/season/names";

/**
 * The end of a page in a season. The colors are in src/app/season.css.
 *
 * It lies in several sheets on top of each other. What shines (stars, windows, lights) has sheets of its own that only
 * get brighter and darker as a whole: the graphics card does that alone, and the page has nothing to do.
 */
export default function Landscape({ style, year }: { style: Style; year: number }) {
  return (
    <>
      {style === "winter" && <i className="aurora" />}
      {STARS.map((some, i) => (
        <Sheet key={i} className="stars" group={i}>
          {some.map((s, k) => (
            <circle key={k} cx={s.x} cy={s.y} r={s.r} />
          ))}
        </Sheet>
      ))}
      {style === "winter" ? <Mountains /> : style === "christmas" ? <Village /> : <City year={year} />}
      {style !== "winter" && <TreeLights />}
    </>
  );
}

/** One sheet of the landscape. A group with a number shines at its own time. */
const Sheet = ({ className, group, children }: { className?: string; group?: number; children: ReactNode }) => (
  <svg className={cn("landscape", className)} data-group={group} viewBox={`0 0 ${WIDE} ${HIGH}`} preserveAspectRatio="xMidYMax slice" focusable="false">
    {children}
  </svg>
);

const Firs = () => (
  <defs>
    {FIRS.map((layers, i) => (
      <symbol key={i} id={`fir-${i}`} viewBox="0 0 100 106" overflow="visible">
        <path d="M46 88h8v18h-8Z" className="trunk" />
        <Fir layers={layers} />
      </symbol>
    ))}
  </defs>
);

const FIRS = [fir(3, 34), fir(4, 32), fir(3, 27)];

const Fir = ({ layers }: { layers: Layer[] }) =>
  layers.map((l, i) => (
    <g key={i}>
      <path d={l.left} className="fir-left" />
      <path d={l.right} className="fir-right" />
      <path d={l.snow} className="fir-snow" />
    </g>
  ));

const Trees = ({ at }: { at: Spot[] }) => at.map((t, i) => <use key={i} href={`#fir-${t.kind}`} x={t.x - t.h / 2} y={t.y - t.h} width={t.h} height={t.h * 1.06} />);

/** In three groups. */
const STARS = [0, 1, 2].map((group) => stars(9, 84, 120).filter((_, i) => i % 3 === group));

const Houses = ({ all }: { all: House[] }) =>
  all.map((h) => (
    <g key={h.x} data-color={h.color}>
      {h.chimney && (
        <>
          <path d={h.chimney.stone} className="stone" />
          {/* The smoke is drawn together with the snow, so that the same wind moves it (lib/season/run.ts). */}
          <path d={h.chimney.snow} className="snow" data-chimney />
        </>
      )}
      <path d={h.wall} className="wall" />
      <path d={h.door} className="door" />
      <path d={h.windows} className="window" />
      <path d={h.bars} className="wall" />
      <path d={h.roof} className="snow" />
    </g>
  ));

/* ───────────── winter ───────────── */

const PEAKS = mountains(21, 9, 214, 84, 172);
const CABIN = [house(1010, 214, 84, 40, 38, 1, true)];
const WOOD = { far: forest(3, 120, 208, 14, 32), near: grove(4, [[-20, 330, 13, 52, 118, 216], [380, 640, 6, 34, 62, 210], [1100, 1240, 4, 40, 76, 212], [1290, 1620, 13, 54, 120, 216]]) };

function Mountains() {
  return (
    <Sheet>
      <Firs />
      {PEAKS.map((m, i) => (
        <g key={i}>
          <path d={m.lit} className="rock-lit" />
          <path d={m.shade} className="rock-shade" />
          <path d={m.snowLit} className="peak-lit" />
          <path d={m.snowShade} className="peak-shade" />
        </g>
      ))}
      <path d={WOOD.far} className="wood" />
      <path d={BACK} className="ground-back" />
      <Houses all={CABIN} />
      <Trees at={WOOD.near} />
      <path d={FRONT} className="ground" />
    </Sheet>
  );
}

const BACK = ground(31, 216, 16, 210);
const FRONT = ground(47, 238, 17, 260);

/* ───────────── Christmas ───────────── */

const HOUSES = [
  house(268, 216, 86, 42, 40, 0, true),
  house(372, 220, 72, 56, 36, 1),
  house(556, 218, 92, 44, 44, 2, true),
  house(1048, 218, 88, 46, 42, 1, true),
  house(1236, 220, 74, 58, 38, 0),
  house(1338, 216, 92, 42, 44, 2, true),
];
const YARD = { far: forest(8, 110, 206, 18, 40), hills: ground(13, 208, 34, 240), back: grove(6, [[-20, 200, 8, 54, 104, 214], [430, 500, 2, 44, 70, 212], [1120, 1190, 2, 46, 72, 212], [1400, 1620, 8, 54, 106, 214]]), front: grove(12, [[640, 700, 2, 40, 58, 226], [900, 965, 2, 38, 60, 226]]) };

function Village() {
  return (
    <Sheet>
      <Firs />
      <path d={YARD.hills} className="hill" />
      <path d={YARD.far} className="wood" />
      <path d={BACK} className="ground-back" />
      <Trees at={YARD.back} />
      <Houses all={HOUSES} />
      <Trees at={YARD.front} />
      <path d={FRONT} className="ground" />
      <BigTree />
    </Sheet>
  );
}

/* ───────────── New Year ───────────── */

const TOWN = { far: city(5, 44, 214, 60, 158, 0.16, 1), near: city(16, 30, 220, 36, 128, 0.34, 4, 150) };

function City({ year }: { year: number }) {
  const [first, last] = [String(year).slice(0, 2), String(year).slice(2)];
  return (
    <>
      <Sheet>
        <g className="town-far">
          <path d={TOWN.far.walls} />
          <path d={TOWN.far.windows[0]} className="window" />
        </g>
        <g className="town">
          <path d={TOWN.near.walls} />
          <path d={TOWN.near.roofs} className="snow" />
          <path d={TOWN.near.windows[0]} className="window" />
        </g>
      </Sheet>
      {TOWN.near.windows.slice(1).map((d, i) => (
        <Sheet key={i} className="windows" group={i}>
          <path d={d} className="window" />
        </Sheet>
      ))}
      <Sheet>
        <path d={FRONT} className="ground" />
        <g className="year" fontSize="96">
          {([[first, 702, "end"], [last, 898, "start"]] as const).map(([text, x, anchor]) => (
            <g key={anchor} textAnchor={anchor}>
              <text x={x} y="233" className="year-back">
                {text}
              </text>
              <text x={x} y="230">
                {text}
              </text>
            </g>
          ))}
        </g>
        <BigTree />
      </Sheet>
    </>
  );
}

/* ───────────── the big tree on the seam ───────────── */

const TREE = { layers: fir(5, 40), x: 800, y: 63, size: 171 };
const TREE_LIGHTS = treeLights(TREE.layers, TREE.x, TREE.y, TREE.size, 40);
const STAR = Array.from({ length: 10 }, (_, i) => {
  const [r, a] = [i % 2 ? 5.6 : 14, (i * Math.PI) / 5 - Math.PI / 2];
  return `${(TREE.x + r * Math.cos(a)).toFixed(1)},${(TREE.y - 2 + r * Math.sin(a)).toFixed(1)}`;
}).join(" ");

const Gift = ({ x, y, w, h, tone, children }: { x: number; y: number; w: number; h: number; tone: "us" | "them" | "plain"; children?: ReactNode }) => (
  <g className="gift" data-tone={tone}>
    <path d={`M${x} ${y - h}h${w}v${h}h${-w}Z`} />
    <path d={`M${x + w * 0.41} ${y - h}h${w * 0.18}v${h}h${-w * 0.18}ZM${x} ${y - h * 0.62}h${w}v${h * 0.16}h${-w}Z`} className="ribbon" />
    <path d={`M${x + w / 2} ${y - h}l${-w * 0.24} ${-h * 0.3}h${w * 0.17}ZM${x + w / 2} ${y - h}l${w * 0.24} ${-h * 0.3}h${-w * 0.17}Z`} className="ribbon" />
    {children}
  </g>
);

function BigTree() {
  return (
    <g>
      <path d="M790 222h20v20h-20Z" className="trunk" />
      <svg x={TREE.x - TREE.size / 2} y={TREE.y} width={TREE.size} height={TREE.size} viewBox="0 0 100 100" overflow="visible">
        <Fir layers={TREE.layers} />
      </svg>
      {TREE_LIGHTS.map((l, i) => (
        <circle key={i} className="tree-light" data-kind={l.kind} cx={l.x} cy={l.y} r="2.7" />
      ))}
      <Gift x={722} y={243} w={30} h={24} tone="us" />
      <Gift x={748} y={246} w={20} h={17} tone="plain" />
      <Gift x={846} y={244} w={32} h={27} tone="them" />
      <Gift x={832} y={247} w={19} h={15} tone="plain" />
    </g>
  );
}

/** The light of the tree, one sheet for each color, and its star. */
const TreeLights = () => (
  <>
    {[0, 1, 2, 3].map((kind) => (
      <Sheet key={kind} className="tree-shine" group={kind}>
        <Glow id={`tree-glow-${kind}`} />
        {TREE_LIGHTS.filter((l) => l.kind === kind).map((l, i) => (
          <g key={i}>
            <circle cx={l.x} cy={l.y} r="10" fill={`url(#tree-glow-${kind})`} />
            <circle cx={l.x} cy={l.y} r="2.7" />
          </g>
        ))}
      </Sheet>
    ))}
    <Sheet className="star-shine">
      <Glow id="star-glow" />
      <circle cx={TREE.x} cy={TREE.y - 2} r="54" fill="url(#star-glow)" />
    </Sheet>
    <Sheet>
      <polygon points={STAR} className="tree-star" />
    </Sheet>
  </>
);

/** Light in the color of its sheet. */
const Glow = ({ id }: { id: string }) => (
  <radialGradient id={id}>
    <stop offset="0" stopColor="currentColor" stopOpacity="0.9" />
    <stop offset="0.3" stopColor="currentColor" stopOpacity="0.32" />
    <stop offset="1" stopColor="currentColor" stopOpacity="0" />
  </radialGradient>
);
