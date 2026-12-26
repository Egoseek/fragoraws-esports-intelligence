"use client";

import { ChevronDown } from "lucide-react";
import { useState, type ReactNode } from "react";
import { MapShape } from "@/components/charts/map-shape";
import { MapLink } from "@/components/domain/links";
import { DataTable } from "@/components/kit/data-table";
import { Rate } from "@/components/kit/figure";
import { GapBar, Pips, RateBar } from "@/components/kit/interval";
import { Note } from "@/components/kit/panel";
import { Section } from "@/components/kit/sections";
import { Segmented } from "@/components/kit/segmented";
import { useAgents } from "@/lib/agents";
import type { S } from "@/lib/api";
import { date, DASH, mapName, num, plural, points } from "@/lib/format";
import { useOutlines, type Outline } from "@/lib/outlines";
import { INK } from "@/lib/palette";
import { currentMaps } from "@/lib/prep";
import { cn } from "@/lib/utils";

type Prep = S["PrepOut"];
type PrepMap = S["PrepMap"];
type Who = "us" | "them";

const clear = (m: PrepMap): m is PrepMap & { edge: Who } => m.edge === "us" || m.edge === "them";
const record = (t: S["PrepMapTeam"]) => `${t.maps_won}–${t.maps - t.maps_won}`;

/** Where one team plants on a map, and how the other one retakes these sites. */
function sitesOf(d: Prep, map: string, attacker: Who) {
  const rows = d.sites.filter((s) => s.map === map).map((s) => ({ site: s.site, plants: attacker === "them" ? s.their_plants : s.our_plants, retakes: attacker === "them" ? s.our_retakes : s.their_retakes }));
  const all = rows.reduce((n, r) => n + r.plants.n, 0);
  return { all, rows: rows.map((r) => ({ ...r, share: all ? r.plants.n / all : 0 })) };
}

/** Bomb sites on the outline. The area of a dot is the site's share of the plants. */
export function SiteDots({ outline, shares, color, box = [178, 150] }: { outline: Outline; shares: { site: string; share: number }[]; color: string; /** About the size of the drawing on the screen, in pixels. */ box?: [number, number] }) {
  const px = Math.max(outline.width / box[0], outline.height / box[1]);
  return shares.map(({ site, share }) => {
    const at = outline.sites.find((s) => s.site === site);
    if (!at || !share) return null;
    return (
      <g key={site}>
        <circle cx={at.x} cy={at.y} r={Math.max(7.5, 19 * Math.sqrt(share)) * px} fill={color} stroke={INK.raised} strokeWidth={2 * px} />
        <text x={at.x} y={at.y + 4.6 * px} textAnchor="middle" fontSize={13 * px} fontWeight={700} fill={INK.on}>
          {site}
        </text>
      </g>
    );
  });
}

export function MapBoard({ d }: { d: Prep }) {
  const [attacker, setAttacker] = useState<Who>("them");
  const outlines = useOutlines();
  const maps = currentMaps(d);
  const rest = d.maps.filter((m) => !maps.includes(m));
  const reach = Math.max(0.2, ...maps.flatMap((m) => (m.gap ? [Math.abs(m.gap.low), Math.abs(m.gap.high)] : []))) * 1.05;
  const row = (at: number, label: ReactNode, more?: ReactNode, className?: string) => (
    <div className={cn("map-label", className)} style={{ gridRow: at }}>
      <b>{label}</b>
      <span>{more}</span>
    </div>
  );
  const sites = (who: Who, at: number) => {
    const [a, b] = who === "them" ? [d.them, d.us] : [d.us, d.them];
    // On paper both directions are printed.
    return row(
      at,
      `When ${a.name} attack: where the spike goes, and how ${b.name} retake there against every team`,
      <Segmented
        label="Who attacks"
        value={attacker}
        onChange={setAttacker}
        className="no-print"
        options={[
          ["us", `${d.us.name} attack`, "us"],
          ["them", `${d.them.name} attack`, "them"],
        ]}
      />,
      cn("map-label-sites", who !== attacker && "map-label-off"),
    );
  };
  return (
    <Section
      id="maps"
      title="Maps and sites"
      info={`A map counts as clearly stronger only with at least ${d.min_maps} maps by each team and when the whole 90% interval lies on one side of zero.`}
      aside={<p>The maps that the circuit still played in the last {d.rotation_days} days of the data. Read down for one map, or across to compare them.</p>}
    >
      <div className="map-board" style={{ gridTemplateColumns: `repeat(${maps.length}, minmax(0, ${maps.length < 4 ? "24rem" : "1fr"}))` }}>
        {maps.map((m, i) => (
          <MapColumn key={m.map} d={d} m={m} column={i + 1} attacker={attacker} outline={outlines.get(m.map)} reach={reach} />
        ))}
        {row(2, "Rounds won, and maps won and lost", `${d.us.name} above, ${d.them.name} below`)}
        {row(4, "Difference with its 90% interval", `${d.us.name} better to the left, ${d.them.name} better to the right of the line`)}
        {row(6, `How often ${d.them.name} played it in their last ${d.recent_series} series`)}
        {sites("them", 8)}
        {sites("us", 10)}
        {row(12, `${d.them.name}: most played composition`)}
      </div>
      <Note>
        Few rounds per site: use this to choose what to watch, not as proof. Plants without a logged site are left out. The match feed has no map picks and bans, so this page does not predict the veto. It shows what each team has played and how it went.
      </Note>
      {rest.length > 0 && <OtherMaps d={d} maps={rest} />}
    </Section>
  );
}

