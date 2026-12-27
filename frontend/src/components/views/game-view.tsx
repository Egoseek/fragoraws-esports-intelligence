"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LegendItem } from "@/components/charts/chart-frame";
import { MapPlot, type PlotPoint } from "@/components/charts/map-plot";
import { boxLines, BoxScores } from "@/components/domain/box-score";
import { MapLink } from "@/components/domain/links";
import { MatchBoard, mapTabs, PhoneMapTabs, type MapTab } from "@/components/domain/match-board";
import { DataNote, REPLAY_NOTE } from "@/components/domain/match-row";
import { RoundReplay, type Speed } from "@/components/domain/round-replay";
import { BUY_NOTE, RoundSheet, RoundStrip } from "@/components/domain/round-sheet";
import { TitleBoard } from "@/components/kit/board";
import { Note } from "@/components/kit/panel";
import { Section, Sections } from "@/components/kit/sections";
import { Segmented } from "@/components/kit/segmented";
import { SplitScore } from "@/components/kit/split-score";
import { EmptyState, ErrorState } from "@/components/kit/states";
import { Tally, type TallyRow } from "@/components/kit/tally";
import { Desk, PageBody, PageLoading } from "@/components/shell/desk";
import { useAddress } from "@/lib/address";
import { useAgents } from "@/lib/agents";
import type { S } from "@/lib/api";
import { buyType, date, duration, mapName, num, plural, seconds, side, winType } from "@/lib/format";
import { facing } from "@/lib/match";
import { onPage } from "@/lib/on-page";
import { goTo } from "@/lib/opening";
import type { Outline } from "@/lib/outlines";
import { usePageTitle } from "@/lib/page-title";
import { INK } from "@/lib/palette";
import { useApi, useOurs } from "@/lib/queries";
import { buyOf, killNotes, pairOf, type Pair } from "@/lib/rounds";
import { useScope } from "@/lib/scope";
import { ZONE_NOTE } from "@/lib/sites";
import { useSoftRows } from "@/lib/soft-rows";

type Game = S["GameDetail"];
type Team = S["GameTeamOut"];
type Round = S["RoundOut"];
type Kill = S["KillOut"];
type KillSide = "all" | "attacker" | "defender";

/** What the drawings of this map share. */
type Scene = { game: Game; teams: Pair; names: Map<string, string>; outline: Outline | null };

const teamName = (teams: Pair, id: string | null) => teams.find((t) => t.team_id === id)?.name ?? "Unknown team";
const teamColor = (teams: Pair, id: string | null) => (id === teams[0].team_id ? "var(--us)" : id === teams[1].team_id ? "var(--them)" : "var(--faint)");
const boundsOf = (g: Game) => ({ min_x: g.map_min_x, min_y: g.map_min_y, max_x: g.map_max_x, max_y: g.map_max_y });
const sitesOf = (g: Game) => g.sites.map((s) => ({ label: s.site, x: s.centroid_x, y: s.centroid_y }));

export function GameView() {
  const id = useAddress("gameId");
  const q = useApi<Game>(`/games/${encodeURIComponent(id)}`);
  const game = q.data?.id === id ? q.data : undefined;
  if (game) return <GamePage game={game} />;
  if (!q.error) return <PageLoading title="Map" size="duel" left="us" right="them" />;
  return (
    <Sections>
      <TitleBoard title="Map" />
      <Desk />
      <PageBody className="pt-10">
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      </PageBody>
    </Sections>
  );
}

