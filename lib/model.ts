// Token Radar — the radar-2 scoring model.
//
// A pre-token protocol's implied token-launch value is built from the sealed
// DefiLlama snapshot alone: its TVL, the market's going rate for a live token
// in its own category, its seven-day TVL growth, how long it has run with no
// token, and how many chains it runs on. Nothing here names a protocol in
// advance: every multiple is computed from the snapshot at build time, and
// the board is whatever the numbers rank.
//
//   implied = TVL x category multiple x growth x maturity x chains
//
// Category multiple: the median market-cap/TVL of the live-token protocols
// in the protocol's own category (market cap stands in for fully diluted
// value: the snapshot carries no FDV field). A category with fewer than
// three live protocols with a usable market cap falls back to the global
// median of 0.205. The multiple is clamped to [0.05, 1.00].
// Growth: the 7-day TVL change, clamped to [-50, +150]%, weighted 0.6, so a
// protocol growing 100% in a week scores 1.6 and one shrinking 50% scores
// 0.7. No reported change counts as flat.
// Maturity: 0.55 + 0.45 x min(age in days, 1460) / 1460. A protocol tracked
// for four years scores 1.0, a brand-new one 0.55. An unknown listing date
// counts as 365 days.
// Chains: 1 + 0.03 x min(chains - 1, 6). A protocol on one chain scores
// 1.00, one on seven or more scores 1.18.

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

export interface BoardRow {
  slug: string;
  name: string;
  category: string | null;
  rank: number;
  implied_value_usd: number;
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  chains: string[];
  watchlist: boolean;
  category_multiple: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  chain_multiplier: number;
  farm_steps: string[];
}

export interface CalibrationRow {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  mcap_usd: number | null;
  symbol: string | null;
  ratio: number | null;
  chains: string[];
}

export interface BoardBuild {
  asOf: string;
  source: string;
  floorUsd: number;
  rows: BoardRow[];
  calibration: CalibrationRow[];
  multiples: Record<string, number>;
  chains: string[];
  categories: string[];
}

/** The global median multiple, used when a category has too few live comparables. */
export const GLOBAL_MEDIAN = 0.205;
/** The category multiple is clamped to this range. */
export const MULTIPLE_MIN = 0.05;
export const MULTIPLE_MAX = 1.0;
/** A category needs this many live protocols with a usable market cap to price itself. */
export const MIN_LIVE_FOR_CATEGORY = 3;
/** Maturity stops growing after this many days (four years). */
export const MATURITY_CAP_DAYS = 1460;

/** A protocol records no token when DefiLlama carries neither a CoinGecko id nor a ticker. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

// The watchlist's own quality rule, from the snapshot's readme: a versioned
// name, a bridged / staked / wrapped product, or an exchange's own product is
// not a protocol still waiting on a launch of its own.
const VERSION_SUFFIX = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);
const EXCHANGE_PREFIXES = [
  'Binance',
  'Coinbase',
  'Bybit',
  'Kraken',
  'Bitget',
  'OKX',
  'Bitfinex',
  'Gemini',
];

/** True when the protocol is a version, a wrapped/staked/bridged product, or an exchange product. */
export function isExcluded(p: SnapshotProtocol): boolean {
  const name = p.name ?? '';
  if (VERSION_SUFFIX.test(name)) return true;
  if (p.category !== null && WRAPPED_CATEGORIES.has(p.category)) return true;
  const words = name.toLowerCase().match(/[a-z]+/g) ?? [];
  if (words.includes('wrapped') || words.includes('staked') || words.includes('staking')) return true;
  for (const prefix of EXCHANGE_PREFIXES) {
    if (name.startsWith(prefix)) return true;
  }
  return false;
}

/** The median of a non-empty list of numbers. */
export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

/**
 * One multiple per category: the median market-cap/TVL of the live-token
 * protocols in that category with a market cap above zero. A category with
 * fewer than MIN_LIVE_FOR_CATEGORY such protocols falls back to the global
 * median. Every multiple is clamped to [MULTIPLE_MIN, MULTIPLE_MAX].
 */
export function categoryMultiples(protocols: SnapshotProtocol[]): Map<string, number> {
  const ratios = new Map<string, number[]>();
  for (const p of protocols) {
    if (isPreToken(p)) continue;
    if (p.category === null) continue;
    if (p.mcap_usd === null || p.mcap_usd <= 0) continue;
    if (p.tvl_usd <= 0) continue;
    const list = ratios.get(p.category) ?? [];
    list.push(p.mcap_usd / p.tvl_usd);
    ratios.set(p.category, list);
  }
  const out = new Map<string, number>();
  for (const [category, list] of ratios) {
    const multiple = list.length >= MIN_LIVE_FOR_CATEGORY ? median(list) : GLOBAL_MEDIAN;
    out.set(category, clamp(multiple, MULTIPLE_MIN, MULTIPLE_MAX));
  }
  return out;
}

