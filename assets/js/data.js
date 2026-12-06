// LOL.GG data layer. Everything the UI reads goes through this one module.
//  - Game data + images: Riot Data Dragon, fetched live on every visit (latest patch).
//  - Stats (win/pick/ban, builds, runes, matchups, synergies): a JSON snapshot in /data/snapshot,
//    written by .github/workflows/refresh.yml from OP.GG's public MCP server. The client always
//    fetches the newest snapshot (no-store), so each visit shows the latest refresh.

const DD = 'https://ddragon.leagueoflegends.com';
const CDRAGON = 'https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1';

export const ELO_LABELS = {
  emerald_plus: 'Emerald+', all: 'All ranks', iron: 'Iron', bronze: 'Bronze', silver: 'Silver', gold: 'Gold',
  platinum: 'Platinum', emerald: 'Emerald', diamond: 'Diamond', diamond_plus: 'Diamond+', master: 'Master',
  master_plus: 'Master+', grandmaster: 'Grandmaster', challenger: 'Challenger',
};
export const ELO_ORDER = ['iron', 'bronze', 'silver', 'gold', 'platinum', 'emerald', 'diamond', 'master', 'grandmaster', 'challenger'];
export const LANES = [
  { id: 'top', label: 'Top', icon: 'top' },
  { id: 'jungle', label: 'Jungle', icon: 'jungle' },
  { id: 'mid', label: 'Mid', icon: 'middle' },
  { id: 'adc', label: 'ADC', icon: 'bottom' },
  { id: 'support', label: 'Support', icon: 'utility' },
];
export const CLASSES = ['Fighter', 'Mage', 'Assassin', 'Tank', 'Marksman', 'Support'];
export const TIER_LABEL = { 1: 'S+', 2: 'S', 3: 'A', 4: 'B', 5: 'C' };

// Stat shards aren't in runesReforged.json; names and icons from CommunityDragon perks.json.
const SHARDS = {
  5001: ['Health Scaling', 'statmodshealthplusicon'], 5002: ['Armor', 'statmodsarmoricon'],
  5003: ['Magic Resist', 'statmodsmagicresicon'], 5005: ['Attack Speed', 'statmodsattackspeedicon'],
  5007: ['Ability Haste', 'statmodscdrscalingicon'], 5008: ['Adaptive Force', 'statmodsadaptiveforceicon'],
  5010: ['Move Speed', 'statmodsmovementspeedicon'], 5011: ['Health', 'statmodshealthscalingicon'],
  5012: ['Resist Scaling', 'statmodsadaptiveforcescalingicon'], 5013: ['Tenacity and Slow Resist', 'statmodstenacityicon'],
};

const state = { version: null, champs: null, byId: null, items: null, runes: null, runeById: null, spells: null, meta: null, details: {}, snaps: {} };

const getJSON = async (url, opts) => { const r = await fetch(url, opts); if (!r.ok) throw new Error(`${r.status} ${url}`); return r.json(); };

export async function boot() {
  const versions = await getJSON(`${DD}/api/versions.json`, { cache: 'no-cache' });
  const v = (state.version = versions[0]);
  const base = `${DD}/cdn/${v}/data/en_US`;
  const [champs, items, runes, spells, meta] = await Promise.all([
    getJSON(`${base}/champion.json`), getJSON(`${base}/item.json`), getJSON(`${base}/runesReforged.json`),
    getJSON(`${base}/summoner.json`), loadMeta(),
  ]);
  state.champs = Object.values(champs.data).sort((a, b) => a.name.localeCompare(b.name));
  state.byId = Object.fromEntries(state.champs.map(c => [c.id, c]));
  state.items = items.data;
  state.runes = runes;
  state.runeById = {};
  for (const tree of runes) {
    state.runeById[tree.id] = { name: tree.name, icon: tree.icon, tree: true };
    tree.slots.forEach((s, si) => s.runes.forEach(r => (state.runeById[r.id] = { name: r.name, icon: r.icon, desc: r.shortDesc, tree: tree.id, slot: si })));
  }
  state.spells = Object.fromEntries(Object.values(spells.data).map(s => [Number(s.key), s]));
  state.meta = meta;
  return { version: v, meta };
}

async function loadMeta() {
  try {
    return await getJSON(`data/snapshot/meta.json?t=${Date.now()}`, { cache: 'no-store' });
  } catch (e) {
    console.warn('Stats snapshot unavailable', e);
    return null;
  }
}

export const version = () => state.version;
export const meta = () => state.meta;
export const champions = () => state.champs;
export const champ = id => state.byId[id];
export const findChamp = id => state.byId[id] || state.champs.find(c => c.id.toLowerCase() === String(id).toLowerCase() || c.name.toLowerCase() === String(id).toLowerCase());

// ---------- Images (all Riot assets, live from Data Dragon) ----------
export const img = {
  square: id => `${DD}/cdn/${state.version}/img/champion/${state.byId[id]?.image.full || id + '.png'}`,
  splash: id => `${DD}/cdn/img/champion/splash/${id}_0.jpg`,
  centered: id => `${DD}/cdn/img/champion/centered/${id}_0.jpg`,
  loading: id => `${DD}/cdn/img/champion/loading/${id}_0.jpg`,
  item: id => `${DD}/cdn/${state.version}/img/item/${id}.png`,
  rune: id => (state.runeById[id] ? `${DD}/cdn/img/${state.runeById[id].icon}` : ''),
  shard: id => (SHARDS[id] ? `${CDRAGON}/perk-images/statmods/${SHARDS[id][1]}.png` : ''),
  spell: key => (state.spells[key] ? `${DD}/cdn/${state.version}/img/spell/${state.spells[key].image.full}` : ''),
  ability: file => `${DD}/cdn/${state.version}/img/spell/${file}`,
  passive: file => `${DD}/cdn/${state.version}/img/passive/${file}`,
  lane: icon => new URL(`assets/img/lanes/${icon}.svg`, document.baseURI).href,
};
export const itemInfo = id => state.items[id] || null;
export const itemName = id => state.items[id]?.name || `Item ${id}`;
export const runeInfo = id => state.runeById[id] || null;
export const shardName = id => SHARDS[id]?.[0] || 'Stat shard';
export const spellName = key => state.spells[key]?.name || 'Summoner spell';
export const runeTrees = () => state.runes;

// ---------- Stats ----------
export const hasStats = () => !!state.meta;

/** Leaderboard rows for one rank bracket: [{id, lane, games, wr, pr, br, tier, rank, kda}] */
export function leaderboard(elo) {
  const m = state.meta;
  if (!m || !m.rows[elo]) return [];
  const total = m.totals[elo] || 1;
  return m.rows[elo].filter(r => state.byId[r[0]]).map(([id, lane, games, wr, br, tier, rank, kda]) => ({
    id, lane, games, wr, pr: games / total, br, tier, rank, kda, champ: state.byId[id],
  }));
}

export async function champSnapshot(id) {
  if (state.snaps[id]) return state.snaps[id];
  try {
    const s = await getJSON(`data/snapshot/champ/${id}.json?t=${state.meta?.generatedAt || Date.now()}`, { cache: 'no-cache' });
    return (state.snaps[id] = s);
  } catch { return null; }
}

export async function champDetail(id) {
  if (state.details[id]) return state.details[id];
  const d = await getJSON(`${DD}/cdn/${state.version}/data/en_US/champion/${id}.json`);
  return (state.details[id] = d.data[id]);
}

export const totalGames = elo => state.meta?.totals?.[elo] || 0;
