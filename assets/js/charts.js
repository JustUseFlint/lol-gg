// Hand-built SVG charts. Colours come from CSS custom properties in brand.css.
const NS = 'http://www.w3.org/2000/svg';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pct = (v, d = 1) => (v * 100).toFixed(d) + '%';

export function donut(wins, losses, size = 132) {
  const total = wins + losses || 1;
  const r = size / 2 - 10, c = 2 * Math.PI * r, w = (wins / total) * c;
  return `<svg class="chart" viewBox="0 0 ${size} ${size}" role="img" aria-label="Wins ${pct(wins / total)} of ${total.toLocaleString()} games">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--loss)" stroke-opacity=".85" stroke-width="12"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--win)" stroke-width="12" stroke-dasharray="${w} ${c - w}"
      transform="rotate(-90 ${size / 2} ${size / 2})" stroke-linecap="butt"/>
    <text x="50%" y="48%" text-anchor="middle" class="lbl-strong" style="font-size:22px;font-weight:600;fill:var(--text-1)">${pct(wins / total)}</text>
    <text x="50%" y="64%" text-anchor="middle">win rate</text></svg>`;
}

/** Diverging bars around 50%: [{label, wr, games, current}] */
export function wrBars(points, { h = 190, W = 360 } = {}) {
  const padL = 30, padB = 26, padT = 18, n = points.length;
  const vals = points.map(p => p.wr);
  const span = Math.max(0.03, ...vals.map(v => Math.abs(v - 0.5))) * 1.25;
  const lo = 0.5 - span, hi = 0.5 + span;
  const y = v => padT + (1 - (v - lo) / (hi - lo)) * (h - padT - padB);
  const bw = (W - padL) / n;
  let s = `<svg class="chart" viewBox="0 0 ${W} ${h}" role="img" aria-label="Win rate by rank">`;
  for (const g of [lo + span * 0.5, 0.5, hi - span * 0.5]) {
    s += `<line x1="${padL}" x2="${W}" y1="${y(g)}" y2="${y(g)}" stroke="var(--line${g === 0.5 ? '-strong' : ''})" ${g === 0.5 ? '' : 'stroke-dasharray="2 4"'}/>
      <text x="${padL - 6}" y="${y(g) + 4}" text-anchor="end">${(g * 100).toFixed(0)}</text>`;
  }
  points.forEach((p, i) => {
    const x = padL + i * bw + bw * 0.22, w = bw * 0.56, y0 = y(0.5), y1 = y(p.wr);
    const up = p.wr >= 0.5;
    s += `<rect x="${x}" y="${Math.min(y0, y1)}" width="${w}" height="${Math.max(2, Math.abs(y1 - y0))}" rx="3" fill="var(--${up ? 'win' : 'loss'})" fill-opacity="${p.current ? 1 : 0.55}"/>
      <text x="${x + w / 2}" y="${h - 8}" text-anchor="middle" ${p.current ? 'class="lbl-strong"' : ''}>${esc(p.label)}</text>`;
    if (p.current) s += `<text x="${x + w / 2}" y="${(up ? y1 - 6 : y1 + 14)}" text-anchor="middle" class="lbl-strong">${(p.wr * 100).toFixed(1)}</text>`;
  });
  return s + '</svg>';
}

/** Two lines (pick + ban) across ranks. */
export function rateLines(points, { h = 170, W = 360 } = {}) {
  const padL = 30, padB = 26, padT = 14;
  const max = Math.max(0.02, ...points.flatMap(p => [p.pr, p.br])) * 1.2;
  const x = i => padL + (i + 0.5) * ((W - padL) / points.length);
  const y = v => padT + (1 - v / max) * (h - padT - padB);
  const path = k => points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join('');
  let s = `<svg class="chart" viewBox="0 0 ${W} ${h}" role="img" aria-label="Pick and ban rate by rank">`;
  for (const g of [0, max / 2, max]) s += `<line x1="${padL}" x2="${W}" y1="${y(g)}" y2="${y(g)}" stroke="var(--line)"/><text x="${padL - 6}" y="${y(g) + 4}" text-anchor="end">${(g * 100).toFixed(0)}</text>`;
  s += `<path d="${path('pr')}" fill="none" stroke="var(--brand)" stroke-width="2.25" stroke-linejoin="round"/>`;
  s += `<path d="${path('br')}" fill="none" stroke="var(--neutral)" stroke-width="2.25" stroke-dasharray="5 4" stroke-linejoin="round"/>`;
  points.forEach((p, i) => {
    s += `<circle cx="${x(i)}" cy="${y(p.pr)}" r="${p.current ? 4.5 : 2.5}" fill="var(--brand)"/><circle cx="${x(i)}" cy="${y(p.br)}" r="${p.current ? 4.5 : 2.5}" fill="var(--neutral)"/>
      <text x="${x(i)}" y="${h - 8}" text-anchor="middle" ${p.current ? 'class="lbl-strong"' : ''}>${esc(p.label)}</text>`;
  });
  return s + '</svg>';
}

/** Power-spike timeline: events [{t (minutes), kind:'item'|'level', img?, label}] */
export function timeline(events, { maxT = 36, W = 360 } = {}) {
  const H = 132, padX = 14, axisY = 70;
  const x = t => padX + (Math.min(t, maxT) / maxT) * (W - padX * 2);
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Estimated power spike timeline">
    <defs><linearGradient id="tlg" x1="0" x2="1"><stop offset="0" stop-color="var(--ink-4)"/><stop offset="1" stop-color="var(--brand)"/></linearGradient></defs>
    <rect x="${padX}" y="${axisY - 2}" width="${W - padX * 2}" height="4" rx="2" fill="url(#tlg)" opacity=".55"/>`;
  for (let t = 0; t <= maxT; t += (maxT > 40 ? 5 : 6)) s += `<line x1="${x(t)}" x2="${x(t)}" y1="${axisY + 6}" y2="${axisY + 10}" stroke="var(--text-3)"/><text x="${x(t)}" y="${axisY + 24}" text-anchor="middle">${t}m</text>`;
  const items = events.filter(e => e.kind === 'item'), lv = events.filter(e => e.kind === 'level');
  let lastX = -99, row = 0;
  for (const e of items) {
    const cx = x(e.t); row = cx - lastX < 30 ? (row + 1) % 2 : 0; lastX = cx;
    const yy = row ? 6 : 26;
    s += `<line x1="${cx}" x2="${cx}" y1="${yy + 26}" y2="${axisY}" stroke="var(--brand)" stroke-opacity=".5"/>
      <clipPath id="c${Math.round(cx)}${row}"><rect x="${cx - 13}" y="${yy}" width="26" height="26" rx="6"/></clipPath>
      <image href="${e.img}" x="${cx - 13}" y="${yy}" width="26" height="26" clip-path="url(#c${Math.round(cx)}${row})"><title>${esc(e.label)}</title></image>
      <rect x="${cx - 13}" y="${yy}" width="26" height="26" rx="6" fill="none" stroke="var(--brand-line)"/>`;
  }
  for (const e of lv) {
    const cx = x(e.t);
    s += `<circle cx="${cx}" cy="${axisY}" r="7" fill="var(--ink-0)" stroke="var(--neutral)" stroke-width="2"/>
      <text x="${cx}" y="${axisY + 42}" text-anchor="middle" style="fill:var(--neutral)">L${e.level}</text>`;
  }
  return s + '</svg>';
}
