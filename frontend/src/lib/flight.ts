/**
 * The words that are clicked fly to the board of the next page and become its big names: "NRG" in a list, "Teams" in
 * the menu, both teams of a match. A big name that both boards have goes from its old place to the new one. The browser
 * moves them (view transitions, see src/app/motion.css), it only needs to know which elements belong together.
 *
 * - `data-fly` marks a word. With a value, that is the name to look for on the next board.
 * - `data-flight` marks a box: a link in it takes all of its marked words along.
 * - `data-seat="right"` is a word that will stand on the right half.
 */
type Seat = "left" | "right";
type Flight = { word: string; from: HTMLElement; to?: HTMLElement; /** Only for the words of the click. */ seat?: Seat };

/** After this time without a landing, nobody is waiting for the words any more. */
const WAITS = 2500;

let flights: Flight[] = [];
let timer = 0;
/** The big names of the board that was there last. */
let standing: { path: string; words: string[] } = { path: "", words: [] };
const seen = new WeakSet<HTMLElement>();

const mark = (element: HTMLElement, n: number, clicked: boolean) => {
  element.style.viewTransitionName = `flight-${n}`;
  element.style.setProperty("view-transition-class", clicked ? "flight clicked" : "flight");
};
const unmark = (element: HTMLElement | undefined) => {
  if (!element) return;
  element.style.viewTransitionName = "";
  element.style.removeProperty("view-transition-class");
};
const textOf = (element: HTMLElement) => element.textContent.trim();

/** The way from one page to the next, while the browser shows it. */
export const opening = () => (document as Document & { activeViewTransition?: ViewTransition | null }).activeViewTransition;

/**
 * While a page opens, the browser shows pictures of the moving parts, and the parts themselves get no clicks. A reader
 * who is quicker than the movement must not lose one: the movement ends, and the click goes to what lies there now.
 * The second half of a double click was meant for the old page, so it does nothing.
 */
export function keepClicks() {
  let early = false;
  window.addEventListener("pointerdown", () => (early = !!opening()), true);
  window.addEventListener(
    "click",
    (e) => {
      if (!early) return;
      early = false;
      opening()?.skipTransition();
      const meant = document.elementFromPoint(e.clientX, e.clientY);
      if (e.detail > 1 || !meant || meant === e.target || !(e.target as Node).contains(meant)) return;
      e.stopImmediatePropagation();
      meant.closest<HTMLElement>("input, textarea")?.focus();
      meant.dispatchEvent(new MouseEvent("click", e));
    },
    true,
  );
}

/** Called on the click with the link, or with the element whose words will fly. */
export function takeOff(link: Element | null) {
  clear();
  if (!link) return;
  const add = (flight: Flight) => {
    if (!flight.word || flights.some((f) => f.word === flight.word || (flight.seat && f.seat === flight.seat))) return;
    flights.push(flight);
    mark(flight.from, flights.length, !!flight.seat);
  };
  const box = link.closest("[data-fly]") ?? link.closest("[data-flight]") ?? link;
  const words = [...box.querySelectorAll<HTMLElement>("[data-fly]")];
  // A link that is only a word needs no mark.
  if (box instanceof HTMLElement && (box.matches("[data-fly]") || (!words.length && !box.childElementCount))) words.unshift(box);
  for (const from of words) {
    const name = from.dataset.fly;
    add({ word: name && name !== "true" ? name : textOf(from), from, seat: from.dataset.seat === "right" ? "right" : "left" });
  }
  // The title of a list, like "Teams", is on no other board: the new halves just cover it.
  for (const from of document.querySelectorAll<HTMLElement>(".board:not([data-size=title]) .half-name")) {
    // Next.js keeps the last pages hidden in the document.
    if (from.checkVisibility()) add({ word: textOf(from), from });
  }
  timer = window.setTimeout(clear, WAITS);
}

/** Called when a board appears, before the browser draws it, with the big names of the board. */
export function land(names: Iterable<HTMLElement>) {
  // The click was in the menu or in the search. The picture of the old page has it, and there it goes on closing.
  for (const pane of document.querySelectorAll<HTMLElement>('[data-slot^="pane-"][data-state="closed"]')) {
    pane.style.viewTransitionName = "none";
    pane.style.visibility = "hidden";
  }
  const free = [...names];
  // A name that already stood there, on the empty board of the loading page or in the flight, does not come up again.
  const { path, words } = standing;
  standing = { path: window.location.pathname, words: free.map(textOf) };
  const opened = document.documentElement.hasAttribute("data-opened");
  for (const element of free) {
    if (opened && path === standing.path && !seen.has(element) && words.includes(textOf(element))) element.dataset.landed = "";
    seen.add(element);
  }
  if (!flights.length) return;
  flights.forEach((flight, i) => {
    const at = free.findIndex((element) => textOf(element) === flight.word);
    if (at < 0) return;
    const [element] = free.splice(at, 1);
    // The menu stays on the screen, and no two elements may have the same name.
    unmark(flight.from);
    unmark(flight.to);
    mark(element, i + 1, !!flight.seat);
    element.dataset.landed = "";
    flight.to = element;
    window.clearTimeout(timer);
    timer = window.setTimeout(clear, 900);
  });
}

function clear() {
  window.clearTimeout(timer);
  for (const { from, to } of flights) {
    unmark(from);
    unmark(to);
  }
  flights = [];
}

/** The clicked words, while they are on their way. The empty board of a loading page shows them at once. */
export const arriving = (): Partial<Record<Seat, string>> => Object.fromEntries(flights.flatMap((f) => (f.seat ? [[f.seat, f.word]] : [])));
