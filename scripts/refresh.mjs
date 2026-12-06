// Refreshes the stats snapshot in /data/snapshot from OP.GG's public MCP server.
// Run by .github/workflows/refresh.yml on a schedule; also runnable locally: `node scripts/refresh.mjs`.
import { callTool } from './opgg.mjs';
import { mkdir, writeFile, readdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'data', 'snapshot');
const ELOS = (process.env.ELOS || 'emerald_plus,all,iron,bronze,silver,gold,platinum,emerald,diamond,diamond_plus,master,master_plus,grandmaster,challenger').split(',');
const LANES = ['top', 'jungle', 'mid', 'adc', 'support'];
const CONCURRENCY = Number(process.env.CONCURRENCY || 6);
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null; // debug: limit to champion ids
const MIN_ROLE_RATE = 0.1;

const FIELDS = [
  'data.summary.average_stats.{play,win_rate,pick_rate,ban_rate,kda,tier,rank}',
  'data.summary.positions[].name',
  'data.summary.positions[].stats.{play,win_rate,pick_rate,role_rate,ban_rate,kda}',
  'data.summary.positions[].stats.tier_data.{tier,rank}',
  'data.summary.positions[].roles[].stats.{play,win}',
  'data.strong_counters[].{champion_id,play,win}',
  'data.weak_counters[].{champion_id,play,win}',
  ...['top', 'jungle', 'mid', 'adc', 'support'].map(l => `data.synergies.${l}[].{synergy_champion_id,play,win}`),
  'data.core_items.{ids[],pick_rate,play,win}',
  'data.boots.{ids[],pick_rate,play,win}',
  'data.starter_items.{ids[],pick_rate,play,win}',
  'data.fourth_items[].{ids[],pick_rate,play,win}',
  'data.fifth_items[].{ids[],pick_rate,play,win}',
  'data.sixth_items[].{ids[],pick_rate,play,win}',
  'data.summoner_spells.{ids[],pick_rate,play,win}',
  'data.runes.{primary_page_id,primary_rune_ids[],secondary_page_id,secondary_rune_ids[],stat_mod_ids[],pick_rate,play,win}',
  'data.skills.{order[],pick_rate,play,win}',
  'data.skill_masteries.{ids[],pick_rate,play,win}',
  'data.damage_type',
];

const getJSON = async u => { const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); };

async function pool(items, n, fn) {
  let idx = 0, done = 0;
  const results = new Array(items.length);
  await Promise.all(Array.from({ length: n }, async () => {
    while (idx < items.length) {
      const k = idx++;
      try { results[k] = await fn(items[k]); } catch (e) { results[k] = { error: String(e.message || e) }; }
      if (++done % 100 === 0) console.log(`  ${done}/${items.length}`);
    }
  }));
  return results;
}

