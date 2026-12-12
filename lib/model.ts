// Token Launch Radar model (radar-2).
//
// Question: if a protocol that records no token today launched one at its current
// scale, what would the market plausibly pay for it, and what should a reader do
// now to be positioned for that launch?
//
// Method, derived only from the sealed snapshot's own figures:
//   1. Universe: every protocol that records no token (no mcap, no gecko id, no
//      symbol), minus wrapped/staked/bridged products of tokens that already
//      trade, exchanges, and versioned pools of another protocol. The house
//      watchlist is always included; it is the floor, never the ceiling.
//   2. Category multiple: for each category, the median market-cap / TVL of the
//      snapshot's live-token protocols in that category, shrunk toward the
//      global median when the sample is thin and clamped to [0.04, 0.90].
//      This is what the market actually pays per dollar of TVL in that sector.
//   3. Momentum: seven-day TVL change, clamped and damped (one week is noise,
//      so it moves value by at most about a quarter).
//   4. Maturity: how long the protocol has run with no token recorded; a
//      protocol that survived years of TVL without launching is worth more
//      per dollar than a three-week-old vault.
//   5. Breadth: a small premium for operating on many chains, where a token
//      would have more surfaces to capture fees and governance.
//
//   implied = tvl * categoryMultiple * momentum * maturity * breadth
//
// No protocol name is special-cased. Live-token protocols are never ranked;
// they only calibrate the multiples and appear in the dashboard as the
// market's own reference values.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export const MODEL_VERSION = 'radar-2';

export interface CategoryMultiple {
  category: string;
  multiple: number;
  samples: number;
  median_raw: number;
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  watchlist: boolean;
  implied_value_usd: number;
  value_low_usd: number;
  value_high_usd: number;
  confidence: number;
  model: {
    category_multiple: number;
    category_samples: number;
    momentum_multiplier: number;
    maturity_multiplier: number;
    breadth_multiplier: number;
  };
  farm_steps: string[];
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  mcap_usd: number;
  mcap_tvl: number;
  change_7d: number | null;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  universe_size: number;
  watchlist_size: number;
  board_size: number;
  live_size: number;
  global_multiple: number;
  category_multiples: CategoryMultiple[];
  rows: BoardRow[];
  live: LiveRow[];
}

const DAY_MS = 86_400_000;
const EXCLUDED_CATEGORIES = new Set([
  'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking',
  'Restaked BTC', 'CEX',
]);
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

export function recordsNoToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** A protocol the board may rank: records no token and is not a derivative of one that trades. */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!recordsNoToken(p)) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (VERSIONED.test(p.name) || WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_PREFIX.test(p.name)) return false;
  return p.tvl_usd > 0;
}

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

function median(values: number[]): number {
  const sorted = [...values].sort((x, y) => x - y);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** Market cap per dollar of TVL, by category, from the snapshot's live-token protocols. */
export function categoryMultiples(snapshot: Snapshot): { global: number; byCategory: Map<string, CategoryMultiple> } {
  const live = snapshot.protocols.filter(
    (p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd >= 5_000_000,
  );
  const global = live.length > 0 ? median(live.map((p) => p.mcap_usd! / p.tvl_usd)) : 0.2;
  const groups = new Map<string, number[]>();
  for (const p of live) {
    const key = p.category ?? 'Uncategorised';
    const list = groups.get(key) ?? [];
    // Winsorise: a few live protocols trade at hundreds of times TVL and
    // would otherwise poison a thin category's multiple.
    list.push(clamp(p.mcap_usd! / p.tvl_usd, 0.01, 2.0));
    groups.set(key, list);
  }
  const byCategory = new Map<string, CategoryMultiple>();
  for (const [category, ratios] of groups) {
    const raw = median(ratios);
    // Shrink thin samples toward the global median: 8 pseudo-observations,
    // so one live peer can never set a whole category's price on its own.
    const shrunk = (ratios.length * raw + 8 * global) / (ratios.length + 8);
    byCategory.set(category, {
      category,
      multiple: round4(clamp(shrunk, 0.04, 0.6)),
      samples: ratios.length,
      median_raw: round4(raw),
    });
  }
  return { global: round4(clamp(global, 0.04, 0.9)), byCategory };
}

export function momentumMultiplier(change7d: number | null): number {
  if (change7d === null || !Number.isFinite(change7d)) return 1;
  return round4(1 + (clamp(change7d, -50, 80) / 100) * 0.35);
}

export function maturityMultiplier(age: number | null): number {
  if (age === null) return 0.85;
  return round4(0.7 + 0.3 * (Math.min(age, 900) / 900));
}

export function breadthMultiplier(chains: string[]): number {
  return round4(1 + 0.02 * Math.min(Math.max(chains.length - 1, 0), 9));
}

/** 0..100: how much evidence backs the row (scale, age, breadth, momentum sign). */
export function confidenceScore(p: SnapshotProtocol, age: number | null, onWatchlist: boolean): number {
  let score = 30;
  score += clamp(Math.log10(Math.max(p.tvl_usd, 1)) - 6.7, 0, 3) * 10; // $5M..$5B
  score += age === null ? 4 : clamp(age / 900, 0, 1) * 18;
  score += clamp(p.chains.length - 1, 0, 9);
  if (p.change_7d !== null) score += p.change_7d >= 0 ? 6 : 2;
  if (onWatchlist) score += 5;
  return Math.round(clamp(score, 5, 97));
}

// ---------------------------------------------------------------- farm plans

function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 1_000_000_000) return 250;
  if (p.tvl_usd >= 250_000_000) return 150;
  if (p.tvl_usd >= 75_000_000) return 100;
  if (p.tvl_usd >= 25_000_000) return 75;
  return 50;
}