/** The growth multiplier: the 7-day TVL change, clamped, weighted 0.6. No change counts as flat. */
export function growthMultiplier(change7d: number | null): number {
  if (change7d === null || !Number.isFinite(change7d)) return 1;
  return 1 + 0.6 * (clamp(change7d, -50, 150) / 100);
}

/** Whole days from `listedAt` to `asOf`, both YYYY-MM-DD; null or unparseable counts as 365 days. */
export function ageDays(listedAt: string | null, asOf: string): number {
  if (listedAt === null) return 365;
  const start = Date.parse(listedAt);
  const end = Date.parse(asOf);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 365;
  return Math.max(0, Math.floor((end - start) / 86_400_000));
}

/** The maturity multiplier: 0.55 for a new protocol, 1.00 after four years tracked. */
export function maturityMultiplier(listedAt: string | null, asOf: string): number {
  const age = ageDays(listedAt, asOf);
  return 0.55 + (0.45 * Math.min(age, MATURITY_CAP_DAYS)) / MATURITY_CAP_DAYS;
}

/** The chain multiplier: 1.00 on one chain, 1.18 on seven or more. */
export function chainMultiplier(chains: string[]): number {
  return 1 + 0.03 * Math.min(Math.max(chains.length - 1, 0), 6);
}

/** The implied token-launch value of one protocol, in whole dollars. */
export function impliedValue(
  p: SnapshotProtocol,
  categoryMultiple: number,
  asOf: string,
): number {
  const value =
    p.tvl_usd *
    categoryMultiple *
    growthMultiplier(p.change_7d) *
    maturityMultiplier(p.listed_at, asOf) *
    chainMultiplier(p.chains);
  return Math.max(1, Math.round(value));
}

/**
 * The seven-step farm plan for one protocol. Concrete on purpose: what to
 * do, what it costs, and how long it takes. The same steps are generated
 * in-page by the dashboard, so the board and the page always agree.
 */
export function farmPlan(p: SnapshotProtocol): string[] {
  const name = p.name;
  return [
    `Open a fresh wallet used only for ${name} and fund it with about $150 plus $5 for gas; never reuse a wallet that holds your main funds, and back up the seed phrase on paper before you deposit anything.`,
    `Bridge about $150 into ${name} on its cheapest chain and open a real position, a deposit, a swap, or a liquidity stake, whichever the protocol offers; keep the receipt hash for every transaction you make.`,
    `Return once a week for four weeks and make one genuine qualifying transaction on ${name}, such as a swap, a deposit, or a governance vote; ten minutes a week is enough, and skipping a week weakens the pattern.`,
    `Leave the $150 position untouched for 30 days after your first deposit so the position ages; withdrawing early resets the clock on most airdrop snapshots, so plan the lock-up before you start.`,
    `Cap this farm at $150 and never add more because the price moved; ${name} has no token yet, so the position can fall to zero, and a farm is a lottery ticket, not an investment.`,
    `Log every transaction hash, date, and amount for ${name} in a notes file and screenshot each step; if a claim opens later, this record is the proof you were active before the snapshot.`,
    `Watch ${name} for a token or points announcement; claim promptly when it opens and withdraw the $150 position within a week, or close it after six months with no announcement and move on.`,
  ];
}

/** Parse and validate the sealed snapshot. Throws on anything but the documented shape. */
export function parseSnapshot(data: unknown): Snapshot {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new Error('snapshot: the top level is not an object');
  }
  const obj = data as Record<string, unknown>;
  if (typeof obj.as_of !== 'string' || typeof obj.source !== 'string') {
    throw new Error('snapshot: as_of and source are required strings');
  }
  if (typeof obj.floor_usd !== 'number' || !Array.isArray(obj.protocols) || !Array.isArray(obj.watchlist)) {
    throw new Error('snapshot: floor_usd, protocols and watchlist are required');
  }
  const protocols = (obj.protocols as Record<string, unknown>[]).map((raw) => {
    const p = raw as unknown as SnapshotProtocol;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || !Array.isArray(p.chains)) {
      throw new Error('snapshot: a protocol is missing slug, name or chains');
    }
    if (typeof p.tvl_usd !== 'number') throw new Error(`snapshot: ${p.slug} is missing tvl_usd`);
    return p;
  });
  return {
    as_of: obj.as_of as string,
    source: obj.source as string,
    floor_usd: obj.floor_usd as number,
    protocols,
    watchlist: obj.watchlist as string[],
  };
}

