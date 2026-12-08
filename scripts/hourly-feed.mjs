import { readFileSync, writeFileSync } from "node:fs";
import { kitPortrait, loadPortraitIndex, loadLibrary } from "./kit-portrait.mjs";
import { pickKit, briefPrompt } from "./campaign-prompt.mjs";
import { postJsonOrThrow } from "./minimax.mjs";

/** The map position the writer gave, if it gave a usable one. */
function placeOf(raw) {
  const lng = Number(raw?.place?.lng);
  const lat = Number(raw?.place?.lat);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
  if (Math.abs(lng) > 180 || Math.abs(lat) > 90) return null;
  return { lng: Math.round(lng * 100) / 100, lat: Math.round(lat * 100) / 100 };
}

const key = process.env.MINIMAX_API_KEY;
const out = process.env.FEED_OUT || "public/feed.json";
if (!key) {
  console.error("MINIMAX_API_KEY missing");
  process.exit(1);
}

const SPANS = [
  { id: "wwi", hint: "1914到1918的真實戰役，裝備必須是當時已經列裝的火器、機槍、火砲、戰車或軍艦" },
  { id: "inter", hint: "1919到1935的真實衝突或演習，裝備必須是戰間期已存在的型號" },
  { id: "ww2a", hint: "1936到1941的真實戰役，點出一件當時在場的真實軍武" },
  { id: "ww2b", hint: "1942到1945的真實戰役，點出一件當時在場的戰車、飛機、軍艦或火砲" },
  { id: "cold", hint: "1946到1990的真實局部戰爭，只寫部隊與已列裝裝備，不寫平民，不寫核武製造" },
  { id: "now", hint: "1991到現在的真實戰役，裝備必須已經列裝或已經試飛，不要發明新型號" },
  { id: "p19", hint: "1800到1899的真實戰役，裝備必須是當時已經列裝的火繩槍、燧發槍、刺刀步槍、線膛砲或蒸汽鐵甲艦" },
  { id: "p16", hint: "1500到1799的真實戰役，裝備必須是當時已經列裝的火繩槍、輪發槍、火繩槍銃、長槍、刺刀步槍或野砲" },
  { id: "p11", hint: "1000到1499的真實戰役，裝備必須是當時已經列裝的長弓、弩、希臘火、突火槍、神臂弓、複合弓或攻城砲" },
  { id: "p01", hint: "公元前1000年以前的真實戰役，裝備必須是當時已經列裝的方陣長矛、短劍、標槍、弩、攻城槓或投石機" },
];

let feed = { items: [] };
try {
  feed = JSON.parse(readFileSync(out, "utf8"));
  if (!Array.isArray(feed.items)) feed.items = [];
} catch {
  feed = { items: [] };
}

/**
 * The war index lives at `public/war-index.json` in the app repo but at
 * `cute/war-index.json` in the Pages repo that actually runs this job, so the
 * path can't be hardcoded. Try `WAR_INDEX` first, then both known locations.
 */
const INDEX_CANDIDATES = [
  process.env.WAR_INDEX,
  new URL("../cute/war-index.json", import.meta.url),
  new URL("../public/war-index.json", import.meta.url),
];
let index = null;
for (const candidate of INDEX_CANDIDATES) {
  if (!candidate) continue;
  try {
    index = JSON.parse(readFileSync(candidate, "utf8"));
    break;
  } catch {
    // try the next candidate
  }
}
if (!index) {
  console.error(`war-index.json not found; tried ${INDEX_CANDIDATES.filter(Boolean).length} path(s)`);
  process.exit(1);
}
// The catalog's designation -> portrait map, published next to the war index.
// It lets a campaign card borrow the 立繪 the roster already paid for.
// The weapons a campaign may carry. The kit is chosen from here, and the
// model writes about that weapon, so the card has art by construction.
const library = loadLibrary(readFileSync, [
  process.env.WEAPON_LIBRARY,
  new URL("../cute/weapon-library.json", import.meta.url),
  new URL("../public/weapon-library.json", import.meta.url),
]);

const portraitIndex = loadPortraitIndex(readFileSync, [
  process.env.PORTRAIT_INDEX,
  new URL("../cute/portrait-index.json", import.meta.url),
  new URL("../public/portrait-index.json", import.meta.url),
]);

