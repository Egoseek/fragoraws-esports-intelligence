"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { goTo, useOpening } from "@/lib/opening";
import { cn } from "@/lib/utils";
import { InlineInfo } from "./info-tip";

/**
 * Long pages as named parts with a menu that shows where the reader is.
 *
 *   <Sections>
 *     <Board … />
 *     <Desk />
 *     <PageBody>
 *       <Section id="maps" title="Maps">…</Section>
 *     </PageBody>
 *   </Sections>
 *
 * Each part adds itself to the menu while it is on the page, so a part without data is not listed.
 */
type Item = { id: string; label: string; el: HTMLElement };
const Add = createContext<(item: Item) => () => void>(() => () => {});
const List = createContext<Item[]>([]);

const inOrder = (a: Item, b: Item) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);

export function Sections({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Item[]>([]);
  const add = useCallback((item: Item) => {
    setItems((list) => [...list.filter((x) => x.id !== item.id), item].sort(inOrder));
    return () => setItems((list) => list.filter((x) => x.el !== item.el));
  }, []);
  return (
    <Add value={add}>
      <List value={items}>{children}</List>
    </Add>
  );
}

/**
 * One part of the page, with its heading. `label` is its short name in the menu (the title, if it is left out). The
 * text next to the title starts at the seam of the board. Without a title, the heading comes from the content.
 */
export function Section({
  id,
  label,
  title,
  info,
  aside,
  children,
  className,
}: {
  id: string;
  label?: string;
  title?: string;
  /** How the numbers of this part are made, behind an "i". */
  info?: ReactNode;
  /** What to know before reading it, and its buttons. */
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const add = useContext(Add);
  const ref = useRef<HTMLElement>(null);
  const name = label ?? title ?? id;
  useEffect(() => (ref.current ? add({ id, label: name, el: ref.current }) : undefined), [add, id, name]);
  useOpening(ref);
  return (
    <section
      ref={ref}
      id={id}
      tabIndex={-1}
      aria-label={title ? undefined : name}
      aria-labelledby={title ? `${id}-title` : undefined}
      className={cn("part mt-[clamp(3rem,5vw,5.25rem)] print:mt-9 scroll-mt-(--below-header) outline-none first:mt-[clamp(1.5rem,2.5vw,2.75rem)]", className)}
    >
      {title && (
        <div className="part-line halves mb-5 items-start gap-y-2 border-t-2 border-foreground pt-4 print:break-inside-avoid print:break-after-avoid">
          <h2 id={`${id}-title`} className="type-wide text-[clamp(1.625rem,2.5vw,2.625rem)] leading-[1.02] tracking-[-0.02em] text-balance">
            {title}
            {info && <InlineInfo>{info}</InlineInfo>}
          </h2>
          {aside && <div className="flex max-w-172 flex-col gap-2 text-muted-foreground text-pretty">{aside}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

/** The part under the reading line near the top of the window. At the end of the page it is the last one, however short. */
function useCurrent(items: Item[]): string | undefined {
  const [current, setCurrent] = useState<string>();
  useEffect(() => {
    if (!items.length) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const page = document.documentElement;
      const line = window.innerHeight * 0.3;
      const atEnd = window.scrollY > 0 && window.scrollY + window.innerHeight >= page.scrollHeight - 4;
      const above = items.filter((x) => x.el.getBoundingClientRect().top <= line);
      setCurrent((atEnd ? items.at(-1) : (above.at(-1) ?? items[0]))?.id);
    };
    const later = () => {
      frame ||= requestAnimationFrame(update);
    };
    later();
    window.addEventListener("scroll", later, { passive: true });
    window.addEventListener("resize", later);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", later);
      window.removeEventListener("resize", later);
    };
  }, [items]);
  return current;
}

/** The menu of the parts. It stands in the strip under the board (see desk.tsx). */
export function SectionNav({ className }: { className?: string }) {
  const items = useContext(List);
  const current = useCurrent(items);
  const strip = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLElement>(null);
  const [more, setMore] = useState(false);
  const measure = () => {
    const row = strip.current;
    if (row) setMore(row.scrollWidth - row.clientWidth - row.scrollLeft > 4);
  };
  useEffect(() => {
    const row = strip.current;
    if (!row) return;
    const resized = new ResizeObserver(measure);
    resized.observe(row);
    return () => resized.disconnect();
  }, [items]);

  // The mark goes to the current part. It slides there, except when it appears for the first time.
  useLayoutEffect(() => {
    const row = strip.current;
    const line = mark.current;
    if (!row || !line) return;
    const place = () => {
      const link = row.querySelector<HTMLElement>("[aria-current]");
      line.hidden = !link;
      if (!link) return;
      line.style.setProperty("--x", `${link.offsetLeft}px`);
      line.style.setProperty("--w", `${link.offsetWidth}px`);
      requestAnimationFrame(() => line.setAttribute("data-ready", ""));
    };
    place();
    const resized = new ResizeObserver(place);
    for (const link of row.querySelectorAll("a")) resized.observe(link);
    return () => resized.disconnect();
  }, [current, items]);

  // When the row is wider than its place, keep the current part in view.
  useEffect(() => {
    const row = strip.current;
    const link = row?.querySelector<HTMLElement>("[aria-current]");
    if (!row || !link) return;
    const left = link.offsetLeft;
    if (left < row.scrollLeft || left + link.offsetWidth > row.scrollLeft + row.clientWidth) row.scrollTo({ left: left - 24 });
  }, [current]);

  const go = (e: MouseEvent, el: HTMLElement) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    goTo(el);
    el.focus({ preventScroll: true });
  };
  if (items.length < 2) return null;
  return (
    <nav aria-label="On this page" className={cn("min-w-0", className)}>
      <div ref={strip} onScroll={measure} className={cn("no-scrollbar relative -ml-2.5 flex h-full min-w-0 overflow-x-auto", more && "[mask-image:linear-gradient(to_right,#000_calc(100%-3rem),transparent)]")}>
        {items.map((x) => (
          <a
            key={x.id}
            href={`#${x.id}`}
            aria-current={x.id === current ? "location" : undefined}
            onClick={(e) => go(e, x.el)}
            className={cn(
              "flex h-(--desk) shrink-0 items-center px-2.5 whitespace-nowrap transition-colors duration-150 hover:text-foreground focus-visible:-outline-offset-3",
              x.id === current && "font-semibold text-foreground",
            )}
          >
            <span className="max-w-56 truncate">{x.label}</span>
          </a>
        ))}
        <i ref={mark} className="tab-mark" aria-hidden hidden />
      </div>
    </nav>
  );
}