function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 60;
  if (age < 540) return 45;
  return 30;
}

/** The one position that counts as real usage for this category. */
function coreAction(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const n = p.name;
  if (c.includes('prediction')) return `Deposit $${capital} on ${n} (${chain}) and trade two or three real markets with small size, keeping some balance idle between trades`;
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('basis')) return `Deposit $${capital} of margin on ${n} (${chain}), open one small delta-neutral or hedged position, and keep margin above 150% so it never liquidates`;
  if (c.includes('dex') || c.includes('liquidity')) return `Provide $${capital} to a major ${n} pool on ${chain} (a stable or blue-chip pair, not a meme pair) and leave the LP position in place`;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC or ETH to ${n} on ${chain}, then borrow a small amount against it and repay half, so both sides of the market see your wallet`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('yield aggregator') || c.includes('farm')) return `Deposit $${capital} into a flagship ${n} vault on ${chain} and keep the vault shares; do not chase the highest-APY vault, pick the largest one`;
  if (c.includes('rwa')) return `Mint or buy $${capital} of ${n}'s yield asset on ${chain}, complete any KYC the issuer requires, and hold through at least one yield distribution`;
  if (c.includes('stable')) return `Mint $${capital} of ${n}'s stable asset on ${chain} and use it once in a pool or payment, rather than only holding it in the wallet`;
  if (c.includes('insurance')) return `Buy $${capital} of cover through ${n} on ${chain} for a position you actually hold, and keep the policy until it expires`;
  if (c.includes('chain')) return `Bridge $${capital} onto ${n}, make a handful of native transactions over several days, and use two or three of its largest apps`;
  if (c.includes('restak') || c.includes('staking')) return `Stake $${capital} through ${n} on ${chain} and keep the receipt token in the same wallet for the whole window`;
  if (c.includes('bridge')) return `Bridge $${capital} through ${n} to ${chain}, use the funds in one app there, then bridge a smaller amount back a week later`;
  if (c.includes('yield') || c.includes('governance')) return `Deposit $${capital} into ${n} on ${chain} in its main product and keep the position through a full rewards epoch`;
  return `Deposit $${capital} into ${n}'s main product on ${chain} and keep the position open; real usage, not a one-minute round trip`;
}

function weeklyAction(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('prediction')) return 'place one small trade a week and claim any winnings';
  if (c.includes('derivative') || c.includes('basis')) return 'adjust the hedge once a week and add a little margin';
  if (c.includes('dex')) return 'make one swap a week through the pool you LP in';
  if (c.includes('lend') || c.includes('cdp')) return 'add or repay a small amount each week so the account stays active';
  if (c.includes('rwa')) return 'check the yield distribution weekly and reinvest a small amount';
  if (c.includes('chain')) return 'make a few native transactions each week across different apps';
  return 'top up or compound a small amount each week so the position shows repeat activity';
}

