// Server Neon Shadow Online: menyajikan game (index.html) + WebSocket untuk lobi, tantangan, ranked, dan relay duel.
const http = require('http'), fs = require('fs'), path = require('path');
const { WebSocketServer } = require('ws');
const html = () => fs.readFileSync(path.join(__dirname, 'index.html'));
const srv = http.createServer((q, r) => {
  if (q.url === '/health') return r.end('ok');
  r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); r.end(html());
});
const wss = new WebSocketServer({ server: srv, maxPayload: 4096 });
const P = new Map(); let nid = 1;                        // id -> player
const send = (p, m) => { if (p && p.ws.readyState === 1) p.ws.send(JSON.stringify(m)); };
const num = (v, a, b) => Math.max(a, Math.min(b, +v || 0));
const str = (v, n) => String(v || '').replace(/[<>&"'`]/g, '').slice(0, n);
const roster = () => [...P.values()].map(p => ({ id: p.id, name: p.name, stars: p.stars, lvl: p.lvl, st: p.st }));
function startMatch(a, b, ranked) {
  a.st = b.st = 'duel'; a.opp = b.id; b.opp = a.id;
  const info = p => ({ id: p.id, name: p.name, lvl: p.lvl, stars: p.stars, weapon: p.weapon, color: p.color, accent: p.accent });
  send(a, { t: 'match', ranked, opp: info(b) }); send(b, { t: 'match', ranked, opp: info(a) });
}
function endDuel(p, notify) {
  const o = P.get(p.opp); p.opp = null; if (p.st === 'duel') p.st = 'lobby';
  if (o && o.opp === p.id) { o.opp = null; o.st = 'lobby'; if (notify) send(o, { t: 'oppleft' }); }
}
wss.on('connection', ws => {
  const p = { id: nid++, ws, name: '', stars: 0, lvl: 1, st: 'lobby', opp: null, q: 0, last: 0, ok: false };
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'hello') {
      p.name = str(m.name, 16) || 'Pemain' + p.id; p.stars = num(m.stars, 0, 9999); p.lvl = num(m.lvl, 1, 999);
      p.weapon = str(m.weapon, 40); p.color = str(m.color, 9); p.accent = str(m.accent, 9);
      P.set(p.id, p); p.ok = true; send(p, { t: 'welcome', id: p.id }); return;
    }
    if (!p.ok) return;
    const o = P.get(p.opp);
    switch (m.t) {
      case 'pos': // posisi lobi, diteruskan ke pemain lain yang juga di lobi
        for (const q of P.values()) if (q !== p && q.st !== 'duel' && p.st !== 'duel') send(q, { t: 'pos', id: p.id, x: num(m.x, 0, 9000), y: num(m.y, -500, 2000), f: m.f < 0 ? -1 : 1, s: str(m.s, 16), w: str(m.w, 40) });
        break;
      case 'chat': if (Date.now() - p.last > 800 && m.m) { p.last = Date.now(); const c = { t: 'chat', n: p.name, m: str(m.m, 120) }; for (const q of P.values()) send(q, c); } break;
      case 'weapon': p.weapon = str(m.w, 40); break;
      case 'challenge': { const q = P.get(m.to); if (q && q !== p && q.st === 'lobby' && p.st === 'lobby') send(q, { t: 'challenge', from: p.id, name: p.name }); break; }
      case 'accept': { const q = P.get(m.from); if (q && q.st === 'lobby' && p.st === 'lobby') startMatch(q, p, false); break; }
      case 'decline': send(P.get(m.from), { t: 'declined', name: p.name }); break;
      case 'queue': if (p.st === 'lobby') { p.st = 'queue'; p.q = Date.now(); send(p, { t: 'queued' }); } break;
      case 'unqueue': if (p.st === 'queue') { p.st = 'lobby'; send(p, { t: 'unqueued' }); } break;
      case 'd': if (o) { m.t = 'd'; send(o, m); } break;   // relay data duel
      case 'done': endDuel(p, false); break;
    }
  });
  ws.on('close', () => { if (p.opp) endDuel(p, true); P.delete(p.id); });
});
// matchmaking ranked: cari selisih bintang terkecil, rentang melebar tiap detik menunggu
setInterval(() => {
  const q = [...P.values()].filter(p => p.st === 'queue').sort((a, b) => a.q - b.q);
  for (const a of q) {
    if (a.st !== 'queue') continue;
    const range = 3 + (Date.now() - a.q) / 1000;
    const b = q.filter(x => x !== a && x.st === 'queue').sort((x, y) => Math.abs(x.stars - a.stars) - Math.abs(y.stars - a.stars))[0];
    if (b && Math.abs(b.stars - a.stars) <= range) startMatch(a, b, true);
  }
  const list = { t: 'players', list: roster() }; for (const p of P.values()) send(p, list);
}, 1000);
srv.listen(process.env.PORT || 3000, () => console.log('Neon Shadow Online jalan di port', process.env.PORT || 3000));
