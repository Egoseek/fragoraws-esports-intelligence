import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** The look of every field that takes text: a raised block without a frame. The focus shows as a white outline. */
export const field =
  "w-full min-w-0 bg-muted px-3 text-foreground outline-offset-0 placeholder:text-faint hover:bg-accent focus-visible:outline-2 focus-visible:outline-foreground disabled:pointer-events-none disabled:text-faint aria-invalid:outline-2 aria-invalid:outline-bad";

function Input({ className, ...props }: ComponentProps<"input">) {
  return <input data-slot="input" className={cn(field, "h-9 text-base", className)} {...props} />;
}

export { Input };
