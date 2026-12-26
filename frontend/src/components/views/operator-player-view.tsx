"use client";

import { useMemo, useState } from "react";
import { ChartFrame, MiniTable } from "@/components/charts/chart-frame";
import { ColumnChart } from "@/components/charts/charts";
import { MapSilhouette } from "@/components/charts/map-shape";
import { KillControls, KillMap, KILLS_PER_ROUND, OP_COLUMNS, OP_ROUND, SMALL, SURVIVAL, type KillSide, type OperatorKill } from "@/components/domain/operator";
import { PlayerChoices, type Person } from "@/components/domain/player-board";
import { BoardActions, fact, PhoneActions, type Action } from "@/components/domain/team-board";
import { Flag, SampleSize } from "@/components/kit/badges";
import { Board, TitleBoard } from "@/components/kit/board";
import { DataTable } from "@/components/kit/data-table";
import { Rate } from "@/components/kit/figure";
import { InfoTip } from "@/components/kit/info-tip";
import { Note } from "@/components/kit/panel";
import { Section, Sections } from "@/components/kit/sections";
import { StatGrid, StatTile } from "@/components/kit/stat-tile";
import { EmptyState, ErrorState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Tally } from "@/components/kit/tally";
import { Desk, PageBody } from "@/components/shell/desk";
import { useAddress } from "@/lib/address";
import type { S } from "@/lib/api";
import { listOf, mapName, num, pct, plural, prettyId } from "@/lib/format";
import { usePageTitle } from "@/lib/page-title";
import { SERIES } from "@/lib/palette";
import { useApi, useFilters, useOurs } from "@/lib/queries";
import { useScope } from "@/lib/scope";
import { ZONE_NOTE } from "@/lib/sites";
import { averageName } from "@/lib/teams";

type Profile = S["PlayerOperator"];
type Block = S["OpBlock"];
type Tone = "us" | "them";

/** One player with the Operator. */
export function PlayerOperatorView() {
  const id = useAddress("playerId");
  const { params } = useScope();
  const filters = useFilters().data;
  const q = useApi<Profile>(`/operator/players/${encodeURIComponent(id)}`, params);
  const d = q.data?.player.id === id ? q.data : undefined;
  const listed = filters?.players.find((p) => p.id === id);
  const teamId = d?.player.latest_team_id ?? listed?.team_id;
  const team = filters?.teams.find((t) => t.id === teamId);
  const tone: Tone = useOurs().has(teamId ?? "") ? "us" : "them";
  const name = d?.player.name ?? listed?.name;
  usePageTitle(name && `${name}, Operator`);
  const actions: Action[] = [
    { href: `/players/${encodeURIComponent(id)}`, label: "Player profile" },
    { href: "/operator", label: "All Operator players" },
  ];

  if (q.error && !d)
    return (
      <Sections>
        <TitleBoard title="Operator profile" />
        <Desk />
        <PageBody className="pt-10">
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        </PageBody>
      </Sections>
    );
  return (
    <Sections>
      <OperatorPlayerBoard player={{ id, name: name ?? "", teamId, teamName: team?.name }} circuit={team?.circuit ?? null} tone={tone} d={d} actions={actions} />
      <Desk />
      <PageBody>
        <PhoneActions actions={actions} />
        <QueryView query={q} loading={<LoadingBlock rows={14} className="mt-10" />} className={q.data ? undefined : "mt-10"}>
          {(p) =>
            p.summary.op_rounds ? (
              <div>
                <Numbers s={p.summary} />
                <Sides d={p} />
                <Timing timing={p.kill_timing} tone={tone} />
                <Maps d={p} />
                <Positions d={p} />
                <Section id="notes" label="Notes" title="How these numbers are counted">
                  <ul className="halves gap-y-3 text-muted-foreground">
                    {p.notes.map((n) => (
                      <li key={n} className="max-w-172 border-t border-border pt-3 text-sm">
                        {n}
                      </li>
                    ))}
                  </ul>
                </Section>
              </div>
            ) : (
              <EmptyState title="No Operator rounds in the current filters" className="mt-10">
                This player never held an Operator when the buy phase ended.
                {p.summary.op_kills > 0 && ` ${plural(p.summary.op_kills, "Operator kill")} came from a rifle picked up during the round.`} Widen the filters in the strip above.
              </EmptyState>
            )
          }
        </QueryView>
      </PageBody>
    </Sections>
  );
}