/**
 * Seven concrete steps with cost and time, derived from the protocol's own
 * record. The same plan is regenerated in the dashboard for the detail view.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): string[] {
  const chain = p.chains[0] ?? 'its main chain';
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = capital >= 150 ? 8 : 4;
  const steps = [
    `Set up one dedicated farming wallet, fund it with about $${capital + 25} on ${chain}, and keep the seed phrase offline. Cost: under $3 of gas. Time: 5 minutes.`,
    `${coreAction(p, capital, chain)}. Cost: $${capital} of capital plus about $${gas} of gas. Time: 15 minutes to set up.`,
    `Stay active: ${weeklyAction(p)}, on different days rather than in one burst. Cost: about $2 of gas a week. Time: 10 minutes a week.`,
    `Hold for at least ${hold} days so the wallet appears in more than one snapshot window; set a calendar reminder instead of checking daily. Cost: the $${capital} stays deployed. Time: ${hold} days.`,
    `Check ${p.name}'s own app and official channels weekly for a points page, quests or a claim announcement, and only ever claim from links the protocol itself publishes. Cost: nothing; never pay to claim. Time: 5 minutes a week.`,
    `Watch the exit signals: if TVL falls more than 30% in a week or the team goes silent for a month, withdraw to the wallet and stop adding. Cost: about $${gas} of gas to exit. Time: 10 minutes.`,
    `Log the wallet, dates, amounts and transaction hashes in a farm log, so a future claim is easy to prove and the position is easy to unwind. Cost: nothing. Time: 5 minutes.`,
  ];
  return steps.map((s) => (s.length > 600 ? `${s.slice(0, 596)}...` : s));
}

// ------------------------------------------------------------------- the board

export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const watchlist = new Set(snapshot.watchlist);
  const { global, byCategory } = categoryMultiples(snapshot);
  const chosen = new Map<string, SnapshotProtocol>();
  for (const p of snapshot.protocols) {
    if (isRankable(p) || watchlist.has(p.slug)) chosen.set(p.slug, p);
  }
  const scored = [...chosen.values()].map((p) => {
    const age = ageDays(snapshot.as_of, p.listed_at);
    const cat = byCategory.get(p.category ?? 'Uncategorised');
    const multiple = cat?.multiple ?? global;
    const momentum = momentumMultiplier(p.change_7d);
    const maturity = maturityMultiplier(age);
    const breadth = breadthMultiplier(p.chains);
    const implied = Math.max(1, Math.round(p.tvl_usd * multiple * momentum * maturity * breadth));
    const confidence = confidenceScore(p, age, watchlist.has(p.slug));
    const spread = 1.6 - confidence / 100; // 0.63..1.55
    return { p, age, cat, multiple, momentum, maturity, breadth, implied, confidence, spread };
  });
  scored.sort((a, b) => b.implied - a.implied || b.p.tvl_usd - a.p.tvl_usd || (a.p.slug < b.p.slug ? -1 : 1));
  const board: BoardRow[] = scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    listed_at: s.p.listed_at,
    age_days: s.age,
    watchlist: watchlist.has(s.p.slug),
    implied_value_usd: s.implied,
    value_low_usd: Math.max(1, Math.round(s.implied * (1 - 0.45 * s.spread))),
    value_high_usd: Math.round(s.implied * (1 + 0.9 * s.spread)),
    confidence: s.confidence,
    model: {
      category_multiple: s.multiple,
      category_samples: s.cat?.samples ?? 0,
      momentum_multiplier: s.momentum,
      maturity_multiplier: s.maturity,
      breadth_multiplier: s.breadth,
    },
    farm_steps: farmSteps(s.p, s.age),
  }));
  const live: LiveRow[] = snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.category !== 'CEX')
    .sort((a, b) => b.mcap_usd! - a.mcap_usd!)
    .slice(0, 24)
    .map((p) => ({
      slug: p.slug, name: p.name, category: p.category, tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd!, mcap_tvl: round4(p.mcap_usd! / Math.max(p.tvl_usd, 1)),
      change_7d: p.change_7d,
    }));
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    universe_size: snapshot.protocols.length,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    live_size: live.length,
    global_multiple: global,
    category_multiples: [...byCategory.values()]
      .filter((c) => c.samples >= 3)
      .sort((a, b) => b.multiple - a.multiple),
    rows: board,
    live,
  };
  return { board, radar };
}

/** Why a board would fail the gate, or null. Mirrors the published gate rows. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `board has ${board.length} rows`;
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `missing watchlist slugs: ${missing.slice(0, 5).join(', ')}`;
  for (let i = 0; i < board.length; i++) {
    const r = board[i]!;
    if (r.rank !== i + 1) return `rank ${i + 1} is ${r.rank}`;
    if (i > 0 && r.implied_value_usd > board[i - 1]!.implied_value_usd) return `value rises at rank ${r.rank}`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} implied value`;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} farm steps count`;
    for (const s of r.farm_steps) {
      if (s.trim().length < 20 || s.trim().length > 600) return `${r.slug} farm step length ${s.length}`;
    }
  }
  if (board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) return 'all values equal';
  return null;
}

export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Record<string, unknown>;
  if (typeof raw.as_of !== 'string' || !Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) {
    throw new Error('snapshot.json is not the sealed snapshot shape');
  }
  const protocols = (raw.protocols as Record<string, unknown>[]).map((p) => ({
    slug: String(p.slug),
    name: String(p.name),
    category: typeof p.category === 'string' ? p.category : null,
    chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
    tvl_usd: Number(p.tvl_usd),
    change_7d: typeof p.change_7d === 'number' ? p.change_7d : null,
    mcap_usd: typeof p.mcap_usd === 'number' ? p.mcap_usd : null,
    listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
    gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
    symbol: typeof p.symbol === 'string' ? p.symbol : null,
  }));
  return {
    as_of: raw.as_of,
    source: String(raw.source ?? ''),
    floor_usd: Number(raw.floor_usd ?? 50_000_000),
    protocols,
    watchlist: raw.watchlist as string[],
  };
}

export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
