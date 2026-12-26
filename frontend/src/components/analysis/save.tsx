"use client";

import { Download } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogTrigger } from "@/components/ui/dialog";
import type { Analysis } from "@/lib/analysis/data";
import { useOnRoot } from "@/lib/on-root";
import { loadFaces } from "@/lib/sheet/faces";

const loadSheets = () => import("./save-sheets");
const SaveSheets = lazy(loadSheets);

/** So that the sheets are there with the click. */
function prepare() {
  void loadSheets();
  void loadFaces().catch(() => {});
}

/** The result as a file: a picture for the chat of the team, or a sheet of paper. */
export function SaveResult({ a }: { a: Analysis }) {
  const [open, setOpen] = useState(false);
  /** Stays true, so that the sheets can also leave. */
  const [used, setUsed] = useState(false);
  useOnRoot("room", open ? "sheets" : undefined);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setUsed(true);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" onPointerEnter={prepare} onFocus={prepare}>
          <Download /> Save the result
        </Button>
      </DialogTrigger>
      {used && (
        <Suspense>
          <SaveSheets a={a} />
        </Suspense>
      )}
    </Dialog>
  );
}
