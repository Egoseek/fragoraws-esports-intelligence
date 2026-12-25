"""A small FICTIONAL data set, to try the app and to test it without the licensed GRID data.

    python -m pipeline sample [--seed 7]

Teams, players, events and maps are invented. Only names that belong to the game itself are real
(agents, abilities, weapons). No GRID row or number was copied.

The matches are played by a simulation in steps of one second: two teams of five walk through a
floor plan, meet, shoot, use abilities, plant and defuse, and buy with the money they earned. It
collects the same raw events that the GRID feed holds, and `pipeline.extract` turns them into rows.
First kills, trades, buy types, pistol rounds and phases are therefore defined in one place only.

The same seed always gives the same rows. Every id starts with SAMPLE_PREFIX: that is how the app
recognizes the sample, and how the command knows which rows it may replace.
"""
from __future__ import annotations

import csv
import math
import random
import tempfile
from collections import Counter, defaultdict, deque
from collections.abc import Iterable, Iterator
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from functools import cache
from itertools import count
from pathlib import Path

import numpy as np
import psycopg
from sqlalchemy import create_engine

from app.services.meta import SAMPLE_PREFIX
from pipeline.derive import derive_sites, derive_zones
from pipeline.extract import _emit_game, _GameAcc, _RoundTimes
from pipeline.load import DELETE_ORDER, FACT_COLUMNS, load_series
from pipeline.meta import load_meta
from pipeline.reference import SIDEARMS, SNIPERS, WEAPON_PRICE


# ───────────────────────── the invented league ─────────────────────────
@dataclass(frozen=True)
class SampleTeam:
    name: str
    circuit: str
    players: tuple[str, ...]  # one per seat, in the order of SEATS
    # What the team is good or bad at: added to the log-odds of its duels in that situation.
    attack: float = 0.0
    defense: float = 0.0
    opening: float = 0.0
    hold: float = 0.0  # after its own plant
    retake: float = 0.0
    pistol: float = 0.0


def _team(name: str, circuit: str, players: str, **strengths: float) -> SampleTeam:
    return SampleTeam(name, circuit, tuple(players.split()), **strengths)


TEAMS = (
    _team("Amber Relay", "vct", "wickerjay oatthistle mossgate tinlark plumkettle", attack=0.20, retake=-0.40),
    _team("Birch Signal", "vct", "quillmarch fernlock dapplewick saltcrumb bramlatch", defense=0.20, pistol=-0.25),
    _team("Cobalt Kites", "vct", "kitespool oatferry thimblefox cindermop lampwick", opening=0.35, hold=-0.30),
    _team("Copper Herons", "vct", "heronstep mudlatch cobbleweir thistlejam driftspoon", attack=-0.15, defense=-0.08),
    _team("Marble Clock", "vct", "clockmoth pebblehand graniteplum tickwillow marblewren", retake=0.40, opening=-0.20),
    _team("Night Orchard", "vct", "orchardowl duskpetal applelatch hushbarn nightpear", attack=0.05, defense=0.12),
    _team("Salt Meridian", "vct", "saltwick tidespool brinekettle saltpillow gullfeather", pistol=0.45, defense=-0.15),
    _team("Velvet Anvil", "vct", "anvilmoss velvetoak hammerfig sootpetal forgefern"),
    _team("Clay Compass", "gc", "clayteapot clovermug needlepost hillcompass ochrejay", pistol=0.40, attack=-0.15),
    _team("Indigo Ferns", "gc", "fernwhistle indigrow mossvesper violetspoon rainthimble", attack=0.10, defense=0.08),
    _team("Linen Comet", "gc", "linenwren cometbun loomfinch threadowl flaxpuddle", defense=-0.18),
    _team("Opal Static", "gc", "opalmitt staticplum hazelbuzz glimmerjar fuzzlantern", retake=0.40),
    _team("Saffron Ferry", "gc", "saffronoar ferrypetal spicewren quaylark turmericjay", opening=0.30, retake=-0.30),
    _team("Willow Engine", "gc", "willowcog enginepear bobbinmoss rustlewick steamfinch"),
)
# From this day on, the seat of the first player belongs to the second one.
LINEUP_CHANGES = (
    # Two players swap teams between the seasons.
    ("2026-01-01", "Amber Relay", "tinlark", "saltcrumb"),
    ("2026-01-01", "Birch Signal", "saltcrumb", "tinlark"),
    # A player leaves the league, a new one takes the seat.
    ("2026-01-01", "Willow Engine", "enginepear", "pinewhistle"),
    # A substitute for one weekend.
    ("2026-03-07", "Clay Compass", "ochrejay", "tallowbee"),
    ("2026-03-14", "Clay Compass", "tallowbee", "ochrejay"),
)


@dataclass(frozen=True)
class SampleEvent:
    name: str
    circuit: str
    first_day: str  # a Saturday: there is one match day per weekend
    patch: str
    maps: tuple[str, ...]
    groups: int  # everyone meets everyone of the own group once
    finalists: int  # then the best teams play a knockout
    low_rate: bool = False  # positions logged about once per second, as in some GRID events


EVENTS = (
    SampleEvent("Sample League 2025", "vct", "2025-02-08", "S1.0",
                ("quarry", "harborline", "foundry", "terrace", "drydock"), groups=1, finalists=8),
    SampleEvent("Sample Game Changers 2025", "gc", "2025-09-06", "S1.1",
                ("quarry", "harborline", "foundry", "terrace", "drydock"), groups=1, finalists=4, low_rate=True),
    SampleEvent("Sample Cup 2026", "vct", "2026-01-17", "S2.0",
                ("lantern", "harborline", "foundry", "terrace", "drydock"), groups=2, finalists=4),
    SampleEvent("Sample Game Changers 2026", "gc", "2026-02-21", "S2.1",
                ("lantern", "harborline", "foundry", "terrace", "drydock"), groups=1, finalists=4),
)
KNOCKOUT_STAGES = {8: "Quarterfinals", 4: "Semifinals", 2: "Final"}
# In every 28th series the first map breaks off after a few rounds and is replayed in a new session.
BROKEN_OFF_EVERY = 28

TEAM_IDS = {t.name: f"{SAMPLE_PREFIX}t{i:02d}" for i, t in enumerate(TEAMS, 1)}
PLAYER_IDS = {name: f"{SAMPLE_PREFIX}p{i:03d}" for i, name in enumerate(
    dict.fromkeys([p for t in TEAMS for p in t.players] + [new for *_, new in LINEUP_CHANGES]), 1)}

