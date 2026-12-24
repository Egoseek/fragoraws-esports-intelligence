"""Static game knowledge and metric definitions shared by the pipeline and the API.

Nothing here is read from the GRID data: it is public VALORANT reference
information (agent roles, weapon classes) plus our documented metric thresholds.
See docs/METHODOLOGY.md.
"""

# Agent roles as published by Riot. None = not classified (we do not guess).
AGENT_ROLES: dict[str, str | None] = {
    "astra": "Controller", "brimstone": "Controller", "clove": "Controller", "harbor": "Controller",
    "omen": "Controller", "viper": "Controller",
    "iso": "Duelist", "jett": "Duelist", "neon": "Duelist", "phoenix": "Duelist", "raze": "Duelist",
    "reyna": "Duelist", "waylay": "Duelist", "yoru": "Duelist",
    "breach": "Initiator", "fade": "Initiator", "gekko": "Initiator", "kay/o": "Initiator",
    "skye": "Initiator", "sova": "Initiator", "tejo": "Initiator",
    "chamber": "Sentinel", "cypher": "Sentinel", "deadlock": "Sentinel", "killjoy": "Sentinel",
    "sage": "Sentinel", "vyse": "Sentinel", "veto": "Sentinel",
    "miks": None,
}

SIDEARMS = {"classic", "shorty", "frenzy", "ghost", "sheriff", "bandit"}
WEAPON_CLASS: dict[str, str] = {
    **{w: "sidearm" for w in SIDEARMS},
    "stinger": "smg", "spectre": "smg",
    "bucky": "shotgun", "judge": "shotgun",
    "bulldog": "rifle", "guardian": "rifle", "phantom": "rifle", "vandal": "rifle",
    "marshal": "sniper", "outlaw": "sniper", "operator": "sniper",
    "ares": "heavy", "odin": "heavy",
    "melee": "melee", "knife": "melee",
}
SNIPERS = {"marshal", "outlaw", "operator"}
# Approximate shop prices, used only to rank inventory items when picking a primary weapon.
WEAPON_PRICE: dict[str, int] = {
    "classic": 0, "shorty": 300, "frenzy": 450, "ghost": 500, "bandit": 600, "sheriff": 800,
    "stinger": 1100, "spectre": 1600, "bucky": 850, "judge": 1850, "bulldog": 2050,
    "guardian": 2250, "phantom": 2900, "vandal": 2900, "marshal": 950, "outlaw": 2400,
    "operator": 4700, "ares": 1600, "odin": 3200,
}

# Team loadout value at the end of freezetime → buy type. Pistol rounds are labelled separately.
BUY_THRESHOLDS = ((5000, "eco"), (10000, "semi-eco"), (20000, "semi-buy"))
FULL_BUY = "full-buy"


def buy_type(team_loadout: int | None, round_number: int) -> str | None:
    if round_number in (1, 13):
        return "pistol"
    if team_loadout is None:
        return None
    for limit, label in BUY_THRESHOLDS:
        if team_loadout < limit:
            return label
    return FULL_BUY


def primary_weapon(item_ids: list[str]) -> str | None:
    """Most valuable non-sidearm gun in an inventory, else the best sidearm."""
    guns = [i for i in item_ids if i in WEAPON_PRICE]
    if not guns:
        return None
    primaries = [g for g in guns if g not in SIDEARMS]
    pool = primaries or guns
    return max(pool, key=lambda g: WEAPON_PRICE[g])


def circuit_for_event(event: str) -> str:
    """'gc' for Game Changers events, 'vct' for VCT Americas / Masters."""
    return "gc" if "game changers" in event.lower() else "vct"


# Number of bomb sites per map, used to cluster plant positions into sites.
MAP_SITE_COUNT: dict[str, int] = {"haven": 3, "lotus": 3}
DEFAULT_SITE_COUNT = 2
