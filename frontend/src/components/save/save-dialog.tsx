"use client";

import { Suspense, useState, type ReactElement, type ReactNode } from "react";
import { Dialog, DialogTrigger } from "@/components/ui/dialog";
import { useOnRoot } from "@/lib/on-root";
import { loadFaces } from "@/lib/sheet/faces";

/**
 * A button that opens the window for saving (save-window.tsx). `children` is that window with its sheets. It is not part
 * of the page before somebody comes near the button: `load` gets it, so that it is there with the click.
 */
export function SaveDialog({ button, load, children }: { button: ReactElement; load: () => Promise<unknown>; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  /** Stays true, so that the window can also leave. */
  const [used, setUsed] = useState(false);
  useOnRoot("room", open ? "sheets" : undefined);
  const prepare = () => {
    void load();
    void loadFaces().catch(() => {});
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setUsed(true);
      }}
    >
      <DialogTrigger asChild onPointerEnter={prepare} onFocus={prepare}>
        {button}
      </DialogTrigger>
      {used && <Suspense>{children}</Suspense>}
    </Dialog>
  );
}