# ───────────────────────── agents, abilities, guns ─────────────────────────
# Every seat of a line-up plays one kind of agent, so a team never has the same agent twice.
SEATS = (
    ("jett", "raze", "waylay", "yoru"),
    ("sova", "fade", "gekko", "tejo"),
    ("omen", "viper", "astra", "brimstone"),
    ("cypher", "killjoy", "vyse", "deadlock"),
    ("kay/o", "breach", "skye", "iso"),
)
# (ability, slot, moment). Moments: "set" = in the buy phase to guard a place, "early" = to look for
# information, "go" = with the attack on a site or against it, "late" = after the plant, "ult" = ultimate.
# The feed does not log Jett's ultimate, so the sample has none either.
ABILITIES: dict[str, tuple[tuple[str, str, str], ...]] = {
    "jett": (("updraft", "ABILITY_1", "early"), ("tailwind", "ABILITY_2", "go"), ("cloudburst", "GRENADE", "go")),
    "raze": (("boom-bot", "GRENADE", "early"), ("blast-pack", "ABILITY_1", "go"),
             ("paint-shells", "ABILITY_2", "late"), ("showstopper", "ULTIMATE", "ult")),
    "waylay": (("saturate", "GRENADE", "early"), ("light-speed", "ABILITY_1", "go"), ("refract", "ABILITY_2", "go"),
               ("convergent-paths", "ULTIMATE", "ult")),
    "yoru": (("fakeout", "GRENADE", "early"), ("gatecrash", "ABILITY_2", "early"), ("blindside", "ABILITY_1", "go"),
             ("dimensional-drift", "ULTIMATE", "ult")),
    "sova": (("recon-bolt", "ABILITY_2", "early"), ("owl-drone", "GRENADE", "go"), ("shock-bolt", "ABILITY_1", "late"),
             ("hunter's-fury", "ULTIMATE", "ult")),
    "fade": (("haunt", "ABILITY_2", "early"), ("prowler", "GRENADE", "go"), ("seize", "ABILITY_1", "late"),
             ("nightfall", "ULTIMATE", "ult")),
    "gekko": (("dizzy", "ABILITY_2", "early"), ("wingman", "ABILITY_1", "go"), ("mosh-pit", "GRENADE", "late"),
              ("thrash", "ULTIMATE", "ult")),
    "tejo": (("stealth-drone", "GRENADE", "early"), ("special-delivery", "ABILITY_1", "go"),
             ("guided-salvo", "ABILITY_2", "late"), ("armageddon", "ULTIMATE", "ult")),
    "omen": (("dark-cover", "ABILITY_2", "early"), ("dark-cover", "ABILITY_2", "go"), ("paranoia", "ABILITY_1", "go"),
             ("shrouded-step", "GRENADE", "late"), ("from-the-shadows", "ULTIMATE", "ult")),
    "viper": (("poison-cloud", "ABILITY_1", "early"), ("toxic-screen", "ABILITY_2", "go"),
              ("snake-bite", "GRENADE", "late"), ("viper's-pit", "ULTIMATE", "ult")),
    "astra": (("nebula", "ABILITY_2", "early"), ("nova-pulse", "ABILITY_1", "go"), ("gravity-well", "GRENADE", "late"),
              ("cosmic-divide", "ULTIMATE", "ult")),
    "brimstone": (("sky-smoke", "ABILITY_2", "go"), ("stim-beacon", "GRENADE", "go"), ("incendiary", "ABILITY_1", "late"),
                  ("orbital-strike", "ULTIMATE", "ult")),
    "cypher": (("trapwire", "GRENADE", "set"), ("spycam", "ABILITY_2", "early"), ("cyber-cage", "ABILITY_1", "go"),
               ("neural-theft", "ULTIMATE", "ult")),
    "killjoy": (("turret", "ABILITY_2", "set"), ("alarmbot", "ABILITY_1", "set"), ("nanoswarm", "GRENADE", "late"),
                ("lockdown", "ULTIMATE", "ult")),
    "vyse": (("shear", "ABILITY_1", "set"), ("arc-rose", "ABILITY_2", "go"), ("razorvine", "GRENADE", "late"),
             ("steel-garden", "ULTIMATE", "ult")),
    "deadlock": (("sonic-sensor", "ABILITY_1", "set"), ("barrier-mesh", "GRENADE", "go"),
                 ("gravnet", "ABILITY_2", "late"), ("annihilation", "ULTIMATE", "ult")),
    "kay/o": (("zero-point", "ABILITY_2", "early"), ("flash-drive", "ABILITY_1", "go"), ("frag-ment", "GRENADE", "late"),
              ("null-cmd", "ULTIMATE", "ult")),
    "breach": (("flashpoint", "ABILITY_1", "go"), ("fault-line", "ABILITY_2", "go"), ("aftershock", "GRENADE", "late"),
               ("rolling-thunder", "ULTIMATE", "ult")),
    "skye": (("trailblazer", "ABILITY_1", "early"), ("guiding-light", "ABILITY_2", "go"),
             ("regrowth", "GRENADE", "late"), ("seekers", "ULTIMATE", "ult")),
    "iso": (("contingency", "GRENADE", "go"), ("undercut", "ABILITY_1", "go"), ("double-tap", "ABILITY_2", "go"),
            ("kill-contract", "ULTIMATE", "ult")),
}
ULTIMATE_POINTS = 7

# What a gun adds to the log-odds of a duel at close range and at long range.
GUN_POWER = {
    "classic": (-0.9, -1.4), "frenzy": (-0.5, -1.4), "ghost": (-0.6, -0.9), "sheriff": (-0.5, -0.5),
    "stinger": (-0.2, -0.9), "spectre": (0.0, -0.5), "marshal": (-0.7, 0.0), "bulldog": (-0.2, -0.2),
    "phantom": (0.1, 0.0), "vandal": (0.0, 0.1), "operator": (-0.9, 0.5),
}
CLOSE, LONG = 700.0, 3600.0
SHIELD_POWER = {0: -0.4, 25: -0.15, 50: 0.0}
SHIELD_PRICE = {0: 0, 25: 400, 50: 1000}
HEADSHOT_SHARE = {"operator": 0.06, "spectre": 0.24, "stinger": 0.22, "sheriff": 0.5, "marshal": 0.45}
MAX_MONEY, START_MONEY, OVERTIME_MONEY = 9000, 800, 5000
LOSS_BONUS = (1900, 2400, 2900)  # after one, two, three and more lost rounds in a row
RIFLE_BUY = 2900 + SHIELD_PRICE[50]

# ───────────────────────── invented floor plans ─────────────────────────
CELL = 480.0  # side of one cell in game units (centimeters): a player runs about one cell per second
ORIGIN = (-5000.0, -6000.0)  # world position of the lower left corner of every plan
WALL = "."
ROOMS = {
    "S": ("Attacker Side", "Spawn"), "D": ("Defender Side", "Spawn"),
    "l": ("A", "Lobby"), "a": ("A", "Main"), "A": ("A", "Site"), "h": ("A", "Back"), "x": ("A", "Link"),
    "k": ("B", "Lobby"), "b": ("B", "Main"), "B": ("B", "Site"), "g": ("B", "Back"), "y": ("B", "Link"),
    "m": ("Mid", "Bottom"), "t": ("Mid", "Top"),
}
PLANS = {
    "quarry": """
        ..........DDDDDD..........
        ..........DDDDDD..........
        ...hhhhhhhDDDDDDggggggg...
        ...hhhhhhhDDDDDDggggggg...
        ...hh.....DDDD......ggg...
        .AAAAAAA...tt....BBBBBB...
        .AA..AAA...tt....BBBB.BB..
        .AAAAAAAxxxttyyyyBBBB.BB..
        .AAAA.AAxxxttyyyyBBBBBBB..
        ..AAAAA....tt.....BB.BB...
        ...aaa...ttttt.....bbb....
        ...aaa...tt.tt.....bbb....
        ...aaa...mm.mm.....bbb....
        ...aaaa..mmmmm....bbbb....
        ....aaa...mmm.....bbb.....
        ....aaa...mmm.....bbb.....
        ..lllll...mmm....kkkkk....
        ..llllllllmmmkkkkkkkkk....
        ..llllllllmmmkkkkkkkkk....
        ..lllll...SSS.....kkkk....
        ........SSSSSSS...........
        ........SSSSSSS...........
        ........SSSSSSS...........""",
    "harborline": """
        ............aaaaa...........
        ......aaaaaaaaaaaAAAAAA.....
        ......aaaaaaaaaaaAA..AAhhh..
        ....lll.......aa.AAAAAAhhh..
        ....lll..........A.AAAAhhh..
        ..lllll..........AAAAAA.hh..
        ..lllll.............xx..hh..
        ..ll................xx..DDD.
        SSSSS..mmmmmm.......xx.DDDDD
        SSSSSmmmmm.mmmmttttt.tttDDDD
        SSSSSmmmmmmmmmmtttttttttDDDD
        SSSSS..mmmm...ttttt.yy.DDDDD
        ..kk................yy..DDD.
        ..kkkkk.............yy..gg..
        ..kkkkk..........BBBBB..gg..
        ....kkk.........BBBB.BBggg..
        ....kkkbbb......BB.BBBBggg..
        .....kkbbbbbbbbbBBBBBBB.....
        .......bbbbbbbbbBBB.BB......
        ..........bbbb..............""",
    "foundry": """
        ...........hhhhhDDDDD.....
        ....AAAAAAAhhhhhDDDDDD....
        ....AA.AAAAhhhhhDDDDDD....
        ....AAAA.AA.....DDDDDD....
        ....AAAAAAA......DDDD.....
        ......aaa.xxx.....ggg.....
        ......aaa.xxx.....ggg.....
        ......aaa.xxxtttt.ggg.....
        ...aaaaaa..tttttt.ggg.....
        ...aaaaaa..tt.tttyBBBBBB..
        ...aaa.....ttttttyBB.BBBB.
        ...aaa.....ttt.tt.BBBBB.B.
        ...aaa.....mmmmm..B.BBBBB.
        ...lll....mmmmmm..BBBBBB..
        ...lll....mmmmmm....bbb...
        ...llllllllmmmm.....bbb...
        ...llllllllmmmmkkkk.bbb...
        ...llll....mmmmkkkkkbbb...
        ............SS.kkkkkbbb...
        ..........SSSSSSkkk.......
        ..........SSSSSS..........
        ..........SSSSSS..........""",
    "terrace": """
        ........SSSSSSSS...........
        ........SSSSSSSS...........
        .kkkkkkkSSSSSSSSllllll.....
        .kkkkkkk...SS...llllll.....
        .kkkk......mm......lll.....
        ..bbb......mm......aaa.....
        ..bbb....mmmmmm....aaaa....
        ..bbb....mm..mm.....aaa....
        ..bbbb...mmmmmm.....aaa....
        ...bbb...tttttt.....aaa....
        ...bbb...tttttt....aaaa....
        .BBBBBB..tttttt..AAAAAAA...
        .B..BBByyyt..txxxAAA.AAAA..
        .BBBBBByyyt..txxxAAA.AAAA..
        .BBB.BB...t..t...AAAAAAAA..
        .BBBBBB...tttt....AA.AAA...
        ...gg......DD......hhh.....
        ...gg......DD......hhh.....
        ...gggg.DDDDDDDD.hhhhh.....
        ...gggggDDDDDDDDhhhhh......
        ........DDDDDDDD...........""",
    "drydock": """
        .......hhhhDDDDDDDgggg.....
        .AAAAAAhhhhDDDDDDDgggg.....
        .AA.AAAhhh.DDDDDDD..gg.....
        .AAAAAA......tt....BBBBBB..
        .AAA.AAxxxxxxtt....B.BBBB..
        .AAAAAAxxxxxxttyyyyBBB.BB..
        ..aaa........ttyyyyBBBBBB..
        ..aaa........tt....B.BBB...
        ..aaa......ttttt.....bb....
        ..aaa......tt.tt.....bb....
        ..aaa......mmmmm.....bb....
        ..aaa......mmmmm...bbbb....
        ..aaa........mm....bbb.....
        ..aaa........mm....bbb.....
        ..aaa........mm....kkk.....
        ..aaaa.......mm..kkkkkk....
        ..llll.......mmkkkkkkkk....
        ..llllllllllSSSSSSkkkkk....
        ..llllllllllSSSSSS.........
        ..llll......SSSSSS.........
        ............SSSSSS.........""",
    "lantern": """
        ...........DDDDDD..........
        ......hhhhhDDDDDDggggg.....
        .....hhhhhhDDDDDDgggggg....
        .....hh.....DDDD.....gg....
        ..AAAAAA.....tt....BBBBBB..
        ..AAA.AAA....tt...BB.BBBB..
        ..AAAAAAAxxx.tt.yyBBBB.BB..
        ..A.AAAAA.xxxttyyyBBBBBBB..
        ...AAAA.....tttt....BBBB...
        ..aaa.....tttttttt....bbb..
        .aaa......tt.....tt....bbb.
        .aaa......tt.....tt....bbb.
        .aaa......mm.....mm....bbb.
        .aaa......mm.....mm....bbb.
        ..aaa.....mmmmmmmm....bbb..
        ...lll......mmmm.....kkk...
        ...lllll.....mm....kkkkk...
        ....lllllll..mm.kkkkkkk....
        .......lllllSSSSkkkkk......
        ..........SSSSSSSS.........
        ...........SSSSSS..........
        ............SSSS...........""",
}