function MapColumn({ d, m, column, attacker, outline, reach }: { d: Prep; m: PrepMap; column: number; attacker: Who; outline: Outline | undefined; reach: number }) {
  const agents = useAgents();
  const [open, setOpen] = useState(clear(m)); // phones only: the other maps show their first numbers
  const comp = d.them.comps.find((c) => c.map === m.map);
  const verdict = clear(m) ? `${d[m.edge].name} clearly stronger` : !m.us || !m.them ? `Only ${m.us ? d.us.name : d.them.name} played it` : m.edge === "even" ? "No clear difference" : `Fewer than ${d.min_maps} maps`;
  const name = mapName(m.map);
  return (
    <article data-pieces className="map-column" data-edge={clear(m) ? m.edge : undefined} data-open={open ? "" : undefined} style={{ gridColumn: column }} aria-label={name}>
      <div className="map-head" style={{ gridRow: 1 }}>
        <div className="map-drawing">
          {outline && (
            <MapShape outline={outline} pad={0} label={`Outline of ${name}`} className="size-full overflow-visible fill-current">
              <SiteDots outline={outline} shares={sitesOf(d, m.map, attacker).rows} color={attacker === "us" ? "var(--us)" : "var(--them)"} />
            </MapShape>
          )}
        </div>
        <h3 className="type-wide">
          <MapLink map={m.map} className="font-bold text-current hover:text-current" />
        </h3>
        <p>{verdict}</p>
        <button type="button" className="map-toggle" aria-expanded={open} aria-label={`All numbers of ${name}`} onClick={() => setOpen(!open)}>
          <ChevronDown className={cn("size-5", open && "rotate-180")} aria-hidden />
        </button>
      </div>
      <div className="map-rates" style={{ gridRow: 3 }}>
        <Rounds team={m.us} name={d.us.name} tone="us" lit={m.edge === "us"} />
        <Rounds team={m.them} name={d.them.name} tone="them" lit={m.edge === "them"} />
      </div>
      <div className="map-gap" style={{ gridRow: 5 }}>
        <span className="map-phone">Difference, 90% interval</span>
        {m.gap ? <Gap d={d} m={m} gap={m.gap} reach={reach} /> : <p>One team only</p>}
      </div>
      <div className="map-recent" style={{ gridRow: 7 }}>
        <span className="map-phone">
          In {d.them.name}&apos;s last {d.recent_series} series
        </span>
        <span className="flex items-center gap-2">
          <Pips n={m.them?.recent_series ?? 0} of={d.recent_series} className="flex-1" />
          <span className="text-foreground">in {m.them?.recent_series ?? 0}</span>
        </span>
      </div>
      <Sites d={d} map={m.map} attacker="them" row={9} hidden={attacker !== "them"} />
      <Sites d={d} map={m.map} attacker="us" row={11} hidden={attacker !== "us"} />
      <div className="map-comp" style={{ gridRow: 13 }}>
        <span className="map-phone">{d.them.name}&apos;s usual agents</span>
        {comp ? (
          <>
            {comp.composition.map(agents.name).join(", ")}
            <b>
              {comp.played} of {plural(m.them?.maps ?? comp.played, "map")}, won {comp.won}
            </b>
          </>
        ) : (
          DASH
        )}
      </div>
    </article>
  );
}

function Rounds({ team, name, tone, lit }: { team: S["PrepMapTeam"] | null; name: string; tone: Who; lit: boolean }) {
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-baseline gap-x-1.5 whitespace-nowrap">
        <span className="sr-only">{name}</span>
        <Rate value={team?.round_win_rate} className="type-figure text-[1.75rem] text-foreground max-[1279px]:wide:text-2xl" />
        <span>{team ? `of ${num(team.rounds_played)}` : "not played"}</span>
        {team && (
          <span className="ml-auto text-foreground">
            {record(team)}
            <span className="sr-only"> maps</span>
          </span>
        )}
      </div>
      <RateBar rate={team?.round_win_rate} tone={tone} lit={lit} className="h-3" />
    </div>
  );
}