function GamePage({ game }: { game: Game }) {
  const ours = useOurs();
  const teams = pairOf(game, ours);
  const series = useApi<S["SeriesDetail"]>(`/matches/${encodeURIComponent(game.series_id)}`).data;
  const match = series?.id === game.series_id ? series : undefined;
  const map = mapName(game.map);
  usePageTitle(teams ? `${teams[0].name} vs ${teams[1].name}, ${map}` : map);
  if (!teams)
    return (
      <Sections>
        <TitleBoard title={map} />
        <Desk />
        <PageBody className="pt-10">
          <EmptyState title="This map has no complete data">GRID has no result for both teams here.</EmptyState>
        </PageBody>
      </Sections>
    );

  const [left, right] = teams;
  const tabs: MapTab[] = match ? mapTabs(match.maps, facing(match, ours).turned) : [{ id: game.id, map: game.map, left: left.score, right: right.score }];
  return (
    <Sections>
      <MatchBoard
        label={`${left.name} against ${right.name} on ${map}`}
        left={{ id: left.team_id, name: left.name, score: left.score, won: left.won }}
        right={{ id: right.team_id, name: right.name, score: right.score, won: right.won }}
        series={game.series_id}
        tabs={tabs}
        current={game.id}
        seam={<span className="type-wide text-[clamp(1.25rem,1.9vw,2.125rem)] leading-none">{map}</span>}
        facts={[
          <>
            <span>{game.event}</span>
            {game.stage && <span>{game.stage}</span>}
          </>,
          <>
            <span>{date(game.scheduled_start)}</span>
            <span>
              {plural(game.rounds.length, "round")}
              {game.duration_s ? `, ${duration(game.duration_s)} min` : ""}
            </span>
            {game.patch && <span>patch {game.patch}</span>}
          </>,
        ]}
        slim={[map, date(game.scheduled_start)]}
      />
      <Desk />
      <PageBody>
        <PhoneMapTabs tabs={tabs} current={game.id} />
        <div>
          <GameBody key={game.id} game={game} teams={teams} />
        </div>
      </PageBody>
    </Sections>
  );
}

function GameBody({ game, teams }: { game: Game; teams: Pair }) {
  const { searchParams, setParams } = useScope();
  const names = useMemo(() => new Map(game.players.map((p) => [p.player_id, p.name])), [game.players]);
  const geometry = useApi<S["MapGeometryOut"]>(`/maps/${encodeURIComponent(game.map)}/geometry`);
  const scene: Scene = { game, teams, names, outline: geometry.data?.map === game.map ? geometry.data.outline : null };

  // The round lives in the address, so that other pages can link to it. Without one, the page starts with the first.
  const asked = Number(searchParams.get("round"));
  const linked = game.rounds.find((r) => r.round_number === asked);
  const round = linked ?? game.rounds[0];
  const picked = useRef(false);
  const number = linked?.round_number;
  useEffect(() => {
    // A link should end at its round. After a click the reader is already there.
    const place = number !== undefined && !picked.current && onPage("round");
    if (place) goTo(place);
    picked.current = false;
  }, [number]);
  const pick = (n: number) => {
    if (n === number) return;
    picked.current = true;
    setParams({ round: n });
  };
  /** From the chart: the round opens below it, so the page moves there when it is out of sight. */
  const open = (n: number) => {
    pick(n);
    const place = onPage("round");
    if (place && place.getBoundingClientRect().top > window.innerHeight * 0.72) goTo(place);
  };

  return (
    <>
      {(!game.valid || game.replay_counted) && (
        <div className="mt-6 grid gap-2">
          {!game.valid && <DataNote warn>GRID marks this map as invalid. The statistics on other pages leave it out, unless you choose &quot;With invalid games&quot; in the filters there.</DataNote>}
          {game.replay_counted && <DataNote>{REPLAY_NOTE}</DataNote>}
        </div>
      )}
      {round ? (
        <>
          <Section
            id="rounds"
            label="All rounds"
            title="The map, round by round"
            info={BUY_NOTE}
            aside={<p>Who was in front, what both teams bought, who won and how, who got the first kill, and where the spike was planted. Click a round to watch it.</p>}
          >
            <RoundSheet game={game} teams={teams} selected={round.round_number} onPick={open} />
          </Section>
          <RoundSection {...scene} round={round} onPick={pick} />
        </>
      ) : (
        <EmptyState title="No rounds are logged for this map" className="mt-10" />
      )}
      <Numbers game={game} teams={teams} />
      <Section id="players" title="Players" aside={<p>The number in front of a name is the place by damage per round among all ten players. Open a player for the whole profile.</p>}>
        <BoxScores lines={boxLines(game)} left={{ id: teams[0].team_id, name: teams[0].name }} right={{ id: teams[1].team_id, name: teams[1].name }} on={`on ${mapName(game.map)}`} />
      </Section>
      <Kills {...scene} />
    </>
  );
}