/**
 * Build the board: the full watchlist plus the early pre-token protocols
 * below the floor that pass the watchlist's quality rule, ranked by implied
 * value. The calibration set is the 30 live-token protocols with the most
 * TVL, shown on the dashboard's own tab as the comparables the multiples
 * come from.
 */
export function buildBoard(snapshot: Snapshot): BoardBuild {
  const multiples = categoryMultiples(snapshot.protocols);
  const watchlist = new Set(snapshot.watchlist);
  const floor = snapshot.floor_usd;
  const asOf = snapshot.as_of;

  const boardProtocols = snapshot.protocols.filter((p) => {
    if (!isPreToken(p)) return false;
    if (watchlist.has(p.slug)) return true;
    if (p.tvl_usd >= floor) return false;
    return !isExcluded(p);
  });

  const rows: BoardRow[] = boardProtocols.map((p) => {
    const multiple =
      p.category !== null && multiples.has(p.category)
        ? multiples.get(p.category)!
        : GLOBAL_MEDIAN;
    const clamped = clamp(multiple, MULTIPLE_MIN, MULTIPLE_MAX);
    return {
      slug: p.slug,
      name: p.name,
      category: p.category,
      rank: 0,
      implied_value_usd: impliedValue(p, clamped, asOf),
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      listed_at: p.listed_at,
      chains: [...p.chains],
      watchlist: watchlist.has(p.slug),
      category_multiple: clamped,
      growth_multiplier: growthMultiplier(p.change_7d),
      maturity_multiplier: maturityMultiplier(p.listed_at, asOf),
      chain_multiplier: chainMultiplier(p.chains),
      farm_steps: farmPlan(p),
    };
  });

  rows.sort((a, b) => {
    if (b.implied_value_usd !== a.implied_value_usd) return b.implied_value_usd - a.implied_value_usd;
    return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
  });
  rows.forEach((row, i) => {
    row.rank = i + 1;
  });

  const live = snapshot.protocols
    .filter((p) => !isPreToken(p))
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1))
    .slice(0, 30);
  const calibration: CalibrationRow[] = live.map((p) => ({
    slug: p.slug,
    name: p.name,
    category: p.category,
    tvl_usd: p.tvl_usd,
    mcap_usd: p.mcap_usd,
    symbol: p.symbol,
    ratio: p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 ? p.mcap_usd / p.tvl_usd : null,
    chains: [...p.chains],
  }));

  const chainSet = new Set<string>();
  for (const row of rows) for (const chain of row.chains) chainSet.add(chain);
  for (const row of calibration) for (const chain of row.chains) chainSet.add(chain);
  const chains = [...chainSet].sort();
  const categories = [...new Set(rows.map((row) => row.category).filter((c): c is string => c !== null))].sort();

  const multiplesObj: Record<string, number> = {};
  for (const [category, multiple] of [...multiples.entries()].sort()) multiplesObj[category] = multiple;

  return { asOf, source: snapshot.source, floorUsd: floor, rows, calibration, multiples: multiplesObj, chains, categories };
}

/**
 * The dashboard's data as a script: window.BOARD, compact keys, no
 * whitespace. Farm steps are generated in-page from the same template the
 * board uses, so they are not shipped twice.
 */
export function dataScript(build: BoardBuild): string {
  const chainIndex = new Map(build.chains.map((chain, i) => [chain, i]));
  const rows = build.rows.map((row) => ({
    s: row.slug,
    n: row.name,
    c: row.category,
    t: row.tvl_usd,
    g: row.change_7d,
    l: row.listed_at,
    h: row.chains.map((chain) => chainIndex.get(chain) ?? -1),
    m: row.category_multiple,
    v: row.implied_value_usd,
    r: row.rank,
    w: row.watchlist ? 1 : 0,
  }));
  const calibration = build.calibration.map((row) => ({
    s: row.slug,
    n: row.name,
    c: row.category,
    t: row.tvl_usd,
    mc: row.mcap_usd,
    sy: row.symbol,
    ra: row.ratio,
    h: row.chains.map((chain) => chainIndex.get(chain) ?? -1),
  }));
  const data = {
    asOf: build.asOf,
    floorUsd: build.floorUsd,
    multiples: build.multiples,
    chains: build.chains,
    categories: build.categories,
    rows,
    calibration,
  };
  return `window.BOARD = ${JSON.stringify(data)};\n`;
}
