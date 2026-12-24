/** Round-metric labels and definitions (mirrors backend app/services/rounds.py and docs/METHODOLOGY.md). */
export const ROUND_METRICS: { key: string; label: string; def: string }[] = [
  { key: "round_win", label: "Round win rate", def: "Rounds won ÷ rounds played." },
  { key: "atk_round_win", label: "Attack round win", def: "Rounds won on attack ÷ attack rounds." },
  { key: "def_round_win", label: "Defense round win", def: "Rounds won on defense ÷ defense rounds." },
  { key: "pistol_win", label: "Pistol rounds", def: "Win rate in the 1st and 13th rounds actually played." },
  { key: "eco_win", label: "Eco / semi-eco rounds", def: "Win rate when the team's loadout at the end of the buy phase was below 10,000 credits." },
  { key: "full_buy_win", label: "Full-buy rounds", def: "Win rate when the team's loadout was at least 20,000 credits." },
  { key: "anti_eco_win", label: "Anti-eco conversion", def: "Win rate when the team full-bought and the opponent was on eco / semi-eco." },
  { key: "first_kill_rate", label: "Opening kill share", def: "Share of rounds (with a kill) in which this team got the first kill." },
  { key: "fk_conversion", label: "First-blood conversion", def: "Win rate in rounds where the team got the first kill." },
  { key: "fd_recovery", label: "First-death recovery", def: "Win rate in rounds where the opponent got the first kill." },
  { key: "plant_rate", label: "Plant rate", def: "Share of attack rounds with a spike plant." },
  { key: "post_plant_win", label: "Post-plant win", def: "Win rate in attack rounds where the spike was planted." },
  { key: "retake_win", label: "Retake win", def: "Win rate on defense after the opponent planted." },
];

export const METRIC_LABEL: Record<string, string> = Object.fromEntries(ROUND_METRICS.map((m) => [m.key, m.label]));

export const STRENGTH_METHOD =
  "A metric is flagged only when the 90% Wilson confidence interval of the team's rate excludes the league rate for the same scope (minimum 20 rounds). Everything else is 'not distinguishable from league average', not a weakness.";