/* ───────────── one round ───────────── */

function RoundSection({ round, onPick, ...scene }: Scene & { round: Round; onPick: (round: number) => void }) {
  const { game, teams, names, outline } = scene;
  const [speed, setSpeed] = useState<Speed>("8");
  const [film, setFilm] = useState(false);
  const kills = useMemo(() => game.kills.filter((k) => k.round_number === round.round_number).sort((a, b) => (a.t_ms ?? 0) - (b.t_ms ?? 0)), [game.kills, round.round_number]);
  const next = game.rounds[game.rounds.indexOf(round) + 1];
  const winner = round.winner_team_id && teamName(teams, round.winner_team_id);
  const how = winType(round.win_type).toLowerCase();
  const [a, b] = teams.map((t) => kills.filter((k) => k.killer_team_id === t.team_id).length);
  return (
    <Section
      id="round"
      label={`Round ${round.round_number}`}
      title={winner ? `Round ${round.round_number}: ${winner} won` : `Round ${round.round_number}`}
      info={`Each number is a kill: it stands where the killer stood, and the line leads to the victim. ${ZONE_NOTE}`}
      aside={<p>Play the round from its first kill or plant, or point at a kill to find it on the map. A number is where the killer stood, the cross at the other end of its line is where the victim died.</p>}
    >
      <RoundStrip
        game={game}
        teams={teams}
        selected={round.round_number}
        onPick={(n) => {
          setFilm(false);
          onPick(n);
        }}
        className="no-print mb-6"
      />
      <RoundReplay
        key={round.round_number}
        round={round}
        kills={kills}
        color={(id) => teamColor(teams, id)}
        name={(id) => names.get(id) ?? "unknown player"}
        notes={killNotes}
        intro={<RoundFacts round={round} teams={teams} kills={[a, b]} />}
        end={
          winner ? (
            <>
              <b>{winner}</b> won the round: {how}.
            </>
          ) : (
            "No winner is logged for this round."
          )
        }
        bounds={boundsOf(game)}
        outline={outline}
        sites={sitesOf(game)}
        callouts={game.callouts}
        speed={speed}
        onSpeed={setSpeed}
        film={film}
        onFilm={setFilm}
        onDone={next && (() => onPick(next.round_number))}
      />
    </Section>
  );
}

function Fact({ label, value, note, tone }: { label: string; value: ReactNode; note?: ReactNode; tone?: "us" | "them" }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 border-t border-border pt-2.5">
      <dt className="flex items-center gap-2 text-sm leading-tight text-muted-foreground">
        {tone && <i className={tone === "us" ? "size-3 shrink-0 bg-us" : "size-3 shrink-0 bg-them"} aria-hidden />}
        <span className="truncate">{label}</span>
      </dt>
      <dd className="flex flex-wrap items-baseline gap-x-2.5">
        <b className="text-lg leading-tight">{value}</b>
        {note && <span className="tabular text-sm text-muted-foreground">{note}</span>}
      </dd>
    </div>
  );
}

function RoundFacts({ round, teams, kills }: { round: Round; teams: Pair; kills: number[] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-(--g) gap-y-4">
      {teams.map((t, i) => {
        const { attacks, buy, loadout } = buyOf(round, t.team_id);
        return <Fact key={t.team_id} tone={i ? "them" : "us"} label={`${t.name}, ${attacks ? "attack" : "defense"}`} value={buyType(buy)} note={`${num(loadout)} credits, ${plural(kills[i], "kill")}`} />;
      })}
      <Fact label="First kill" value={round.first_kill_team_id ? teamName(teams, round.first_kill_team_id) : "None logged"} note={round.first_kill_team_id && `after ${seconds(round.first_kill_ms)}`} />
      <Fact
        label="Spike"
        value={!round.planted ? "Not planted" : round.site ? `Planted on ${round.site}` : "Planted"}
        note={round.planted && [round.plant_ms !== null && `after ${seconds(round.plant_ms)}`, !round.site && "player and place not logged"].filter(Boolean).join(", ")}
      />
    </dl>
  );
}

