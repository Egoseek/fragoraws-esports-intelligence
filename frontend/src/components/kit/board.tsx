"use client";

import { ArrowRight, Menu, Search } from "lucide-react";
import { Suspense, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode, type RefObject } from "react";
import { ScopedLink } from "@/components/domain/links";
import { arriving, land } from "@/lib/flight";
import { useOnRoot } from "@/lib/on-root";
import { menuOverlay, searchOverlay } from "@/lib/overlays";
import { cn } from "@/lib/utils";

/** Who stands on a half. `average` is light, like the average line in every chart. `plain` and `blank` are halves without a side: a title, or a question. */
export type Tone = "us" | "them" | "average" | "attack" | "defense" | "plain" | "blank";

export type BoardSize = "duel" | "answer" | "versus" | "profile" | "title";

export type HalfProps = {
  tone: Tone;
  /** The big name. It becomes a link with `href`. */
  name?: string;
  href?: string;
  /** The big figure next to the seam, for example the score. */
  figure?: ReactNode;
  /** What the data says about this side, in large letters under the name ("answer"). */
  say?: ReactNode;
  /** A row at the upper edge, for example other teams to choose. */
  top?: ReactNode;
  /** A row at the lower edge, the most important fact first. The board mirrors it on the right half and stacks it on a phone. */
  facts?: ReactNode;
  /** A few words next to the figure while the board is closed. */
  slim?: ReactNode;
  /** Free content over the whole half. It disappears while the board closes. Phones leave it out on "duel" and "versus". */
  children?: ReactNode;
};

/**
 * The board: every page opens with it. It closes to a score bug while the page scrolls, and then it is the
 * header of everything below. The look is in src/app/board.css.
 *
 * `size` is how the halves are filled:
 * - duel: two teams, their names and the score on one line: the page of a match
 * - answer: two teams, and under each name what the data says about it. The score is only a small figure at the seam
 * - versus: names above, figures below them at the seam: a team or a player against the average, two teams
 * - profile: one big name in the middle and its record under it, for the start page
 * - title: a page that lists or asks something (see TitleBoard)
 */