class FloorPlan:
    """The rooms of one map as numbered cells, with walking distances and sight lines between them."""

    def __init__(self, drawing: str) -> None:
        lines = drawing.split()
        spots = [(col, row) for row, line in enumerate(lines) for col, letter in enumerate(line) if letter != WALL]
        index = {spot: i for i, spot in enumerate(spots)}
        self.room = "".join(lines[row][col] for col, row in spots)
        self.center = [(ORIGIN[0] + (col + 0.5) * CELL, ORIGIN[1] + (len(lines) - row - 0.5) * CELL) for col, row in spots]
        self.corner = (ORIGIN[0] + len(lines[0]) * CELL, ORIGIN[1] + len(lines) * CELL)
        # Diagonal steps only where no wall corner is in the way.
        self.near = [[index[c + dc, r + dr] for dc in (-1, 0, 1) for dr in (-1, 0, 1)
                      if (dc or dr) and {(c + dc, r + dr), (c + dc, r), (c, r + dr)} <= index.keys()]
                     for c, r in spots]
        self.steps = [self._walk_from(i) for i in range(len(spots))]
        self.sees = self._sight_lines(np.array(spots), np.array([[letter != WALL for letter in line] for line in lines]))

    def _walk_from(self, start: int) -> list[int]:
        """Number of steps from one cell to every cell."""
        steps = [-1] * len(self.room)
        steps[start] = 0
        queue = deque([start])
        while queue:
            here = queue.popleft()
            for cell in self.near[here]:
                if steps[cell] < 0:
                    steps[cell] = steps[here] + 1
                    queue.append(cell)
        return steps

    @staticmethod
    def _sight_lines(spots: np.ndarray, floor: np.ndarray) -> list[list[bool]]:
        """For every pair of cells: is the straight line between their centers free of walls?"""
        centers = spots + 0.5
        free = np.ones((len(spots), len(spots)), dtype=bool)
        for share in np.linspace(0, 1, 61):
            line = centers[:, None] * (1 - share) + centers[None] * share
            free &= floor[line[..., 1].astype(int), line[..., 0].astype(int)]
        return free.tolist()

    def cells(self, rooms: str) -> list[int]:
        return [i for i, room in enumerate(self.room) if room in rooms]

    def distance(self, a: int, b: int) -> float:
        return math.dist(self.center[a], self.center[b])

    def step(self, rng: random.Random, cell: int, goal: int) -> int:
        """The next cell on a shortest way to the goal."""
        steps = self.steps[goal]
        return rng.choice([n for n in self.near[cell] if steps[n] < steps[cell]])

    def point(self, rng: random.Random, cell: int) -> tuple[float, float]:
        x, y = self.center[cell]
        return x + rng.uniform(-0.45, 0.45) * CELL, y + rng.uniform(-0.45, 0.45) * CELL

    def callout(self, room: str) -> tuple[float, float]:
        """Where the label of a room stands: on its cell nearest to the middle."""
        cells = self.cells(room)
        middle = tuple(sum(self.center[c][axis] for c in cells) / len(cells) for axis in (0, 1))
        return min((self.center[c] for c in cells), key=lambda p: math.dist(p, middle))


@cache
def floor_plan(name: str) -> FloorPlan:
    return FloorPlan(PLANS[name])


@cache
def _posts(map_name: str, rooms: str, watched: str, far: bool = False) -> list[int]:
    """Good places in `rooms` to watch another room from: those that see most of it, or see it from far away."""
    plan = floor_plan(map_name)
    targets = plan.cells(watched)
    ranked = []
    for cell in plan.cells(rooms):
        seen = [t for t in targets if plan.sees[cell][t]]
        if len(seen) >= 3:
            ranked.append((sum(plan.distance(cell, t) for t in seen) / len(seen) if far else len(seen), cell))
    ranked.sort(reverse=True)
    return [cell for _, cell in ranked[:4 if far else 12]]


@cache
def _cover(map_name: str, rooms: str, watched_from: str) -> list[int]:
    """The places in `rooms` that are hardest to see from other rooms."""
    plan = floor_plan(map_name)
    eyes = plan.cells(watched_from)
    return sorted(plan.cells(rooms), key=lambda c: sum(plan.sees[c][e] for e in eyes))[:8]


@dataclass(frozen=True)
class Lane:
    wait: str  # attackers gather in this room
    take: str  # and fight for this one before they attack
    posts: str  # defenders guard the lane from these rooms
    push: str  # they watch this one, and sometimes walk into it


LANES = {"A": Lane("l", "a", "Ahx", "a"), "B": Lane("k", "b", "Bgy", "b"), "M": Lane("m", "t", "txy", "m")}
AROUND_SITE = {"A": "Aahx", "B": "Bbgy"}


# ───────────────────────── players and habits ─────────────────────────
def _fixed(seed: int, *key: object) -> random.Random:
    """A generator that starts the same for the same seed and key."""
    return random.Random(":".join(map(str, (seed, *key))))


@dataclass(frozen=True)
class RoundPlan:
    """One way in which a team likes to play a round on one map."""

    lanes: str  # where each seat goes: "A", "B" or "M"
    openers: tuple[int, int]  # the two seats whose abilities start the round
    site: str = ""  # attack only: the target
    go: tuple[int, int] = (0, 0)  # attack only: the call comes between these two seconds


@cache
def _round_plans(seed: int, team: str, map_name: str, attacking: bool) -> list[RoundPlan]:
    """The habits of a team, most frequent first."""
    rng = _fixed(seed, "plans", team, map_name, attacking)
    plans = []
    for site in rng.sample("AABB", 4):
        if attacking:
            other = "B" if site == "A" else "A"
            pattern = rng.choice(("XXXMY", "XXXXM", "XXMMY", "XXXMM", "XXXXX")).replace("X", site).replace("Y", other)
        else:
            pattern = rng.choice(("AAMBB", "AAMBB", "AAABB", "AABBB", "AMMBB", "AAMMB"))
        lanes = "".join(rng.sample(pattern, 5))
        go = rng.choices(((13, 24), (28, 48), (52, 74)), (3, 5, 3))[0]
        plans.append(RoundPlan(lanes, tuple(rng.sample(range(5), 2)), site, go))
    return plans


