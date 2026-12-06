import * as D from './data.js?v=1';
import * as C from './charts.js?v=1';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (v, d = 1) => (v == null || isNaN(v) ? '–' : (v * 100).toFixed(d) + '%');
const num = n => (n == null ? '–' : n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'K' : n.toLocaleString());
const wrClass = v => (v >= 0.515 ? 'win' : v < 0.485 ? 'loss' : '');
const laneOf = id => D.LANES.find(l => l.id === id);
const laneIc = (id, extra = '') => `<span class="lane-ic ${extra}" style="--m:url(${D.img.lane(laneOf(id).icon)})" aria-hidden="true"></span>`;
const ICON = {
  search: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  x: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  chev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
  left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>',
  right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>',
  arrow: '<svg class="arrow" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h6M6.5 3.5 9 6 6.5 8.5"/></svg>',
  flip: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 0 1 15-6.7L21 8M21 3v5h-5M21 12a9 9 0 0 1-15 6.7L3 16M3 21v-5h5"/></svg>',
  sort: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M6 13l6 6 6-6"/></svg>',
};
const app = $('#app');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- State ----------
const prefs = Object.assign({ elo: 'emerald_plus', lane: 'all', cls: 'all', sort: 'tier' }, JSON.parse(localStorage.getItem('lolgg:prefs') || '{}'));
const savePrefs = () => localStorage.setItem('lolgg:prefs', JSON.stringify({ elo: prefs.elo, lane: prefs.lane, cls: prefs.cls, sort: prefs.sort }));
let query = '';
const SORTS = {
  tier: { label: 'Tier', key: r => [r.tier ?? 9, r.rank ?? 999], asc: true },
  wr: { label: 'Win rate', key: r => r.wr },
  pr: { label: 'Pick rate', key: r => r.pr },
  pop: { label: 'Popularity', hint: 'Pick + ban rate', key: r => r.pr + (r.br || 0) },
  br: { label: 'Ban rate', key: r => r.br || 0 },
  games: { label: 'Games', key: r => r.games },
};

// ---------- Boot ----------
async function start() {
  app.innerHTML = `<div class="loading"><div class="spinner"></div>Loading the latest patch…</div>`;
  try { await D.boot(); } catch (e) {
    console.error(e);
    app.innerHTML = `<div class="wrap empty"><b>Couldn't reach Riot's Data Dragon.</b>Check your connection and refresh.</div>`;
    return;
  }
  const m = D.meta();
  $('#patch').innerHTML = `<span class="dot"></span>Patch ${esc(D.version().split('.').slice(0, 2).join('.'))}`;
  $('#patch').title = m ? `Stats refreshed ${new Date(m.generatedAt).toLocaleString()}` : 'Stats unavailable';
  $('#foot-meta').innerHTML = footMeta(m);
  window.addEventListener('hashchange', route);
  route();
}

function footMeta(m) {
  const v = esc(D.version());
  if (!m) return `Game data and art: Riot Data Dragon, patch ${v}. Stats snapshot failed to load.`;
  return `Stats: ranked solo/duo data from OP.GG's public data service, refreshed every 6 hours (last refresh ${esc(ago(m.generatedAt))}). Game data and art: Riot Data Dragon, patch ${v}, loaded live.`;
}
function ago(iso) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso)) / 60000));
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  return h < 48 ? `${h} hr ago` : `${Math.round(h / 24)} days ago`;
}

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, qs] = raw.split('?');
  return { parts: path.split('/').filter(Boolean).map(decodeURIComponent), params: new URLSearchParams(qs || '') };
}

let cleanup = [];
function route() {
  cleanup.forEach(f => f()); cleanup = [];
  closeSheet(true);
  const { parts, params } = parseHash();
  if (parts[0] === 'champion' && parts[1]) {
    const c = D.findChamp(parts[1]);
    if (c) return renderChampion(c, parts[2], params.get('elo'));
  }
  if (params.get('elo') && D.ELO_LABELS[params.get('elo')]) prefs.elo = params.get('elo');
  if (params.get('lane')) prefs.lane = params.get('lane');
  if (params.get('class')) prefs.cls = params.get('class');
  if (params.get('sort') && SORTS[params.get('sort')]) prefs.sort = params.get('sort');
  renderHome();
}

function setTopbar(mini) {
  $('#mini').innerHTML = mini || '';
  $('#mini').classList.remove('show');
}

// ---------- Fuzzy search ----------
const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, '');
function fuzzy(q, name) {
  q = norm(q).replace(/ /g, ''); const n = norm(name); const nn = n.replace(/ /g, '');
  if (!q) return 1;
  if (nn.startsWith(q)) return 100 - nn.length * 0.1;
  if (n.split(' ').some(w => w.startsWith(q))) return 80;
  if (nn.includes(q)) return 60;
  let i = 0, score = 0, streak = 0;
  for (const ch of nn) { if (ch === q[i]) { i++; streak++; score += streak; } else streak = 0; if (i === q.length) break; }
  return i === q.length ? 10 + score : 0;
}

