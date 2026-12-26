/** Numbers between 0 and 1 that look random and are the same on every visit: a landscape does not change with each page. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A soft line of hills between 0 and 1: `x` in steps of one hill. */
export function hills(seed: number) {
  const at = (i: number) => seeded(seed + i * 7919)();
  return (x: number) => {
    const i = Math.floor(x);
    const t = x - i;
    const soft = t * t * (3 - 2 * t);
    return at(i) * (1 - soft) + at(i + 1) * soft;
  };
}

export const between = (from: number, to: number, share: number) => from + (to - from) * share;
