// Minimal client for OP.GG's public MCP server (https://mcp-api.op.gg/mcp).
// It's the official, keyless endpoint OP.GG publishes for apps (github.com/opgginc/opgg-mcp).
// Responses come back as a compact "class" text format; parse() turns that into plain objects.

const ENDPOINT = 'https://mcp-api.op.gg/mcp';
const CLIENT_APP = 'LOL.GG/1.0 (github.com/JustUseFlint/lol-gg)';
let rpcId = 1;

export async function callTool(name, args, { retries = 4 } = {}) {
  const body = JSON.stringify({ jsonrpc: '2.0', id: rpcId++, method: 'tools/call',
    params: { name, arguments: { ...args, client_app: CLIENT_APP } } });
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(ENDPOINT, { method: 'POST', body,
        headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' } });
      if (res.status === 429 || res.status >= 500) throw new Error('HTTP ' + res.status);
      const json = await res.json();
      if (json.error) { const e = new Error(json.error.message); e.fatal = true; throw e; }
      const text = json.result?.content?.[0]?.text ?? '';
      if (json.result?.isError) { const e = new Error(text.slice(0, 200)); e.fatal = true; throw e; }
      return parse(text);
    } catch (err) {
      if (err.fatal || attempt >= retries) throw err;
      await new Promise(r => setTimeout(r, 800 * 2 ** attempt));
    }
  }
}

export function parse(text) {
  const lines = text.split('\n');
  const classes = {};
  let i = 0;
  for (; i < lines.length; i++) {
    const m = lines[i].match(/^class (\w+): (.*)$/);
    if (!m) break;
    classes[m[1]] = m[2].split(',').map(s => s.trim());
  }
  const src = lines.slice(i).join('\n').trim();
  let p = 0;
  const ws = () => { while (p < src.length && /\s/.test(src[p])) p++; };
  function value() {
    ws();
    const c = src[p];
    if (c === '"') return str();
    if (c === '[') return list();
    if (c === '-' || (c >= '0' && c <= '9')) return num();
    const m = /^[A-Za-z_]\w*/.exec(src.slice(p, p + 64));
    if (!m) throw new Error('parse error at ' + p + ': ' + src.slice(p, p + 40));
    const id = m[0]; p += id.length; ws();
    if (src[p] === '(') {
      p++;
      const args = [];
      ws();
      while (src[p] !== ')') { args.push(value()); ws(); if (src[p] === ',') p++; ws(); }
      p++;
      const fields = classes[id];
      if (!fields) return args;
      const o = {};
      fields.forEach((f, k) => { o[f] = args[k] ?? null; });
      return o;
    }
    if (id === 'true' || id === 'True') return true;
    if (id === 'false' || id === 'False') return false;
    if (id === 'null' || id === 'None') return null;
    return id;
  }
  function str() {
    p++; let out = '';
    while (src[p] !== '"') {
      if (src[p] === '\\') { p++; const e = src[p]; out += e === 'n' ? '\n' : e === 't' ? '\t' : e; }
      else out += src[p];
      p++;
    }
    p++; return out;
  }
  function num() { const m = /^-?\d+(\.\d+)?(e-?\d+)?/i.exec(src.slice(p, p + 40)); p += m[0].length; return Number(m[0]); }
  function list() {
    p++; const a = []; ws();
    while (src[p] !== ']') { a.push(value()); ws(); if (src[p] === ',') p++; ws(); }
    p++; return a;
  }
  return value();
}