// ---------- Home ----------
function renderHome() {
  document.title = 'LOL.GG · Best builds, runes and counters for every champion';
  setTopbar('');
  const m = D.meta();
  const total = D.totalGames(prefs.elo);
  app.innerHTML = `
  <section class="hero wrap">
    <div class="hero-grid"><div>
    <h1>Every champion. The build that <em>wins.</em></h1>
    <p>Builds, runes, counters and power spikes from real ranked games.</p>
    <div class="facts">
      <span><strong>Patch ${esc(D.version())}</strong> game data</span>
      ${m ? `<span><strong>${num(total)}</strong> ${esc(D.ELO_LABELS[prefs.elo])} games</span><span>Stats updated <strong>${esc(ago(m.generatedAt))}</strong></span>` : '<span class="loss">Stats source unavailable right now</span>'}
    </div></div>
    ${leaders()}
    </div>
    <div class="search" id="search">
      ${ICON.search}
      <input id="q" type="search" inputmode="search" autocomplete="off" spellcheck="false" placeholder="Search ${D.champions().length} champions" aria-label="Search champions" value="${esc(query)}">
      <button class="clear" aria-label="Clear search">${ICON.x}</button>
      <kbd>/</kbd>
    </div>
  </section>
  <div class="filters" id="filters"><div class="wrap">
    <div class="lanes" role="group" aria-label="Lane">
      <button class="lane-btn" data-lane="all" aria-pressed="${prefs.lane === 'all'}">All</button>
      ${D.LANES.map(l => `<button class="lane-btn" data-lane="${l.id}" aria-pressed="${prefs.lane === l.id}" aria-label="${l.label}">${laneIc(l.id)}<span class="lbl">${l.label}</span></button>`).join('')}
    </div>
    <div class="pills">
      <button class="pill ${prefs.elo !== 'emerald_plus' ? 'on' : ''}" data-sheet="elo"><span class="k">Rank</span>${esc(D.ELO_LABELS[prefs.elo])}${ICON.chev}</button>
      <button class="pill ${prefs.cls !== 'all' ? 'on' : ''}" data-sheet="cls"><span class="k">Class</span>${prefs.cls === 'all' ? '<span class="v-m">All classes</span><span class="v-d">All</span>' : esc(prefs.cls)}${ICON.chev}</button>
      <button class="pill" data-sheet="sort"><span class="k">Sort</span><span class="v-m">By ${esc(SORTS[prefs.sort].label.toLowerCase())}</span><span class="v-d">${esc(SORTS[prefs.sort].label)}</span>${ICON.chev}</button>
    </div>
  </div></div>
  <section class="wrap board" aria-label="Champion leaderboard">
    <div class="board-head" role="row">
      <span></span><span>Champion</span>
      <button class="c-tier ${prefs.sort === 'tier' ? 'on' : ''}" data-sort="tier" style="justify-content:center">Tier</button>
      <button data-sort="wr" class="${prefs.sort === 'wr' ? 'on' : ''}">Win${prefs.sort === 'wr' ? ICON.sort : ''}</button>
      <button data-sort="pr" class="${prefs.sort === 'pr' ? 'on' : ''}">Pick${prefs.sort === 'pr' ? ICON.sort : ''}</button>
      <button data-sort="br" class="c-ban ${prefs.sort === 'br' ? 'on' : ''}">Ban${prefs.sort === 'br' ? ICON.sort : ''}</button>
      <button data-sort="games" class="c-games ${prefs.sort === 'games' ? 'on' : ''}">Games${prefs.sort === 'games' ? ICON.sort : ''}</button>
    </div>
    <div id="rows"></div>
    <p class="source-note">Win, pick and ban rates are for ${esc(D.ELO_LABELS[prefs.elo])} ranked solo/duo on the current patch. Tier is OP.GG's lane tier. Champions with too few games in a lane aren't listed for it.</p>
  </section>`;

  const input = $('#q'), search = $('#search');
  const sync = () => { search.classList.toggle('has-q', !!query); renderRows(); };
  input.addEventListener('input', () => { query = input.value; sync(); });
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') { const first = $('#rows .row'); if (first) location.hash = first.getAttribute('href'); }
    if (e.key === 'Escape') { query = ''; input.value = ''; sync(); }
  });
  $('.clear', search).addEventListener('click', () => { query = ''; input.value = ''; sync(); input.focus(); });
  const slash = e => { if (e.key === '/' && document.activeElement !== input && !e.metaKey) { e.preventDefault(); input.focus(); } };
  document.addEventListener('keydown', slash); cleanup.push(() => document.removeEventListener('keydown', slash));
  $$('.lane-btn').forEach(b => b.addEventListener('click', () => { prefs.lane = b.dataset.lane; commitHome(); }));
  $$('[data-sheet]').forEach(b => b.addEventListener('click', () => openFilterSheet(b.dataset.sheet)));
  $$('.board-head [data-sort]').forEach(b => b.addEventListener('click', () => { prefs.sort = b.dataset.sort; commitHome(); }));
  sync();
  stickyWatch();
}

// Top-ranked champion in each lane for the current rank: real tier data, real loading-screen art.
function leaders() {
  if (!D.hasStats()) return '';
  const rows = D.leaderboard(prefs.elo);
  const tops = D.LANES.map(l => rows.filter(r => r.lane === l.id).sort((a, b) => (a.tier ?? 9) - (b.tier ?? 9) || (a.rank ?? 999) - (b.rank ?? 999))[0]).filter(Boolean);
  return `<div class="leaders" aria-label="Top champion in each lane">${tops.map(r => `
    <a class="leader" href="#/champion/${r.id}/${r.lane}${prefs.elo !== 'emerald_plus' ? '?elo=' + prefs.elo : ''}">
      <img src="${D.img.loading(r.id)}" alt="" loading="lazy">
      <span class="lt">${laneIc(r.lane)}${laneOf(r.lane).label}</span>
      <span class="lb"><b>${esc(r.champ.name)}</b><span class="mono ${wrClass(r.wr)}">${pct(r.wr)}</span></span>
    </a>`).join('')}</div>`;
}

function commitHome() {
  savePrefs();
  const qs = new URLSearchParams();
  if (prefs.elo !== 'emerald_plus') qs.set('elo', prefs.elo);
  if (prefs.lane !== 'all') qs.set('lane', prefs.lane);
  if (prefs.cls !== 'all') qs.set('class', prefs.cls);
  if (prefs.sort !== 'tier') qs.set('sort', prefs.sort);
  const h = '#/' + (qs.toString() ? '?' + qs : '');
  const y = scrollY;
  if (location.hash !== h) { history.replaceState(null, '', h); }
  renderHome();
  scrollTo(0, y);
}

function renderRows() {
  const box = $('#rows'); if (!box) return;
  if (!D.hasStats()) { box.innerHTML = `<div class="empty"><b>Stats are offline.</b>The stats snapshot didn't load. Champion pages still show live game data.</div>`; return; }
  let rows = D.leaderboard(prefs.elo);
  const q = query.trim();
  if (q) {
    rows = rows.map(r => ({ ...r, s: fuzzy(q, r.champ.name) })).filter(r => r.s > 0);
  } else {
    if (prefs.lane !== 'all') rows = rows.filter(r => r.lane === prefs.lane);
    if (prefs.cls !== 'all') rows = rows.filter(r => r.champ.tags.includes(prefs.cls));
  }
  const s = SORTS[prefs.sort];
  rows.sort((a, b) => {
    if (q && a.s !== b.s) return b.s - a.s;
    const ka = s.key(a), kb = s.key(b);
    if (Array.isArray(ka)) return ka[0] - kb[0] || ka[1] - kb[1];
    return kb - ka;
  });
  if (!rows.length) { box.innerHTML = `<div class="empty"><b>No champions match.</b>Try another name, lane or class.</div>`; return; }
  box.innerHTML = (q && (prefs.lane !== 'all' || prefs.cls !== 'all') ? `<p class="source-note" style="padding-top:0">Searching every lane and class.</p>` : '') + rows.map(r => {
    const lane = laneOf(r.lane);
    return `<a class="row" role="row" href="#/champion/${r.id}/${r.lane}${prefs.elo !== 'emerald_plus' ? '?elo=' + prefs.elo : ''}">
      <span class="pt"><img src="${D.img.square(r.id)}" alt="" loading="lazy" width="52" height="52"></span>
      <span class="nm"><b>${esc(r.champ.name)}</b><span>${laneIc(r.lane)}${lane.label}<span class="cls"> · ${esc(r.champ.tags[0])}</span></span></span>
      <span class="tier" style="--t:var(--tier-${r.tier || 5})" title="OP.GG tier">${D.TIER_LABEL[r.tier] || '–'}</span>
      <span class="num wr ${wrClass(r.wr)}">${pct(r.wr)}</span>
      <span class="num pr">${pct(r.pr)}</span>
      <span class="num pr c-ban">${r.br == null ? '–' : pct(r.br, 0)}</span>
      <span class="num pr c-games">${num(r.games)}</span>
    </a>`;
  }).join('');
}

