"use client";

import { ArrowDownRight, ArrowRight, ArrowUpRight, Equal, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import { MapLink, PlayerLink, ScopedLink, TeamLink } from "@/components/domain/links";
import { MatchRow } from "@/components/domain/match-row";
import { CircuitBadge, EvidenceBadge, Pill } from "@/components/kit/badges";
import { DataTable } from "@/components/kit/data-table";
import { GapBar, IntervalBar, IntervalLegend, type IntervalTone } from "@/components/kit/interval";
import { Panel } from "@/components/kit/panel";
import { EmptyState } from "@/components/kit/states";
import { useAgents } from "@/lib/agents";
import type { S } from "@/lib/api";
import { date, mapName, num, pct, plural, points } from "@/lib/format";
import { STRENGTH_METHOD } from "@/lib/metrics";
import { SERIES } from "@/lib/palette";
import { currentMaps, opener, prepPoints, roundsHref, type Benefit } from "@/lib/prep";
import { averageName } from "@/lib/teams";
import { cn } from "@/lib/utils";

type Prep = S["PrepOut"];
type Team = S["PrepTeam"];

/** One color per team on the whole page: ours, theirs. */
const COLOR = { us: SERIES[0], them: SERIES[1] } as const;
const linkText = "font-medium text-primary underline-offset-2 hover:underline";

function averagesOf(d: Prep): string {
  const [a, b] = [averageName(d.us.baseline_circuit), averageName(d.them.baseline_circuit)];
  return a === b ? a : "average of each team's own circuit";
}

/* ───────────── who meets whom ───────────── */

/** `narrowed`: an event, a map or dates are chosen, so the latest match shown may not be the team's latest. */
export function VersusHeader({ d, filters, narrowed }: { d: Prep; filters: string; narrowed: boolean }) {
  const latest = narrowed ? "Latest match with these filters" : "Latest match in the data";
  const won = d.head_to_head.filter((m) => m.winner_team_id === d.us.team_id).length;
  const lost = d.head_to_head.filter((m) => m.winner_team_id === d.them.team_id).length;
  return (
    <section className="avoid-break fade-in rounded-xl bg-card px-5 py-4 ring-1 ring-border" aria-label={`${d.us.name} against ${d.them.name}`}>
      <div className="grid items-center gap-4 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <TeamHead team={d.us} color={COLOR.us} latest={latest} />
        <div className="order-last border-t border-border pt-3 text-center sm:order-none sm:border-0 sm:px-4 sm:pt-0">
          <div className="tabular text-2xl font-semibold tracking-tight">{d.head_to_head.length ? `${won}–${lost}` : "–"}</div>
          <div className="text-[11px] text-muted-foreground">{d.head_to_head.length ? `series against each other, ${d.us.name} first` : "no series against each other"}</div>
        </div>
        <TeamHead team={d.them} color={COLOR.them} latest={latest} right />
      </div>
      <p className="mt-3 border-t border-border pt-2.5 text-[11px] text-muted-foreground">
        Based on: {filters}.
        {d.us.circuit !== d.them.circuit && " These teams play in different circuits and have no common opponents, so each one is compared with its own circuit."}
      </p>
    </section>
  );
}

function TeamHead({ team, color, latest, right }: { team: Team; color: string; latest: string; right?: boolean }) {
  return (
    <div className={cn("min-w-0 border-l-2 pl-3", right && "sm:border-r-2 sm:border-l-0 sm:pr-3 sm:pl-0 sm:text-right")} style={{ borderColor: color }}>
      <div className={cn("flex items-center gap-2", right && "sm:flex-row-reverse")}>
        <TeamLink id={team.team_id} name={team.name} className="truncate text-xl font-semibold tracking-tight" />
        <CircuitBadge circuit={team.circuit} />
      </div>
      <div className="tabular mt-1 text-[13px]">
        {team.maps_won}–{team.maps - team.maps_won} maps · {pct(team.rounds ? team.rounds_won / team.rounds : null, 1)} of {num(team.rounds)} rounds won
      </div>
      <div className="mt-0.5 text-[11px] text-muted-foreground">
        {latest}: {date(team.last_played)}
      </div>
    </div>
  );
}

/* ───────────── the short version ───────────── */

const BENEFIT: Record<Benefit, { icon: typeof Equal; className: string }> = {
  us: { icon: ArrowUpRight, className: "bg-good/10 text-good ring-good/30" },
  them: { icon: ArrowDownRight, className: "bg-bad/10 text-bad ring-bad/30" },
  both: { icon: Equal, className: "bg-warn/10 text-warn ring-warn/30" },
};

/** Columns that leave no card alone in the last row. */
function cardColumns(cards: number): string {
  if (cards === 1) return "";
  if (cards === 2) return "md:grid-cols-2";
  return cn("md:grid-cols-2", cards % 3 === 1 ? "xl:grid-cols-4" : "xl:grid-cols-3");
}

export function ShortVersion({ d }: { d: Prep }) {
  const points = prepPoints(d);
  const star = opener(d.them);
  const cards = Math.max(1, points.length) + (star ? 1 : 0);
  return (
    <section aria-labelledby="short-version">
      <div className="mb-2.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <h2 id="short-version" className="text-base font-semibold tracking-tight">
          The short version
        </h2>
        <p className="text-xs text-muted-foreground">What stands out, what it may mean, and which rounds to watch. Everything else is close to average.</p>
      </div>
      <ul className={cn("grid grid-cols-[minmax(0,1fr)] gap-3 print:grid-cols-2", cardColumns(cards))}>
        {points.map((p) => {
          const { icon: Icon, className } = BENEFIT[p.benefit];
          return (
            <PointCard key={p.key} label={p.label} icon={<Icon className="size-3.5" aria-hidden />} badge={className} title={p.title} facts={p.facts} plan={p.plan} href={p.watch.href} link={`Watch: ${p.watch.label}`} />
          );
        })}
        {!points.length && (
          <li className="avoid-break rounded-xl bg-card p-4 text-[13px] ring-1 ring-border">
            <h3 className="font-semibold">No clear edge for either team</h3>
            <p className="mt-1.5 text-muted-foreground">In every situation and on every map, both teams are too close to average, or the sample is too small, to say who is better. The sites and players below may help more.</p>
          </li>
        )}
        {star && (
          <PointCard
            label="Player to plan for"
            icon={<UserRound className="size-3.5" aria-hidden />}
            badge="bg-primary/10 text-primary ring-primary/30"
            title={`${star.name} opens most rounds for ${d.them.name}`}
            facts={[
              `${num(star.first_kills)} first kills and ${num(star.first_deaths)} first deaths in ${num(star.rounds)} rounds, the most first kills of the five.`,
              `Wins ${pct(star.opening_win_rate, 1)} of ${num(star.first_kills + star.first_deaths)} opening duels.`,
            ]}
            plan={`Early duels with ${star.name} may shape many rounds. Decide who takes them and who trades.`}
            href={`/players/${encodeURIComponent(star.player_id)}`}
            link={`Open: ${star.name}'s profile`}
          />
        )}
      </ul>
    </section>
  );
}

function PointCard({ label, icon, badge, title, facts, plan, href, link }: { label: string; icon: ReactNode; badge: string; title: string; facts: string[]; plan: string; href: string; link: string }) {
  return (
    <li className="avoid-break fade-in flex flex-col gap-2.5 rounded-xl bg-card p-4 ring-1 ring-border">
      <span className={cn("inline-flex w-fit items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ring-1", badge)}>
        {icon}
        {label}
      </span>
      <h3 className="text-sm font-semibold tracking-tight text-balance">{title}</h3>
      <div className="tabular flex flex-col gap-1 text-[13px] text-pretty text-muted-foreground">
        {facts.map((f) => (
          <p key={f}>{f}</p>
        ))}
      </div>
      <div className="mt-auto flex flex-col gap-1.5 border-t border-border pt-2.5">
        <EvidenceBadge kind="hypothesis" className="w-fit" />
        <p className="text-[13px] text-pretty">{plan}</p>
        <ScopedLink href={href} className={cn(linkText, "inline-flex items-center gap-1 text-xs")}>
          {link}
          <ArrowRight className="size-3 shrink-0" aria-hidden />
        </ScopedLink>
      </div>
    </li>
  );
}

/* ───────────── ten situations ───────────── */

/** Green helps us, red helps them: the opponent being above average is red. */
function toneFor(verdict: S["MatchupSide"]["verdict"], ours: boolean): IntervalTone {
  if (verdict !== "above" && verdict !== "below") return "neutral";
  return (verdict === "above") === ours ? "good" : "bad";
}

export function Situations({ d, reliability }: { d: Prep; reliability: S["ReliabilityOut"] | undefined }) {
  // Every bar is centered on its own average and has the same scale, so dots can be compared down the page.
  const distances = d.matchups.flatMap((m) => [m.us, m.them]).flatMap((s) => (s.league === null || s.low === null || s.high === null || s.n < 20 ? [] : [Math.abs(s.low - s.league), Math.abs(s.high - s.league)]));
  const reach = Math.min(0.3, Math.max(0.1, Math.ceil(Math.max(0, ...distances) * 20) / 20));
  const order = { us: 0, them: 0, clash: 1, even: 2, unknown: 3 };
  const rows = [...d.matchups].sort((a, b) => order[a.lean] - order[b.lean] || b.signals - a.signals);
  const b = reliability?.teams.backtest;
  return (
    <Panel
      title="Ten situations"
      description={`${d.us.name} first, then ${d.them.name}'s answer. The line in the middle of each bar is the ${averagesOf(d)}.`}
      info={STRENGTH_METHOD}
      footer={
        b?.flagged.rate && b.not_flagged.rate ? (
          <>
            How far to trust a color: across {b.subjects} teams, {pct(b.flagged.rate)} of {num(b.flagged.n)} flags from the first half of a team&apos;s matches pointed the same way in the second half. Without a flag it was {pct(b.not_flagged.rate)}, and a coin toss would give 50%. The flagged gaps to the average were {points(b.flagged.gap_before)} points at first and {points(b.flagged.gap_after)} later.
          </>
        ) : undefined
      }
    >
      <ul>
        {rows.map((m) => (
          <li key={m.key} className="avoid-break grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-2 border-t border-border/60 py-3 first:border-0 first:pt-0 lg:grid-cols-[12.5rem_minmax(0,1fr)_minmax(0,1fr)_8.5rem] print:grid-cols-2 print:gap-y-1 print:py-2">
            <h3 className="text-[13px] font-medium text-balance">{m.title}</h3>
            <div className="text-right lg:order-last print:order-none">
              <Lean m={m} d={d} />
            </div>
            <Side team={d.us} side={m.us} ours reach={reach} maps={d.recent_maps} />
            <Side team={d.them} side={m.them} reach={reach} maps={d.recent_maps} />
          </li>
        ))}
      </ul>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border pt-3 text-[11px] text-muted-foreground">
        <IntervalLegend league="average" />
        <span>
          <span className="font-medium text-good">Green</span> helps {d.us.name}, <span className="font-medium text-bad">red</span> helps {d.them.name}. Bars reach {num(reach * 100)} points to each side of the average.
        </span>
      </div>
    </Panel>
  );
}

function Lean({ m, d }: { m: S["Matchup"]; d: Prep }) {
  if (m.lean === "even" || m.lean === "unknown") return <span className="text-[11px] text-muted-foreground">{m.lean === "even" ? "No clear edge" : "Too few rounds"}</span>;
  const benefit: Benefit = m.lean === "clash" ? "both" : m.lean;
  const { icon: Icon, className } = BENEFIT[benefit];
  const text = benefit === "us" ? `Helps ${d.us.name}` : benefit === "them" ? `Helps ${d.them.name}` : m.us.verdict === "above" ? "Both above" : "Both below";
  return (
    <span className={cn("inline-flex max-w-full items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ring-1", className)}>
      <Icon className="size-3.5 shrink-0" aria-hidden />
      <span className="truncate">{text}</span>
    </span>
  );
}

function Side({ team, side, ours = false, reach, maps }: { team: Team; side: S["MatchupSide"]; ours?: boolean; reach: number; maps: number }) {
  const middle = side.league ?? side.rate ?? 0.5;
  return (
    <div className="col-span-2 min-w-0 lg:col-span-1 print:col-span-1">
      <div className="flex items-baseline justify-between gap-3 text-[11px] text-muted-foreground">
        <span className="truncate">
          <span className="mr-1.5 inline-block size-2 rounded-[2px]" style={{ background: ours ? COLOR.us : COLOR.them }} aria-hidden />
          {team.name}: {side.label.toLowerCase()}
        </span>
        <span className="tabular shrink-0">avg {pct(side.league, 1)}</span>
      </div>
      <div className="mt-1 flex items-center gap-3">
        <IntervalBar rate={side.rate} low={side.low} high={side.high} league={side.league} tone={toneFor(side.verdict, ours)} domain={[middle - reach, middle + reach]} className="flex-1" />
        <span className="tabular w-12 shrink-0 text-right text-[13px] font-semibold">{pct(side.rate, 1)}</span>
        <span className="tabular min-w-[76px] shrink-0 text-right text-[11px] whitespace-nowrap">
          {side.n ? (
            <ScopedLink href={roundsHref(team.team_id, side.metric)} className="text-muted-foreground underline decoration-dotted underline-offset-2 hover:text-primary" aria-label={`${team.name}, ${side.label.toLowerCase()}: open the ${side.n} rounds`}>
              {num(side.successes)} of {num(side.n)}
            </ScopedLink>
          ) : (
            <span className="text-muted-foreground">no rounds</span>
          )}
        </span>
      </div>
      {side.recent.n > 0 && side.recent.n < side.n && (
        <div className="tabular mt-0.5 text-[11px] text-muted-foreground">
          Last {maps} maps: {pct(side.recent.rate)} of {num(side.recent.n)}
        </div>
      )}
    </div>
  );
}

/* ───────────── maps ───────────── */

export function MapBoard({ d }: { d: Prep }) {
  const record = (t: S["PrepMapTeam"] | null) => (t ? `${t.maps_won}–${t.maps - t.maps_won}` : "–");
  const rounds = (t: S["PrepMapTeam"] | null) =>
    t ? (
      <>
        {pct(t.round_win_rate, 1)} <span className="text-[11px] text-muted-foreground">of {num(t.rounds_played)}</span>
      </>
    ) : (
      <span className="text-muted-foreground">not played</span>
    );
  return (
    <Panel
      className="avoid-break"
      title="Maps"
      description={`Round win rate per map, and the difference with its 90% interval. Maps that the circuit still played in the last ${d.rotation_days} days of the data come first.`}
      info={`A map counts as clearly stronger only with at least ${d.min_maps} maps by each team and when the whole interval lies on one side of zero.`}
      footer="The match feed has no map picks and bans, so this page does not predict the veto. It shows what each team has played and how it went."
    >
      <DataTable
        dense
        caption={`Maps of ${d.us.name} and ${d.them.name}`}
        rows={d.maps}
        rowKey={(r) => r.map}
        columns={[
          {
            key: "map",
            header: "Map",
            cell: (r) => (
              <span className={cn("flex flex-col", !r.in_rotation && "opacity-70")}>
                <MapLink map={r.map} />
                {!r.in_rotation && <span className="text-[11px] text-muted-foreground">last played {date(r.league_last_played)}</span>}
              </span>
            ),
          },
          { key: "us_maps", header: `${d.us.name} maps`, align: "right", cell: (r) => record(r.us) },
          { key: "us_rounds", header: "Rounds won", align: "right", cell: (r) => rounds(r.us) },
          { key: "them_maps", header: `${d.them.name} maps`, align: "right", cell: (r) => record(r.them) },
          { key: "them_rounds", header: "Rounds won", align: "right", cell: (r) => rounds(r.them) },
          {
            key: "gap",
            header: `${d.us.name} ← better → ${d.them.name}`,
            align: "center",
            className: "min-w-52 print:min-w-48",
            headerClassName: "whitespace-normal",
            // Turned around, so that the dot moves towards the better team's side of the page.
            cell: (r) =>
              r.gap ? <GapBar diff={-r.gap.diff} low={-r.gap.high} high={-r.gap.low} tone={r.edge === "us" ? "good" : r.edge === "them" ? "bad" : "neutral"} /> : <span className="text-[11px] text-muted-foreground">only one team played it</span>,
          },
          {
            key: "edge",
            header: "Verdict",
            className: "print:min-w-[120px] print:whitespace-normal",
            cell: (r) =>
              r.edge === "us" || r.edge === "them" ? (
                <span className={cn("text-xs font-semibold", r.edge === "us" ? "text-good" : "text-bad")}>
                  {r.edge === "us" ? d.us.name : d.them.name} clearly stronger, {num(Math.abs((r.gap?.diff ?? 0) * 100), 1)} points
                </span>
              ) : (
                <span className="text-xs text-muted-foreground">{r.edge === "even" ? "No clear difference" : `Fewer than ${d.min_maps} maps`}</span>
              ),
          },
          {
            key: "recent",
            header: `${d.them.name}, last ${d.recent_series} series`,
            align: "right",
            cell: (r) => (r.them ? `in ${r.them.recent_series}` : "–"),
            info: `In how many of the latest ${d.recent_series} series ${d.them.name} played this map.`,
          },
        ]}
      />
    </Panel>
  );
}

/* ───────────── sites ───────────── */

type SiteRow = { map: string; site: string; plants: S["Metric"]; retakes: S["Metric"] };

export function Sites({ d }: { d: Prep }) {
  const maps = currentMaps(d).map((m) => m.map);
  const rows = (attack: "their_plants" | "our_plants", retake: "our_retakes" | "their_retakes"): SiteRow[] =>
    maps.flatMap((map) => d.sites.filter((s) => s.map === map && d.sites.some((x) => x.map === map && x[attack].n > 0)).map((s) => ({ map, site: s.site, plants: s[attack], retakes: s[retake] })));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-2 print:block print:space-y-4">
      <SitePanel attacker={d.them} defender={d.us} color={COLOR.them} rows={rows("their_plants", "our_retakes")} />
      <SitePanel attacker={d.us} defender={d.them} color={COLOR.us} rows={rows("our_plants", "their_retakes")} />
    </div>
  );
}