/** One player against everybody of the same circuit who held an Operator. */
function OperatorPlayerBoard({ player, circuit, tone, d, actions }: { player: Person; circuit: string | null; tone: Tone; d: Profile | undefined; actions: Action[] }) {
  const { params, scope } = useScope();
  const s = d && d.summary.op_rounds > 0 ? d.summary : undefined;
  const group = scope.circuit === "all" && (circuit === "vct" || circuit === "gc") ? circuit : scope.circuit;
  const everyone = useApi<S["OperatorBoard"]>(s ? "/operator" : null, { ...params, circuit: group, min_op_rounds: 1 }).data?.players;
  const rounds = everyone?.reduce((n, p) => n + p.op_rounds, 0) ?? 0;
  const average = everyone && rounds ? everyone.reduce((n, p) => n + (p.op_kills_per_op_round ?? 0) * p.op_rounds, 0) / rounds : null;
  return (
    <Board
      size="versus"
      label={`${player.name || "Player"} with the Operator`}
      seam={s && "Kills per Operator round"}
      left={{
        tone,
        name: player.name,
        figure: s && num(s.op_kills_per_op_round, 2),
        slim: s && "Operator",
        top: <PlayerChoices player={player} href={(id) => `/operator/${encodeURIComponent(id)}`} />,
        facts: s && (
          <>
            {fact("rounds", num(s.op_rounds), "Operator rounds")}
            {fact("share", pct(s.op_round_share), "of all rounds")}
          </>
        ),
      }}
      right={{
        tone: "average",
        name: averageName(group),
        figure: s && average !== null ? num(average, 2) : undefined,
        slim: "Average",
        facts: s && everyone && (
          <span>
            {plural(everyone.length, "player")}
            <span className="phone:hidden"> with an Operator round, same filters</span>
          </span>
        ),
        children: <BoardActions actions={actions} />,
      }}
    />
  );
}

/* ───────────── numbers ───────────── */

function Numbers({ s }: { s: Block }) {
  const ofOpRounds = (rate: number | null) => `${num(Math.round((rate ?? 0) * s.op_rounds))} of ${plural(s.op_rounds, "Operator round")}`;
  return (
    <Section
      id="numbers"
      label="Numbers"
      title="With the Operator"
      aside={
        <>
          <p>{OP_ROUND}</p>
          {s.op_rounds < SMALL && (
            <Flag tone="warn" sign="caution" className="text-foreground">
              Only {plural(s.op_rounds, "Operator round")}: a few good or bad rounds can still move these numbers a lot.
            </Flag>
          )}
        </>
      }
    >
      <StatGrid big>
        <StatTile label="Operator rounds" value={num(s.op_rounds)} sub={`${pct(s.op_round_share)} of ${plural(s.rounds, "round")}`} />
        <StatTile label="Operator kills" value={num(s.op_kills)} sub={`${num(s.op_kills_per_op_round, 2)} per Operator round`} info={`The total counts every kill with an Operator. The rate: ${KILLS_PER_ROUND}`} />
        <StatTile label="Operator first kills" value={num(s.op_first_kills)} sub={`${pct(s.op_kills ? s.op_first_kills / s.op_kills : null)} of the Operator kills`} info="Operator kills that were the first kill of the round." />
        <StatTile label="K/D in these rounds" value={num(s.op_round_kd, 2)} sub="with any weapon" />
        <StatTile label="Operator rounds won" value={<Rate value={s.op_round_win_rate} digits={0} />} sub={ofOpRounds(s.op_round_win_rate)} />
        <StatTile label="Survived" value={<Rate value={s.op_round_survival} digits={0} />} sub={ofOpRounds(s.op_round_survival)} info={SURVIVAL} />
      </StatGrid>
    </Section>
  );
}