// A war is taken when its CARD is on the site, and a card is identified by
// its id. Two wars can share a name and still be two cards: 757-太原之戰
// and 1125-太原之戰 are different battles. Counting by name hid those, the
// index looked exhausted, and the second pass wrote the same card again.
const warId = (w) => `${w.y}-${w.name}`.replace(/\s+/g, "").slice(0, 32);
const takenIds = new Set(feed.items.map((it) => it.id).filter(Boolean));
const span = SPANS[feed.items.length % SPANS.length];
// The round-robin span may already be used up -- the 1900-onward lists are
// short and the writer gets through them in a week. Fall through to the next
// span that still has an unwritten war rather than giving up.
let pool = index.wars.filter((w) => w.span === span.id && !takenIds.has(warId(w)));
for (const s of SPANS) {
  if (pool.length) break;
  pool = index.wars.filter((w) => w.span === s.id && !takenIds.has(warId(w)));
}
// Every war in the index has a card already. A second pass is only allowed
// for a war whose id is still free, otherwise the feed ends up with copies
// of the same card: it once held 35 of them.
const repeat = pool.length === 0;
if (repeat) console.error("war index exhausted -- looking for a war without a card");
const spare = repeat ? index.wars.filter((w) => !takenIds.has(warId(w))) : [];
const war = repeat ? spare[0] : pool[0];
if (!war) {
  console.error("every war in the index already has a card -- nothing to write");
  process.exit(0);
}
if (repeat) console.error(`  second pass: ${war.name} (${war.y}) has no card of its own yet`);
console.error(`  war: ${war.name} (${war.y}, span ${war.span})`);

const libraryKit = pickKit(war, library, (feed.items?.length ?? 0), portraitIndex);
const prompt = briefPrompt(war, libraryKit);

const base = (process.env.MINIMAX_BASE_URL || "https://api.minimax.io/v1").replace(/\/$/, "");
// Swapped from MiniMax-M2.7-highspeed at the owner's call. Like the image
// model, this is unverified against the live API: if the service rejects it
// the run fails loudly with the response body rather than writing a bad entry.
// MINIMAX_MODEL=MiniMax-M2.7-highspeed reverts without a code change.
const model = process.env.MINIMAX_MODEL || "MiniMax-M3.1-Flash-Preview";
let lastError = "unknown";

// A campaign entry is a long generation. Node's undici headers timeout is 300s,
// so a slow reply used to throw straight through `once` -- and because the throw
// was never caught it killed the process before the retry loop below could run
// once, let alone three times. One slow answer cost the whole hour.
const TIMEOUT_MS = Number(process.env.FEED_TIMEOUT_MS || 600_000);

