"use client";

import { FileText, Printer, Table2 } from "lucide-react";
import type { ReactNode } from "react";
import { AnalysisButton } from "@/components/domain/analysis-door";
import { PlayerLink, ScopedLink } from "@/components/domain/links";
import { Flag } from "@/components/kit/badges";
import { Duel, Duels, type DuelSide } from "@/components/kit/duel";
import { Count, Rate } from "@/components/kit/figure";
import { BarLegend } from "@/components/kit/interval";
import { Note } from "@/components/kit/panel";
import { Point, Points } from "@/components/kit/points";
import { Section } from "@/components/kit/sections";
import { SeriesScore, SplitScore } from "@/components/kit/split-score";
import { EmptyState } from "@/components/kit/states";
import { useAgents } from "@/lib/agents";
import type { S } from "@/lib/api";
import { date, DASH, mapName, num, pct, plural, points, title } from "@/lib/format";
import { STRENGTH_METHOD } from "@/lib/metrics";
import { useOutlines } from "@/lib/outlines";
import { isClear, lineupNote, meetingNote, opener, prepPoints, record, roundsHref, type Benefit } from "@/lib/prep";
import { averageName } from "@/lib/teams";
import { tip } from "@/lib/tip";
import { cn } from "@/lib/utils";

type Prep = S["PrepOut"];
type Team = S["PrepTeam"];

const FLAG: Record<Benefit, { tone: "good" | "bad" | "warn"; sign: "up" | "down" | "equal" }> = {
  us: { tone: "good", sign: "up" },
  them: { tone: "bad", sign: "down" },
  both: { tone: "warn", sign: "equal" },
};

/** "VCT average", or a longer name when the teams come from different circuits. */
function averagesOf(d: Prep): string {
  const [a, b] = [averageName(d.us.baseline_circuit), averageName(d.them.baseline_circuit)];
  return a === b ? a : "average of each team's own circuit";
}

/* ───────────── the short version ───────────── */

export function ShortVersion({ d, filters }: { d: Prep; filters: string }) {
  const outlines = useOutlines();
  const list = prepPoints(d);
  const star = opener(d.them);
  const ours = opener(d.us);
  const [won, lost] = record(d);
  const note = lineupNote(d);
  const duel = (p: S["PrepPlayer"]) => ({ rate: p.opening_win_rate, lines: [`${num(p.first_kills)} of ${num(p.first_kills + p.first_deaths)}`, `${p.name}, opening duels`] });
  return (
    <Section
      id="short-version"
      title="The short version"
      aside={
        <>
          <p>What stands out, what it may mean, and which rounds to watch. Everything else is too close to call.</p>
          {note && (
            <p>
              {d.us.name} won {won} and lost {lost} {won + lost === 1 ? "series" : "of the series"} against {d.them.name}
              {note.startsWith("The players") ? ", but the players of both latest line-ups have not met yet." : `, but it is ${note}.`}
            </p>
          )}
          {d.us.circuit !== d.them.circuit && <p>These teams play in different circuits and have no common opponents, so each one is compared with its own circuit.</p>}
          <p className="hidden print:block">Based on: {filters}.</p>
        </>
      }
    >
      <Points
        actions={
          <>
            {/* On a wide screen this door is on the board. */}
            <div className="no-print w-full wide:hidden">
              <AnalysisButton us={d.us.team_id} them={d.them.team_id} className="w-full" />
            </div>
            <Action onClick={() => window.print()} icon={Printer}>
              Print or save as PDF
            </Action>
            <Action href={`/teams/compare?a=${encodeURIComponent(d.us.team_id)}&b=${encodeURIComponent(d.them.team_id)}`} icon={Table2}>
              All numbers
            </Action>
            <Action href={`/assistant?kind=compare&team=${encodeURIComponent(d.us.team_id)}&team_b=${encodeURIComponent(d.them.team_id)}`} icon={FileText}>
              AI matchup report
            </Action>
          </>
        }
      >
        {list.map((p, i) => {
          const outline = p.map ? outlines.get(p.map) : undefined;
          return (
            <Point
              key={p.key}
              id={`point-${p.key}`}
              n={i + 1}
              flag={<Flag {...FLAG[p.benefit]}>{p.label}</Flag>}
              title={p.title}
              isName={!!p.map}
              left={{ ...p.us, tone: "us", outline: p.benefit === "us" ? outline : null }}
              right={{ ...p.them, tone: "them", outline: p.benefit === "them" ? outline : null }}
              plan={p.plan}
              detail={p.map && <MapReasons d={d} map={p.map} />}
              follow={{ href: p.watch.href, label: `Watch: ${p.watch.label}`, watch: true }}
            >
              {p.say}
            </Point>
          );
        })}
        {!list.length && (
          <li className="bg-card px-4.5 py-5">
            <h3 className="point-title">No clear edge for either team</h3>
            <p className="mt-2 max-w-3xl text-sm text-pretty text-muted-foreground">In every situation and on every map, both teams are too close to average, or the sample is too small, to say who is better. The sites and players below may help more.</p>
          </li>
        )}
        {star && (
          <Point
            id="point-player"
            n={list.length + 1}
            flag={<Flag sign="user">Player to plan for</Flag>}
            title={star.name}
            isName
            left={ours ? { ...duel(ours), tone: "us" } : { tone: "us", rate: null, lines: [`Nobody of ${d.us.name} has`, "enough rounds yet"] }}
            right={{ ...duel(star), tone: "them" }}
            plan={`Early duels with ${star.name} may shape many rounds. Decide who takes them and who trades.`}
            follow={{ href: `/players/${encodeURIComponent(star.player_id)}`, label: `Open: ${star.name}'s profile` }}
          >
            Opens most rounds for {d.them.name}: {num(star.first_kills)} first kills and {num(star.first_deaths)} first deaths in {num(star.rounds)} rounds, the most first kills of the five.
          </Point>
        )}
      </Points>
    </Section>
  );
}