/* ───────────── the map in numbers ───────────── */

function Numbers({ game, teams }: { game: Game; teams: Pair }) {
  const agents = useAgents();
  const [left, right] = teams;
  const opened = game.rounds.filter((r) => r.first_kill_team_id);
  const first = (t: Team) => opened.filter((r) => r.first_kill_team_id === t.team_id);
  const wonAfter = (t: Team) => first(t).filter((r) => r.winner_team_id === t.team_id).length;
  const kills = left.kills + right.kills;
  /** The bars are shares, so that rows with few and with many rounds can be compared. The counts stand next to them. */
  const row = (key: string, label: string, count: (t: Team) => [number, number], text = (hits: number, n: number) => `${num(hits)} of ${num(n)}`): TallyRow => {
    const [a, b] = [count(left), count(right)];
    const share = ([hits, n]: [number, number]) => (n ? hits / n : 0);
    return { key, label, left: share(a), right: share(b), leftText: text(...a), rightText: text(...b) };
  };
  const rows = [
    row("attack", "Rounds won on attack", (t) => [t.atk_rounds_won, t.atk_rounds_played]),
    row("defense", "Rounds won on defense", (t) => [t.def_rounds_won, t.def_rounds_played]),
    row("pistol", "Pistol rounds won", (t) => [t.pistols_won, t.pistols_played]),
    row("first", "First kills", (t) => [first(t).length, opened.length]),
    row("after", "Won after the first kill", (t) => [wonAfter(t), first(t).length]),
    row("plants", "Attack rounds with a plant", (t) => [t.plants, t.atk_rounds_played]),
    row("kills", "Kills", (t) => [t.kills, kills], (hits) => num(hits)),
  ];
  const lineUp = (t: Team, right?: boolean) => (
    <div className={right ? undefined : "text-right"}>
      <p className="font-semibold">{t.composition.map((a) => agents.name(a)).join(", ")}</p>
      <p className="text-sm text-muted-foreground">Started on {side(t.starting_side).toLowerCase()}</p>
    </div>
  );
  return (
    <Section id="numbers" label="In numbers" title={`${mapName(game.map)} in numbers`} aside={<p>What decided the map. Every bar is a share, and the counts stand next to it: the closer to the outside, the better.</p>}>
      <div className="mb-3 grid grid-cols-2 gap-x-6 wide:mx-[25%]">
        {lineUp(left)}
        {lineUp(right, true)}
      </div>
      <Tally rows={rows} left={left.name} right={right.name} tones={["us", "them"]} />
      <Note>
        All kills are counted from the kill feed. <MapLink map={game.map} className="quiet-link">How every team plays {mapName(game.map)}</MapLink>
      </Note>
    </Section>
  );
}

/* ───────────── all kills ───────────── */

const ZONES = 10;

