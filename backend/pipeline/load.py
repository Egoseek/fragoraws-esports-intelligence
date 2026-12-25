"""Write one series' extracted rows into PostgreSQL (idempotent: delete, then COPY)."""
from __future__ import annotations

from datetime import UTC, datetime

import psycopg
from psycopg.types.json import Jsonb

FACT_COLUMNS: dict[str, tuple[str, ...]] = {
    "game_team": ("game_id", "team_id", "opponent_id", "won", "score", "starting_side", "atk_rounds_won",
                  "atk_rounds_played", "def_rounds_won", "def_rounds_played", "pistols_won", "pistols_played",
                  "kills", "deaths", "first_kills", "plants", "composition"),
    "game_player": ("game_id", "player_id", "team_id", "agent_id", "rounds", "kills", "deaths", "assists", "damage",
                    "damage_taken", "first_kills", "first_deaths", "kast_rounds", "traded_deaths", "trade_kills",
                    "hs_kills", "head_hits", "body_hits", "leg_hits", "multikills_2", "multikills_3",
                    "multikills_4", "multikills_5", "operator_kills", "operator_rounds", "plants", "defuses",
                    "casts", "weapon_kills"),
    "round": ("game_id", "round_number", "winner_team_id", "win_type", "attacker_team_id", "defender_team_id",
              "started_at", "live_at", "decided_ms", "duration_ms", "atk_loadout", "def_loadout", "atk_buy", "def_buy",
              "first_kill_player_id", "first_death_player_id", "first_kill_team_id", "first_kill_ms", "planted",
              "plant_ms", "plant_x", "plant_y", "planter_id", "site"),
    "round_player": ("game_id", "round_number", "player_id", "team_id", "side", "agent_id", "loadout", "money",
                     "primary_weapon", "has_operator", "kills", "deaths", "assists", "damage", "survived",
                     "traded", "kast"),
    "kill": ("id", "game_id", "round_number", "occurred_at", "t_ms", "killer_id", "victim_id", "killer_team_id",
             "victim_team_id", "killer_side", "weapon", "is_first_kill", "headshot", "traded", "is_trade",
             "after_plant", "killer_x", "killer_y", "victim_x", "victim_y"),
    "ability_cast": ("id", "game_id", "round_number", "occurred_at", "t_ms", "phase", "player_id", "team_id",
                     "side", "agent_id", "ability", "slot", "in_grid", "x", "y", "z", "view_x", "view_y",
                     "view_z", "pos_source", "pos_quality"),
}
# Child tables first so deletes never violate foreign keys.
DELETE_ORDER = ("ability_cast", "kill", "round_player", "round", "game_player", "game_team")
JSON_COLUMNS = {"weapon_kills"}


def load_series(conn: psycopg.Connection, series_id: str, rows: dict) -> dict[str, int]:
    """Replace all fact rows of one series. Caller owns the transaction."""
    with conn.cursor() as cur:
        cur.execute("SELECT id FROM game WHERE series_id = %s", (series_id,))
        known_games = {r[0] for r in cur.fetchall()}
        for table in DELETE_ORDER:
            cur.execute(f'DELETE FROM "{table}" WHERE game_id = ANY(%s)', (list(known_games),))

        counts: dict[str, int] = {}
        skipped_games = sorted({g["id"] for g in rows["game"]} - known_games)
        for table, cols in FACT_COLUMNS.items():
            data = [r for r in rows[table] if r["game_id"] in known_games]
            counts[table] = len(data)
            if not data:
                continue
            col_sql = ", ".join(f'"{c}"' for c in cols)
            with cur.copy(f'COPY "{table}" ({col_sql}) FROM STDIN') as cp:
                for r in data:
                    cp.write_row(tuple(Jsonb(r[c]) if c in JSON_COLUMNS else r[c] for c in cols))

        for g in rows["game"]:
            if g["id"] not in known_games:
                continue
            cur.execute(
                """UPDATE game SET duration_s=%s, rounds_played=%s, map_min_x=%s, map_min_y=%s,
                   map_max_x=%s, map_max_y=%s WHERE id=%s""",
                (g["duration_s"], g["rounds_played"], g["map_min_x"], g["map_min_y"],
                 g["map_max_x"], g["map_max_y"], g["id"]),
            )
        s = rows["series"]
        cur.execute(
            "UPDATE series SET format=%s, low_rate_positions=%s, ingested_at=%s WHERE id=%s",
            (s["format"], s["low_rate_positions"], datetime.now(UTC), series_id),
        )
    counts["skipped_games"] = len(skipped_games)
    return counts