const REASONS: { name: string; rate: (t: S["PrepMapTeam"]) => number | null; n: (t: S["PrepMapTeam"]) => number }[] = [
  { name: "Attack", rate: (t) => t.atk_round_win_rate, n: (t) => t.atk_rounds },
  { name: "Defense", rate: (t) => t.def_round_win_rate, n: (t) => t.def_rounds },
  { name: "First kills", rate: (t) => t.first_kill_rate, n: (t) => t.first_kill_rounds },
];

/** Where the difference on a map comes from: the two sides of the map, and the first kill of the round. */
function MapReasons({ d, map }: { d: Prep; map: string }) {
  const m = d.maps.find((x) => x.map === map);
  if (!m?.us || !m.them) return null;
  const teams = [
    { key: "us", name: d.us.name, stats: m.us, color: "bg-us" },
    { key: "them", name: d.them.name, stats: m.them, color: "bg-them" },
  ];
  return (
    <table className="w-full max-w-88 table-fixed text-xs text-muted-foreground">
      <caption className="sr-only">Where the difference on {mapName(map)} comes from</caption>
      <thead>
        <tr className="[&>th]:pb-1.5 [&>th]:text-left [&>th]:font-medium">
          <td className="w-17 print:w-14" />
          {teams.map((t) => (
            <th key={t.key} scope="col" className="pr-2 print:pr-1">
              <span className="flex min-w-0 items-center gap-1.5 text-foreground">
                <i className={cn("size-2.5 shrink-0 print:hidden", t.color)} aria-hidden />
                <span className="truncate">{t.name}</span>
              </span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {REASONS.map((r) => (
          <tr key={r.name} className="border-t border-border">
            <th scope="row" className="py-1.5 pr-2 text-left font-medium whitespace-nowrap">
              {r.name}
            </th>
            {teams.map((t) => (
              <td key={t.key} className="py-1.5 pr-2">
                <span className="flex flex-wrap items-baseline gap-x-1.5">
                  <Rate value={r.rate(t.stats)} className="type-figure text-[1.1875rem] text-foreground" />
                  of {num(r.n(t.stats))}
                </span>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Action({ icon: Icon, children, href, onClick }: { icon: typeof Printer; children: ReactNode; href?: string; onClick?: () => void }) {
  const look = "group inline-flex min-h-7 items-center gap-1.5 text-sm font-semibold whitespace-nowrap";
  const inner = (
    <>
      <Icon className="size-4 shrink-0" aria-hidden />
      <span className="underline-offset-3 group-hover:underline">{children}</span>
    </>
  );
  return href ? (
    <ScopedLink href={href} className={look}>
      {inner}
    </ScopedLink>
  ) : (
    <button type="button" onClick={onClick} className={look}>
      {inner}
    </button>
  );
}

/* ───────────── ten situations ───────────── */

function sideOf(d: Prep, team: Team, s: S["MatchupSide"], tone: "us" | "them"): DuelSide {
  const recent = s.recent.n > 0 && s.recent.n < s.n ? { name: `Last ${d.recent_maps} maps`, rate: s.recent.rate, n: s.recent.n } : null;
  return {
    tone,
    label: s.label,
    rate: s.rate,
    low: s.low,
    high: s.high,
    average: s.league,
    recent,
    lit: isClear(s),
    count: s.n ? <Count hits={s.successes} n={s.n} href={roundsHref(team.team_id, s.metric)} title={`Open these rounds of ${team.name}`} /> : "no rounds",
    tip: `${team.name}, ${s.label.toLowerCase()}: ${pct(s.rate, 1)} (${num(s.successes)} of ${num(s.n)}). 90% interval ${points(s.low)} to ${pct(s.high, 1)}. ${title(averageName(team.baseline_circuit))} ${pct(s.league, 1)}.${recent ? ` ${recent.name}: ${pct(recent.rate, 1)} (${num(s.recent.successes)} of ${num(s.recent.n)}).` : ""}`,
  };
}

function verdictOf(m: S["Matchup"], d: Prep): { text: string; benefit?: Benefit } {
  if (m.lean === "even" || m.lean === "unknown") return { text: m.lean === "even" ? "No clear edge" : "Too few rounds" };
  if (m.lean === "clash") return { text: m.us.verdict === "above" ? "Both above" : "Both below", benefit: "both" };
  return { text: `Helps ${d[m.lean].name}`, benefit: m.lean };
}

export function Situations({ d, reliability }: { d: Prep; reliability: S["ReliabilityOut"] | undefined }) {
  const order = { us: 0, them: 0, clash: 1, even: 2, unknown: 3 };
  const rows = [...d.matchups].sort((a, b) => order[a.lean] - order[b.lean] || b.signals - a.signals);
  const b = reliability?.teams.backtest;
  return (
    <Section
      id="situations"
      title="Ten situations"
      info={STRENGTH_METHOD}
      aside={
        <p>
          {d.us.name} first, then {d.them.name}&apos;s answer. Full color means that the 90% interval stays clear of the average.
        </p>
      }
    >
      <BarLegend average={title(averagesOf(d))} recent={`Last ${d.recent_maps} maps`} className="mb-3" />
      <Duels>
        {rows.map((m) => {
          const { text, benefit } = verdictOf(m, d);
          const verdict = benefit ? <Flag {...FLAG[benefit]}>{text}</Flag> : <span className="text-faint">{text}</span>;
          return <Duel key={m.key} title={m.title} left={sideOf(d, d.us, m.us, "us")} right={sideOf(d, d.them, m.them, "them")} verdict={verdict} verdictLength={text.length} lit={!!benefit} />;
        })}
      </Duels>
      {b?.flagged.rate && b.not_flagged.rate ? (
        <Note>
          How far to trust a full color: across {b.subjects} teams, {pct(b.flagged.rate)} of {num(b.flagged.n)} flags from the first half of a team&apos;s matches pointed the same way in the second half. Without a flag it was {pct(b.not_flagged.rate)}, and a coin toss would give 50%. The flagged gaps to
          the average were {points(b.flagged.gap_before)} points at first and {points(b.flagged.gap_after)} later.
        </Note>
      ) : null}
    </Section>
  );
}

/* ───────────── line-ups ───────────── */

const COLUMNS: { key: string; name: string; about?: string; tag?: S["PrepPlayer"]["tags"][number]; cell: (p: S["PrepPlayer"]) => string }[] = [
  { key: "adr", name: "ADR", about: "Average damage per round", tag: "damage", cell: (p) => num(p.adr, 1) },
  { key: "kd", name: "K/D", about: "Kills divided by deaths", cell: (p) => num(p.kd, 2) },
  { key: "kast", name: "KAST", about: "Share of rounds with a kill, an assist, a survival or a traded death", cell: (p) => pct(p.kast) },
  { key: "fkpr", name: "FK", about: "First kills per round", tag: "opener", cell: (p) => num(p.fkpr, 2) },
  { key: "fdpr", name: "FD", about: "First deaths per round", cell: (p) => num(p.fdpr, 2) },
  { key: "operator", name: "Operator", about: "Rounds with an Operator", tag: "operator", cell: (p) => num(p.operator_rounds) },
  { key: "rounds", name: "Rounds", cell: (p) => num(p.rounds) },
];
/** On a phone these two stand under the name. */
const PHONE_LINE = new Set(["operator", "rounds"]);
const TAG: Partial<Record<S["PrepPlayer"]["tags"][number], string>> = { opener: "the most first kills", damage: "the most damage", operator: "the most Operator rounds" };

function Lineup({ team, tone }: { team: Team; tone: "us" | "them" }) {
  const agents = useAgents();
  const most = tone === "us" ? "bg-us" : "bg-them";
  return (
    <div className="min-w-0">
      <div className={cn("flex h-13 items-center gap-3 px-4 text-sm font-medium text-ink", most)}>
        <span className="type-wide truncate text-2xl tracking-[-0.02em]">{team.name}</span>
        <span className="phone:hidden">The five from their latest map</span>
      </div>
      <table className="w-full text-sm">
        <caption className="sr-only">{team.name}: the five from their latest map</caption>
        <thead>
          <tr className="text-xs text-muted-foreground [&>th]:pt-2.5 [&>th]:pb-2 [&>th]:font-medium">
            <th scope="col" className="text-left">
              Player
            </th>
            {COLUMNS.map((c) => (
              <th key={c.key} scope="col" className={cn("px-2 text-right last:pr-0 phone:px-1.5", PHONE_LINE.has(c.key) && "phone:hidden")}>
                {c.about ? (
                  <span tabIndex={0} {...tip(c.about)}>
                    {c.name}
                  </span>
                ) : (
                  c.name
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {team.lineup.map((p) => (
            <tr key={p.player_id} className="border-t border-border last:border-b">
              <th scope="row" className="h-15.5 py-1 text-left font-normal">
                <PlayerLink id={p.player_id} name={p.name} className="type-wide block text-[1.1875rem] leading-[1.1] phone:wrap-anywhere" />
                <span className="mt-0.5 block text-xs text-muted-foreground">{p.agents.map(agents.name).join(", ") || DASH}</span>
                <span className="block text-xs text-muted-foreground wide:hidden">
                  {plural(p.rounds, "round")}, <span className={cn(p.tags.includes("operator") && ["px-1 py-px font-semibold text-ink", most])}>{num(p.operator_rounds)} with an Operator</span>
                </span>
              </th>
              {COLUMNS.map((c) => {
                const top = !!c.tag && p.tags.includes(c.tag);
                const value = c.key === "adr" ? <span className="type-figure text-[1.875rem] phone:text-[1.625rem]">{c.cell(p)}</span> : c.cell(p);
                return (
                  <td key={c.key} className={cn("tabular px-2 text-right whitespace-nowrap last:pr-0 phone:px-1.5", PHONE_LINE.has(c.key) && "phone:hidden")}>
                    {top && c.tag ? (
                      <span className={cn("-mx-1.5 inline-block px-1.5 py-[3px] font-semibold text-ink", most)}>
                        {value}
                        <span className="sr-only">, {TAG[c.tag]}</span>
                      </span>
                    ) : (
                      value
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Lineups({ d }: { d: Prep }) {
  const operator = (team: Team, tone: "us" | "them"): DuelSide => {
    const { team: own, league } = team.operator;
    return {
      tone,
      label: team.name,
      rate: own.op_round_share,
      average: league.op_round_share,
      count: <Count hits={own.with_op} n={own.team_rounds} href={`/operator?team=${encodeURIComponent(team.team_id)}`} title={`Open the Operator page for ${team.name}`} />,
      tip: `${team.name}: an Operator in ${pct(own.op_round_share, 1)} of the rounds (${num(own.with_op)} of ${num(own.team_rounds)}). ${title(averageName(team.baseline_circuit))} ${pct(league.op_round_share, 1)}.`,
    };
  };
  return (
    <Section
      id="lineups"
      title="Line-ups"
      info="ADR: average damage per round. KAST: share of rounds with a kill, an assist, a survival or a traded death. FK and FD: first kills and first deaths per round. All numbers are for this team and the current filters."
      aside={<p>A filled number is the most of the five, among players with at least 100 rounds. All numbers are for this team and the current filters.</p>}
    >
      <div className="grid grid-cols-[minmax(0,1fr)] gap-(--g) max-xl:gap-y-8 xl:grid-cols-2">
        <Lineup team={d.us} tone="us" />
        <Lineup team={d.them} tone="them" />
      </div>
      <Duels className="mt-6.5">
        <Duel title="Rounds with at least one Operator after the buy phase" left={operator(d.us, "us")} right={operator(d.them, "them")} />
      </Duels>
    </Section>
  );
}

/* ───────────── earlier meetings ───────────── */

export function Meetings({ d }: { d: Prep }) {
  const us = d.us.team_id;
  const side = (winner: string | null) => (winner === null ? null : winner === us ? "left" : "right");
  return (
    // On paper, an empty box would only cost space: the top of the page already says that they have not met.
    <Section id="meetings" title="Earlier meetings" className={cn(!d.head_to_head.length && "print:hidden")} aside={d.head_to_head.length ? <p>Every bar is one map, split by the rounds that each team won. The full color is the winner.</p> : undefined}>
      {d.head_to_head.length ? (
        <ul className="grid gap-x-(--g) gap-y-8 wide:grid-cols-2 xl:grid-cols-3">
          {d.head_to_head.map((m) => {
            const first = m.team1_id === us;
            const own = first ? m.team1_score : m.team2_score;
            const other = first ? m.team2_score : m.team1_score;
            return (
              <li key={m.id} className="min-w-0 break-inside-avoid">
                <div className="mb-2.5 flex items-baseline justify-between gap-4 text-xs text-muted-foreground">
                  <span className="truncate" title={m.event}>
                    {m.event}
                  </span>
                  <span className="shrink-0">{date(m.scheduled_start)}</span>
                </div>
                <ScopedLink href={`/matches/${m.id}`} aria-label={`Open the match: ${d.us.name} ${own}–${other} ${d.them.name}`} className="block hover:brightness-110">
                  <SeriesScore left={d.us.name} right={d.them.name} scores={[own, other]} winner={side(m.winner_team_id)} />
                </ScopedLink>
                {m.maps.map((g) => (
                  <ScopedLink key={g.game_id} href={`/games/${g.game_id}`} className="mt-[3px] block hover:brightness-110">
                    <SplitScore
                      name={
                        <>
                          {mapName(g.map)}
                          {!g.valid && <span className="ml-1.5 bg-warn px-1 text-xs font-semibold text-ink">invalid</span>}
                        </>
                      }
                      left={first ? g.team1_score : g.team2_score}
                      right={first ? g.team2_score : g.team1_score}
                      winner={side(g.winner_team_id)}
                    />
                  </ScopedLink>
                ))}
                <p className="mt-2.5 text-xs text-muted-foreground">{meetingNote(d, m)}</p>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState title="No earlier meetings">These teams have not met in the matches of the current filters.</EmptyState>
      )}
    </Section>
  );
}
