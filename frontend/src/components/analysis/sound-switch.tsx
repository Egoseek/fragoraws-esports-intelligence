"use client";

import { Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { turnSound, useSoundOn } from "@/lib/robot/sound-switch";

/** Turns the sound of the robot off and on. The browser remembers it. */
export function SoundSwitch() {
  const on = useSoundOn();
  return (
    <Button variant="ghost" size="icon-sm" className="-mr-3 phone:ml-auto" aria-pressed={on} aria-label="Sound" title={on ? "Turn the sound off" : "Turn the sound on"} onClick={() => turnSound(!on)}>
      {on ? <Volume2 /> : <VolumeX />}
    </Button>
  );
}
