import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { field } from "./input";

function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea data-slot="textarea" className={cn(field, "field-sizing-content min-h-20 py-2.5 text-base leading-snug", className)} {...props} />;
}

export { Textarea };
