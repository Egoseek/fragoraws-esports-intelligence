"use client";

import { FileDown } from "lucide-react";
import { lazy } from "react";
import { SaveDialog } from "@/components/save/save-dialog";
import { Button } from "@/components/ui/button";
import type { Analysis } from "@/lib/analysis/data";

const load = () => import("./analysis-sheets");
const AnalysisSheets = lazy(load);

/** The result as a file or on paper: a picture for the chat of the team, a PDF, or a print. */
export function SaveResult({ a, size }: { a: Analysis; size?: "sm" }) {
  return (
    <SaveDialog
      load={load}
      button={
        <Button variant="outline" size={size}>
          <FileDown /> Save or print
        </Button>
      }
    >
      <AnalysisSheets a={a} />
    </SaveDialog>
  );
}