@dataclass(slots=True)
class Fighter:
    """One player in one match: what the player owns, and what happens in the current round."""

    id: str
    team: int  # 0 or 1
    seat: int
    agent: str
    aim: float  # added to the log-odds of every duel
    nerve: float  # chance to look for an early duel
    operator: float  # chance to buy an Operator when there is money for it
    rifle: str
    long_view: float  # which of the long sight lines the player prefers with an Operator
    wish: str = ""  # the gun for this round
    money: int = START_MONEY
    gun: str = "classic"
    shield: int = 0
    utility: int = 0  # money spent on abilities in this round
    points: int = 0  # for the ultimate
    # The current round.
    attacking: bool = False
    alive: bool = True
    lane: str = "M"
    cell: int = 0
    point: tuple[float, float] = (0.0, 0.0)
    moving: bool = False
    wait: int = 0  # the cell where the player stands until the call
    peek: tuple[int, int, int] = (0, 0, 0)  # a look into the next room: from second, to second, cell
    delay: int = 0  # seconds between the call and the move
    called: float = math.inf  # from this second on …
    call: int = 0  # … the player goes to this cell
    view: int = 0  # the cell the player looks at
    ready: int = 0  # no duel before this second
    exposed: int = -1  # until this second the opponents know where the player is
    kills: int = 0
    assists: int = 0
    damage: int = 0
    taken: int = 0
    grazed: int = 0

    @property
    def side(self) -> str:
        return "attacker" if self.attacking else "defender"

    def items(self) -> list[str]:
        return [self.gun] if self.gun in SIDEARMS else [self.gun, "classic"]

    def loadout(self) -> int:
        return WEAPON_PRICE[self.gun] + SHIELD_PRICE[self.shield] + self.utility


def _fighter(seed: int, team: int, seat: int, name: str, map_name: str, rng: random.Random) -> Fighter:
    """A player with a fixed character: aim, favorite rifle, agents."""
    who = _fixed(seed, "player", name)
    aim, nerve, rifle, long_view = who.gauss(0, 0.09), who.uniform(0.15, 0.55), who.choice(("vandal", "phantom")), who.random()
    known = who.sample(SEATS[seat], 3)
    # The same agent on the same map in most games.
    agent = _fixed(seed, "agent", name, map_name).choice(known) if rng.random() < 0.85 else rng.choice(known)
    operator = {0: who.uniform(0.5, 1.0), 3: who.uniform(0.0, 0.4)}.get(seat, 0.0)
    return Fighter(PLAYER_IDS[name], team, seat, agent, aim, nerve, operator, rifle, long_view)


# ───────────────────────── one round ─────────────────────────
ROUND_SECONDS, SPIKE_SECONDS = 100, 45
PLANT_SECONDS, DEFUSE_SECONDS = 4, 7
SIGHT, SNIPER_SIGHT = 4800.0, 8200.0  # from how far players take a duel
ENGAGE = 0.33  # chance per second that two players who see each other fight
REVENGE = 0.8  # the same shortly after one of them killed somebody
LETHAL = 0.64  # share of the duels in which somebody dies
FALL_BACK = 0.4  # share of the attacks after which the defenders leave the site and retake it later
# Additions to the log-odds of a duel.
SITE_TAKE = 0.05  # before the plant the attackers choose the place and the time
RETAKE = 0.3  # after the plant the defenders come together and know where the opponents are
STANDING, HELPED, BUSY = 0.2, 0.12, -1.2  # stands still; per teammate who sees the opponent; plants or defuses
MAX_GRAZED = 140  # with five kills a player stays below 900 damage, as in real rounds