const nameCandidates = (champ) => {
  const plain = champ.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const snake = plain.toUpperCase().replace(/&.*$/, '').replace(/['.]/g, '').trim().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '');
  const snakeApos = plain.toUpperCase().replace(/&.*$/, '').trim().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '');
  return [...new Set([snake, snakeApos, champ.id.toUpperCase(), snake.replace(/_/g, '')])];
};

const pair = o => o && o.ids ? { ids: o.ids, g: o.play, w: o.win } : null;
const pairs = a => (a || []).filter(Boolean).map(o => ({ id: o.ids?.[0], g: o.play, w: o.win }));

function compact(d, byKey, lane) {
  const s = d.summary?.average_stats || {};
  const LN = { top: 'TOP', jungle: 'JUNGLE', mid: 'MID', adc: 'ADC', support: 'SUPPORT' };
  const positions = d.summary?.positions || [];
  const pos = positions.find(p => p.name === LN[lane]) || positions[0];
  const ps = pos?.stats || {};
  let games = 0, wins = 0;
  for (const r of pos?.roles || []) { games += r.stats?.play || 0; wins += r.stats?.win || 0; }
  const cid = n => byKey[n] || null;
  const cnt = a => (a || []).map(c => ({ c: cid(c.champion_id), g: c.play, w: c.win })).filter(c => c.c);
  const syn = {};
  for (const l of LANES) {
    const a = (d.synergies || {})[l];
    if (a && a.length) syn[l] = a.map(c => ({ c: cid(c.synergy_champion_id), g: c.play, w: c.win })).filter(c => c.c);
  }
  const rn = d.runes;
  return {
    // Lane-specific numbers (average_stats is the champion across all lanes).
    g: ps.play ?? s.play ?? null,
    // Win rate from exact win/play counts (summed over sub-roles) when available, else OP.GG's rounded rate.
    wr: games > 500 ? wins / games : ps.win_rate ?? s.win_rate ?? null,
    br: ps.ban_rate ?? s.ban_rate ?? null, kda: ps.kda ?? s.kda ?? null,
    tier: ps.tier_data?.tier ?? s.tier ?? null, rank: ps.tier_data?.rank ?? s.rank ?? null,
    rr: ps.role_rate ?? null,
    dmg: d.damage_type || null,
    build: {
      core: pair(d.core_items), boots: pair(d.boots), start: pair(d.starter_items),
      i4: pairs(d.fourth_items), i5: pairs(d.fifth_items), i6: pairs(d.sixth_items),
      spells: pair(d.summoner_spells),
      runes: rn ? { p: rn.primary_page_id, pr: rn.primary_rune_ids, s: rn.secondary_page_id, sr: rn.secondary_rune_ids, sh: rn.stat_mod_ids, g: rn.play, w: rn.win } : null,
      skills: d.skills ? { order: d.skills.order, g: d.skills.play, w: d.skills.win } : null,
      max: d.skill_masteries ? { ids: d.skill_masteries.ids, g: d.skill_masteries.play, w: d.skill_masteries.win } : null,
    },
    strong: cnt(d.strong_counters), weak: cnt(d.weak_counters), syn,
  };
}

async function main() {
  const t0 = Date.now();
  const versions = await getJSON('https://ddragon.leagueoflegends.com/api/versions.json');
  const patch = versions[0];
  const champJson = await getJSON(`https://ddragon.leagueoflegends.com/cdn/${patch}/data/en_US/champion.json`);
  let champs = Object.values(champJson.data).map(c => ({ id: c.id, key: Number(c.key), name: c.name, tags: c.tags }));
  if (ONLY) champs = champs.filter(c => ONLY.includes(c.id));
  const byKey = Object.fromEntries(Object.values(champJson.data).map(c => [Number(c.key), c.id]));
  const byName = Object.fromEntries(Object.values(champJson.data).map(c => [c.name.toLowerCase(), c.id]));
  console.log(`Patch ${patch}, ${champs.length} champions`);

  // 1. Lane meta (Emerald+): decides which champion/lane pairs exist and gives exact win counts.
  const lanePairs = new Map(); // id -> [{lane, rr, g}]
  for (const lane of LANES) {
    const r = await callTool('lol_list_lane_meta_champions', { position: lane,
      desired_output_fields: [`data.positions.${lane}[].{champion,play,win,role_rate}`] });
    for (const row of r.data.positions[lane] || []) {
      const id = byName[row.champion.toLowerCase()] || byName[row.champion.toLowerCase().replace(' & willump', '')];
      if (!id) { console.warn('  unmapped', row.champion); continue; }
      if (!lanePairs.has(id)) lanePairs.set(id, []);
      lanePairs.get(id).push({ lane, rr: row.role_rate, g: row.play });
    }
  }
  const guess = c => c.tags.includes('Marksman') ? 'adc' : c.tags.includes('Support') ? 'support' : c.tags.includes('Mage') || c.tags.includes('Assassin') ? 'mid' : 'top';

  // 2. Resolve OP.GG champion names + positions.
  const nameOf = {};
  const plan = [];
  await pool(champs, CONCURRENCY, async c => {
    const known = lanePairs.get(c.id) || [];
    const probeLane = known.sort((a, b) => b.g - a.g)[0]?.lane || guess(c);
    let probe = null;
    for (const n of nameCandidates(c)) {
      try {
        probe = await callTool('lol_get_champion_analysis', { champion: n, position: probeLane, game_mode: 'ranked',
          desired_output_fields: ['data.summary.positions[].name', 'data.summary.positions[].stats.{play,role_rate}'] });
        nameOf[c.id] = n; break;
      } catch { /* try next spelling */ }
    }
    if (!nameOf[c.id]) { console.warn('  no OP.GG name for', c.id); return; }
    let lanes = known.filter(k => k.rr >= MIN_ROLE_RATE).map(k => k.lane);
    if (!lanes.length) {
      const posName = (probe?.data?.summary?.positions || [])[0]?.name?.toLowerCase();
      lanes = [posName && LANES.includes(posName) ? posName : probeLane];
    }
    for (const lane of lanes) for (const elo of ELOS) plan.push({ id: c.id, lane, elo });
  });
  console.log(`Fetching ${plan.length} champion/lane/rank analyses`);

  // 3. Full analysis per champion x lane x rank.
  const results = await pool(plan, CONCURRENCY, async job => {
    const r = await callTool('lol_get_champion_analysis', { champion: nameOf[job.id], position: job.lane,
      game_mode: 'ranked', tier: job.elo, desired_output_fields: FIELDS });
    return compact(r.data || {}, byKey, job.lane);
  });

  const perChamp = {};
  let failed = 0;
  plan.forEach((job, k) => {
    const r = results[k];
    if (!r || r.error || !r.g) { failed++; return; }
    ((perChamp[job.id] ??= {})[job.elo] ??= {})[job.lane] = r;
  });

  // 4. Write files. meta.json carries the leaderboard rows; champ/<id>.json the full detail.
  await mkdir(path.join(OUT, 'champ'), { recursive: true });
  if (!ONLY) for (const f of await readdir(path.join(OUT, 'champ'))) if (!perChamp[f.replace('.json', '')]) await unlink(path.join(OUT, 'champ', f));
  const rows = {};
  const totals = {};
  for (const elo of ELOS) {
    rows[elo] = [];
    for (const [id, byElo] of Object.entries(perChamp)) for (const [lane, r] of Object.entries(byElo[elo] || {})) {
      rows[elo].push([id, lane, r.g, +r.wr.toFixed(4), r.br, r.tier, r.rank, r.kda]);
    }
    // Each ranked game has 10 picks, so total games = sum of picks / 10. Pick rate = picks / games.
    totals[elo] = Math.round(rows[elo].reduce((s, r) => s + r[2], 0) / 10);
  }
  for (const [id, byElo] of Object.entries(perChamp)) {
    await writeFile(path.join(OUT, 'champ', id + '.json'), JSON.stringify({ id, elos: byElo }));
  }
  const meta = {
    source: 'OP.GG public MCP server (mcp-api.op.gg), ranked solo/duo',
    generatedAt: new Date().toISOString(), ddragonPatch: patch, elos: ELOS, totals,
    columns: ['id', 'lane', 'games', 'winRate', 'banRate', 'tier', 'rank', 'kda'], rows,
    failed, seconds: Math.round((Date.now() - t0) / 1000),
  };
  await writeFile(path.join(OUT, 'meta.json'), JSON.stringify(meta));
  console.log(`Done in ${meta.seconds}s, ${Object.keys(perChamp).length} champions, ${failed} failed requests`);
  if (Object.keys(perChamp).length < champs.length * 0.8) { console.error('Too many champions missing, failing run'); process.exit(1); }
}
main().catch(e => { console.error(e); process.exit(1); });
