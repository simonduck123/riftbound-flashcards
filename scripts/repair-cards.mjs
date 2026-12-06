// The official card gallery has gaps and mistakes in its data for some cards
// (seen in Radiance: missing card types, and domains that contradict the printed card).
// This module repairs them using two facts that hold for every set:
//   1. Collector numbers are grouped by domain, in the order Fury, Calm, Mind, Body, Chaos, Order.
//   2. Reprints and alternate arts of a card share the domain of the regular printing.
// Every change is returned so it can be reviewed.

const ORDER = ["Fury", "Calm", "Mind", "Body", "Chaos", "Order"];
const regular = (c) => c.code.match(/^([A-Z]+)-(\d+)\/(\d+)$/);

export function repairCards(cards) {
  const fixes = [];
  const bySet = new Map();
  for (const c of cards) {
    const m = regular(c);
    if (!m || +m[2] > +m[3]) continue;
    if (c.domain.length > 1 || c.domain[0] === "Colorless") continue;
    if (["Legend", "Battlefield", "Rune"].includes(c.type) || c.superType === "Token") continue;
    if (!bySet.has(c.set)) bySet.set(c.set, []);
    bySet.get(c.set).push({ n: +m[2], c });
  }

  for (const [set, list] of bySet) {
    // Only the single-domain section of the set is laid out in blocks.
    const last = Math.max(...list.filter((x) => x.c.domain.length === 1).map((x) => x.n));
    const seq = list.filter((x) => x.n <= last).sort((a, b) => a.n - b.n);
    if (seq.length < 30) continue; // too small to infer blocks (e.g. starter products)

    // Best split of the sequence into six ordered blocks (dynamic programming on agreement).
    const N = seq.length, K = ORDER.length;
    const score = Array.from({ length: K }, () => new Array(N + 1).fill(-1));
    const cut = Array.from({ length: K }, () => new Array(N + 1).fill(0));
    const agree = (k, i, j) => { let s = 0; for (let t = i; t < j; t++) if (seq[t].c.domain[0] === ORDER[k]) s++; return s; };
    for (let j = 0; j <= N; j++) score[0][j] = agree(0, 0, j);
    for (let k = 1; k < K; k++) for (let j = 0; j <= N; j++) for (let i = 0; i <= j; i++) {
      const s = score[k - 1][i] + agree(k, i, j);
      if (s > score[k][j]) { score[k][j] = s; cut[k][j] = i; }
    }
    // Trust the blocks only when nearly every card with a domain already fits them.
    const withDomain = seq.filter((x) => x.c.domain.length === 1).length;
    if (score[K - 1][N] < 0.8 * withDomain) continue;
    let j = N;
    for (let k = K - 1; k >= 0; k--) {
      const i = k === 0 ? 0 : cut[k][j];
      for (let t = i; t < j; t++) {
        const c = seq[t].c;
        if (c.domain[0] !== ORDER[k]) {
          fixes.push({ code: c.code, name: c.name, field: "domain", from: c.domain.join("/") || "(missing)", to: ORDER[k] });
          c.domain = [ORDER[k]];
        }
      }
      j = i;
    }
  }

  // Other printings follow the regular printing of the same card.
  const key = (c) => c.name + "|" + (c.subtitle || "");
  const ref = new Map();
  for (const c of cards) { const m = regular(c); if (m && +m[2] <= +m[3] && c.type && c.domain.length && !ref.has(key(c))) ref.set(key(c), c); }
  for (const c of cards) {
    const r = ref.get(key(c));
    if (!r || r === c) continue;
    if (!c.type && r.type) { fixes.push({ code: c.code, name: c.name, field: "type", from: "(missing)", to: r.type }); c.type = r.type; }
    if (c.type === r.type && c.domain.join("/") !== r.domain.join("/") && fixes.some((f) => f.code === r.code && f.field === "domain")) {
      fixes.push({ code: c.code, name: c.name, field: "domain", from: c.domain.join("/") || "(missing)", to: r.domain.join("/") });
      c.domain = r.domain.slice();
    } else if (c.type === r.type && !c.domain.length) {
      fixes.push({ code: c.code, name: c.name, field: "domain", from: "(missing)", to: r.domain.join("/") });
      c.domain = r.domain.slice();
    }
  }
  return fixes;
}
