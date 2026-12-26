import { MessageSquareText, ShieldHalf, Swords, UserRound, type LucideIcon } from "lucide-react";
import type { ReportKind } from "@/lib/assistant";

/** The four reports of the assistant, in the order in which they are offered. */
export const REPORT_KINDS: { kind: ReportKind; icon: LucideIcon; name: string; about: string }[] = [
  { kind: "team", icon: ShieldHalf, name: "Team report", about: "One team: strengths and weaknesses, maps, players." },
  { kind: "player", icon: UserRound, name: "Player report", about: "One player: habits, agents, sides, clutches." },
  { kind: "compare", icon: Swords, name: "Matchup", about: "Two teams: where they meet and what is clearly different." },
  { kind: "question", icon: MessageSquareText, name: "Ask a question", about: "Your own question about the matches in this app." },
];