/* ───────────── attack and defense ───────────── */

const SIDE_ROWS: { key: string; label: string; value: (r: Block) => number | null; text: (r: Block) => string; info?: string }[] = [
  { key: "share", label: "Rounds with it", value: (r) => r.op_round_share, text: (r) => `${pct(r.op_round_share)} of ${num(r.rounds)}` },
  { key: "kpr", label: "Kills per Operator round", value: (r) => r.op_kills_per_op_round, text: (r) => num(r.op_kills_per_op_round, 2), info: KILLS_PER_ROUND },
  { key: "kills", label: "Operator kills", value: (r) => r.op_kills, text: (r) => num(r.op_kills) },
  { key: "fk", label: "First kills", value: (r) => r.op_first_kills, text: (r) => num(r.op_first_kills) },
  { key: "kd", label: "K/D, any weapon", value: (r) => r.op_round_kd, text: (r) => num(r.op_round_kd, 2) },
  { key: "won", label: "Rounds won", value: (r) => r.op_round_win_rate, text: (r) => pct(r.op_round_win_rate) },
  { key: "survived", label: "Survived", value: (r) => r.op_round_survival, text: (r) => pct(r.op_round_survival), info: SURVIVAL },
];

function Sides({ d }: { d: Profile }) {
  const attack = d.sides.find((x) => x.key === "attacker");
  const defense = d.sides.find((x) => x.key === "defender");
  const others = d.other_snipers.map((w) => `${prettyId(w.weapon)} ${plural(w.kills, "kill")}`);
  const few = [attack && attack.op_rounds < SMALL && `${plural(attack.op_rounds, "Operator round")} on attack`, defense && defense.op_rounds < SMALL && `${plural(defense.op_rounds, "Operator round")} on defense`].filter((x) => typeof x === "string");
  return (
    <Section
      id="sides"
      label="Attack and defense"
      title="On attack or on defense"
      aside={
        <>
          <p>What the Operator brings on each side. The longer bar of a row is the higher number.</p>
          {few.length > 0 && (
            <Flag tone="warn" sign="caution" className="text-foreground">
              Only {listOf(few)}: too few to trust the difference.
            </Flag>
          )}
        </>
      }
    >
      <Tally
        left={`Attack: ${plural(attack?.op_rounds ?? 0, "Operator round")}`}
        right={`Defense: ${plural(defense?.op_rounds ?? 0, "Operator round")}`}
        tones={["attack", "defense"]}
        rows={SIDE_ROWS.map((r) => {
          const a = attack ? (r.value(attack) ?? 0) : 0;
          const b = defense ? (r.value(defense) ?? 0) : 0;
          // Every row has its own unit, so its bars are measured by the higher one of the two.
          const most = Math.max(a, b) || 1;
          return {
            key: r.key,
            label: (
              <span className="inline-flex items-center gap-0.5">
                {r.label}
                {r.info && <InfoTip>{r.info}</InfoTip>}
              </span>
            ),
            left: a / most,
            right: b / most,
            leftText: attack ? r.text(attack) : "none",
            rightText: defense ? r.text(defense) : "none",
          };
        })}
      />
      <Note>Other sniper rifles: {others.length ? others.join(", ") : "no kills with an Outlaw or a Marshal"}.</Note>
    </Section>
  );
}

/* ───────────── timing ───────────── */

const WINDOW_S = 10;

/** Every 10-second window from the end of the buy phase to the last kill, also the empty ones. The API starts at the first kill. */
function timingRows(timing: S["TimingBucket"][]): { window: string; start: string; kills: number }[] {
  if (!timing.length) return [];
  const kills = new Map(timing.map((t) => [t.bucket_start_s, t.kills]));
  const windows = Math.max(...kills.keys()) / WINDOW_S + 1;
  return Array.from({ length: windows }, (_, i) => {
    const start = i * WINDOW_S;
    return { window: `${start}–${start + WINDOW_S} s`, start: `${start}s`, kills: kills.get(start) ?? 0 };
  });
}