function stickyWatch() {
  const bar = $('.topbar');
  const on = () => bar.classList.toggle('is-stuck', scrollY > 8);
  addEventListener('scroll', on, { passive: true }); on();
  cleanup.push(() => removeEventListener('scroll', on));
}

// ---------- Sheets ----------
let sheetEls = null;
function openSheet(title, html, bind) {
  closeSheet(true);
  const scrim = document.createElement('div'); scrim.className = 'sheet-scrim';
  const sh = document.createElement('div'); sh.className = 'sheet'; sh.setAttribute('role', 'dialog'); sh.setAttribute('aria-modal', 'true'); sh.setAttribute('aria-label', title);
  sh.innerHTML = `<div class="grab"></div><h3>${esc(title)}</h3>${html}`;
  document.body.append(scrim, sh);
  sheetEls = { scrim, sh, prev: document.activeElement };
  requestAnimationFrame(() => { scrim.classList.add('open'); sh.classList.add('open'); });
  scrim.addEventListener('click', () => closeSheet());
  const key = e => { if (e.key === 'Escape') closeSheet(); };
  document.addEventListener('keydown', key); sheetEls.key = key;
  bind(sh);
  ($('[aria-checked="true"]', sh) || $('button', sh))?.focus({ preventScroll: true });
}
function closeSheet(instant) {
  if (!sheetEls) return;
  const { scrim, sh, key, prev } = sheetEls; sheetEls = null;
  document.removeEventListener('keydown', key);
  if (instant) { scrim.remove(); sh.remove(); return; }
  scrim.classList.remove('open'); sh.classList.remove('open');
  setTimeout(() => { scrim.remove(); sh.remove(); }, 400);
  prev?.focus?.({ preventScroll: true });
}
const opt = (v, label, on, small = '', wide = false) => `<button class="opt ${wide ? 'wide' : ''}" role="radio" data-v="${esc(v)}" aria-checked="${on}"><span>${esc(label)}${small ? `<br><small>${esc(small)}</small>` : ''}</span></button>`;
function eloOptions(current) {
  const groups = ['emerald_plus', 'all', 'diamond_plus', 'master_plus', ...D.ELO_ORDER].filter(e => (D.meta()?.elos || []).includes(e));
  return `<div class="opt-grid" role="radiogroup">${groups.map(e => opt(e, D.ELO_LABELS[e], e === current, D.totalGames(e) ? num(D.totalGames(e)) + ' games' : '')).join('')}</div>`;
}
function openFilterSheet(kind) {
  if (kind === 'elo') openSheet('Rank', eloOptions(prefs.elo), sh => $$('.opt', sh).forEach(b => b.addEventListener('click', () => { prefs.elo = b.dataset.v; closeSheet(); commitHome(); })));
  if (kind === 'cls') openSheet('Class', `<div class="opt-grid" role="radiogroup">${opt('all', 'All classes', prefs.cls === 'all', '', true)}${D.CLASSES.map(c => opt(c, c, prefs.cls === c)).join('')}</div>`,
    sh => $$('.opt', sh).forEach(b => b.addEventListener('click', () => { prefs.cls = b.dataset.v; closeSheet(); commitHome(); })));
  if (kind === 'sort') openSheet('Sort by', `<div class="opt-grid" role="radiogroup">${Object.entries(SORTS).map(([k, s]) => opt(k, s.label, prefs.sort === k, s.hint || (k === 'tier' ? 'OP.GG lane tier' : 'High to low'))).join('')}</div>`,
    sh => $$('.opt', sh).forEach(b => b.addEventListener('click', () => { prefs.sort = b.dataset.v; closeSheet(); commitHome(); })));
}

