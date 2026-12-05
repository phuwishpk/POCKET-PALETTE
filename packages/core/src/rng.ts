/** One step of mulberry32. Pure: the caller carries the seed forward. */
export function nextRandom(seed: number): { value: number; seed: number } {
  const next = (seed + 0x6d2b79f5) >>> 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { value: ((t ^ (t >>> 14)) >>> 0) / 4294967296, seed: next };
}

/** `n` distinct integers in `[0, count)`. */
export function pickDistinct(seed: number, count: number, n: number): { values: number[]; seed: number } {
  const values: number[] = [];
  const want = Math.min(n, count);
  let s = seed;
  while (values.length < want) {
    const r = nextRandom(s);
    s = r.seed;
    const v = Math.floor(r.value * count);
    if (!values.includes(v)) values.push(v);
  }
  return { values, seed: s };
}