function Timing({ timing, tone }: { timing: S["TimingBucket"][]; tone: Tone }) {
  const rows = timingRows(timing);
  const total = rows.reduce((n, r) => n + r.kills, 0);
  return (
    <Section
      id="timing"
      label="Timing"
      title="When Operator kills happen"
      info="This shows when kills happen, not why. Fewer rounds last until the late windows, so a drop there is normal."
      aside={<p>{plural(total, "kill")} by 10-second window after the buy phase.</p>}
    >
      {rows.length ? (
        <ChartFrame
          legend={total < SMALL && <SampleSize n={total} min={SMALL} unit="kills" />}
          chart={
            <ColumnChart
              data={rows}
              x="start"
              series={[{ key: "kills", label: "Operator kills", color: SERIES[tone === "us" ? 0 : 1] }]}
              height={260}
              allTicks
              // Half kills do not exist: the axis of a small sample would show 0.5 and 1.5.
              fmt={(v) => (Number.isInteger(v) ? num(v) : "")}
              tipLabel={(r) => `${r.window} after the buy phase`}
            />
          }
          table={<MiniTable head={["After the buy phase", "Operator kills"]} rows={rows.map((r) => [r.window, num(r.kills)])} />}
        />
      ) : (
        <EmptyState title="No Operator kills in the current filters" />
      )}
    </Section>
  );
}

/* ───────────── maps and positions ───────────── */

function Maps({ d }: { d: Profile }) {
  return (
    <Section id="maps" label="Maps" title="Map by map" aside={<p>Rounds with an Operator on each map and what came of them. Gray numbers come from fewer than {SMALL} Operator rounds.</p>}>
      <DataTable
        caption="Operator rounds by map"
        rows={d.maps}
        rowKey={(r) => r.key ?? "none"}
        defaultSort="op_rounds"
        columns={[
          {
            key: "map",
            header: "Map",
            className: "h-14",
            sort: (r) => r.key,
            cell: (r) => (
              <span className="flex items-center gap-3">
                {r.key && <MapSilhouette map={r.key} className="h-9 w-11 phone:hidden" />}
                <span className="type-wide text-base">{mapName(r.key)}</span>
              </span>
            ),
          },
          ...OP_COLUMNS,
        ]}
      />
    </Section>
  );
}

/** The API sends at most this many kills of one player. */
const PLAYER_KILL_LIMIT = 2000;

function Positions({ d }: { d: Profile }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [killSide, setKillSide] = useState<KillSide>("all");
  const byMap = useMemo(() => {
    const groups = new Map<string, OperatorKill[]>();
    for (const k of d.kills) {
      if (!k.map) continue;
      const group = groups.get(k.map);
      if (group) group.push(k);
      else groups.set(k.map, [k]);
    }
    return new Map([...groups].sort((a, b) => b[1].length - a[1].length));
  }, [d.kills]);
  const maps = [...byMap].map(([map, kills]) => ({ map, kills: kills.length }));
  // Other filters can take the chosen map out of the list.
  const map = chosen && byMap.has(chosen) ? chosen : maps[0]?.map;
  return (
    <Section
      id="kills"
      label="Positions"
      title="Operator positions"
      info={ZONE_NOTE}
      aside={
        map && (
          <>
            <p>
              {mapName(map)}: the dot is {d.player.name}, the line ends at the victim.
            </p>
            <KillControls maps={maps} map={map} onMap={setChosen} killSide={killSide} onSide={setKillSide} />
          </>
        )
      }
    >
      {map ? (
        <KillMap key={map} map={map} kills={byMap.get(map) ?? []} killSide={killSide} note={d.kills.length === PLAYER_KILL_LIMIT ? `From the latest ${num(PLAYER_KILL_LIMIT)} kills.` : undefined} />
      ) : (
        <EmptyState title="No Operator kills with a position in the current filters" />
      )}
    </Section>
  );
}
