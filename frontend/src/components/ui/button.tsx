import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** The white block is the one thing to do next. Everything else is an outline or plain text. */
const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center gap-2 text-sm font-semibold whitespace-nowrap select-none disabled:pointer-events-none disabled:bg-muted disabled:text-faint [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-foreground text-ink hover:bg-mid",
        outline: "ring-1 ring-line ring-inset hover:bg-accent aria-expanded:bg-accent",
        secondary: "bg-muted hover:bg-accent aria-expanded:bg-accent",
        ghost: "text-muted-foreground hover:bg-accent hover:text-foreground aria-expanded:bg-accent aria-expanded:text-foreground",
        destructive: "ring-2 ring-bad ring-inset hover:bg-bad hover:text-ink",
        link: "h-auto px-0 underline-offset-3 hover:underline",
      },
      size: {
        default: "h-9 px-3.5",
        sm: "h-7.5 px-2.5",
        lg: "h-11 px-5 text-base",
        icon: "size-9",
        "icon-sm": "size-7.5",
      },
    },
    compoundVariants: [{ variant: "link", className: "h-auto px-0" }],
    defaultVariants: { variant: "default", size: "default" },
  },
);

function Button({ className, variant, size, asChild = false, ...props }: ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "button";
  return <Comp data-slot="button" className={cn(buttonVariants({ variant, size, className }))} {...props} />;
}

export { Button, buttonVariants };
