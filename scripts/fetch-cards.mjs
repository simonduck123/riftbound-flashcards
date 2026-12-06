// Downloads every Riftbound card from the official Riot card gallery and
// writes data/cards.js (loaded by index.html) and data/cards.json.
//
// Usage (Node 18 or newer):   node scripts/fetch-cards.mjs
//
// Source: https://riftbound.leagueoflegends.com/en-us/card-gallery/
// The gallery page embeds the full card list in its __NEXT_DATA__ block.

import { writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { repairCards } from "./repair-cards.mjs";

const SOURCE_URLS = [
  "https://riftbound.leagueoflegends.com/en-us/card-gallery/",
  "https://playriftbound.com/en-us/card-gallery/",
];
const IMG_PREFIX = "https://cmsassets.rgpub.io/sanity/images/dsfx7636/game_data_live/";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");

async function fetchPage() {
  let lastErr;
  for (const url of SOURCE_URLS) {
    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) RiftboundFlashcards/1.0",
          "Accept-Language": "en-US,en;q=0.9",
        },
        redirect: "follow",
      });
      if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
      return { html: await res.text(), url: res.url || url };
    } catch (e) {
      lastErr = e;
      console.warn(`Could not load ${url}: ${e.message}`);
    }
  }
  throw lastErr;
}

function findCardList(node) {
  // Walk the page data and return the first array that looks like the card list.
  const stack = [node];
  while (stack.length) {
    const cur = stack.pop();
    if (!cur || typeof cur !== "object") continue;
    if (Array.isArray(cur)) {
      if (cur.length > 50 && cur[0] && cur[0].publicCode && cur[0].cardType) return cur;
      cur.forEach((x) => stack.push(x));
    } else {
      Object.values(cur).forEach((x) => stack.push(x));
    }
  }
  return null;
}

const val = (x) => (x && x.value ? x.value.label : null);
const list = (x) => (x && Array.isArray(x.values) ? x.values.map((v) => v.label) : []);
const superTypes = (t) => {
  const s = t && t.superType;
  if (!s) return null;
  if (Array.isArray(s)) return s.map((v) => v.label || v).join("/") || null;
  return s.label || String(s);
};

// Some gallery entries have no card type. The image description still names it ("Riftbound Spell: ...").
function typeFromAltText(c) {
  const m = (c.cardImage?.accessibilityText || "").match(/^Riftbound (Unit|Spell|Gear|Legend|Battlefield|Rune):/);
  return m ? m[1] : "";
}

function mapCard(c) {
  return {
    id: c.id,
    code: c.publicCode,
    num: c.collectorNumber,
    name: c.name,
    subtitle: c.subtitle || null,
    set: c.set?.value?.id ?? null,
    setName: c.set?.value?.label ?? null,
    type: (c.cardType?.type || []).map((t) => t.label).join("/") || typeFromAltText(c),
    superType: superTypes(c.cardType),
    rarity: val(c.rarity),
    domain: list(c.domain),
    energy: val(c.energy),
    power: val(c.power),
    might: val(c.might),
    mightBonus: val(c.mightBonus),
    tags: c.tags?.tags || [],
    text: c.text?.richText?.body ?? null,
    effect: c.effect?.richText?.body ?? null,
    img: c.cardImage?.url ? c.cardImage.url.split("?")[0].replace(IMG_PREFIX, "~") : null,
    orientation: c.orientation || "portrait",
    artist: list(c.illustrator).join(", ") || null,
  };
}

const { html, url } = await fetchPage();
const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
if (!m) throw new Error("Could not find __NEXT_DATA__ on the card gallery page. The site layout may have changed.");
const items = findCardList(JSON.parse(m[1]));
if (!items) throw new Error("Could not find the card list inside the page data. The site layout may have changed.");

const seen = new Set();
const cards = [];
for (const c of items) {
  if (seen.has(c.id)) continue;
  seen.add(c.id);
  cards.push(mapCard(c));
}

const corrections = repairCards(cards);

const payload = {
  source: "Official Riftbound card gallery (Riot Games)",
  sourceUrl: url,
  retrieved: new Date().toISOString(),
  imgPrefix: IMG_PREFIX,
  count: cards.length,
  corrections,
  cards,
};

await mkdir(join(root, "data"), { recursive: true });
await writeFile(join(root, "data", "cards.json"), JSON.stringify(payload, null, 1));
await writeFile(join(root, "data", "cards.js"), "window.RIFTBOUND_DATA = " + JSON.stringify(payload) + ";\n");

const bySet = {};
cards.forEach((c) => (bySet[c.setName] = (bySet[c.setName] || 0) + 1));
console.log(`Saved ${cards.length} card printings from ${url}`);
console.table(bySet);
if (corrections.length) {
  console.log(`Corrected ${corrections.length} values the gallery had missing or wrong:`);
  console.table(corrections);
}
