"use client";

import { Check, Copy, Download, LoaderCircle, X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Analysis } from "@/lib/analysis/data";
import { useOutlines } from "@/lib/outlines";
import { useStatus } from "@/lib/queries";
import { describeScope, useScope } from "@/lib/scope";
import { contentOf, drawSheet, fileName, loadFaces, paperFile, pictureFile, saveFile, type Content, type FaceFiles, type SheetKind } from "@/lib/sheet";
import { cn } from "@/lib/utils";

/**
 * Two halves close over the screen, like the board of a page: a dark one with the result as a picture and a light one
 * with the result as a sheet of paper. Both are drawn by this browser (src/lib/sheet), nothing is sent anywhere.
 */
export default function SaveSheets({ a }: { a: Analysis }) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Content className="save no-print scrollbar-thin" aria-describedby={undefined}>
        <DialogPrimitive.Title className="sr-only">Save the result</DialogPrimitive.Title>
        <Halves a={a} />
        <DialogPrimitive.Close className="save-close" aria-label="Close">
          <X className="size-5" aria-hidden />
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

function Halves({ a }: { a: Analysis }) {
  const { scope } = useScope();
  const outlines = useOutlines();
  const data = describeScope(scope);
  const sample = !!useStatus().data?.sample_data;
  const content = useMemo(() => contentOf(a, outlines, data, sample), [a, outlines, data, sample]);
  const [files, setFiles] = useState<FaceFiles>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    loadFaces().then(
      (f) => live && setFiles(f),
      () => live && setFailed(true),
    );
    return () => void (live = false);
  }, []);
  const canCopy = typeof ClipboardItem !== "undefined" && !!navigator.clipboard?.write;

  return (
    <>
      <Half kind="picture" title="Save as image" note="PNG / 4:5" about={sample ? "Sample data: teams, players and results are invented." : "Team use only: the data may not be published."} sheet={files && <Sheet kind="picture" a={a} content={content} />} failed={failed}>
        <Action primary disabled={!files} icon={<Download />} done="Saved" work={async () => saveFile(await pictureFile(a, content), fileName(content, "png"))}>
          Save the image
        </Action>
        {canCopy && (
          // The clipboard wants the file at once, and takes the promise of one.
          <Action disabled={!files} icon={<Copy />} done="Copied" work={() => navigator.clipboard.write([new ClipboardItem({ "image/png": pictureFile(a, content) })])}>
            Copy
          </Action>
        )}
      </Half>
      <Half kind="paper" title="Save as PDF" note="PDF / A4" about="One page to print. Its text can be selected and searched." sheet={files && <Sheet kind="paper" a={a} content={content} />} failed={failed}>
        <Action primary disabled={!files} icon={<Download />} done="Saved" work={async () => saveFile(await paperFile(content, files!), fileName(content, "pdf"))}>
          Save the PDF
        </Action>
      </Half>
    </>
  );
}

function Half({ kind, title, note, about, sheet, failed, children }: { kind: SheetKind; title: string; note: string; about: string; sheet: ReactNode; failed: boolean; children: ReactNode }) {
  return (
    <section className="save-half" data-kind={kind} aria-label={title}>
      <div className="save-fit">
        <header className="flex items-baseline justify-between gap-4">
          <h2 className="type-wide text-xl leading-tight wide:text-2xl">{title}</h2>
          <p className="save-note">{note}</p>
        </header>
        <div className="save-sheet" data-kind={kind}>
          {sheet}
          {failed && <p className="m-auto max-w-60 text-center text-sm text-pretty">The sheet could not be drawn. Close this window and try it again.</p>}
        </div>
        <footer className="flex flex-wrap content-start items-center gap-x-4 gap-y-3">
          <div className="flex gap-2.5">{children}</div>
          <p className="min-w-40 flex-1 text-xs text-pretty opacity-75">{about}</p>
        </footer>
      </div>
    </section>
  );
}

/** A sheet as it will be saved, drawn in the size of its place. A line of light uncovers it. */
function Sheet({ kind, a, content }: { kind: SheetKind; a: Analysis; content: Content }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = canvas.current!;
    let width = 0;
    const draw = () => {
      const wanted = Math.round(c.clientWidth * Math.min(2, Math.max(1, window.devicePixelRatio)));
      if (!wanted || wanted === width) return;
      width = wanted;
      drawSheet(c, kind, width, a, content);
    };
    draw();
    const resized = new ResizeObserver(draw);
    resized.observe(c);
    return () => resized.disconnect();
  }, [kind, a, content]);
  const text = [content.verdict, content.summary].join(". ");
  return (
    <div className="save-reveal">
      <canvas ref={canvas} role="img" aria-label={`${kind === "picture" ? "Picture" : "Sheet of paper"}: ${content.names.us} against ${content.names.them}. ${text}`} />
    </div>
  );
}

/** A button that works for a moment and then says that it is done. */
function Action({ primary, disabled, icon, done, work, children }: { primary?: boolean; disabled: boolean; icon: ReactNode; done: string; work: () => Promise<unknown>; children: ReactNode }) {
  const [state, setState] = useState<"ready" | "busy" | "done" | "failed">("ready");
  useEffect(() => {
    if (state !== "done" && state !== "failed") return;
    const timer = window.setTimeout(() => setState("ready"), 2600);
    return () => window.clearTimeout(timer);
  }, [state]);
  const press = async () => {
    setState("busy");
    try {
      await work();
      setState("done");
    } catch {
      setState("failed");
    }
  };
  return (
    <button type="button" className={cn("save-button", primary && "save-main")} disabled={disabled} aria-busy={state === "busy"} onClick={() => state !== "busy" && void press()}>
      {state === "busy" ? <LoaderCircle className="motion-safe:animate-spin" /> : state === "done" ? <Check strokeWidth={3} /> : icon}
      <span aria-live="polite">{state === "done" ? done : state === "failed" ? "Did not work" : children}</span>
    </button>
  );
}
