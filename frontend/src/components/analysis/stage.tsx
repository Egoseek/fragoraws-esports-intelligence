"use client";

import { useEffect, useState, type ComponentType } from "react";
import { doingText, findingsOf, formOf, mapRows, offAverage, PLAYER_MEASURES, profileAxes, roundsOf, situationName, STAGES, verdict, type Analysis, type StageKey } from "@/lib/analysis/data";
import { formScale } from "@/lib/analysis/layouts";
import type { RunView } from "@/lib/analysis/run";
import { SCANS, scanned, simulated } from "@/lib/analysis/script";
import { mapName, num, pct, plural, points } from "@/lib/format";
import type { ChartProps } from "./chart-parts";
import { Live, VisitProvider } from "./clock";
import { FormChart } from "./form";
import { MapsChart } from "./maps";
import { PlayersChart } from "./players";
import { ProfileChart } from "./profile";
import { ResultChart } from "./result";
import { RoundsChart } from "./rounds";
import { sampleAt, SimulationChart } from "./simulation";
import { SituationsChart } from "./situations";

const CHARTS: Record<StageKey, ComponentType<ChartProps>> = {
  rounds: RoundsChart,
  situations: SituationsChart,
  profile: ProfileChart,
  players: PlayersChart,
  maps: MapsChart,
  form: FormChart,
  simulation: SimulationChart,
  result: ResultChart,
};

const MONTH = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const signed = (v: number | null) => (v === null ? "–" : `${v >= 0 ? "+" : "−"}${points(Math.abs(v))}`);
/** The one of these that the line of light passes now. */
const passed = <T,>(list: T[], stage: StageKey, time: number): T | undefined => list[Math.min(list.length - 1, Math.floor(scanned(stage, time) * list.length))];

/** What is being worked on at this moment, with its real numbers. Written anew for every picture. */
function liveText(stage: StageKey, { a, w, h, rem }: ChartProps): (time: number) => string {
  const { prep, logs } = a;
  switch (stage) {
    case "rounds": {
      const [rounds, maps] = [roundsOf(logs[0]) + roundsOf(logs[1]), logs[0].maps.length + logs[1].maps.length];
      const { from, to } = SCANS.rounds[0];
      return (t) => (t < from ? `Loading ${num(rounds * Math.min(1, Math.max(0, (t - 700) / (from - 900))))} rounds` : t < to ? "Reading who won them" : `${num(rounds)} rounds of ${plural(maps, "map")}`);
    }
    case "situations":
      return (t) => ((m) => (m ? `${situationName(m.key, prep.us.name, prep.them.name, m.title)}: ${pct(m.us.rate, 1)} and ${pct(m.them.rate, 1)}` : ""))(passed(prep.matchups, stage, t));
    case "profile": {
      const axes = profileAxes(prep);
      return (t) => ((x) => (x ? `${x.label}: ${signed(offAverage(x.us))} and ${signed(offAverage(x.them))} points` : ""))(passed(axes, stage, t));
    }
    case "players":
      return (t) => `Sorting by ${PLAYER_MEASURES[Math.max(0, SCANS.players.filter((p) => t >= p.from).length - 1)].label.toLowerCase()}`;
    case "maps": {
      const rows = mapRows(prep);
      return (t) => (t < SCANS.maps[0].from ? "Sorting the rounds by map" : ((m) => (m ? `${mapName(m.map)}: ${plural(m.us?.rounds_played ?? 0, "round")} and ${num(m.them?.rounds_played ?? 0)}` : ""))(passed(rows, stage, t)));
    }
    case "form": {
      const forms: [ReturnType<typeof formOf>, ReturnType<typeof formOf>] = [formOf(logs[0]), formOf(logs[1])];
      const s = formScale(forms, w, h, rem);
      return (t) => {
        const part = (scanned("form", t) * w - s.pad.left) / (w - s.pad.left - s.pad.right);
        if (t < SCANS.form[0].from) return "Putting the maps in order of time";
        const day = s.from + Math.min(1, Math.max(0, part)) * (s.to - s.from);
        return `${MONTH.format(day)}: ${forms.map((form) => pct(form.findLast((p) => p.time <= day && p.mean !== null)?.mean)).join(" and ")}`;
      };
    }
    case "simulation":
      return (t) => {
        const sample = sampleAt(a, t);
        if (!sample) return "";
        if (simulated(t) >= 1) return "Sorting the matches by result";
        return `One of them: ${sample.map((m) => `${mapName(m.map)} ${m.us}–${m.them}`).join(", ")}`;
      };
    case "result": {
      const learned = a.simulation?.trained_on;
      return () => (learned ? `Best of ${a.simulation?.best_of}, learned from ${num(learned.rounds)} rounds of ${plural(learned.teams, "team")}` : "Everything in one place");
    }
  }
}

/** For screen readers: what the picture shows, as sentences. */
const describe = (stage: StageKey, a: Analysis) => `${STAGES.find((s) => s.key === stage)?.title}. ${findingsOf(stage, a).map((f) => f.text).join(" ")}`;

/** How long a chart needs to leave. */
const LEAVES = 300;

/** The chart of the running stage. The one before it goes back into the core first. */
export function Stage({ view, ...props }: ChartProps & { view: RunView }) {
  const [now, setNow] = useState(view);
  const [old, setOld] = useState<RunView | null>(null);
  if (view.visit !== now.visit) {
    setOld(now.stage === view.stage ? null : now);
    setNow(view);
  }
  useEffect(() => {
    if (!old) return;
    const timer = window.setTimeout(() => setOld(null), LEAVES);
    return () => window.clearTimeout(timer);
  }, [old]);

  return [old, now].map((v) => {
    if (!v) return null;
    const { key } = STAGES[v.stage];
    const Chart = CHARTS[key];
    const leaving = v !== now;
    return (
      <VisitProvider key={v.visit} value={v.visit}>
        <div className="stage-part" data-leaving={leaving || undefined} inert={leaving} {...(key === "result" ? {} : { role: "img", "aria-label": describe(key, props.a) })}>
          <Chart {...props} />
        </div>
      </VisitProvider>
    );
  });
}

/** The name of the stage, and what is being worked on. */
export function StageHead({ view, chart, stuck }: { view: RunView; chart: ChartProps | undefined; /** Something is missing, the page says what. */ stuck: boolean }) {
  const stage = STAGES[view.stage];
  const title = stuck ? "Nothing to analyze yet" : !chart ? "Loading both teams" : stage.key === "result" && view.state === "hold" ? verdict(chart.a) : doingText(stage.key, chart.a);
  const live = chart && !(stage.key === "simulation" && !chart.a.simulation?.available);
  return (
    <header className="stage-head">
      <h2 key={title} className="type-wide chart-pop text-xl leading-tight wide:text-2xl">
        {title}
      </h2>
      {live && (
        <p key={`live${view.visit}`} className="stage-live" aria-hidden>
          <VisitProvider value={view.visit}>
            <Live className="tabular truncate" text={liveText(stage.key, chart)} />
          </VisitProvider>
        </p>
      )}
    </header>
  );
}