async function once() {
  let body;
  try {
    body = await postJsonOrThrow(
      `${base}/chat/completions`,
      {
        model,
        temperature: 0.6,
        max_completion_tokens: Number(process.env.FEED_MAX_TOKENS || 16000),
        messages: [
          { role: "system", content: "只用繁體中文。最後只留一個 JSON 物件。不要長篇推理，直接輸出答案。" },
          { role: "user", content: prompt + (lastError ? `\n上一份答案被拒絕：${lastError}。請修正後重新輸出。` : "") },
        ],
      },
      { headers: { Authorization: `Bearer ${key}` }, timeoutMs: TIMEOUT_MS },
    );
  } catch (err) {
    lastError = err instanceof Error ? err.message : String(err);
    console.error(`  transport: ${lastError}`);
    return null;
  }
  const raw = body.choices?.[0]?.message?.content ?? "";
  const cleaned = raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const blob = cleaned.includes("{") ? cleaned : raw;
  // Slicing from the first `{` to the last `}` breaks whenever the model echoes
  // the requested schema before the real object, so walk balanced braces and take
  // the last candidate that actually parses into a battle-shaped object.
  const candidates = [];
  let depth = 0;
  let from = -1;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < blob.length; i++) {
    const ch = blob[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") {
      if (depth === 0) from = i;
      depth++;
    } else if (ch === "}") {
      if (depth > 0) {
        depth--;
        if (depth === 0 && from >= 0) candidates.push(blob.slice(from, i + 1));
      }
    }
  }
  let item = null;
  for (const candidate of candidates.reverse()) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === "object" && parsed.kit) {
        item = parsed;
        break;
      }
    } catch {
      // not this one
    }
  }
  if (!item) return null;
  try {
    const brief = String(item.brief ?? "").replace(/\s+/g, " ").trim();
    const name = String(item.name ?? "").trim();
    const kit = item.kit ?? {};
    const history = String(kit.history ?? "").trim();
    if (brief.length < 40 || !name || history.length < 20) {
      lastError = `the brief (${brief.length} chars), the name or the kit history is too short`;
      console.error(`  ${lastError}`);
      return null;
    }
    // A second pass over the index re-examines a battle that is already in
    // the feed. That is allowed on purpose; the new kit is the point.
    if (!repeat && feed.items.some((it) => it.battle?.name === name)) {
      lastError = `the battle ${name} is already in the feed`;
      console.error(`  ${lastError}`);
      return null;
    }
    const y = Number(item.y);
    const m = Number(item.m);
    if (!y || m < 1 || m > 12) {
      lastError = `y=${item.y} and m=${item.m} are not a year and a month`;
      console.error(`  ${lastError}`);
      return null;
    }
    const kitYear = Number(kit.year);
    // The lower bound only rejects nonsense (0, typos). It has to reach into
    // the first millennium BC: the pre-1000 span writes BC service dates as
    // negative years, and the 1500-onward spans use four-digit years.
    //
    // The order works in both directions: a smaller number is an older year
    // in AD and in BC, so "the kit may not be later than the battle" is the
    // same comparison either way.
    if (!kitYear || kitYear < -4000 || kitYear > war.y) {
      lastError = `kit.year ${kit.year} is not a service year at or before ${war.y}`;
      console.error(`  ${lastError}`);
      return null;
    }
    // A theater of "戰場" is the placeholder the prompt used to carry, not a
    // place. The map has nothing to aim at with it, so the campaign is sent
    // back for another try.
    const theater = String(item.theater ?? "").trim();
    if (!theater || theater === "戰場" || theater.length < 2) {
      lastError = `the theater "${theater}" is not a place`;
      console.error(`  ${lastError}`);
      return null;
    }
    const layer = ["land", "air", "sea"].includes(kit.layer) ? kit.layer : "land";
    // The name and designation are cut to the length the card stores, and the
    // portrait id is derived from the cut values -- otherwise the backfill
    // (which reads the stored values) would compute a different file name.
    // The kit comes from the library when the library has one for this war:
    // the weapon, and so its picture, is decided before the model is asked.
    const chosen = libraryKit;
    const kitName = String(chosen?.name ?? kit.name ?? name).slice(0, 16);
    const kitDesignation = String(chosen?.designation ?? kit.designation ?? "").slice(0, 40);
    const kitYearFinal = chosen ? chosen.year : kitYear;
    const nationFinal = chosen ? chosen.nation : nation;
    const layerFinal = chosen ? chosen.layer : layer;
    // "su" is not a nation the game knows; the id is "ussr". The old list let
    // the model answer "su" and the card then fell back to a US uniform.
    const nation = ["us", "uk", "de", "ussr", "jp", "fr", "it", "cn", "se", "il", "gr", "tr"].includes(kit.nation) ? kit.nation : "us";
    return {
      id: `${war.y}-${war.name}`.replace(/\s+/g, "").slice(0, 32),
      added: new Date().toISOString(),
      span: war.span,
      source: index.source,
      place: placeOf(item),
      battle: { y: war.y, m, name: war.name, theater: theater.slice(0, 16), brief: brief.slice(0, 180) },
      kit: {
        name: kitName,
        designation: kitDesignation,
        year: kitYearFinal,
        yearBasis: "service_entry",
        nation: nationFinal,
        layer: layerFinal,
        history: (history || chosen?.history || "").slice(0, 120),
        // The card face draws a 立繪 when the kit has one. Without this the
        // campaign card rendered the "立繪待生成" placeholder even when the
        // same weapon already had art in the roster.
        portrait: chosen
          ? `portraits/${chosen.id}.jpg`
          : kitPortrait({ designation: kitDesignation, name: kitName }, portraitIndex),
      },
    };
  } catch (err) {
    lastError = err instanceof Error ? err.message : String(err);
    console.error(`  parse: ${lastError}`);
    return null;
  }
}

const ATTEMPTS = Number(process.env.FEED_ATTEMPTS || 3);
// The plan's usage limit is a hard cap, not a burst limit: asking again in
// fifteen seconds cannot get past it. Three attempts on a spent plan only
// waste the next job's budget, so the run stops and says so.
const QUOTA = /Token Plan usage limit|rate_limit_error/i;
let parsed = null;
for (let i = 1; i <= ATTEMPTS && !parsed; i++) {
  console.error(`attempt ${i}/${ATTEMPTS}`);
  parsed = await once();
  if (!parsed && QUOTA.test(lastError)) break;
  if (!parsed && i < ATTEMPTS) await new Promise((r) => setTimeout(r, 15_000 * i));
}
if (!parsed) {
  if (QUOTA.test(lastError)) {
    console.error(`the MiniMax plan's usage limit is reached -- no campaign written for ${war.name}.`);
    console.error("Nothing is lost: the next run picks the same war up. It needs credits, not a retry.");
    process.exit(1);
  }
  console.error(`no campaign written for ${war.name}: ${lastError} — will retry next hour`);
  process.exit(1);
}
// One card per war id. A duplicate would show up twice in the card grid.
if (feed.items.some((it) => it.id === parsed.id)) {
  console.error(`${parsed.id} is already on the feed -- not adding it again`);
  process.exit(0);
}
feed.items.push(parsed);
writeFileSync(out, JSON.stringify(feed, null, 2) + "\n");
console.log(parsed.battle.y, parsed.battle.name, parsed.kit.designation);
