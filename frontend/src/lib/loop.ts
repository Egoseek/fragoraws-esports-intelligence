/**
 * For slow movements. The page rests this long after each picture, in milliseconds, before it asks for the next one. A
 * screen with 60 to 90 pictures a second still gets one every time, a faster one every second or third time: nobody sees
 * the difference in falling snow, and the page is not woken up for nothing.
 */
export const REST = 9.5;

/** Calls `draw` before the pictures of the screen until the returned function is called. `rest` is asked before each one: 0 draws all of them. */
export function loop(draw: (now: number) => void, rest: () => number): () => void {
  let frame = 0;
  let timer = 0;
  const ask = () => void (frame = requestAnimationFrame(step));
  const step = (now: number) => {
    const pause = rest();
    if (pause) timer = window.setTimeout(ask, Math.max(0, now + pause - performance.now()));
    else ask();
    draw(now);
  };
  ask();
  return () => {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
  };
}
