import type { ComponentType } from "react";
import type { Finding } from "./data";
import type { Area, Box, Cloud, Seed } from "./layouts";
import type { Layout, Timing } from "./script";

/**
 * The analysis screen is the same for two teams, one team, a player or all matches. What it shows is a plan: the
 * stages one after another, each with its chart, its points of light and its words. `D` is what the API said.
 */
export type Plan<D> = {
  stages: readonly Stage<D>[];
  /** How many points there are, and where and in which color they wait before the start. */
  points: (a: D) => { n: number; seeds: Seed[] };
  /** The headline while the numbers are loading. */
  loading: string;
};

/** The size of a chart in pixels, and of 1rem. */
export type Size = { w: number; h: number; rem: number };
export type ChartProps<D> = Size & { a: D };
/** For the points of a chart: how many there are, if they keep a strict order, and where a part of the chart stands in the picture. */
export type Room = { n: number; calm: boolean; rem: number; chart: Box; box: (area: Area) => Box };

export type Stage<D> = {
  key: string;
  timing: Timing;
  title: string;
  /** What stands under the title while the stage runs, before that, and after that. */
  doing: Words<D>;
  soon: string;
  done: Words<D>;
  ms: number;
  Chart: ComponentType<ChartProps<D>>;
  /** Where the points stand. Without it they are in the core. */
  cloud?: (a: D, room: Room, layout: Layout) => Cloud;
  /** What is being worked on at this moment, with its real numbers. Written anew for every picture. */
  live?: (props: ChartProps<D>) => ((time: number) => string) | undefined;
  /** What the numbers show, in sentences. The chart of a stage with findings is a picture for screen readers. */
  found?: (a: D) => Finding[];
  /** Takes the place of the headline and the live text. */
  Head?: ComponentType;
  /** The headline when the stage is over. */
  verdict?: (a: D) => string;
  /** The stage has numbers of its own that may still be loading. */
  ready?: (a: D) => boolean;
  /** With these numbers, the stage takes so long instead of `ms`. */
  lasts?: (a: D) => number;
};

type Words<D> = string | ((a: D) => string);
export const say = <D>(words: Words<D>, a: D): string => (typeof words === "function" ? words(a) : words);