function Kills({ game, teams, names, outline }: Scene) {
  const [killSide, setKillSide] = useState<KillSide>("all");
  const [zone, setZone] = useState<string | null>(null);
  const [left, right] = teams;
  const kills = useMemo(() => game.kills.filter((k) => killSide === "all" || k.killer_side === killSide), [game.kills, killSide]);
  const zones = useMemo(() => {
    const found = new Map<string, [number, number]>();
    for (const k of kills) {
      if (!k.victim_zone) continue;
      const at = found.get(k.victim_zone) ?? [0, 0];
      at[k.killer_team_id === left.team_id ? 0 : 1]++;
      found.set(k.victim_zone, at);
    }
    return [...found].sort((a, b) => b[1][0] + b[1][1] - a[1][0] - a[1][1]);
  }, [kills, left.team_id]);
  const points = useMemo(() => kills.flatMap((k) => killPoint(k, teams, names)), [kills, teams, names]);
  const rows = useSoftRows<HTMLUListElement>(zones);
  if (!game.kills.length) return null;
  const by = (t: Team) => kills.filter((k) => k.killer_team_id === t.team_id).length;
  const rest = zones.slice(ZONES);
  return (
    <Section
      id="kills"
      label="Kills"
      title="Who won the fights, and where"
      info={ZONE_NOTE}
      aside={
        <>
          <p>Each dot is where the killer stood, in the color of the killer&apos;s team. A larger dot is the first kill of a round.</p>
          <Segmented
            label="Kills by side"
            value={killSide}
            onChange={setKillSide}
            options={[
              ["all", "Both sides"],
              ["attacker", "On attack"],
              ["defender", "On defense"],
            ]}
            className="no-print mt-1"
          />
        </>
      }
    >
      <div className="halves items-start gap-y-8">
        <div className="min-w-0">
          <MapPlot
            bare
            className="[--map-height:clamp(22rem,43vw,40rem)] phone:[--map-height:min(96vw,40rem)]"
            ariaLabel={`Map of the kills on ${mapName(game.map)}. The places next to it have the same kills in numbers.`}
            points={points}
            side={killSide}
            ring={INK.primary}
            bounds={boundsOf(game)}
            outline={outline}
            sites={sitesOf(game)}
            callouts={game.callouts}
            highlightZone={zone}
          />
          <div className="tabular mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
            <LegendItem color="var(--us)" label={`${plural(by(left), "kill")} by ${left.name}`} />
            <LegendItem color="var(--them)" label={`${plural(by(right), "kill")} by ${right.name}`} />
          </div>
        </div>
        <div className="min-w-0">
          <h3 className="text-lg leading-tight font-bold">Kills by the place where the victim died</h3>
          <p className="mt-1 mb-3.5 text-sm text-muted-foreground">
            {left.name} on the left, {right.name} on the right. The places with most kills stand first.
          </p>
          {zones.length ? (
            <>
              <ul ref={rows} className="grid gap-[3px]" onMouseLeave={() => setZone(null)}>
                {zones.slice(0, ZONES).map(([name, [a, b]]) => (
                  <li key={name} onMouseEnter={() => setZone(name)}>
                    <SplitScore name={name} left={a} right={b} winner={a === b ? null : a > b ? "left" : "right"} className="h-10 grid-cols-[minmax(0,10.5rem)_1fr] hover:bg-popover phone:grid-cols-[minmax(0,8rem)_1fr]" />
                  </li>
                ))}
              </ul>
              {rest.length > 0 && (
                <Note>
                  {plural(rest.reduce((n, [, [a, b]]) => n + a + b, 0), "more kill")} at {plural(rest.length, "other place")}.
                </Note>
              )}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">No places are known for these kills.</p>
          )}
          {(outline || game.low_rate_positions) && (
            <Note>
              {outline && "The outline of the map is drawn from logged positions, not from game art. "}
              {game.low_rate_positions && "Positions in this match were logged only about once per second, so the dots are approximate."}
            </Note>
          )}
        </div>
      </div>
    </Section>
  );
}

function killPoint(k: Kill, teams: Pair, names: Map<string, string>): PlotPoint[] {
  if (k.killer_x === null || k.killer_y === null) return [];
  const name = (id: string) => names.get(id) ?? "unknown player";
  const tip = (
    <>
      <div className="font-semibold">
        {name(k.killer_id)} → {name(k.victim_id)}
      </div>
      <div className="tabular text-muted-foreground">{[`Round ${k.round_number}`, seconds(k.t_ms), k.killer_zone && `from ${k.killer_zone}`, ...killNotes(k)].filter(Boolean).join(", ")}</div>
    </>
  );
  return [{ x: k.killer_x, y: k.killer_y, x2: k.victim_x, y2: k.victim_y, color: teamColor(teams, k.killer_team_id), r: k.is_first_kill ? 6.5 : 4.5, tip }];
}