function SitePanel({ attacker, defender, color, rows }: { attacker: Team; defender: Team; color: string; rows: SiteRow[] }) {
  const total = (map: string) => rows.filter((r) => r.map === map).reduce((n, r) => n + r.plants.n, 0);
  const won = (m: S["Metric"]) => (m.n ? `${num(m.successes)} of ${num(m.n)}` : "–");
  return (
    <Panel
      className="avoid-break"
      title={`When ${attacker.name} attack: where the spike goes`}
      description={`Plants per site on ${new Set(rows.map((r) => r.map)).size === 1 ? mapName(rows[0].map) : "the maps in rotation"}, and how ${defender.name} do when they have to retake that site against other teams too.`}
      footer="Few rounds per site: use this to choose what to watch, not as proof. Plants without a logged site are left out."
    >
      {rows.length ? (
        <div className="relative scrollbar-thin overflow-x-auto rounded-lg ring-1 ring-border">
          <table className="w-full text-[13px]">
            <thead className="bg-panel text-[11px] tracking-wide text-muted-foreground uppercase">
              <tr>
                <th scope="col" className="px-3 py-2 text-left font-semibold">
                  Site
                </th>
                <th scope="col" className="px-2 py-2 text-left font-semibold">
                  {attacker.name} plants
                </th>
                <th scope="col" className="px-2 py-2 text-right font-semibold">
                  Won after it
                </th>
                <th scope="col" className="px-3 py-2 text-right font-semibold">
                  {defender.name} retakes won
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const share = total(r.map) ? r.plants.n / total(r.map) : 0;
                return (
                  <tr key={`${r.map}-${r.site}`} className={cn("tabular", rows[i - 1]?.map !== r.map && "border-t border-border/60")}>
                    <th scope="row" className="px-3 py-1.5 text-left font-medium whitespace-nowrap">
                      {mapName(r.map)} {r.site}
                    </th>
                    <td className="w-1/3 min-w-32 px-2 py-1.5">
                      <span className="flex items-center gap-2">
                        <span className="relative h-2 flex-1 rounded-r-[3px] bg-muted/50" aria-hidden>
                          <span className="absolute inset-y-0 left-0 rounded-r-[3px]" style={{ width: `${share * 100}%`, background: color }} />
                        </span>
                        <span className="w-16 text-right">
                          {num(r.plants.n)} <span className="text-[11px] text-muted-foreground">({pct(share)})</span>
                        </span>
                      </span>
                    </td>
                    <td className="px-2 py-1.5 text-right whitespace-nowrap">{won(r.plants)}</td>
                    <td className="px-3 py-1.5 text-right whitespace-nowrap">{won(r.retakes)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState title="No plants with a site">For the current filters the feed logged no site for {attacker.name} plants.</EmptyState>
      )}
    </Panel>
  );
}

/* ───────────── players ───────────── */

const TAG: Record<S["PrepPlayer"]["tags"][number], string> = { opener: "First kills", first_to_die: "First deaths", damage: "Damage", operator: "Operator" };

export function Lineup({ team, color }: { team: Team; color: string }) {
  const agents = useAgents();
  return (
    <Panel
      className="avoid-break"
      title={
        <>
          <span className="inline-block size-2 rounded-[2px]" style={{ background: color }} aria-hidden />
          {team.name}: the five from their latest map
        </>
      }
      description="Labels name the player with the most of each, among those with at least 100 rounds."
      info="ADR: average damage per round. KAST: share of rounds with a kill, an assist, a survival or a traded death. FK and FD: first kills and first deaths per round. All numbers are for this team and the current filters."
    >
      <DataTable
        dense
        caption={`${team.name} players`}
        rows={team.lineup}
        rowKey={(p) => p.player_id}
        columns={[
          {
            key: "player",
            header: "Player",
            cell: (p) => (
              <span className="flex flex-col gap-1">
                <PlayerLink id={p.player_id} name={p.name} />
                {p.tags.length > 0 && (
                  <span className="flex flex-wrap gap-1">
                    {p.tags.map((t) => (
                      <Pill key={t}>{TAG[t]}</Pill>
                    ))}
                  </span>
                )}
              </span>
            ),
          },
          { key: "agents", header: "Main agents", cell: (p) => <span className="text-xs text-muted-foreground">{p.agents.map(agents.name).join(", ") || "–"}</span>, className: "whitespace-normal min-w-32" },
          { key: "rounds", header: "Rounds", align: "right", cell: (p) => num(p.rounds) },
          { key: "adr", header: "ADR", align: "right", cell: (p) => num(p.adr, 1) },
          { key: "kd", header: "K/D", align: "right", cell: (p) => num(p.kd, 2) },
          { key: "kast", header: "KAST", align: "right", cell: (p) => pct(p.kast) },
          { key: "fkpr", header: "FK", align: "right", cell: (p) => num(p.fkpr, 2) },
          { key: "fdpr", header: "FD", align: "right", cell: (p) => num(p.fdpr, 2) },
        ]}
      />
    </Panel>
  );
}

export function Lineups({ d }: { d: Prep }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-2 print:block print:space-y-4">
      <Lineup team={d.them} color={COLOR.them} />
      <Lineup team={d.us} color={COLOR.us} />
    </div>
  );
}

/* ───────────── compositions and Operator ───────────── */

export function Setups({ d }: { d: Prep }) {
  const agents = useAgents();
  const order = new Map(d.maps.map((m, i) => [m.map, m.in_rotation ? i : 100 + i]));
  const comps = [...d.them.comps].sort((a, b) => (order.get(a.map) ?? 999) - (order.get(b.map) ?? 999));
  const played = new Map(d.maps.map((m) => [m.map, m.them?.maps ?? 0]));
  const operator = [
    { team: d.us, color: COLOR.us },
    { team: d.them, color: COLOR.them },
  ];
  const top = Math.max(0.01, ...operator.flatMap(({ team }) => [team.operator.team.op_round_share ?? 0, team.operator.league.op_round_share ?? 0]));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-5 print:block print:space-y-4">
      <Panel className="avoid-break xl:col-span-3" title={`${d.them.name}: most played composition per map`} description="How often the same five agents were picked, and how many of those maps were won.">
        <ul className="grid gap-x-6 sm:grid-cols-2">
          {comps.map((c) => (
            <li key={c.map} className="avoid-break border-t border-border/60 py-2 text-[13px] first:border-0 sm:[&:nth-child(2)]:border-0">
              <div className="flex items-baseline justify-between gap-3">
                <MapLink map={c.map} />
                <span className="tabular text-[11px] text-muted-foreground">
                  {c.played} of {plural(played.get(c.map) ?? c.played, "map")}, won {c.won}
                </span>
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">{c.composition.map(agents.name).join(", ")}</div>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel className="avoid-break xl:col-span-2" title="Operator" description="Share of rounds in which at least one player had an Operator after the buy phase.">
        <ul className="flex flex-col gap-3.5">
          {operator.map(({ team, color }) => {
            const { team: own, league } = team.operator;
            return (
              <li key={team.team_id}>
                <div className="flex items-baseline justify-between gap-3 text-[13px]">
                  <ScopedLink href={`/operator?team=${encodeURIComponent(team.team_id)}`} className="font-medium underline-offset-2 hover:text-primary hover:underline">
                    {team.name}
                  </ScopedLink>
                  <span className="tabular">
                    <span className="font-semibold">{pct(own.op_round_share, 1)}</span> <span className="text-[11px] text-muted-foreground">({num(own.with_op)} of {num(own.team_rounds)} rounds)</span>
                  </span>
                </div>
                <div className="relative mt-1.5 h-2 rounded-r-[3px] bg-muted/50" aria-hidden>
                  <div className="absolute inset-y-0 left-0 rounded-r-[3px]" style={{ width: `${((own.op_round_share ?? 0) / top) * 100}%`, background: color }} />
                  {league.op_round_share !== null && <div className="absolute -inset-y-1 w-0.5 -translate-x-1/2 rounded-full bg-foreground/75" style={{ left: `${(league.op_round_share / top) * 100}%` }} />}
                </div>
                <div className="tabular mt-1.5 text-[11px] text-muted-foreground">
                  Line: {averageName(team.baseline_circuit)} {pct(league.op_round_share, 1)}
                </div>
              </li>
            );
          })}
        </ul>
      </Panel>
    </div>
  );
}

/* ───────────── earlier meetings ───────────── */

export function Meetings({ d }: { d: Prep }) {
  return (
    // On paper, an empty box would only cost space: the top of the page already says that they have not met.
    <Panel className={cn("avoid-break", !d.head_to_head.length && "print:hidden")} title="Earlier meetings" description={d.head_to_head.length ? `Win (W) and loss (L) from ${d.us.name}'s side.` : undefined} bodyClassName="p-2">
      {d.head_to_head.length ? d.head_to_head.map((m) => <MatchRow key={m.id} m={m} focusTeam={d.us.team_id} />) : <EmptyState title="No earlier meetings">These teams have not met in the matches of the current filters.</EmptyState>}
    </Panel>
  );
}
