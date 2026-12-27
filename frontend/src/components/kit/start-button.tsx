import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { isSecondClick } from "@/lib/clicks";

/** The button that sets the robot, or the AI, to work. Only a click that was meant for it counts. */
export function StartButton({ onStart, ...props }: Omit<ComponentProps<typeof Button>, "onClick"> & { onStart: () => void }) {
  return <Button {...props} onClick={(e) => !isSecondClick(e) && onStart()} />;
}