// ---------- Champion ----------
async function renderChampion(c, laneParam, eloParam) {
  const elo = D.ELO_LABELS[eloParam] ? eloParam : prefs.elo;
  document.title = `${c.name} build, runes and counters · LOL.GG`;
  scrollTo(0, 0);
  app.innerHTML = `<div class="loading"><div class="spinner"></div>Loading ${esc(c.name)}…</div>`;
  const [snap, detail] = await Promise.all([D.champSnapshot(c.id), D.champDetail(c.id).catch(() => null)]);
  const byLane = snap?.elos?.[elo] || {};
  const lanes = Object.keys(byLane).sort((a, b) => byLane[b].g - byLane[a].g);
  const lane = lanes.includes(laneParam) ? laneParam : lanes[0];
  const r = lane ? byLane[lane] : null;
  const link = (l, e = elo) => `#/champion/${c.id}/${l}${e !== 'emerald_plus' ? '?elo=' + e : ''}`;

  setTopbar(`<img src="${D.img.square(c.id)}" alt=""><div class="t"><div class="n">${esc(c.name)}</div><div class="s" id="mini-s"></div></div>`);
  const tagColors = { Fighter: 'var(--loss)', Tank: 'var(--neutral)', Mage: 'var(--brand)', Assassin: 'var(--tier-5)', Marksman: 'var(--tier-4)', Support: 'var(--win)' };

  app.innerHTML = `
  <section class="champ-hero">
    <div class="splash"><img src="${D.img.splash(c.id)}" alt="" fetchpriority="high"></div>
    <div class="wrap">
      <div class="crumb"><a class="back" href="#/">${ICON.left}All champions</a></div>
      <div class="champ-top">
        <div class="champ-head">
          <div class="champ-id">
            <div class="sq"><img src="${D.img.square(c.id)}" alt="" width="72" height="72"></div>
            <div><h1>${esc(c.name)}</h1><div class="title">${esc(c.title)}</div></div>
          </div>
          <div class="tags">
            ${c.tags.map(t => `<span class="tag t" style="--t:${tagColors[t] || 'var(--text-2)'}">${esc(t)}</span>`).join('')}
            ${r?.dmg ? `<span class="tag">${r.dmg === 'AP' ? 'Magic damage' : r.dmg === 'AD' ? 'Physical damage' : esc(r.dmg)}</span>` : ''}
            ${r?.tier ? `<span class="tag t" style="--t:var(--tier-${r.tier})">${D.TIER_LABEL[r.tier]} tier · #${r.rank} ${laneOf(lane).label}</span>` : ''}
          </div>
          <div class="ctrl-row">
            ${lanes.length ? `<div class="pos-tabs" role="group" aria-label="Lane">${lanes.map(l => `<a class="pos-tab" href="${link(l)}" aria-pressed="${l === lane}" aria-label="${laneOf(l).label}">${laneIc(l)}<span>${laneOf(l).label}</span></a>`).join('')}</div>` : ''}
            <button class="pill" id="elo-btn"><span class="k">Rank</span>${esc(D.ELO_LABELS[elo])}${ICON.chev}</button>
          </div>
        </div>
        <div class="deck-zone" id="deck-zone">${r ? '' : `<div class="empty"><b>No ranked data for ${esc(c.name)} in ${esc(D.ELO_LABELS[elo])}.</b>Try another rank.</div>`}</div>
        <div class="champ-side">${r ? `
          <div class="side-stat"><span>Win rate</span><b class="${wrClass(r.wr)}">${pct(r.wr)}</b></div>
          <div class="side-stat"><span>Pick rate</span><b>${pct(r.g / (D.totalGames(elo) || 1))}</b></div>
          <div class="side-stat"><span>Ban rate</span><b>${r.br == null ? '–' : pct(r.br, 0)}</b></div>
          <div class="side-stat"><span>Games</span><b>${num(r.g)}</b></div>` : ''}</div>
      </div>
    </div>
  </section>
  <div class="wrap sections" id="sections"></div>`;

  $('#elo-btn').addEventListener('click', () => openSheet('Rank', eloOptions(elo), sh => $$('.opt', sh).forEach(b => b.addEventListener('click', () => {
    prefs.elo = b.dataset.v; savePrefs(); closeSheet(true); location.hash = link(lane || '', b.dataset.v).replace(/\/\?/, '?').replace(/\/$/, '');
  }))));
  if (!r) { renderSections(c, detail, snap, elo, lane, null, null); return; }

  const altElo = ['master_plus', 'master', 'grandmaster', 'challenger'].includes(elo) ? 'emerald_plus' : 'master_plus';
  const deck = buildDeck(r, snap.elos[altElo]?.[lane] ? { elo: altElo, r: snap.elos[altElo][lane] } : null);
  let current = 0;
  const onChange = i => {
    current = i;
    const b = deck[i];
    $('#mini-s').textContent = `${laneOf(lane).label} · ${pct(r.wr)} WR · ${b.title}`;
    renderSpikes(c, detail, r, lane, b);
  };
  c._detail = detail;
  mountDeck($("#deck-zone"), c, r, lane, elo, deck, onChange);
  renderSections(c, detail, snap, elo, lane, r, deck);
  onChange(0);

  // Sticky mini header once the deck scrolls away
  const io = new IntersectionObserver(([e]) => $('#mini').classList.toggle('show', !e.isIntersecting && e.boundingClientRect.top < 0), { rootMargin: '-60px 0px 0px 0px' });
  io.observe($('#deck-zone')); cleanup.push(() => io.disconnect());
  stickyWatch();
  reveal();
}

// A deck card = a full item path for this champion/lane/rank. All picks come from OP.GG's slot data.
function buildDeck(r, alt) {
  const paths = (b) => {
    const core = b.core?.ids || [], boots = b.boots?.ids?.[0];
    const pick = (choose) => {
      const used = new Set([...core, boots]);
      return [b.i4, b.i5, b.i6].map(opts => {
        const o = choose((opts || []).filter(x => x.id && !used.has(x.id)));
        if (o) used.add(o.id);
        return o || null;
      }).filter(Boolean);
    };
    return {
      popular: pick(p => p[0]),
      best: pick(p => { const top = p[0]?.g || 0; return p.filter(o => o.g >= Math.max(40, top * 0.25)).sort((a, z) => z.w / z.g - a.w / a.g)[0]; }),
      second: pick(p => p[1] || p[0]),
    };
  };
  const ids = cd => [...(cd.b.core?.ids || []), cd.b.boots?.ids?.[0], ...cd.late.map(o => o.id), cd.b.runes?.pr?.[0]].join();
  const P = paths(r.build);
  const cards = [{ key: 'popular', title: 'Most popular', blurb: 'Most-bought late items', b: r.build, r, late: P.popular }];
  const add = cd => { if (cd.late.length && !cards.some(x => ids(x) === ids(cd))) cards.push(cd); };
  add({ key: 'best', title: 'Highest win rate', blurb: 'Best-winning late items', b: r.build, r, late: P.best });
  if (alt?.r?.build?.core) add({ key: 'alt', title: `${D.ELO_LABELS[alt.elo]} build`, blurb: `Top of the ${D.ELO_LABELS[alt.elo]} ladder`, b: alt.r.build, r: alt.r, elo: alt.elo, late: paths(alt.r.build).popular });
  add({ key: 'flex', title: 'Flex path', blurb: 'Second-choice late items', b: r.build, r, late: P.second });
  return cards;
}

function mountDeck(zone, c, r, lane, elo, deck, onChange) {
  const b = r.build;
  const coreG = b.core?.g || 0, coreWR = coreG ? b.core.w / coreG : null;
  const icon = (src, alt, cls = '') => `<span class="ico ${cls}"><img src="${src}" alt="${esc(alt)}" title="${esc(alt)}" loading="lazy"></span>`;
  const itemIco = (id, cls) => icon(D.img.item(id), D.itemName(id), cls);
  const runes = b.runes;
  const spellsHtml = (b.spells?.ids || []).map(k => icon(D.img.spell(k), D.spellName(k), 'sm')).join('');
  const maxOrder = (b.max?.ids || []).map(k => k);
  const abil = k => {
    const idx = 'QWER'.indexOf(k);
    return { name: c._detail?.spells?.[idx]?.name, file: c._detail?.spells?.[idx]?.image?.full };
  };
  const front = (card) => { const b = card.b, runes = b.runes, coreG = b.core?.g || 0, coreWR = coreG ? b.core.w / coreG : null;
    const spellsHtml = (b.spells?.ids || []).map(k => icon(D.img.spell(k), D.spellName(k), 'sm')).join(''), maxOrder = b.max?.ids || [];
    return `
    <div class="art"><img src="${D.img.centered(c.id)}" alt="" loading="lazy" onerror="this.src='${D.img.splash(c.id)}'"></div>
    <div class="card-top">
      <div><div class="card-kicker">${esc(D.ELO_LABELS[card.elo || elo])} · ${laneOf(lane).label}</div><div class="card-title">${esc(card.title)}</div></div>
      <div class="wr-chip"><b class="${wrClass(coreWR)}">${pct(coreWR)}</b><span>core win rate</span></div>
    </div>
    <div class="blk"><div class="blk-h"><span>Start</span><span>Boots</span></div>
      <div class="items" style="justify-content:space-between"><div class="items">${(b.start?.ids || []).map(id => itemIco(id, 'sm')).join('')}</div>${boots(b)}</div></div>
    <div class="blk"><div class="blk-h"><span>Core build</span><span class="mono">${num(coreG)} games</span></div>
      <div class="items core">${(b.core?.ids || []).map((id, i) => (i ? ICON.arrow : '') + itemIco(id, 'lg')).join('')}</div></div>
    <div class="blk"><div class="blk-h"><span>Then</span><span>4th · 5th · 6th</span></div>
      <div class="items">${card.late.map((o, i) => (i ? ICON.arrow : '') + itemIco(o.id)).join('') || '<span class="faint">Not enough games</span>'}</div></div>
    ${runes ? `<div class="blk"><div class="blk-h"><span>Runes</span><span>${esc(D.runeInfo(runes.p)?.name || '')} · ${esc(D.runeInfo(runes.s)?.name || '')}</span></div>
      <div class="runes-row">
        <img class="keystone" src="${D.img.rune(runes.pr[0])}" alt="${esc(D.runeInfo(runes.pr[0])?.name)}" title="${esc(D.runeInfo(runes.pr[0])?.name)}">
        <div class="rune-col">
          <div class="rune-mini">${runes.pr.slice(1).map(id => `<img src="${D.img.rune(id)}" alt="${esc(D.runeInfo(id)?.name)}" title="${esc(D.runeInfo(id)?.name)}">`).join('')}</div>
          <div class="rune-mini r2">${runes.sr.map(id => `<img src="${D.img.rune(id)}" alt="${esc(D.runeInfo(id)?.name)}" title="${esc(D.runeInfo(id)?.name)}">`).join('')}
            <span style="width:6px"></span><span class="rune-mini sh">${runes.sh.map(id => `<img src="${D.img.shard(id)}" alt="${esc(D.shardName(id))}" title="${esc(D.shardName(id))}">`).join('')}</span></div>
        </div>
      </div></div>` : ''}
    <div class="blk split">
      <div><div class="blk-h"><span>Spells</span></div><div class="items">${spellsHtml}</div></div>
      <div><div class="blk-h"><span>Skill max</span></div><div class="skill-max">${maxOrder.map((k, i) => (i ? ICON.arrow : '') + `<span class="k">${abil(k).file ? icon(D.img.ability(abil(k).file), abil(k).name + ' (' + k + ')', 'sm') : ''}<b>${k}</b></span>`).join('')}</div></div>
    </div>
    <div class="card-foot"><span class="flip-hint">${ICON.flip}Tap for stats</span><span>${esc(card.blurb)}</span></div>`; };
  const boots = bb => (bb.boots?.ids?.[0] ? itemIco(bb.boots.ids[0], 'sm') : '<span class="faint" style="font-size:13px">No boots</span>');
  const row = (img, name, v) => `<li>${img}<span class="nm">${esc(name)}</span><span class="v">${v}</span></li>`;
  const wrg = o => (o && o.g ? `<span class="${wrClass(o.w / o.g)}">${pct(o.w / o.g)}</span> · ${num(o.g)}` : '–');
  const back = (card) => { const b = card.b, runes = b.runes, coreG = b.core?.g || 0, coreWR = coreG ? b.core.w / coreG : null, rr = card.r;
    return `
    <div class="card-top"><div><div class="card-kicker">Stats · ${esc(card.title)}</div><div class="card-title">${esc(c.name)} ${laneOf(lane).label}</div></div></div>
    <div class="back-stats">
      <div class="bstat"><b class="${wrClass(coreWR)}">${pct(coreWR)}</b><span>Core WR</span></div>
      <div class="bstat"><b>${num(coreG)}</b><span>Games</span></div>
      <div class="bstat"><b>${pct(rr.g ? coreG / rr.g : null)}</b><span>Pick rate</span></div>
    </div>
    <div class="blk"><div class="blk-h"><span>Item order</span><span>Win rate · games</span></div>
      <ul class="order-list">
        ${(b.core?.ids || []).map((id, i) => row(itemIco(id), D.itemName(id), i === 0 ? wrg(b.core) : i === 1 ? '<span class="faint">core build ↑</span>' : '')).join('')}
        ${b.boots?.ids?.[0] ? row(itemIco(b.boots.ids[0]), D.itemName(b.boots.ids[0]), wrg(b.boots)) : ''}
        ${card.late.map(o => row(itemIco(o.id), D.itemName(o.id), wrg(o))).join('')}
      </ul></div>
    <div class="blk"><div class="blk-h"><span>Runes · spells · skills</span></div>
      <div class="back-chips">
        ${runes ? `<div class="bchip"><img src="${D.img.rune(runes.pr[0])}" alt="" class="round-ic"><span><b class="${wrClass(runes.w / runes.g)}">${pct(runes.w / runes.g)}</b><small>${num(runes.g)}</small></span></div>` : ''}
        ${b.spells ? `<div class="bchip"><img src="${D.img.spell(b.spells.ids[1] === 4 ? b.spells.ids[0] : b.spells.ids[1])}" alt=""><span><b class="${wrClass(b.spells.w / b.spells.g)}">${pct(b.spells.w / b.spells.g)}</b><small>${num(b.spells.g)}</small></span></div>` : ''}
        ${b.max ? `<div class="bchip"><i class="mono">${b.max.ids[0]}</i><span><b class="${wrClass(b.max.w / b.max.g)}">${pct(b.max.w / b.max.g)}</b><small>${num(b.max.g)}</small></span></div>` : ''}
      </div></div>
    <div class="card-foot"><span class="flip-hint">${ICON.flip}Tap to flip back</span><span>${esc(D.ELO_LABELS[card.elo || elo])} · OP.GG</span></div>`; };

  zone.innerHTML = `
    <div class="deck" id="deck" tabindex="0" role="region" aria-roledescription="carousel" aria-label="${esc(c.name)} builds. Swipe or use arrow keys; press Enter to flip.">
      ${deck.length > 1 ? '<div class="ghost g2"></div><div class="ghost g1"></div>' : ''}
      ${deck.map((card, i) => `<article class="bcard" data-i="${i}" aria-label="${esc(card.title)} build" aria-hidden="${i !== 0}">
        <div class="inner"><div class="face is-front">${front(card)}</div><div class="face is-back">${back(card)}</div></div></article>`).join('')}
    </div>
    ${deck.length > 1 ? `<div class="deck-nav">
      <button class="round" id="prev" aria-label="Previous build">${ICON.left}</button>
      <div class="dots">${deck.map((cd, i) => `<button aria-label="${esc(cd.title)}" data-i="${i}"></button>`).join('')}</div>
      <button class="round" id="next" aria-label="Next build">${ICON.right}</button>
    </div>` : ''}
    <div class="deck-hint">${deck.length > 1 ? 'Swipe for more builds · ' : ''}Tap the card to flip</div>`;

  const deckEl = $('#deck', zone), cards = $$('.bcard', zone);
  // Size the deck to its tallest face so nothing clips
  const fit = () => {
    let h = 0;
    for (const f of $$('.face.is-front', zone)) { f.style.position = 'relative'; f.style.height = 'auto'; h = Math.max(h, f.offsetHeight); f.style.position = ''; f.style.height = ''; }
    deckEl.style.setProperty('--deck-h', h + 'px');
  };
  fit(); addEventListener('resize', fit); cleanup.push(() => removeEventListener('resize', fit));
  $$('img', zone).forEach(im => im.addEventListener('load', fit, { once: true }));

  let idx = 0;
  const layout = (dx = 0) => {
    cards.forEach((el, i) => {
      const d = i - idx;
      let t, o = 1, z = 10 - Math.abs(d);
      if (d === 0) t = `translateX(${dx}px) rotate(${dx / 28}deg)`;
      else if (d > 0) { t = `translateY(${Math.min(d, 2) * 20}px) scale(${1 - Math.min(d, 2) * 0.04})`; o = d > 2 ? 0 : 1; }
      else { t = `translateX(-115%) rotate(-10deg)`; o = 0; }
      el.style.transform = t; el.style.opacity = o; el.style.zIndex = z;
      el.setAttribute('aria-hidden', d !== 0);
      el.style.pointerEvents = d === 0 ? 'auto' : 'none';
    });
    const left = deck.length - 1 - idx;
    $$('.ghost', zone).forEach((g, k) => { g.style.opacity = 0; });
    $$('.dots button', zone).forEach((b, i) => b.setAttribute('aria-current', i === idx));
    if ($('#prev', zone)) { $('#prev', zone).disabled = idx === 0; $('#next', zone).disabled = idx === deck.length - 1; }
  };
  const go = i => {
    i = Math.max(0, Math.min(deck.length - 1, i));
    if (i === idx) { layout(); return; }
    cards[idx].classList.remove('flipped');
    idx = i; layout(); onChange(i);
  };
  layout();
  $('#prev', zone)?.addEventListener('click', () => go(idx - 1));
  $('#next', zone)?.addEventListener('click', () => go(idx + 1));
  $$('.dots button', zone).forEach(b => b.addEventListener('click', () => go(+b.dataset.i)));
  deckEl.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(idx + 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(idx - 1); }
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cards[idx].classList.toggle('flipped'); }
  });

  // Swipe (pointer events cover touch, pen and mouse). Vertical moves fall through to native scroll.
  let sx = 0, sy = 0, dx = 0, active = false, moved = false, t0 = 0;
  deckEl.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    active = true; moved = false; sx = e.clientX; sy = e.clientY; dx = 0; t0 = performance.now();
  });
  deckEl.addEventListener('pointermove', e => {
    if (!active) return;
    const mx = e.clientX - sx, my = e.clientY - sy;
    if (!moved && Math.abs(mx) > 8 && Math.abs(mx) > Math.abs(my)) { moved = true; cards[idx].classList.add('dragging'); try { deckEl.setPointerCapture(e.pointerId); } catch {} }
    if (moved) {
      dx = mx;
      const edge = (idx === 0 && dx > 0) || (idx === deck.length - 1 && dx < 0);
      layout(edge ? dx * 0.3 : dx);
    }
  });
  const end = e => {
    if (!active) return; active = false;
    cards[idx].classList.remove('dragging');
    if (!moved) {
      if (e.type === 'pointerup' && Math.abs(e.clientY - sy) < 10) cards[idx].classList.toggle('flipped');
      return;
    }
    const v = Math.abs(dx) / (performance.now() - t0);
    if (dx < -70 || (dx < -24 && v > 0.5)) go(idx + 1);
    else if (dx > 70 || (dx > 24 && v > 0.5)) go(idx - 1);
    else layout();
  };
  deckEl.addEventListener('pointerup', end);
  deckEl.addEventListener('pointercancel', e => { active = false; moved = false; cards[idx].classList.remove('dragging'); layout(); });
}

function renderSections(c, detail, snap, elo, lane, r, deck) {
  const box = $('#sections');
  if (!r) { box.innerHTML = abilitiesSec(c, detail); return; }
  const wins = Math.round(r.g * r.wr), losses = r.g - wins;
  const total = D.totalGames(elo);
  // Win rate / pick / ban across ranks for this lane (real data, one fetch per rank)
  const ladder = D.ELO_ORDER.filter(e => snap.elos[e]?.[lane]).map(e => {
    const x = snap.elos[e][lane];
    return { e, label: { iron: 'IRN', bronze: 'BRZ', silver: 'SLV', gold: 'GLD', platinum: 'PLT', emerald: 'EME', diamond: 'DIA', master: 'MST', grandmaster: 'GM', challenger: 'CHL' }[e], wr: x.wr, games: x.g, pr: x.g / (D.totalGames(e) || 1), br: x.br || 0, current: e === elo };
  });
  const mu = (list, kind) => {
    if (!list?.length) return '<p class="faint">Not enough games yet.</p>';
    return `<ul class="mu-list">${list.map(m => {
      const ch = D.champ(m.c); if (!ch) return '';
      const w = m.w / m.g, delta = (w - r.wr) * 100;
      return `<li><a class="mu" href="#/champion/${m.c}"><img src="${D.img.square(m.c)}" alt="" loading="lazy"><span><b>${esc(ch.name)}</b><small>${num(m.g)} games</small></span>
        <span class="r"><span class="delta ${delta >= 0 ? 'up' : 'down'}" title="vs. ${esc(c.name)}'s average">${delta >= 0 ? '+' : '−'}${Math.abs(delta).toFixed(1)}</span><b class="${wrClass(w)}">${pct(w)}</b></span></a></li>`;
    }).join('')}</ul>`;
  };
  const synLanes = D.LANES.filter(l => r.syn?.[l.id]?.length);
  const b = r.build;
  const coreSet = new Set([...(b.core?.ids || []), b.boots?.ids?.[0]]);
  const slotRows = [['4th', b.i4], ['5th', b.i5], ['6th', b.i6]].flatMap(([slot, opts]) => (opts || []).filter(o => !coreSet.has(o.id)).map((o, i) => ({ slot, o, first: i === 0 })));
  const slotMax = Math.max(1, ...slotRows.map(x => x.o.g));

  box.innerHTML = `
  <div class="grid-2">
    <section class="sec s-5 rv">
      <div class="sec-h"><h2>Overview</h2><span class="sub">${esc(D.ELO_LABELS[elo])} · ${laneOf(lane).label}</span></div>
      <div class="wl">${C.donut(wins, losses)}
        <div class="wl-legend">
          <div><span><i style="background:var(--win)"></i>Wins</span><b class="mono">${num(wins)}</b></div>
          <div><span><i style="background:var(--loss)"></i>Losses</span><b class="mono">${num(losses)}</b></div>
          <div class="faint"><span>Games</span><span class="mono">${num(r.g)}</span></div>
        </div></div>
      <div class="stat-tiles">
        <div class="tile"><span>Win rate</span><b class="${wrClass(r.wr)}">${pct(r.wr)}</b></div>
        <div class="tile"><span>Pick rate</span><b>${pct(r.g / (total || 1))}</b></div>
        <div class="tile"><span>Ban rate</span><b>${r.br == null ? '–' : pct(r.br, 0)}</b></div>
        <div class="tile"><span>KDA</span><b>${r.kda ?? '–'}</b></div>
        <div class="tile"><span>Lane tier</span><b style="color:var(--tier-${r.tier || 5})">${D.TIER_LABEL[r.tier] || '–'}</b><small>#${r.rank ?? '–'} in ${laneOf(lane).label}</small></div>
        <div class="tile"><span>Plays ${laneOf(lane).label}</span><b>${r.rr != null ? pct(r.rr, 0) : '–'}</b><small>of their games</small></div>
      </div>
    </section>
    <section class="sec s-7 rv">
      <div class="sec-h"><h2>Win rate by rank</h2><span class="sub">${laneOf(lane).label} · %</span></div>
      ${ladder.length > 2 ? '<div class="chart-slot" data-chart="wr"></div>' : '<p class="faint">Not enough rank data.</p>'}
      <div class="sec-h" style="margin-top:var(--sp-5);margin-bottom:var(--sp-2)"><h2 style="font-size:var(--fs-md)">Pick and ban rate by rank</h2>
        <span class="sub"><span style="color:var(--brand)">● Pick</span>&nbsp;&nbsp;<span style="color:var(--neutral)">● Ban</span></span></div>
      ${ladder.length > 2 ? '<div class="chart-slot" data-chart="rates"></div>' : ''}
    </section>

    <section class="sec s-12 rv" id="spikes"></section>

    <section class="sec s-4 rv">
      <div class="sec-h"><h2>Strong against</h2><span class="sub">${esc(c.name)} wins</span></div>
      <p class="lead">Lane opponents ${esc(c.name)} beats most often. Delta is vs. ${esc(c.name)}'s average.</p>
      ${mu(r.strong)}
    </section>
    <section class="sec s-4 rv">
      <div class="sec-h"><h2>Weak against</h2><span class="sub">Counters</span></div>
      <p class="lead">Lane opponents that beat ${esc(c.name)} most often.</p>
      ${mu(r.weak)}
    </section>
    <section class="sec s-4 rv">
      <div class="sec-h"><h2>Best with</h2><span class="sub">Duo win rate</span></div>
      <p class="lead">Teammates that win most with ${esc(c.name)} ${laneOf(lane).label}.</p>
      ${synLanes.length ? `<div class="pos-tabs syn-tabs" role="tablist" aria-label="Teammate lane">${synLanes.map((l, i) => `<button class="pos-tab" role="tab" aria-label="${l.label}" data-syn="${l.id}" aria-pressed="${i === 0}" aria-selected="${i === 0}">${laneIc(l.id)}<span>${l.label}</span></button>`).join('')}</div>
      ${synLanes.map((l, i) => `<div class="syn-panel" data-panel="${l.id}" ${i ? 'hidden' : ''}>${mu(r.syn[l.id].slice(0, 3))}</div>`).join('')}` : '<p class="faint">Not enough games yet.</p>'}
    </section>

    <section class="sec s-6 rv">
      <div class="sec-h"><h2>Late item choices</h2><span class="sub">After the core, core items excluded</span></div>
      <table class="tbl"><thead><tr><th>Item</th><th class="n">Pick</th><th class="n">Win</th></tr></thead><tbody>
        ${slotRows.map(({ slot, o, first }) => `<tr><td><div class="it">${`<span class="ico"><img src="${D.img.item(o.id)}" alt="" loading="lazy"></span>`}<div style="min-width:0"><div>${esc(D.itemName(o.id))}</div><div class="slot">${slot} item${first ? ' · top pick' : ''}</div><div class="bar"><i style="width:${(o.g / slotMax) * 100}%"></i></div></div></div></td>
          <td class="n">${num(o.g)}</td><td class="n ${wrClass(o.w / o.g)}">${pct(o.w / o.g)}</td></tr>`).join('')}
      </tbody></table>
    </section>
    <section class="sec s-6 rv">
      <div class="sec-h"><h2>Skill order</h2><span class="sub">${b.skills ? `${pct(b.skills.w / b.skills.g)} WR · ${num(b.skills.g)} games` : ''}</span></div>
      ${skillGrid(b.skills?.order, detail)}
      <div class="sec-h" style="margin-top:var(--sp-6)"><h2>Rune page</h2><span class="sub">${b.runes ? `${pct(b.runes.w / b.runes.g)} WR · ${num(b.runes.g)} games` : ''}</span></div>
      ${runePage(b.runes)}
    </section>
    ${abilitiesSec(c, detail)}
  </div>`;
  const drawCharts = () => {
    const wr = $('[data-chart="wr"]', box), rt = $('[data-chart="rates"]', box);
    if (wr) wr.innerHTML = C.wrBars(ladder, { W: Math.max(300, wr.clientWidth) });
    if (rt) rt.innerHTML = C.rateLines(ladder, { W: Math.max(300, rt.clientWidth) });
  };
  drawCharts();
  let rz; const onRz = () => { clearTimeout(rz); rz = setTimeout(drawCharts, 150); };
  addEventListener('resize', onRz); cleanup.push(() => removeEventListener('resize', onRz));
  $$('[data-syn]', box).forEach(btn => btn.addEventListener('click', () => {
    $$('[data-syn]', box).forEach(x => { x.setAttribute('aria-pressed', x === btn); x.setAttribute('aria-selected', x === btn); });
    $$('.syn-panel', box).forEach(pn => (pn.hidden = pn.dataset.panel !== btn.dataset.syn));
  }));
  reveal();
}

function skillGrid(order, detail) {
  if (!order?.length) return '<p class="faint">No skill data.</p>';
  const rowsHtml = ['Q', 'W', 'E', 'R'].map((k, idx) => {
    const sp = detail?.spells?.[idx];
    return `<span class="sk">${sp ? `<img src="${D.img.ability(sp.image.full)}" alt="${esc(sp.name)}" title="${esc(sp.name)} (${k})">` : k}</span>` +
      Array.from({ length: 15 }, (_, i) => `<span class="c ${order[i] === k ? 'on' : ''} ${k === 'R' ? 'r' : ''}">${order[i] === k ? k : ''}</span>`).join('');
  }).join('');
  return `<div class="skill-grid" role="table" aria-label="Skill order by level"><span></span>${Array.from({ length: 15 }, (_, i) => `<span class="lv">${i + 1}</span>`).join('')}${rowsHtml}</div>`;
}

function runePage(rn) {
  if (!rn) return '<p class="faint">No rune data.</p>';
  const trees = D.runeTrees();
  const sel = new Set([...rn.pr, ...rn.sr]);
  const col = (treeId, secondary) => {
    const t = trees.find(x => x.id === treeId); if (!t) return '';
    const slots = secondary ? t.slots.slice(1) : t.slots;
    return `<div class="tree-col"><h4><img src="${D.img.rune(t.id)}" alt="">${esc(t.name)}${secondary ? ' <span class="faint" style="font-weight:400">secondary</span>' : ''}</h4>
      ${slots.map((s, i) => `<div class="tree-slot ${!secondary && i === 0 ? 'ks' : ''}">${s.runes.map(x => `<img src="${D.img.rune(x.id)}" alt="${esc(x.name)}" title="${esc(x.name)}" class="${sel.has(x.id) ? 'on' : ''}" loading="lazy">`).join('')}</div>`).join('')}
      ${secondary ? `<div class="tree-slot" style="justify-content:flex-start;gap:10px">${rn.sh.map(id => `<img class="on" style="width:28px;height:28px" src="${D.img.shard(id)}" alt="${esc(D.shardName(id))}" title="${esc(D.shardName(id))}">`).join('')}</div>` : ''}</div>`;
  };
  return `<div class="tree">${col(rn.p, false)}${col(rn.s, true)}</div>`;
}

function abilitiesSec(c, detail) {
  if (!detail) return '';
  const strip = s => String(s || '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  return `<section class="sec s-12 rv">
    <div class="sec-h"><h2>About ${esc(c.name)}</h2><span class="sub">Riot Data Dragon</span></div>
    <p class="lore">${esc(detail.blurb)}</p>
    <ul class="abil">
      <li><span class="ico"><img src="${D.img.passive(detail.passive.image.full)}" alt="" loading="lazy"></span><div><b><kbd>P</kbd>${esc(detail.passive.name)}</b><p>${esc(strip(detail.passive.description))}</p></div></li>
      ${detail.spells.map((s, i) => `<li><span class="ico"><img src="${D.img.ability(s.image.full)}" alt="" loading="lazy"></span><div><b><kbd>${'QWER'[i]}</kbd>${esc(s.name)}</b><p>${esc(strip(s.description))}</p></div></li>`).join('')}
    </ul></section>`;
}

// Power spikes for the selected build. Timings are an estimate: item gold cost / typical lane gold per minute.
// Typical cumulative gold earned after minute t (mid baseline): 278·t + 5.17·t², scaled per lane.
const GOLD_SCALE = { top: 0.97, jungle: 0.94, mid: 1, adc: 1.03, support: 0.66 };
const minuteForGold = (gold, lane) => { const a = 5.17 * GOLD_SCALE[lane], b = 278 * GOLD_SCALE[lane]; return (-b + Math.sqrt(b * b + 4 * a * gold * 1.08)) / (2 * a); };
const LEVEL_AT = { top: [6.2, 14.5, 24], mid: [6.2, 14.5, 24], jungle: [7, 16, 26.5], adc: [7, 16.5, 27], support: [8.5, 19, 30] };
function renderSpikes(c, detail, r, lane, card) {
  const sec = $('#spikes'); if (!sec) return;
  const b = card.b || r.build, core = b.core?.ids || [], boots = b.boots?.ids?.[0];
  const path = [];
  if (core[0]) path.push(core[0]);
  if (boots) path.push(boots);
  path.push(...core.slice(1), ...card.late.map(o => o.id));

  let gold = 0;
  const events = [];
  let n = 0;
  for (const id of path) {
    const info = D.itemInfo(id); if (!info) continue;
    gold += info.gold.total;
    const isBoots = id === boots;
    if (!isBoots) n++;
    const t = 1.1 + minuteForGold(gold, lane);
    events.push({ kind: 'item', t, img: D.img.item(id), label: info.name, sub: isBoots ? 'Boots finished' : `Item ${n} complete`, id });
  }
  const R = detail?.spells?.[3]?.name || 'Ultimate';
  LEVEL_AT[lane].forEach((t, i) => events.push({ kind: 'level', t, level: [6, 11, 16][i], label: [`${R} unlocked`, `${R} rank 2`, `${R} rank 3`][i], sub: `Level ${[6, 11, 16][i]}` }));
  // First skill maxed: real level from the skill order, time estimated
  const order = b.skills?.order || [];
  const firstMax = b.max?.ids?.[0];
  let cnt = 0, maxLvl = null;
  order.forEach((k, i) => { if (k === firstMax && ++cnt === 5 && !maxLvl) maxLvl = i + 1; });
  if (maxLvl) {
    const lv = LEVEL_AT[lane];
    const t = maxLvl <= 6 ? lv[0] * maxLvl / 6 : maxLvl <= 11 ? lv[0] + (lv[1] - lv[0]) * (maxLvl - 6) / 5 : lv[1] + (lv[2] - lv[1]) * (maxLvl - 11) / 5;
    const sp = detail?.spells?.['QWER'.indexOf(firstMax)];
    events.push({ kind: 'skill', t, label: `${sp?.name || firstMax} maxed`, sub: `Level ${maxLvl}`, img: sp ? D.img.ability(sp.image.full) : null });
  }
  events.sort((a, z) => a.t - z.t);
  const two = events.filter(e => e.kind === 'item' && e.sub === 'Item 2 complete')[0];
  const mmss = t => `${Math.floor(t)}:${String(Math.round((t % 1) * 60)).padStart(2, '0')}`;
  sec.innerHTML = `
    <div class="sec-h"><h2>Power spikes</h2><span class="est-badge" title="Item timings use Data Dragon gold costs on a typical ${laneOf(lane).label} gold curve; level timings are typical averages. Item order and skill-max level are real data.">Estimated timing</span></div>
    <p class="lead">For the <b style="color:var(--text-1)">${esc(card.title.toLowerCase())}</b> build. ${two ? `The two-item spike (${esc(two.label)}) lands around ${mmss(two.t)}.` : ''} Timings follow a typical ${laneOf(lane).label} gold curve; your games will vary.</p>
    <div class="chart-slot" id="tl-slot"></div>
    <ul class="spikes">${events.map(e => `<li class="spike"><time>~${mmss(e.t)}</time>
      ${e.kind === 'level' ? `<span class="lvl">${e.level}</span>` : `<span class="ico"><img src="${e.img}" alt="" loading="lazy"></span>`}
      <span><b>${esc(e.label)}</b><small>${esc(e.sub)}</small></span></li>`).join('')}</ul>`;
  const slot = $('#tl-slot', sec);
  const draw = () => { slot.innerHTML = C.timeline(events.filter(e => e.kind !== 'skill'), { maxT: 45, W: Math.max(320, slot.clientWidth) }); };
  draw();
  sec._draw && removeEventListener('resize', sec._draw);
  sec._draw = () => { clearTimeout(sec._t); sec._t = setTimeout(draw, 150); };
  addEventListener('resize', sec._draw); cleanup.push(() => removeEventListener('resize', sec._draw));
}

function reveal() {
  const els = $$('.rv:not(.in)');
  if (reduceMotion || !('IntersectionObserver' in window)) { els.forEach(e => e.classList.add('in')); return; }
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
  els.forEach(e => io.observe(e)); cleanup.push(() => io.disconnect());
}

start();
