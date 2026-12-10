// A small MODEL of a hash chain, for the Integrity page. It never touches the server.
// The hash is a simple non-cryptographic one (FNV-1a), good enough to show the idea.
export interface Block { index: number; data: string; prev: string; hash: string }

export function fnv(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

export function blockHash(prev: string, data: string): string { return fnv(`${prev}|${data}`); }

export function buildChain(data: string[]): Block[] {
  const blocks: Block[] = [];
  let prev = "00000000";
  data.forEach((d, index) => {
    const hash = blockHash(prev, d);
    blocks.push({ index, data: d, prev, hash });
    prev = hash;
  });
  return blocks;
}

/** Index of the first block that does not check out, or -1 when the chain is intact. */
export function firstBroken(blocks: Block[]): number {
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const linked = i === 0 ? b.prev === "00000000" : b.prev === blocks[i - 1].hash;
    if (!linked || blockHash(b.prev, b.data) !== b.hash) return i;
  }
  return -1;
}

export const SAMPLE = [
  "Decision DEC-1: HOLD (3 hops)",
  "Decision DEC-2: AUTO_CLEAR",
  "Review: payment 7 RELEASED by analyst",
  "Decision DEC-3: AUTO_CLEAR",
  "Review: payment 9 REJECTED by analyst",
];

/** Change one block's text but leave its stored hash alone, as a tamperer would. */
export function tamper(blocks: Block[], index: number): Block[] {
  return blocks.map((b) => (b.index === index ? { ...b, data: `${b.data} (edited)` } : b));
}