export function Board({
  label,
  title,
  left,
  right,
  seam,
  door,
  size = "duel",
  loading,
  className,
}: {
  label: string;
  /** Heading for screen readers. Without it, the name on the left is the heading of the page. */
  title?: string;
  left: HalfProps;
  right: HalfProps;
  /** One line on the seam, for example what the score counts. */
  seam?: ReactNode;
  /** A link at the upper end of the seam: where both sides go next. */
  door?: ReactNode;
  size?: BoardSize;
  /** The empty board of a page that is on its way: the names that were clicked already stand on it. */
  loading?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  const [names] = useState(loading ? arriving : undefined);
  if (names) [left, right] = [{ name: names.left, ...left }, { name: names.right, ...right }];
  useBoard(ref, `${left.name}|${right.name}|${left.figure === undefined}|${size}`);
  useOnRoot("door", door ? "open" : undefined);
  const duel = left.figure !== undefined && right.figure !== undefined;
  // On the closed board a word stands next to the figure, so it keeps the room for it.
  const score = size === "duel" || size === "answer";
  const beside = (half: HalfProps) => (half.figure === undefined ? "mx-6" : score ? "mx-18" : "mx-28");
  return (
    <section ref={ref} className={cn("board", className)} data-size={size} aria-label={label}>
      {title && <h1 className="sr-only">{title}</h1>}
      <Half {...left} side="left" heading={!title} />
      <Half {...right} side="right" />
      {duel && score && <i className="board-dash" aria-hidden />}
      {seam && <div className="board-seam">{seam}</div>}
      {door && <div className="board-door no-print">{door}</div>}
      <div className="board-bug no-print">
        <div className="bug-side" data-tone={left.tone}>
          <button type="button" className="bug-button" aria-label="Open the menu" onClick={() => menuOverlay.set(true)}>
            <Menu className="size-5" aria-hidden />
          </button>
          <span className="bug-name type-wide mr-auto" aria-hidden>
            {left.name}
          </span>
          {left.slim && <div className={cn("bug-word", beside(left))}>{left.slim}</div>}
        </div>
        <div className="bug-side" data-tone={right.tone}>
          {right.slim && <div className={cn("bug-word flex min-w-0 items-center", beside(right))}>{right.slim}</div>}
          {right.tone === "average" && <span className="bug-average">Average</span>}
          <button type="button" className="bug-button ml-auto" aria-label="Search" onClick={() => searchOverlay.set(true)}>
            <Search className="size-5" aria-hidden />
          </button>
        </div>
      </div>
    </section>
  );
}

function Half({ side, tone, name, href, figure, say, top, facts, children, heading }: HalfProps & { side: "left" | "right"; heading?: boolean }) {
  const Name = heading ? "h1" : "div";
  return (
    <div className="half" data-side={side} data-tone={tone}>
      {top && <div className="half-top">{top}</div>}
      {name !== undefined && (
        <Name className="half-name">
          {href ? (
            <Suspense fallback={name}>
              <ScopedLink href={href}>{name}</ScopedLink>
            </Suspense>
          ) : (
            name
          )}
        </Name>
      )}
      {say && <p className="half-say">{say}</p>}
      {figure !== undefined && <div className="half-figure">{figure}</div>}
      {facts && <div className="half-facts">{facts}</div>}
      {children && <div className="half-free">{children}</div>}
    </div>
  );
}

/** How big the name of an average is next to the largest name. */
const AVERAGE = 0.5;
/** No name on the closed board gets smaller than this many pixels. A name without the room for that ends in "…". */
const SMALLEST = 13;

/** Fits the names into their halves and closes the board with the scroll position. */
function useBoard(ref: RefObject<HTMLElement | null>, key: string) {
  useLayoutEffect(() => {
    const board = ref.current;
    if (!board) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;

    const close = () => {
      frame = 0;
      const bug = board.querySelector<HTMLElement>(".board-bug")?.offsetHeight ?? 52;
      const reach = Math.max(1, board.offsetHeight - bug);
      const share = Math.min(1, Math.max(0, -board.getBoundingClientRect().top / reach));
      board.style.setProperty("--p", String(calm.matches ? Math.floor(share + 0.02) : Number(share.toFixed(4))));
      board.toggleAttribute("data-closed", share >= 0.98);
    };
    const fit = () => {
      fitNames(board);
      close();
    };
    const later = () => {
      frame ||= requestAnimationFrame(close);
    };

    openOnce(board);
    land(board.querySelectorAll<HTMLElement>(".half-name"));
    fit();
    let live = true;
    void document.fonts.ready.then(() => live && fit());
    const resized = new ResizeObserver(fit);
    resized.observe(board);
    window.addEventListener("scroll", later, { passive: true });
    return () => {
      live = false;
      cancelAnimationFrame(frame);
      resized.disconnect();
      window.removeEventListener("scroll", later);
    };
  }, [ref, key]);
}

/** The halves slide together once, when the app opens. A board that replaces the empty one of the loading page goes on where that one was. */
function openOnce(board: HTMLElement) {
  const page = document.documentElement;
  if (page.hasAttribute("data-opened")) return;
  const now = performance.now();
  const since = now - (performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? now);
  for (const a of board.getAnimations?.({ subtree: true }) ?? []) if (Number(a.currentTime ?? 0) < 30) a.currentTime = since;
  window.setTimeout(() => page.setAttribute("data-opened", ""), Math.max(0, 700 - since));
}

/**
 * Both names get the same size. A long name first gets narrower (the typeface goes from 125% to 75% of its width)
 * and only then smaller.
 */
function fitNames(board: HTMLElement) {
  // A window without a size (a tab that opens in the background) says nothing about the names. They are fitted when it has one.
  if (board.clientWidth < 100) return;
  // The closed board cuts names that are too long, and here they are measured. It closes again right after this.
  board.removeAttribute("data-closed");
  const look = getComputedStyle(board);
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  const setting = (name: string) => parseFloat(look.getPropertyValue(name)) || 0;

  const probe = document.createElement("span");
  probe.style.cssText = "position:absolute;visibility:hidden;white-space:nowrap;font-weight:700;letter-spacing:-0.022em;font-size:var(--name-max);padding-left:var(--m)";
  board.append(probe);
  const style = getComputedStyle(probe);
  const margin = parseFloat(style.paddingLeft);
  const most = parseFloat(style.fontSize);
  probe.style.paddingLeft = "0";
  probe.style.fontSize = "100px";
  const measure = (text: string, stretch: number) => {
    probe.style.fontStretch = `${stretch}%`;
    probe.textContent = text;
    return probe.getBoundingClientRect().width / 100;
  };

  const beside = setting("--beside") === 1;
  const names = [...board.querySelectorAll<HTMLElement>(".half-name")].map((node) => {
    const half = node.closest<HTMLElement>(".half");
    const figure = beside ? half?.querySelector<HTMLElement>(".half-figure") : null;
    const taken = figure ? figure.offsetWidth + margin * 1.8 : Math.min(margin, rem * 0.75);
    const text = node.textContent ?? "";
    return { node, caption: half?.dataset.tone === "average", room: (half?.clientWidth ?? 0) - margin - taken, narrow: measure(text, 75), normal: measure(text, 100), wide: measure(text, 125) };
  });
  probe.remove();
  if (!names.length || !(most > 0)) return;

  let size = most;
  // "VCT average" is a caption, not an opponent: it is always half as big and does not hold back the other name.
  for (const n of names) if (!n.caption) size = Math.min(size, Math.max(n.room / n.normal, most * 0.55), n.room / n.narrow);
  const captions = Math.min(size, most * AVERAGE, ...names.filter((n) => n.caption).map((n) => n.room / n.narrow));
  /** The width of the typeface with which a name fits into this many em. */
  const stretchFor = (n: (typeof names)[number], em: number) => {
    const stretch = em >= n.wide ? 125 : em >= n.normal ? 100 + (25 * (em - n.normal)) / (n.wide - n.normal) : 75 + (25 * (em - n.narrow)) / (n.normal - n.narrow);
    return `${Math.max(75, Math.min(125, stretch - (stretch < 125 ? 0.6 : 0))).toFixed(1)}%`;
  };
  for (const n of names) n.node.style.setProperty("--stretch", stretchFor(n, n.room / (n.caption ? captions : size)));
  // On the closed board a name has the half without the button at its end, and without the figure at the seam.
  const figure = board.querySelector<HTMLElement>(".half-figure");
  const figureEnd = figure ? (setting("--figure-closed") * rem) / parseFloat(getComputedStyle(figure).fontSize) : 1;
  const closedRoom = (node: HTMLElement) => {
    const half = node.closest<HTMLElement>(".half");
    const taken = (half?.querySelector<HTMLElement>(".half-figure")?.offsetWidth ?? 0) * figureEnd;
    return (half?.clientWidth ?? 0) - 4 * rem - taken - 1.1 * rem;
  };
  const closedSize = (caption: boolean, wanted: number) => {
    const sizes = names.filter((n) => n.caption === caption).map((n) => (closedRoom(n.node) * parseFloat(getComputedStyle(n.node).fontSize)) / n.node.offsetWidth);
    return Math.max(SMALLEST, Math.min(wanted * rem, ...sizes));
  };
  const nameEnd = closedSize(false, setting("--name-closed")) / size;
  const averageEnd = closedSize(true, setting("--average-closed")) / captions;
  const words = board.querySelectorAll<HTMLElement>(".bug-side");
  for (const n of names) {
    const [now, end] = n.caption ? [captions, averageEnd] : [size, nameEnd];
    const room = closedRoom(n.node) / end;
    const width = (n.node.offsetWidth * now) / parseFloat(getComputedStyle(n.node).fontSize);
    n.node.style.setProperty("--room", `${Math.ceil(room) + 1}px`);
    n.node.style.setProperty("--stretch-closed", width <= room + 1 ? "var(--stretch)" : stretchFor(n, room / now));
    // The words next to the figure leave when the name needs their place.
    const half = n.node.closest<HTMLElement>(".half")!;
    const word = words[half.dataset.side === "right" ? 1 : 0]?.querySelector<HTMLElement>(".bug-word");
    if (!word?.offsetWidth) continue;
    const [a, b] = [half.getBoundingClientRect(), word.getBoundingClientRect()];
    word.toggleAttribute("data-tight", Math.max(b.left - a.left, a.right - b.right) < 4 * rem + width * end + 0.75 * rem);
  }
  board.style.setProperty("--name", `${size.toFixed(1)}px`);
  // The same proportion for paper, where the board is smaller (see print.css).
  board.style.setProperty("--fit", (size / (board.clientWidth || 1)).toFixed(4));
  board.style.setProperty("--name-average", `${captions.toFixed(1)}px`);
  board.style.setProperty("--name-end", nameEnd.toFixed(4));
  board.style.setProperty("--name-average-end", averageEnd.toFixed(4));
  board.style.setProperty("--figure-end", figureEnd.toFixed(4));

  // With the halves on top of each other the height follows the content. The board needs to know it to close at the right place.
  board.style.removeProperty("--h");
  if (getComputedStyle(board).gridTemplateColumns.split(" ").length === 1) board.style.setProperty("--h", `${board.offsetHeight}px`);
  else if (board.dataset.size === "title") {
    // What a title page offers on the right stands at the lower edge. When it is higher than the board, the board grows.
    const first = board.querySelector(".half-free > div")?.firstElementChild;
    const lack = first ? rem * 1.1 - (first.getBoundingClientRect().top - board.getBoundingClientRect().top) : 0;
    if (lack > 0.5) board.style.setProperty("--h", `${(board.offsetHeight + lack).toFixed(1)}px`);
  }
}

/** The board of a page that lists or asks something: its title, and what the page is for. */
export function TitleBoard({ title, children, slim, tone = "plain", className }: { title: string; children?: ReactNode; slim?: ReactNode; tone?: Tone; className?: string }) {
  return (
    <Board
      size="title"
      className={className}
      label={title}
      left={{ tone, name: title }}
      right={{
        tone: "blank",
        slim,
        children: <div className="flex h-full flex-col justify-end gap-3 px-(--m) pb-[clamp(1.2rem,2vw,2.25rem)] text-pretty text-muted-foreground phone:p-0 wide:pl-(--g)">{children}</div>,
      }}
    />
  );
}

/** The look of <Choice>, for other elements in the same row. */
export const choiceLook = (active?: boolean) => cn("inline-flex h-7.5 shrink-0 items-center gap-1.5 px-2.5 font-semibold whitespace-nowrap phone:px-2", active ? "bg-ink text-(--half)" : "hover:bg-black/14 data-[state=open]:bg-black/14");

/** For a name in a row of choices: without room it ends in "…", so that the row never runs over the seam. Not for the chosen one. */
export const CHOICE_FITS = "min-w-0 shrink";
const choiceText = (children: ReactNode) => (typeof children === "string" ? <span className="truncate">{children}</span> : children);

/** One of a few choices on a half, for example another opponent. The chosen one is a black block. */
export function Choice({ active, className, children, ...rest }: ComponentProps<"button"> & { active?: boolean }) {
  return (
    <button type="button" aria-pressed={active} className={cn(choiceLook(active), className)} {...rest}>
      {choiceText(children)}
    </button>
  );
}

/** The same as a link to another page. */
export function ChoiceLink({ href, active, className, children }: { href: string; active?: boolean; className?: string; children: ReactNode }) {
  return (
    <ScopedLink href={href} aria-current={active ? "true" : undefined} className={cn(choiceLook(active), className)}>
      {choiceText(children)}
    </ScopedLink>
  );
}

/** The figures of a profile, side by side at its lower edge: "9–10 series". */
export function BoardFigures({ figures }: { figures: { value: ReactNode; label: ReactNode }[] }) {
  return (
    <dl className="flex w-full items-end justify-between gap-5 phone:flex-wrap">
      {figures.map((f, i) => (
        <div key={i} className="flex flex-col-reverse gap-3.5 phone:gap-2">
          <dt className="text-sm leading-tight font-medium">{f.label}</dt>
          <dd className="type-figure text-[clamp(2.75rem,5.3vw,6.25rem)] leading-[0.72]">{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** What to do next, on a colored half. `main` is the black button. */
export function BoardAction({ href, main, children }: { href: string; main?: boolean; children: ReactNode }) {
  return (
    <ScopedLink href={href} className={cn("group inline-flex items-center gap-2 font-semibold whitespace-nowrap", main ? "h-11 bg-ink px-4 text-foreground hover:bg-accent" : "min-h-8 px-0.5")}>
      <span className={cn(!main && "underline-offset-3 group-hover:underline")}>{children}</span>
      {main && <ArrowRight className="size-4" strokeWidth={2.4} aria-hidden />}
    </ScopedLink>
  );
}
