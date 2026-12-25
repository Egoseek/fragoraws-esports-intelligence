/** Round-metric labels and definitions (mirrors backend app/services/rounds.py and docs/METHODOLOGY.md). */
export const ROUND_METRICS: { key: string; label: string; def: string }[] = [
  { key: "round_win", label: "Round win rate", def: "Rounds won ÷ rounds played." },
  { key: "atk_round_win", label: "Attack round win rate", def: "Rounds won on attack ÷ attack rounds." },
  { key: "def_round_win", label: "Defense round win rate", def: "Rounds won on defense ÷ defense rounds." },
  { key: "pistol_win", label: "Pistol win rate", def: "Rounds won ÷ pistol rounds: the first round of the map and the first one after the sides change." },
  { key: "eco_win", label: "Low-buy win rate", def: "Rounds won when the team was on an eco or semi-eco: a loadout below 10,000 credits at the end of the buy phase." },
  { key: "full_buy_win", label: "Full-buy win rate", def: "Rounds won when the team's loadout was at least 20,000 credits." },
  { key: "anti_eco_win", label: "Anti-eco win rate", def: "Rounds won when the team had a full buy and the opponent was on an eco or semi-eco." },
  { key: "first_kill_rate", label: "First-kill share", def: "Rounds in which this team got the first kill ÷ rounds with a kill." },
  { key: "fk_conversion", label: "Win rate after first kill", def: "Rounds won when this team got the first kill." },
  { key: "fd_recovery", label: "Win rate after first death", def: "Rounds won when the opponent got the first kill." },
  { key: "plant_rate", label: "Plant rate on attack", def: "Attack rounds with a spike plant ÷ attack rounds. A plant after the round was already won does not count." },
  { key: "post_plant_win", label: "Post-plant win rate", def: "Attack rounds won after planting ÷ attack rounds with a plant." },
  { key: "retake_win", label: "Retake win rate", def: "Defense rounds won after the opponent planted ÷ defense rounds with a plant." },
];

export const METRIC_LABEL: Record<string, string> = Object.fromEntries(ROUND_METRICS.map((m) => [m.key, m.label]));

export const METRIC_DEF: Record<string, string> = Object.fromEntries(ROUND_METRICS.map((m) => [m.key, m.def]));

export const STRENGTH_METHOD =
  "A metric is flagged only when the 90% interval of the team's rate does not reach the average of its own circuit (VCT or Game Changers), with at least 20 rounds. The interval is widened, because rounds on one map are related. Everything else is not clearly different from average, which is not a weakness.";

/** What counts and what does not in a metric's list of rounds. */
export const METRIC_OUTCOMES: Record<string, { success: string; failure: string }> = {
  first_kill_rate: { success: "First kill", failure: "First death" },
  plant_rate: { success: "Planted", failure: "Not planted" },
};
export const ROUND_OUTCOME = { success: "Won", failure: "Lost" };