class Round:
    """One round from the moment the barriers drop. `now` counts seconds, `t` milliseconds."""

    def __init__(self, match: Match, number: int, attackers: list[Fighter], defenders: list[Fighter]) -> None:
        self.match, self.number = match, number
        self.rng, self.plan = match.rng, match.plan
        self.attackers, self.defenders = list(attackers), list(defenders)  # those who are alive
        self.kills: list[dict] = []
        self.casts: list[dict] = []
        self.plant: tuple[int, float, float, str] | None = None  # (t, x, y, planter)
        self.defuser: str | None = None
        self.result: tuple[bool, str, int] | None = None  # (attackers won, win type, t)
        self.alarmed = self.given_up = False
        self.dropped: int | None = None  # the cell where the spike lies after its carrier died
        self.busy: Fighter | None = None  # who plants or defuses
        self.progress = 0
        self.due: dict[int, list[tuple]] = defaultdict(list)  # second -> abilities used then
        self.after: dict[str, list[tuple]] = defaultdict(list)  # "alarm" or "plant" -> abilities that wait for it

        attack, defense = self._habit(attackers, True), self._habit(defenders, False)
        self.site, self.go = attack.site, self.rng.randint(*attack.go)
        middle = self.plan.callout(self.site)
        spots = sorted(self.plan.cells(self.site), key=lambda c: math.dist(self.plan.center[c], middle))
        self.spike_cell = self.rng.choice(spots[:9])
        for f in attackers:
            self._place_attacker(f, LANES[attack.lanes[f.seat]])
            self._plan_abilities(f, attack.openers)
        for f in defenders:
            self._place_defender(f, LANES[defense.lanes[f.seat]])
            self._plan_abilities(f, defense.openers)
        carriers = [f for f in attackers if attack.lanes[f.seat] == self.site and f.gun != "operator"]
        self.carrier = self.rng.choice(carriers or attackers)

    # ── before the barriers drop ──
    def _habit(self, fighters: list[Fighter], attacking: bool) -> RoundPlan:
        team = self.match.sides[fighters[0].team].team.name
        return self.rng.choices(_round_plans(self.match.seed, team, self.match.map_name, attacking), (5, 3, 2, 1))[0]

    def _place_attacker(self, f: Fighter, lane: Lane) -> None:
        rng, plan = self.rng, self.plan
        f.cell = rng.choice(plan.cells("S"))
        f.point = plan.point(rng, f.cell)
        f.ready = rng.randint(6, 14)
        f.wait = rng.choice(_cover(self.match.map_name, lane.wait, lane.posts + lane.take))
        if f.gun == "operator":
            f.wait = self._long_post(f, lane.wait + lane.take, lane.posts)
        elif rng.random() < 0.3 + f.nerve:
            start = rng.randint(11, max(12, self.go - 6))
            f.peek = (start, start + rng.randint(5, 9), rng.choice(plan.cells(lane.take)))
        f.call = rng.choice(plan.cells(self.site))
        delay = (0, 3) if lane is LANES[self.site] else (1, 5) if lane is LANES["M"] else (6, 14)
        f.called = self.go + rng.randint(*delay)
        f.view = self.spike_cell

    def _place_defender(self, f: Fighter, lane: Lane) -> None:
        rng, plan = self.rng, self.plan
        f.wait = rng.choice(_posts(self.match.map_name, lane.posts, lane.push))
        if f.gun == "operator":
            f.wait = self._long_post(f, lane.posts, lane.push)
        elif rng.random() < f.nerve:
            start = rng.randint(6, 40)
            f.peek = (start, start + rng.randint(5, 9), rng.choice(plan.cells(lane.push)))
        f.cell = f.wait
        f.point = plan.point(rng, f.cell)
        # Who guards the attacked site stays, the others come as soon as they hear of the attack.
        guards = lane is LANES[self.site]
        f.call = f.wait if guards else rng.choice(plan.cells(LANES[self.site].posts))
        f.delay = rng.randint(2, 6) if lane is LANES["M"] else rng.randint(6, 13)
        f.view = rng.choice(plan.cells(lane.push))

    def _long_post(self, f: Fighter, rooms: str, watched: str) -> int:
        """Snipers come back to the same few places."""
        posts = _posts(self.match.map_name, rooms, watched, far=True)
        return posts[int(f.long_view * len(posts))] if self.rng.random() < 0.7 else self.rng.choice(posts)

    def _plan_abilities(self, f: Fighter, openers: tuple[int, int]) -> None:
        """Decide which abilities the player wants to use, and when. The dead use none."""
        rng = self.rng
        opener = openers.index(f.seat) if f.seat in openers else None
        for ability, slot, moment in ABILITIES[f.agent]:
            use = (f, ability, slot)
            if moment == "ult":
                if f.points < ULTIMATE_POINTS or rng.random() < 0.3:
                    continue
                moment = rng.choice(("go", "late"))
            elif opener is not None and moment != "set":
                self.due[3 * opener + rng.randint(1, 3)].append(use)
                opener = None
                continue
            elif rng.random() > 0.35 + f.utility / 1300:
                continue
            for _ in range(1 if slot == "ULTIMATE" or rng.random() < 0.55 else 2):
                if moment == "early":
                    self.due[rng.randint(9, 34)].append(use)
                elif moment == "go" and f.attacking:
                    self.due[max(9, self.go + rng.randint(-3, 6))].append(use)
                elif moment == "go":
                    self.after["alarm"].append((rng.randint(1, 8), use))
                elif moment == "set" and not f.attacking:
                    self._cast(*use, t=-rng.randrange(2000, 26000))
                else:
                    self.after["plant"].append((rng.randint(1, 26), use))

    # ── second by second ──
    def play(self) -> None:
        now = 0
        while self.result is None:
            for f, ability, slot in self.due.pop(now, ()):
                if f.alive:
                    self._cast(f, ability, slot, t=now * 1000 + self.rng.randrange(200))
            for f in (*self.attackers, *self.defenders):
                self._walk(f, now)
            if not self.alarmed and now >= self.go and self._attack_is_heard():
                self._raise_alarm(now)
            self._fight(now)
            if self.result is None:
                self._work_on_spike(now)
            now += 1
        self._use_leftovers()

    def _cast(self, f: Fighter, ability: str, slot: str, t: int) -> None:
        x, y = f.point
        to_x, to_y = self.plan.center[f.view]
        angle = math.atan2(to_y - y, to_x - x) + self.rng.gauss(0, 0.2)
        self.casts.append({"t": t, "by": f, "ability": ability, "slot": slot, "x": x, "y": y,
                           "view": {"x": math.cos(angle), "y": math.sin(angle), "z": 0.0}})
        if slot == "ULTIMATE":
            f.points = 0

    def _use_leftovers(self) -> None:
        """Some abilities are thrown after the round is decided. The app must not count them."""
        for f in (*self.attackers, *self.defenders):
            if self.rng.random() < 0.08:
                ability, slot, _ = ABILITIES[f.agent][0]
                self._cast(f, ability, slot, t=self.result[2] + self.rng.randrange(400, 5000))

    def _goal(self, f: Fighter, now: int) -> int:
        if f is self.carrier and not self.plant and now >= self.go and not self.given_up:
            return self.spike_cell if self.dropped is None else self.dropped
        start, end, cell = f.peek
        if start <= now < end:
            return cell
        return f.call if now >= f.called else f.wait

    def _walk(self, f: Fighter, now: int) -> None:
        goal = self._goal(f, now)
        pace = 0.95 if now >= f.called or f is self.carrier else 0.75
        f.moving = f.cell != goal and f is not self.busy and self.rng.random() < pace
        if f.moving:
            f.cell = self.plan.step(self.rng, f.cell, goal)
            f.point = self.plan.point(self.rng, f.cell)

    def _attack_is_heard(self) -> bool:
        return any(self.plan.room[f.cell] in AROUND_SITE[self.site] for f in self.attackers)

    def _raise_alarm(self, now: int) -> None:
        """The defenders fight for the site, or they give it away and come back together after the plant."""
        self.alarmed = True
        fall_back = self.rng.random() < FALL_BACK
        for f in self.defenders:
            if fall_back:
                f.call, f.delay = self.rng.choice(self._hidden_cells()), min(f.delay, 2)
            f.called = now + f.delay
        self._start_waiting("alarm", now)

    def _hidden_cells(self) -> list[int]:
        """Where defenders gather for a retake: near the spike, but not in its sight."""
        plan, spike = self.plan, self.spike_cell
        return [c for c in plan.cells("Dt" + LANES[self.site].posts)
                if not plan.sees[c][spike] and 4 <= plan.steps[c][spike] <= 11]

    def _start_waiting(self, event: str, now: int) -> None:
        for delay, use in self.after.pop(event, ()):
            self.due[now + delay].append(use)

    # ── duels ──
    def _fight(self, now: int) -> None:
        for turn in range(2):
            duels = [(a, d) for a in self.attackers for d in self.defenders if self._meet(a, d, now)]
            if not duels:
                return
            self._duel(*self.rng.choice(duels), now, t=now * 1000 + 200 + 350 * turn + self.rng.randrange(350))
            if self.result:
                return

    def _meet(self, a: Fighter, d: Fighter, now: int) -> bool:
        if not self.plan.sees[a.cell][d.cell] or now < a.ready or now < d.ready:
            return False
        sight = SNIPER_SIGHT if "operator" in (a.gun, d.gun) else SIGHT
        chance = REVENGE if now <= a.exposed or now <= d.exposed else ENGAGE
        return self.plan.distance(a.cell, d.cell) <= sight and self.rng.random() < chance

    def _duel(self, a: Fighter, d: Fighter, now: int, t: int) -> None:
        odds = self._power(a, d) - self._power(d, a)
        better, worse = (a, d) if self.rng.random() < 1 / (1 + math.exp(-odds)) else (d, a)
        if self.rng.random() < LETHAL:
            better.ready, better.exposed = now + 1, now + 3
            self._kill(better, worse, t)
        else:
            self._graze(better, worse)
            better.ready = worse.ready = now + 2

    def _power(self, f: Fighter, foe: Fighter) -> float:
        """Everything that helps a player in a duel, as an addition to the log-odds."""
        side = self.match.sides[f.team]
        team = side.team
        if self.plant:
            power = team.hold if f.attacking else team.retake + RETAKE
        else:
            power = team.attack + SITE_TAKE if f.attacking else team.defense
        if not self.kills:
            power += team.opening
        if self.number in PISTOL_ROUNDS:
            power += team.pistol
        far = (self.plan.distance(f.cell, foe.cell) - CLOSE) / (LONG - CLOSE)
        near_power, far_power = GUN_POWER[f.gun]
        power += near_power + (far_power - near_power) * min(max(far, 0.0), 1.0)
        mates = self.attackers if f.attacking else self.defenders
        power += HELPED * sum(self.plan.sees[m.cell][foe.cell] for m in mates if m is not f)
        power += BUSY if f is self.busy else 0.0 if f.moving else STANDING
        return power + f.aim + side.form + SHIELD_POWER[f.shield]

    def _kill(self, killer: Fighter, victim: Fighter, t: int) -> None:
        rng = self.rng
        victim.alive = False
        (self.attackers if victim.attacking else self.defenders).remove(victim)
        health = 100 + victim.shield
        victim.taken += health
        assisters = []
        mates = [m for m in (self.attackers if killer.attacking else self.defenders) if m is not killer]
        if mates and rng.random() < 0.5:
            helper = rng.choices(mates, [2 if m.seat in (1, 2) else 1 for m in mates])[0]
            share = rng.randrange(20, 61)
            helper.assists += 1
            helper.damage += share
            assisters.append(helper.id)
            health -= share
        killer.kills += 1
        killer.damage += health
        weapon = "classic" if rng.random() < 0.03 else killer.gun
        headshot = rng.random() < HEADSHOT_SHARE.get(weapon, 0.36)
        self.match.hit(killer, head=int(headshot or rng.random() < 0.3),
                       body=rng.randrange(2) if headshot else 1 if weapon in SNIPERS else rng.randint(2, 3),
                       leg=int(rng.random() < 0.1))
        self.kills.append({"t": t, "by": killer, "of": victim, "weapon": weapon, "headshot": headshot, "assisters": assisters,
                           "kx": killer.point[0], "ky": killer.point[1], "vx": victim.point[0], "vy": victim.point[1]})
        if victim is self.carrier and not self.plant:
            self._drop_spike(victim.cell)
        self._send_teammate(victim, t // 1000)
        self._after_kill(t)

    def _send_teammate(self, victim: Fighter, now: int) -> None:
        """The nearest teammate goes for the trade."""
        mates = self.attackers if victim.attacking else self.defenders
        steps = self.plan.steps[victim.cell]
        nearest = min(mates, key=lambda m: steps[m.cell], default=None)
        if nearest and steps[nearest.cell] <= 6 and nearest is not self.busy:
            nearest.peek = (now, now + 4, victim.cell)

    def _graze(self, *pair: Fighter) -> None:
        """Both get hurt, nobody dies. Wounds heal before the next duel."""
        for shooter, target in (pair, pair[::-1]):
            damage = self.rng.randrange(15, 71)
            if shooter.grazed + damage <= MAX_GRAZED:
                shooter.grazed += damage
                shooter.damage += damage
                target.taken += damage
                self.match.hit(shooter, head=int(self.rng.random() < 0.2), body=1, leg=int(self.rng.random() < 0.1))

    def _after_kill(self, t: int) -> None:
        if not self.defenders:
            self.result = (True, "opponentEliminated", t)
        elif not self.attackers and not self.plant:
            self.result = (False, "opponentEliminated", t)
        elif self.plant:
            self._decide_retake(t // 1000)
        elif len(self.attackers) <= len(self.defenders) - 3 and self.rng.random() < 0.15:
            self._save(self.attackers)

    # ── the spike ──
    def _drop_spike(self, cell: int) -> None:
        self.busy, self.dropped = None, cell
        if self.attackers:
            self.carrier = min(self.attackers, key=lambda f: self.plan.steps[cell][f.cell])

    def _work_on_spike(self, now: int) -> None:
        """Planting, defusing, and the two ways in which the clock ends a round."""
        t = now * 1000 + self.rng.randrange(900, 1000)
        if self.dropped is not None and self.carrier.cell == self.dropped:
            self.dropped = None
        if self.plant:
            left = self.plant[0] // 1000 + SPIKE_SECONDS - now
            worker = next((d for d in self.defenders if d.cell == self.spike_cell), None)
            if left == 0:
                self.result = (True, "bombExploded", self.plant[0] + SPIKE_SECONDS * 1000)
            elif self._one_more_second(worker, DEFUSE_SECONDS, hurry=left < 11):
                self.defuser = worker.id
                self.result = (False, "bombDefused", t)
            elif left < DEFUSE_SECONDS and not self.busy:
                self._save(self.defenders)
            return
        ready = now >= self.go and self.dropped is None and self.carrier.cell == self.spike_cell
        if self._one_more_second(self.carrier if ready else None, PLANT_SECONDS, hurry=now > 88):
            self._planted(now, t)
        elif now >= ROUND_SECONDS - 1:
            self.result = (False, "timeExpired", ROUND_SECONDS * 1000)

    def _one_more_second(self, worker: Fighter | None, seconds: int, hurry: bool) -> bool:
        """Plant or defuse for a second. Players start only when they see no opponent, or have no time left."""
        if worker is None or not worker.alive:
            self.busy = None
            return False
        if worker is not self.busy:
            foes = self.defenders if worker.attacking else self.attackers
            if not hurry and any(self.plan.sees[worker.cell][foe.cell] for foe in foes):
                return False
            self.busy, self.progress = worker, 0
        self.progress += 1
        return self.progress >= seconds

    def _planted(self, now: int, t: int) -> None:
        self.plant = (t, *self.busy.point, self.busy.id)
        self.busy.points += 1
        self.busy = None
        plan, spike, rng = self.plan, self.spike_cell, self.rng
        guards = [c for c in plan.cells(AROUND_SITE[self.site]) if plan.sees[c][spike] and 2 <= plan.steps[c][spike] <= 9]
        for f in self.attackers:
            f.wait, f.called, f.peek = rng.choice(guards), math.inf, (0, 0, 0)
        hidden = self._hidden_cells()
        start = now + rng.randint(5, 13)
        for f in self.defenders:
            f.wait, f.peek, f.view = rng.choice(hidden), (0, 0, 0), spike
            f.call, f.called = spike, start + rng.randint(0, 2)
        self._start_waiting("plant", now)
        self._decide_retake(now)

    def _decide_retake(self, now: int) -> None:
        if not self.attackers:
            for f in self.defenders:
                f.call, f.called = self.spike_cell, now
        elif len(self.defenders) <= len(self.attackers) - 2 and self.rng.random() < 0.5:
            self._save(self.defenders)

    def _save(self, fighters: list[Fighter]) -> None:
        """Give the round up and keep the guns: stay away from the site."""
        far = sorted(self.plan.cells("DSAB"), key=lambda c: -self.plan.steps[c][self.spike_cell])[:20]
        for f in fighters:
            f.wait, f.called, f.peek = self.rng.choice(far), math.inf, (0, 0, 0)
        self.given_up = self.given_up or fighters is self.attackers


# ───────────────────────── one match on one map ─────────────────────────
HALF = 12
PISTOL_ROUNDS = (1, HALF + 1)
LAST_OF_HALF = (HALF, 2 * HALF)
BUY_PHASE_MS, LONG_BUY_PHASE_MS, AFTER_ROUND_MS = 30_000, 45_000, 7_000


@dataclass
class Side:
    """One of the two teams of a match."""

    team: SampleTeam
    fighters: list[Fighter]
    form: float  # a good or a bad day, and how much the team likes the map
    score: int = 0
    losses: int = 0  # lost rounds in a row in this half

    @property
    def id(self) -> str:
        return TEAM_IDS[self.team.name]


class Match:
    """Plays one map and collects its events the way `extract_series` collects them from a feed."""

    def __init__(self, seed: int, game_id: str, map_name: str, teams: tuple[SampleTeam, SampleTeam],
                 lineups: tuple[tuple[str, ...], tuple[str, ...]], started_ms: int, session: int = 1) -> None:
        self.seed, self.map_name, self.plan = seed, map_name, floor_plan(map_name)
        self.rng = rng = _fixed(seed, "match", game_id)
        self.sides = tuple(
            _side(seed, i, team, lineup, map_name, rng) for i, (team, lineup) in enumerate(zip(teams, lineups, strict=True)))
        self.first_attackers = rng.randrange(2)
        self.game = _GameAcc(id=game_id, session=session)
        self.started_ms = self.clock = started_ms
        self.segments: list[dict] = []
        self.aims: dict[str, dict] = {}  # what the ability supplement adds to a cast
        self.totals: dict[str, Counter] = defaultdict(Counter)

    @property
    def winner(self) -> int | None:
        a, b = (side.score for side in self.sides)
        return (0 if a > b else 1) if max(a, b) > HALF and abs(a - b) >= 2 else None

    def play(self, rounds: int | None = None) -> None:
        """Play to the end, or break off after some rounds."""
        while self.winner is None and len(self.segments) != rounds:
            self._play_round(len(self.segments) + 1)
        self.game.snapshot = self._snapshot()

    def hit(self, shooter: Fighter, **parts: int) -> None:
        self.game.hits[len(self.segments) + 1, shooter.id].update(parts)

    def _play_round(self, number: int) -> None:
        overtime = number > 2 * HALF
        first = self.first_attackers
        attacking = first if number <= HALF or (overtime and number % 2) else 1 - first
        for i, side in enumerate(self.sides):
            if number in PISTOL_ROUNDS:
                side.losses = 0
            for f in side.fighters:
                self._reset(f, i == attacking, number)
            self._shop(side, number)
        started, live = self.clock, self.clock + (LONG_BUY_PHASE_MS if number in PISTOL_ROUNDS else BUY_PHASE_MS)
        self.game.econ[number] = {
            f.id: {"team_id": side.id, "side": f.side, "agent": f.agent, "loadout": f.loadout(), "money": f.money,
                   "items": f.items()} for side in self.sides for f in side.fighters}
        played = Round(self, number, self.sides[attacking].fighters, self.sides[1 - attacking].fighters)
        played.play()
        attackers_won, win_type, decided = played.result
        ended = live + decided + AFTER_ROUND_MS + self.rng.randrange(400)
        plant = played.plant and (live + played.plant[0], *played.plant[1:])
        self.game.rounds[number] = _RoundTimes(started, live, live + decided, ended, plant, played.defuser)
        self._log(played, live)
        winner = attacking if attackers_won else 1 - attacking
        self.segments.append(self._segment(number, winner, win_type, ended - started))
        self._pay(winner, attacking, played)
        self.clock = ended + (60_000 if self.rng.random() < 0.06 else 0)  # sometimes a timeout

    def _reset(self, f: Fighter, attacking: bool, number: int) -> None:
        if number in PISTOL_ROUNDS or number > 2 * HALF:
            f.money, f.gun, f.shield = START_MONEY if number in PISTOL_ROUNDS else OVERTIME_MONEY, "classic", 0
        f.attacking, f.alive, f.moving, f.peek, f.called, f.ready, f.exposed = attacking, True, False, (0, 0, 0), math.inf, 0, -1
        f.kills = f.assists = f.damage = f.taken = f.grazed = 0

    # ── money ──
    def _shop(self, side: Side, number: int) -> None:
        """The team agrees to spend everything, or to save for rifles in the next round."""
        rng, pistol = self.rng, number in PISTOL_ROUNDS
        for f in side.fighters:
            likes_operator = f.operator * (0.4 if f.attacking else 1.0)  # it is a gun for holding a long line
            f.wish = "operator" if rng.random() < likes_operator else f.rifle
        rich = sum(f.money + WEAPON_PRICE[f.gun] >= RIFLE_BUY for f in side.fighters)
        after_pistol_win = number - 1 in PISTOL_ROUNDS and not side.losses
        spend = pistol or number in LAST_OF_HALF or number > 2 * HALF or rich >= 4 or after_pistol_win or rng.random() < 0.2
        if rich >= 4:
            self._share_money(side.fighters)
        keep = 0 if spend else RIFLE_BUY - LOSS_BONUS[min(side.losses, 2)]
        for f in side.fighters:
            self._buy(f, max(0, f.money - keep), pistol)

    @staticmethod
    def _share_money(fighters: list[Fighter]) -> None:
        """Players with money to spare buy a gun for a teammate; handing over the money is the same."""
        for f in fighters:
            for mate in sorted(fighters, key=lambda m: -m.money):
                missing = WEAPON_PRICE[f.wish] + SHIELD_PRICE[50] + 300 - WEAPON_PRICE[f.gun] - f.money
                gift = min(missing, mate.money + WEAPON_PRICE[mate.gun] - RIFLE_BUY, mate.money)
                if mate is not f and gift > 0:
                    mate.money -= gift
                    f.money += gift

    def _buy(self, f: Fighter, budget: int, pistol: bool) -> None:
        rng, left = self.rng, budget
        wishes = [f.wish, f.rifle, "bulldog", "spectre", "stinger", "sheriff", "ghost"]
        if pistol:
            wishes = [rng.choice(("ghost", "frenzy", "sheriff", "classic", "classic"))]
        for gun in wishes:
            price = WEAPON_PRICE[gun]
            if price <= WEAPON_PRICE[f.gun]:
                break  # the gun from the last round is as good
            if price + (0 if gun in SIDEARMS else SHIELD_PRICE[25]) <= left:
                f.gun = gun
                left -= price
                break
        for shield in (50, 25):
            if f.shield < shield and SHIELD_PRICE[shield] <= left:
                f.shield = shield
                left -= SHIELD_PRICE[shield]
        f.utility = min(left // 100 * 100, rng.randrange(300, 901, 100))
        f.money -= budget - left + f.utility

    def _pay(self, winner: int, attacking: int, played: Round) -> None:
        for i, side in enumerate(self.sides):
            side.score += i == winner
            side.losses = 0 if i == winner else side.losses + 1
            for f in side.fighters:
                income = 3000 if i == winner else LOSS_BONUS[min(side.losses - 1, 2)]
                if i != winner and f.alive and played.result[1] in ("timeExpired", "bombExploded"):
                    income = 1000  # who saves the gun and lets the clock run gets less
                planted = 300 if played.plant and i == attacking else 0
                f.money = min(MAX_MONEY, f.money + income + planted + 200 * f.kills)
                f.points += f.kills + (not f.alive) + (self.rng.random() < 0.2)
                if not f.alive:
                    f.gun, f.shield = "classic", 0

    # ── the log ──
    def _log(self, played: Round, live: int) -> None:
        """Give the events of a round their ids and their place in the game."""
        game, number = self.game, played.number
        for kill in played.kills:
            killer, victim = kill.pop("by"), kill.pop("of")
            game.kills.append({
                **kill, "id": f"{game.id}-k{len(game.kills) + 1:03d}", "round": number, "t": live + kill["t"],
                "killer": killer.id, "victim": victim.id, "killer_side": killer.side,
                "killer_team": self.sides[killer.team].id, "victim_team": self.sides[victim.team].id})
        for cast in sorted(played.casts, key=lambda c: c["t"]):
            cast_id, player = f"{game.id}-c{len(game.casts) + 1:04d}", cast["by"]
            position = {"x": cast["x"], "y": cast["y"]}
            game.casts.append({"id": cast_id, "round": number, "t": live + cast["t"], "player": player.id, "side": player.side,
                               "team": self.sides[player.team].id, "ability": cast["ability"], **position})
            self.aims[cast_id] = {"slot": cast["slot"], "quality": "ok",
                                  "interpolated": {"position": {**position, "z": 0.0}, "view": cast["view"]}}

    def _segment(self, number: int, winner: int, win_type: str, duration_ms: int) -> dict:
        """The round as the snapshot of a GRID feed describes it."""
        teams = []
        for i, side in enumerate(self.sides):
            players = []
            for f in side.fighters:
                stats = {"kills": f.kills, "deaths": int(not f.alive), "killAssistsGiven": f.assists, "damageDealt": f.damage}
                self.totals[f.id].update(stats, damageTaken=f.taken)
                players.append({"id": f.id, **stats})
            teams.append({"id": side.id, "side": side.fighters[0].side, "won": i == winner,
                          "winType": win_type if i == winner else "", "players": players})
        return {"type": "round", "sequenceNumber": number, "duration": _iso_duration(duration_ms), "teams": teams}

    def _snapshot(self) -> dict:
        weapons: dict[str, Counter] = defaultdict(Counter)
        for kill in self.game.kills:
            weapons[kill["killer"]][kill["weapon"]] += 1
        teams = []
        for i, side in enumerate(self.sides):
            players = [{"id": f.id, "character": {"id": f.agent}, "weaponKills": dict(weapons[f.id]), **self.totals[f.id]}
                       for f in side.fighters]
            teams.append({"id": side.id, "won": i == self.winner, "score": side.score, "players": players,
                          "kills": sum(p["kills"] for p in players), "deaths": sum(p["deaths"] for p in players)})
        (min_x, min_y), (max_x, max_y) = ORIGIN, self.plan.corner
        return {"map": {"bounds": {"min": {"x": min_x, "y": min_y}, "max": {"x": max_x, "y": max_y}}},
                "duration": _iso_duration(self.clock - self.started_ms), "teams": teams, "segments": self.segments}


def _side(seed: int, i: int, team: SampleTeam, lineup: tuple[str, ...], map_name: str, rng: random.Random) -> Side:
    fighters = [_fighter(seed, i, seat, name, map_name, rng) for seat, name in enumerate(lineup)]
    # Players of one team differ in aim, but how good the team is follows only from the strengths in TEAMS.
    average = sum(f.aim for f in fighters) / len(fighters)
    return Side(team, fighters, form=_comfort(seed, team.name, map_name) + rng.gauss(0, 0.05) - average)


def _comfort(seed: int, team: str, map_name: str) -> float:
    """How much a team likes a map: it decides which maps it picks and helps in every duel there."""
    return _fixed(seed, "comfort", team, map_name).gauss(0, 0.05)


def _iso_duration(ms: int) -> str:
    return f"PT{ms // 60_000}M{ms % 60_000 / 1000:.3f}S"


# ───────────────────────── the seasons ─────────────────────────
@dataclass
class SampleSeries:
    id: str
    event: SampleEvent
    stage: str
    start: datetime
    best_of: int
    teams: tuple[SampleTeam, SampleTeam]
    matches: list[Match] = field(default_factory=list)  # in the order of play

    def maps_won(self) -> tuple[int, int]:
        wins = Counter(m.winner for m in self.matches)
        return wins[0], wins[1]

    def rows(self, trade_window_ms: int = 5000) -> dict:
        """The same dictionary that `extract_series` returns for the feed of a real series."""
        out: dict = {
            "series": {"format": f"best-of-{self.best_of}", "sessions": self.matches[-1].game.session,
                       "events": sum(len(m.game.kills) + len(m.game.casts) for m in self.matches),
                       "reversed_events": 0, "rolled_back": [], "low_rate_positions": self.event.low_rate},
            "game": [], **{table: [] for table in FACT_COLUMNS}}
        for match in self.matches:
            _emit_game(match.game, out, trade_window_ms, {"by_event": match.aims, "extra": []})
        return out


def season(seed: int) -> Iterator[SampleSeries]:
    """Every series of every event, in the order of the calendar."""
    numbers = count(1)
    for event in EVENTS:
        yield from _play_event(seed, event, numbers)


def _play_event(seed: int, event: SampleEvent, numbers: Iterator[int]) -> Iterator[SampleSeries]:
    """A group stage, then a knockout of the best teams: who meets there depends on the results."""
    teams = [t for t in TEAMS if t.circuit == event.circuit]
    _fixed(seed, "draw", event.name).shuffle(teams)
    groups = [teams[i::event.groups] for i in range(event.groups)]
    first_day = datetime.fromisoformat(event.first_day).replace(tzinfo=UTC)
    weekends = (first_day + timedelta(weeks=week) for week in count())

    def play(stage: str, pairs: Iterable[tuple[SampleTeam, SampleTeam]]) -> Iterator[SampleSeries]:
        weekend = next(weekends)
        for slot, pair in enumerate(pairs):
            start = weekend + timedelta(days=slot // 2, hours=16 + 3 * (slot % 2))
            yield _play_series(seed, next(numbers), event, stage, start, 5 if stage == "Final" else 3, pair)

    points: Counter = Counter()
    for match_day in zip(*(_round_robin(group) for group in groups), strict=True):
        for series in play("Group Stage", [pair for pairs in match_day for pair in pairs]):
            won = series.maps_won()
            for i, team in enumerate(series.teams):
                points[team.name] += won[i] - won[1 - i] + (100 if won[i] > won[1 - i] else 0)
            yield series
    tables = [sorted(group, key=lambda t: -points[t.name]) for group in groups]
    left = [team for rank in zip(*tables, strict=True) for team in rank][:event.finalists]
    while len(left) > 1:
        winners = []
        for series in play(KNOCKOUT_STAGES[len(left)], [(left[i], left[-1 - i]) for i in range(len(left) // 2)]):
            won = series.maps_won()
            winners.append(series.teams[won[1] > won[0]])
            yield series
        left = winners


def _round_robin(teams: list[SampleTeam]) -> Iterator[list[tuple[SampleTeam, SampleTeam]]]:
    """Match days on which everyone plays, until everyone has met."""
    order = list(teams)
    for _ in range(len(order) - 1):
        yield [(order[i], order[-1 - i]) for i in range(len(order) // 2)]
        order.insert(1, order.pop())


def _play_series(seed: int, number: int, event: SampleEvent, stage: str, start: datetime, best_of: int,
                 teams: tuple[SampleTeam, SampleTeam]) -> SampleSeries:
    rng = _fixed(seed, "series", number)
    series = SampleSeries(f"{SAMPLE_PREFIX}s{number:03d}", event, stage, start, best_of, teams)
    lineups = tuple(_lineup(team, start) for team in teams)
    maps = _pick_maps(rng, seed, event.maps, teams, best_of)
    breaks_off = number % BROKEN_OFF_EVERY == 0
    clock = int(start.timestamp() * 1000) + rng.randrange(300_000, 900_000)
    while max(series.maps_won()) <= best_of // 2:
        match = Match(seed, f"{SAMPLE_PREFIX}g{number:03d}-{len(series.matches) + 1}", maps[sum(series.maps_won())],
                      teams, lineups, clock, session=2 if breaks_off and series.matches else 1)
        match.play(rounds=9 if breaks_off and not series.matches else None)
        series.matches.append(match)
        clock = match.clock + rng.randrange(420_000, 900_000)
    return series


def _lineup(team: SampleTeam, day: datetime) -> tuple[str, ...]:
    players = list(team.players)
    for since, name, old, new in LINEUP_CHANGES:
        if name == team.name and since <= day.date().isoformat():
            players[players.index(old)] = new
    return tuple(players)


def _pick_maps(rng: random.Random, seed: int, pool: tuple[str, ...], teams: tuple[SampleTeam, SampleTeam],
               count: int) -> list[str]:
    """The teams pick in turns, each the map that it likes best on that day. Chance decides the last one."""
    left, picked = list(pool), []
    for turn in range(count - 1):
        team = teams[turn % 2].name
        likes = {m: _comfort(seed, team, m) + rng.gauss(0, 0.06) for m in left}
        picked.append(max(left, key=likes.__getitem__))
        left.remove(picked[-1])
    return [*picked, rng.choice(left)]


# ───────────────────────── into the database ─────────────────────────
def stored_kinds(conn: psycopg.Connection) -> set[str]:
    """What the database holds: {"real"}, {"sample"}, both, or nothing."""
    ids = " UNION ALL ".join(f"SELECT id FROM {table}" for table in ("series", "game", "team", "player"))
    with conn.cursor() as cur:
        cur.execute(f"SELECT DISTINCT starts_with(id, %s) FROM ({ids}) AS stored", (SAMPLE_PREFIX,))
        return {"sample" if is_sample else "real" for (is_sample,) in cur.fetchall()}


def write_sample(database_url: str, seed: int, trade_window_ms: int) -> dict[str, int]:
    """Replace the sample in the database, in one transaction. The caller has checked that it holds no real data."""
    played = list(season(seed))
    engine = create_engine(database_url)
    with engine.begin() as connection:
        conn = connection.connection.driver_connection  # psycopg, in the same transaction
        _delete_sample(conn)
        with tempfile.TemporaryDirectory() as folder:
            _write_meta(Path(folder), played)
            counts = Counter(load_meta(connection, Path(folder)))
        for series in played:
            counts.update(load_series(conn, series.id, series.rows(trade_window_ms)))
        _write_callouts(conn)
        derive_sites(conn)
        derive_zones(conn)
        with conn.cursor() as cur:
            for table in FACT_COLUMNS:
                cur.execute(f'ANALYZE "{table}"')
            # Recorded as a run so the API's response cache (keyed on runs) refreshes.
            cur.execute("INSERT INTO ingest_run (status, series_ok, series_failed, finished_at, notes) "
                        "VALUES ('ok', %s, 0, clock_timestamp(), %s)", (len(played), f"fictional sample, seed {seed}"))
    engine.dispose()
    return dict(counts)


def _delete_sample(conn: psycopg.Connection) -> None:
    with conn.cursor() as cur:
        for table in DELETE_ORDER:
            cur.execute(f'DELETE FROM "{table}" WHERE starts_with(game_id, %s)', (SAMPLE_PREFIX,))
        for table in ("game", "series", "player", "team"):
            cur.execute(f'DELETE FROM "{table}" WHERE starts_with(id, %s)', (SAMPLE_PREFIX,))
        for table in ("map_callout", "map_geometry"):
            cur.execute(f'DELETE FROM "{table}" WHERE map = ANY(%s)', (list(PLANS),))


def _write_callouts(conn: psycopg.Connection) -> None:
    with conn.cursor() as cur:
        for name in PLANS:
            cur.execute("INSERT INTO map_geometry (map, display_name) VALUES (%s, %s)", (name, name.capitalize()))
            cur.executemany("INSERT INTO map_callout (map, super_region, region, x, y) VALUES (%s, %s, %s, %s, %s)",
                            [(name, *callout, *floor_plan(name).callout(room)) for room, callout in ROOMS.items()])


def _write_meta(folder: Path, played: list[SampleSeries]) -> None:
    """The metadata files of a data package, so that `load_meta` reads the sample like the real data."""
    seen: dict[str, list[SampleSeries]] = defaultdict(list)  # team or player name -> series
    latest_team: dict[str, str] = {}  # player name -> team id
    for series in played:
        for team in series.teams:
            lineup = _lineup(team, series.start)
            latest_team.update(dict.fromkeys(lineup, TEAM_IDS[team.name]))
            for name in (team.name, *lineup):
                seen[name].append(series)

    def dates(name: str) -> dict:
        return {"series_count": len(seen[name]), "first_seen": seen[name][0].start.isoformat(),
                "last_seen": seen[name][-1].start.isoformat()}

    _write_csv(folder / "meta" / "teams.csv", [
        {"team_id": TEAM_IDS[t.name], "name": t.name, "other_names": "", **dates(t.name),
         "events": ";".join(dict.fromkeys(s.event.name for s in seen[t.name]))} for t in TEAMS if t.name in seen])
    _write_csv(folder / "meta" / "players.csv", [
        {"player_id": PLAYER_IDS[name], "name": name, "other_names": "", "latest_team_id": team, **dates(name)}
        for name, team in latest_team.items()])
    _write_csv(folder / "meta" / "characters.csv", [{"character_id": agent, "name": agent} for agent in ABILITIES])
    _write_csv(folder / "meta" / "games.csv", [row for series in played for row in _game_rows(series)])
    _write_csv(folder / "val" / "series.csv", [
        {"series_id": s.id, "event": s.event.name, "stage": s.stage, "scheduled_start": s.start.isoformat(),
         "ability_supplement": "sample"} for s in played])


def _game_rows(series: SampleSeries) -> list[dict]:
    team_ids = [TEAM_IDS[t.name] for t in series.teams]
    numbers: Counter = Counter()  # every session counts its maps from 1
    rows = []
    for match in series.matches:
        numbers[match.game.session] += 1
        rows.append({
            "series_id": series.id, "game_id": match.game.id, "session": match.game.session,
            "game_number": numbers[match.game.session], "map": match.map_name, "patch": series.event.patch,
            "started_at": datetime.fromtimestamp(match.started_ms / 1000, tz=UTC).isoformat(),
            "winner_team_id": "" if match.winner is None else team_ids[match.winner],
            "team1_id": team_ids[0], "team2_id": team_ids[1], "session_valid": match.winner is not None})
    return rows


def _write_csv(path: Path, rows: list[dict]) -> None:
    path.parent.mkdir(exist_ok=True)
    with open(path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, ["title", *rows[0]])
        writer.writeheader()
        writer.writerows({"title": "val", **row} for row in rows)