function Gap({ d, m, gap, reach }: { d: Prep; m: PrepMap; gap: NonNullable<PrepMap["gap"]>; reach: number }) {
  const better = gap.diff > 0 ? d.us.name : d.them.name;
  const level = Math.abs(gap.diff) < 0.0005;
  const label = `Round win rate on ${mapName(m.map)}: ${level ? "both teams level" : `${points(Math.abs(gap.diff))} points better for ${better}`}. 90% interval ${points(gap.low)} to ${points(gap.high)}, where plus is better for ${d.us.name}.`;
  return (
    <>
      {/* Turned around, so that the bar moves towards the better team's side of the page. */}
      <GapBar diff={-gap.diff} low={-gap.high} high={-gap.low} tone={m.edge === "them" ? "them" : "us"} lit={clear(m)} reach={reach} label={label} />
      <p className="mt-2">
        {level ? (
          <b>Level</b>
        ) : (
          <>
            {better}{" "}
            <span className="whitespace-nowrap">
              <b>+{points(Math.abs(gap.diff))}</b> points
            </span>
          </>
        )}
      </p>
    </>
  );
}

function Sites({ d, map, attacker, row, hidden }: { d: Prep; map: string; attacker: Who; row: number; hidden: boolean }) {
  const { all, rows } = sitesOf(d, map, attacker);
  const [a, b] = attacker === "them" ? [d.them, d.us] : [d.us, d.them];
  return (
    <div className={cn("map-sites", hidden && "map-sites-off")} style={{ gridRow: row }}>
      <span className="map-phone">When {a.name} attack</span>
      {all ? (
        rows.map((r) => (
          <div key={r.site} className="map-site">
            <b className="type-wide">{r.site}</b>
            <RateBar rate={r.share} tone={attacker} className="h-3" />
            <Rate value={r.share} digits={0} className="type-figure text-xl text-foreground" />
            <p>
              {plural(r.plants.n, "plant")}, won {num(r.plants.successes)}
              <br />
              {r.retakes.n ? `${b.name} retakes ${num(r.retakes.successes)} of ${num(r.retakes.n)}` : `${b.name}: no retakes`}
            </p>
          </div>
        ))
      ) : (
        <p>No plants logged for {a.name}</p>
      )}
    </div>
  );
}

/** Maps that the circuit no longer plays: the same numbers in a table. */
function OtherMaps({ d, maps }: { d: Prep; maps: PrepMap[] }) {
  const outlines = useOutlines();
  const agents = useAgents();
  const rounds = (t: S["PrepMapTeam"] | null) =>
    t ? (
      <>
        <Rate value={t.round_win_rate} className="type-figure text-[1.375rem]" /> of {num(t.rounds_played)}
      </>
    ) : (
      <span className="text-faint">not played</span>
    );
  return (
    <div className="mt-9">
      <div className="mb-2.5 grid items-baseline gap-x-(--g) gap-y-1 wide:grid-cols-2">
        <h3 className="text-lg font-bold">Not in rotation</h3>
        <p className="text-sm text-muted-foreground">The circuit has not played these maps in the last {d.rotation_days} days of the data.</p>
      </div>
      <DataTable
        caption="Maps that are not in rotation"
        rows={maps}
        rowKey={(m) => m.map}
        columns={[
          {
            key: "map",
            header: "Map",
            cell: (m) => {
              const outline = outlines.get(m.map);
              return (
                <span className="flex items-center gap-3.5">
                  <span className="h-8 w-11 text-[#5b626e]">{outline && <MapShape outline={outline} pad={0} className="size-full fill-current" />}</span>
                  <MapLink map={m.map} className="type-wide text-base" />
                </span>
              );
            },
          },
          { key: "last", header: "Last played", align: "right", cell: (m) => date(m.league_last_played) },
          { key: "us_maps", header: `${d.us.name} maps`, align: "right", cell: (m) => (m.us ? record(m.us) : DASH) },
          { key: "us_rounds", header: "Rounds won", align: "right", cell: (m) => rounds(m.us) },
          { key: "them_maps", header: `${d.them.name} maps`, align: "right", cell: (m) => (m.them ? record(m.them) : DASH) },
          { key: "them_rounds", header: "Rounds won", align: "right", cell: (m) => rounds(m.them) },
          {
            key: "gap",
            header: `${d.us.name} better | ${d.them.name} better`,
            align: "center",
            className: "min-w-52 print:min-w-24",
            cell: (m) => (m.gap ? <GapBar diff={-m.gap.diff} low={-m.gap.high} high={-m.gap.low} tone={m.edge === "them" ? "them" : "us"} lit={clear(m)} /> : <span className="text-faint">one team only</span>),
          },
          {
            key: "edge",
            header: "Verdict",
            align: "right",
            className: "print:whitespace-normal",
            cell: (m) => (clear(m) ? <b>{d[m.edge].name} clearly stronger</b> : <span className="text-muted-foreground">{m.edge === "even" ? "No clear difference" : `Fewer than ${d.min_maps} maps`}</span>),
          },
          {
            key: "comp",
            header: `${d.them.name}: most played composition`,
            className: "min-w-64 whitespace-normal text-xs text-muted-foreground print:min-w-36",
            cell: (m) => {
              const comp = d.them.comps.find((c) => c.map === m.map);
              return comp ? `${comp.composition.map(agents.name).join(", ")} (${comp.played} of ${plural(m.them?.maps ?? comp.played, "map")}, won ${comp.won})` : DASH;
            },
          },
        ]}
      />
    </div>
  );
}
