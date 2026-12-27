"use client";

import { ChevronLeft, ChevronRight, Copy, Download, Printer, X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { WorkButton } from "@/components/kit/work-button";
import { useCalm } from "@/lib/calm";
import { fileName, loadFaces, paperFile, pictureFile, printPages, saveFile, showPage, showPicture, type FaceFiles, type Sheets } from "@/lib/sheet";

/**
 * Two halves close over the screen, like the board of a page: a dark one with a picture for the chat, and a light one
 * with pages of paper, as a file or straight to the printer. Both are drawn by this browser (src/lib/sheet), nothing is
 * sent anywhere. The look is in src/app/save.css.
 */
export function SaveWindow({ title, make }: { title: string; /** Puts the sheets together. The typefaces are there by then. */ make: () => Sheets }) {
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
  const sheets = useMemo(() => files && make(), [files, make]);
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Content className="save no-print scrollbar-thin" aria-describedby={undefined}>
        <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
        <PictureHalf sheets={sheets} failed={failed} />
        <PaperHalf sheets={sheets} files={files} failed={failed} />
        <DialogPrimitive.Close className="save-close" aria-label="Close">
          <X className="size-5" aria-hidden />
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

function PictureHalf({ sheets, failed }: { sheets: Sheets | undefined; failed: boolean }) {
  const { stage, said, frame, perform } = useStage();
  const canvas = useRef<HTMLCanvasElement>(null);
  const canCopy = typeof ClipboardItem !== "undefined" && !!navigator.clipboard?.write;
  return (
    <Half kind="picture" title="Save as image" note="PNG / 4:5" about={said ?? sheets?.about.picture}>
      <div ref={frame} className="save-sheet" data-kind="picture">
        {sheets && (
          <div className="save-faces">
            <Face ref={canvas} label={`Picture: ${sheets.text}`} draw={(c, width) => showPicture(c, width, sheets)} of={sheets} />
          </div>
        )}
        <Effects stage={stage} failed={failed} ready={!!sheets} ghost={(c) => copyOf(c, canvas)} />
      </div>
      <div className="flex gap-2.5">
        <WorkButton
          className="save-button save-main"
          disabled={!sheets}
          icon={<Download />}
          done="Saved"
          work={(button) => perform("save", button, async () => saveFile(await pictureFile(sheets!), fileName(sheets!, "png")), `Saved in your downloads: “${fileName(sheets!, "png")}”`)}
        >
          Save the image
        </WorkButton>
        {canCopy && (
          <WorkButton
            className="save-button"
            disabled={!sheets}
            icon={<Copy />}
            done="Copied"
            // The clipboard wants the file at once, and takes the promise of one.
            work={(button) => perform("copy", button, () => navigator.clipboard.write([new ClipboardItem({ "image/png": pictureFile(sheets!) })]), "Copied. Paste it into a chat with Ctrl + V.")}
          >
            Copy
          </WorkButton>
        )}
      </div>
    </Half>
  );
}

function PaperHalf({ sheets, files, failed }: { sheets: Sheets | undefined; files: FaceFiles | undefined; failed: boolean }) {
  const { stage, said, frame, perform } = useStage();
  const canvas = useRef<HTMLCanvasElement>(null);
  const calm = useCalm();
  /** The page on top, and while it is turned the one before it. */
  const [{ page, from }, setView] = useState<{ page: number; from?: number }>({ page: 0 });
  const pages = sheets?.pages.length ?? 1;
  const turn = (to: number) => setView(calm ? { page: to } : { page: to, from: page });
  const shown = from === undefined ? [page] : [Math.max(from, page), Math.min(from, page)];
  return (
    <Half
      kind="paper"
      title="Save as PDF"
      note={
        pages < 2 ? (
          "PDF / A4"
        ) : (
          <span className="save-pager" role="group" aria-label="Pages">
            <button type="button" aria-label="Page before" disabled={!page} onClick={() => turn(page - 1)}>
              <ChevronLeft aria-hidden />
            </button>
            <span aria-live="polite">
              {page + 1} / {pages}
            </span>
            <button type="button" aria-label="Next page" disabled={page === pages - 1} onClick={() => turn(page + 1)}>
              <ChevronRight aria-hidden />
            </button>
          </span>
        )
      }
      about={said ?? sheets?.about.paper}
    >
      <div ref={frame} className="save-sheet" data-kind="paper" data-behind={Math.min(2, pages - 1 - page)}>
        {sheets && (
          <div className="save-faces" onAnimationEnd={(e) => e.target instanceof HTMLCanvasElement && setView({ page })}>
            {/* The lower number always lies on top: it goes away for the next page, and comes back for the one before. */}
            {shown.map((p) => (
              <Face
                key={p}
                ref={p === page ? canvas : undefined}
                label={p ? `Page ${p + 1} of ${pages}` : `${pages > 1 ? `Page 1 of ${pages}` : "Page of paper"}: ${sheets.text}`}
                turn={from === undefined || p !== shown[1] ? undefined : from < page ? "away" : "back"}
                draw={(c, width) => showPage(c, width, sheets, p)}
                of={sheets}
              />
            ))}
          </div>
        )}
        <Effects stage={stage} failed={failed} ready={!!sheets} count={Math.min(3, pages)} ghost={(c, i) => (i ? showPage(c, 360, sheets!, (page + i) % pages) : copyOf(c, canvas))} />
      </div>
      <div className="flex gap-2.5">
        <WorkButton
          className="save-button save-main"
          disabled={!sheets}
          icon={<Download />}
          done="Saved"
          work={(button) => perform("save", button, async () => saveFile(await paperFile(sheets!, files!), fileName(sheets!, "pdf")), `Saved in your downloads: “${fileName(sheets!, "pdf")}”`, Math.min(3, pages))}
        >
          Save the PDF
        </WorkButton>
        <WorkButton className="save-button" disabled={!sheets} icon={<Printer />} work={(button) => perform("print", button, async () => printPages(sheets!))}>
          Print
        </WorkButton>
      </div>
    </Half>
  );
}

function Half({ kind, title, note, about, children }: { kind: "picture" | "paper"; title: string; note: ReactNode; about: string | undefined; /** The sheet and its buttons. */ children: [ReactNode, ReactNode] }) {
  return (
    <section className="save-half" data-kind={kind} aria-label={title}>
      <div className="save-fit">
        <header className="flex items-baseline justify-between gap-4">
          <h2 className="type-wide text-xl leading-tight wide:text-2xl">{title}</h2>
          <div className="save-note">{note}</div>
        </header>
        {children[0]}
        <footer className="save-foot">
          {children[1]}
          <p className="save-about">
            <span key={about}>{about}</span>
          </p>
        </footer>
      </div>
    </section>
  );
}

/** A sheet as it will be saved, drawn in the size of its place. */
function Face({ ref, label, turn, draw, of }: { ref?: RefObject<HTMLCanvasElement | null>; label: string; turn?: "away" | "back"; draw: (canvas: HTMLCanvasElement, width: number) => void; /** Drawn again when these change. */ of: Sheets }) {
  const own = useRef<HTMLCanvasElement>(null);
  const latest = useRef(draw);
  useLayoutEffect(() => {
    latest.current = draw;
    if (ref) ref.current = own.current;
  });
  useLayoutEffect(() => {
    const c = own.current!;
    let width = 0;
    const paint = () => {
      const wanted = Math.round(c.clientWidth * Math.min(2, Math.max(1, window.devicePixelRatio)));
      if (!wanted || wanted === width) return;
      width = wanted;
      latest.current(c, width);
    };
    paint();
    const resized = new ResizeObserver(paint);
    resized.observe(c);
    return () => resized.disconnect();
  }, [of]);
  return <canvas ref={own} className="save-face" data-turn={turn} role="img" aria-label={label} />;
}

/* ───────────── what the sheet does while it is saved, copied or printed ───────────── */

type Act = "save" | "copy" | "print";
type Stage = { act: Act; /** Where the copies of the sheet fly to, from the middle of the sheet. */ to?: { x: number; y: number; scale: number } };

/** How long the light needs to read a sheet, how long a copy flies, and how much later the next page follows, in ms. */
const [READ, FLY, NEXT] = [440, 560, 90];

function useStage() {
  const calm = useCalm();
  const frame = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Stage>();
  /** What was done, for a few seconds in the place of the note. */
  const [said, setSaid] = useState<string>();
  const latest = useRef(0);
  useEffect(() => {
    if (!said) return;
    const timer = window.setTimeout(() => setSaid(undefined), 9000);
    return () => window.clearTimeout(timer);
  }, [said]);

  /** Does the work while a light reads the sheet. When the file is there, copies of the sheet fly into the button. */
  async function perform(act: Act, button: HTMLElement, work: () => Promise<unknown>, done?: string, pages = 1) {
    const id = ++latest.current;
    const show = (next: Stage | undefined) => id === latest.current && setStage(next);
    const wait = (ms: number) => new Promise((go) => window.setTimeout(go, calm ? 0 : ms));
    setSaid(undefined);
    show(calm ? undefined : { act });
    try {
      if (act === "print") {
        // The browser stops everything on the page while its print window is open.
        await wait(READ * 1.6);
        await work();
        return;
      }
      await Promise.all([work(), wait(READ)]);
      if (!calm && frame.current) {
        const [a, b] = [frame.current, button.querySelector("svg") ?? button].map((e) => e.getBoundingClientRect());
        show({ act, to: { x: b.x + b.width / 2 - a.x - a.width / 2, y: b.y + b.height / 2 - a.y - a.height / 2, scale: b.width / a.width } });
        await wait(FLY + (pages - 1) * NEXT);
      }
      setSaid(done);
    } finally {
      show(undefined);
    }
  }
  return { stage, said, frame, perform };
}

function Effects({ stage, ready, failed, count = 1, ghost }: { stage: Stage | undefined; ready: boolean; failed: boolean; count?: number; /** Draws the copy that flies, the first page first. */ ghost: (canvas: HTMLCanvasElement, i: number) => void }) {
  if (failed) return <p className="m-auto max-w-60 text-center text-sm text-pretty">The sheet could not be drawn. Close this window and try it again.</p>;
  const { act, to } = stage ?? {};
  return (
    <>
      {/* A line of light: it uncovers the sheet when the window opens, and reads it when it is saved. */}
      {ready && <i className="save-line" aria-hidden />}
      {act && !to && <i key={act} className="save-line" data-act={act} aria-hidden />}
      {to && (
        <div className="save-flight" data-act={act} style={{ "--x": `${to.x}px`, "--y": `${to.y}px`, "--small": to.scale, "--fly": `${FLY}ms` } as CSSProperties} aria-hidden>
          {Array.from({ length: count }, (_, i) => (
            <Ghost key={i} delay={i * NEXT} draw={(canvas) => ghost(canvas, i)} />
          ))}
        </div>
      )}
    </>
  );
}

function Ghost({ delay, draw }: { delay: number; draw: (canvas: HTMLCanvasElement) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const first = useRef(draw);
  useLayoutEffect(() => first.current(canvas.current!), []);
  return (
    <span className="save-ghost" style={{ "--late": `${delay}ms` } as CSSProperties}>
      <canvas ref={canvas} />
    </span>
  );
}

function copyOf(to: HTMLCanvasElement, from: RefObject<HTMLCanvasElement | null>) {
  if (!from.current) return;
  to.width = from.current.width;
  to.height = from.current.height;
  to.getContext("2d")!.drawImage(from.current, 0, 0);
}
