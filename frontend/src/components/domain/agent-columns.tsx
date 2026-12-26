import type { ReactNode } from "react";
import { ROLE_ORDER } from "@/lib/agents";
import { cn } from "@/lib/utils";
import { ScopedLink } from "./links";

export type AgentEntry = { key: string; name: string; role: string | null; /** Length of the bar. */ value: number; figure: ReactNode; sub: ReactNode; href?: string };

/** Agents side by side in the four roles, each with its figure and a thin bar. All bars share one scale; the longest one is white. */
export function AgentColumns({ agents, className }: { agents: AgentEntry[]; className?: string }) {
  const top = Math.max(1e-9, ...agents.map((a) => a.value));
  const known = ROLE_ORDER as readonly string[];
  const groups = [...ROLE_ORDER.map((role) => ({ title: `${role}s`, list: agents.filter((a) => a.role === role) })), { title: "Without a role in the data", list: agents.filter((a) => !a.role || !known.includes(a.role)) }].filter((g) => g.list.length > 0);
  return (
    <div className={cn("grid gap-x-[calc(var(--g)*2)] gap-y-9 sm:grid-cols-2 wide:grid-cols-4", className)}>
      {groups.map((g) => (
        <div key={g.title} className="min-w-0 print:break-inside-avoid">
          <h3 className="border-b border-line pb-2 text-[0.9375rem] font-semibold">{g.title}</h3>
          <ul>
            {g.list.map((a) => (
              <li key={a.key} className={cn("relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 border-b border-border pt-2 pb-3", a.href && "hover:bg-card")}>
                <span className="min-w-0">
                  <span className="block truncate text-[1.0625rem] leading-tight font-semibold">
                    {a.href ? (
                      <ScopedLink href={a.href} className="after:absolute after:inset-0">
                        {a.name}
                      </ScopedLink>
                    ) : (
                      a.name
                    )}
                  </span>
                  <span className="block text-xs leading-snug text-muted-foreground">{a.sub}</span>
                </span>
                <span className="type-figure text-[2rem]">{a.figure}</span>
                <i data-grow="right" className={cn("absolute -bottom-px left-0 h-[5px]", a.value === top ? "bg-foreground" : "bg-[#646c78]")} style={{ width: `${((a.value / top) * 100).toFixed(1)}%` }} aria-hidden />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
