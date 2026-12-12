// Waypoint crew API (Cloudflare Pages Functions + D1, binding DB).
// Accounts have no email or password: the phone keeps a random token; friends connect with a crew code.
// Stored on the server: display name, role, ship, contract dates, the ship's itinerary, friendships, chat.
// Never stored: photos, GPS points, the Timeline.

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const bad = (msg, status = 400) => json({ error: msg }, status);
const now = () => Date.now();
const str = (v, max) => String(v ?? "").trim().slice(0, max);
const shipKey = s => str(s, 80).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const pairOf = (x, y) => (x < y ? `${x}|${y}` : `${y}|${x}`);
const rnd = n => { const a = new Uint8Array(n); crypto.getRandomValues(a); return a; };
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
const sha = async s => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const newCode = () => [...rnd(5)].map(b => CODE_CHARS[b % CODE_CHARS.length]).join("");
const D = /^\d{4}-\d{2}-\d{2}$/;

async function auth(req, db) {
  const m = /^Bearer ([a-f0-9]{48})$/.exec(req.headers.get("authorization") || "");
  if (!m) return null;
  const u = await db.prepare("SELECT * FROM users WHERE token_hash = ?").bind(await sha(m[1])).first();
  if (u && now() - u.seen > 60000) await db.prepare("UPDATE users SET seen = ? WHERE id = ?").bind(now(), u.id).run();
  return u;
}
const pub = u => ({ id: u.id, name: u.name, code: u.code, role: u.role, ship: u.ship, line: u.line, k_on: u.k_on, k_off: u.k_off, seen: u.seen, hidden: !!u.hidden });

const today = () => new Date(now() - 86400000).toISOString().slice(0, 10);
async function friendIds(db, me, status = "ok") {
  const r = await db.prepare("SELECT a, b FROM friends WHERE (a = ?1 OR b = ?1) AND status = ?2").bind(me, status).all();
  return r.results.map(x => (x.a === me ? x.b : x.a));
}
async function isFriend(db, me, other) {
  const [a, b] = me < other ? [me, other] : [other, me];
  return !!(await db.prepare("SELECT 1 FROM friends WHERE a = ? AND b = ? AND status = 'ok'").bind(a, b).first());
}
const km = (a, b) => { const r = x => x * Math.PI / 180; const dLat = r(b.lat - a.lat), dLon = r(b.lon - a.lon); const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLon / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
const inK = (u, d) => (!u.k_on || d >= u.k_on) && (!u.k_off || d <= u.k_off);

export async function onRequest(ctx) {
  const { request: req, env, params } = ctx;
  const db = env.DB; if (!db) return bad("Server belum siap", 503);
  const path = (params.path || []).join("/"); const method = req.method;
  let body = {}; if (method === "POST" || method === "PUT") { try { body = await req.json(); } catch (e) { body = {}; } }

  // --- join: no email, the phone keeps the token ---
  if (path === "register" && method === "POST") {
    const name = str(body.name, 40); if (name.length < 2) return bad("Isi nama minimal 2 huruf");
    const token = hex(rnd(24)); const id = hex(rnd(8)); let code = newCode();
    for (let i = 0; i < 5 && await db.prepare("SELECT 1 FROM users WHERE code = ?").bind(code).first(); i++) code = newCode();
    await db.prepare("INSERT INTO users (id, token_hash, name, code, created, seen) VALUES (?, ?, ?, ?, ?, ?)").bind(id, await sha(token), name, code, now(), now()).run();
    return json({ id, token, code, name });
  }

  // --- ship itineraries, shared by all crew of a ship: readable without an account, so a new contract fills itself ---
  if (path === "itin" && method === "GET") {
    const key = shipKey(new URL(req.url).searchParams.get("ship") || ""); if (!key) return json({ rows: [] });
    const r = await db.prepare("SELECT d, port_k, port_name, cc, lat, lon, arr, dep, sea, updated FROM itins WHERE ship_key = ? ORDER BY d").bind(key).all();
    return json({ ship: key, rows: r.results });
  }

  const me = await auth(req, db); if (!me) return bad("Belum masuk", 401);

  if (path === "me" && method === "GET") return json(pub(me));
  if (path === "me" && method === "PUT") {
    const f = { name: str(body.name ?? me.name, 40) || me.name, role: str(body.role ?? me.role, 40), ship: str(body.ship ?? me.ship, 80), line: str(body.line ?? me.line, 60),
      k_on: D.test(body.k_on || "") ? body.k_on : (body.k_on === "" ? "" : me.k_on), k_off: D.test(body.k_off || "") ? body.k_off : (body.k_off === "" ? "" : me.k_off), hidden: body.hidden === undefined ? (me.hidden ? 1 : 0) : (body.hidden ? 1 : 0) };
    await db.prepare("UPDATE users SET name=?, role=?, ship=?, ship_key=?, line=?, k_on=?, k_off=?, hidden=? WHERE id=?").bind(f.name, f.role, f.ship, shipKey(f.ship), f.line, f.k_on, f.k_off, f.hidden, me.id).run();
    return json({ ...pub(me), ...f });
  }
  if (path === "me" && method === "DELETE") {
    const pairs = await db.prepare("SELECT a, b FROM friends WHERE a = ?1 OR b = ?1").bind(me.id).all();
    await db.batch([
      db.prepare("DELETE FROM friends WHERE a = ?1 OR b = ?1").bind(me.id),
      db.prepare("DELETE FROM reads WHERE user_id = ?1 OR peer = ?1").bind(me.id),
      ...pairs.results.map(p => db.prepare("DELETE FROM messages WHERE pair = ?").bind(`${p.a}|${p.b}`)),
      db.prepare("DELETE FROM users WHERE id = ?").bind(me.id)]);
    return json({ ok: true });
  }

  if (path === "itin" && method === "POST") {
    const ship = str(body.ship, 80); const key = shipKey(ship); if (!key) return bad("Kapal belum dipilih");
    const rows = (Array.isArray(body.rows) ? body.rows : []).filter(r => D.test(r.d)).slice(0, 400);
    const st = rows.map(r => db.prepare("INSERT OR REPLACE INTO itins (ship_key, d, ship, port_k, port_name, cc, lat, lon, arr, dep, sea, by_user, updated) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .bind(key, r.d, ship, r.sea ? null : str(r.port?.k, 120), r.sea ? null : str(r.port?.name, 80), r.sea ? null : str(r.port?.cc, 2), r.sea ? null : +r.port?.lat || null, r.sea ? null : +r.port?.lon || null, str(r.arr, 5), str(r.dep, 5), r.sea ? 1 : 0, me.id, now()));
    for (let i = 0; i < st.length; i += 50) await db.batch(st.slice(i, i + 50));
    return json({ ok: true, saved: rows.length });
  }

  // --- search: crew by name or ship, a ship's crew and schedule, which ships call at a port ---
  const rel = async (ids) => { if (!ids.length) return new Map(); const r = await db.prepare(`SELECT a, b, status, req_by FROM friends WHERE (a = ?1 AND b IN (${ids.map(() => "?").join(",")})) OR (b = ?1 AND a IN (${ids.map(() => "?").join(",")}))`).bind(me.id, ...ids, ...ids).all();
    return new Map(r.results.map(x => [x.a === me.id ? x.b : x.a, x.status === "ok" ? "ok" : x.req_by === me.id ? "sent" : "incoming"])); };
  if (path === "search/crew" && method === "GET") {
    const q = str(new URL(req.url).searchParams.get("q"), 40); if (q.length < 2) return json({ crew: [] });
    const like = `%${q.replace(/[%_]/g, "")}%`;
    const r = await db.prepare("SELECT * FROM users WHERE hidden = 0 AND id != ? AND (name LIKE ? OR ship LIKE ? OR role LIKE ?) ORDER BY seen DESC LIMIT 40").bind(me.id, like, like, like).all();
    const m = await rel(r.results.map(u => u.id));
    return json({ crew: r.results.map(u => ({ ...pub(u), rel: m.get(u.id) || "" })) });
  }
  if (path === "ship" && method === "GET") {
    const key = shipKey(new URL(req.url).searchParams.get("ship") || ""); if (!key) return json({ crew: [], rows: [] });
    const c = await db.prepare("SELECT * FROM users WHERE ship_key = ? AND hidden = 0 AND id != ? ORDER BY seen DESC LIMIT 60").bind(key, me.id).all();
    const r = await db.prepare("SELECT d, port_k, port_name, cc, arr, dep, sea FROM itins WHERE ship_key = ? AND d >= ? ORDER BY d LIMIT 120").bind(key, today()).all();
    const m = await rel(c.results.map(u => u.id));
    return json({ crew: c.results.map(u => ({ ...pub(u), rel: m.get(u.id) || "" })), rows: r.results });
  }
  if (path === "port" && method === "GET") {
    const k = str(new URL(req.url).searchParams.get("k"), 120); if (!k) return json({ calls: [] });
    const r = await db.prepare("SELECT i.ship, i.ship_key, i.d, i.arr, i.dep, (SELECT COUNT(*) FROM users u WHERE u.ship_key = i.ship_key AND u.hidden = 0) crew FROM itins i WHERE i.port_k = ? AND i.d >= ? ORDER BY i.d LIMIT 80").bind(k, today()).all();
    const fr = new Set((await friendIds(db, me.id)));
    const fs = fr.size ? (await db.prepare(`SELECT id, name, ship_key FROM users WHERE id IN (${[...fr].map(() => "?").join(",")})`).bind(...fr).all()).results : [];
    return json({ calls: r.results.map(x => ({ ...x, friends: fs.filter(f => f.ship_key === x.ship_key).map(f => f.name) })) });
  }

  // --- friends by crew code ---
  if (path === "friends" && method === "GET") {
    const r = await db.prepare(`SELECT f.status, f.req_by, u.* FROM friends f JOIN users u ON u.id = CASE WHEN f.a = ?1 THEN f.b ELSE f.a END WHERE f.a = ?1 OR f.b = ?1`).bind(me.id).all();
    const unread = await db.prepare(`SELECT m.pair, COUNT(*) n, MAX(m.id) last FROM messages m LEFT JOIN reads r ON r.user_id = ?1 AND r.peer = CASE WHEN substr(m.pair,1,16) = ?1 THEN substr(m.pair,18) ELSE substr(m.pair,1,16) END
      WHERE (m.pair LIKE ?1 || '|%' OR m.pair LIKE '%|' || ?1) AND m.from_id != ?1 AND m.id > IFNULL(r.last_id, 0) GROUP BY m.pair`).bind(me.id).all();
    const un = new Map(unread.results.map(x => [x.pair, x.n]));
    return json({ me: pub(me), friends: r.results.map(u => ({ ...pub(u), status: u.status, incoming: u.status === "pending" && u.req_by !== me.id, unread: un.get(pairOf(me.id, u.id)) || 0 })) });
  }
  if (path === "friends" && method === "POST") {
    const code = str(body.code, 12).toUpperCase().replace(/^WP-?/, "").replace(/[^A-Z0-9]/g, "");
    const other = await db.prepare("SELECT * FROM users WHERE code = ?").bind(code).first();
    if (!other) return bad("Kode crew tidak ditemukan", 404); if (other.id === me.id) return bad("Itu kode crew sendiri");
    const [a, b] = me.id < other.id ? [me.id, other.id] : [other.id, me.id];
    const ex = await db.prepare("SELECT * FROM friends WHERE a = ? AND b = ?").bind(a, b).first();
    if (ex?.status === "ok") return json({ status: "ok", friend: pub(other) });
    if (ex && ex.req_by !== me.id) { await db.prepare("UPDATE friends SET status = 'ok' WHERE a = ? AND b = ?").bind(a, b).run(); return json({ status: "ok", friend: pub(other) }); }
    if (!ex) await db.prepare("INSERT INTO friends (a, b, status, req_by, created) VALUES (?, ?, 'pending', ?, ?)").bind(a, b, me.id, now()).run();
    return json({ status: "pending", friend: { name: other.name, code: other.code } });
  }
  let m;
  if ((m = /^friends\/([a-f0-9]{16})\/(accept|remove)$/.exec(path)) && method === "POST") {
    const [a, b] = me.id < m[1] ? [me.id, m[1]] : [m[1], me.id];
    if (m[2] === "accept") await db.prepare("UPDATE friends SET status = 'ok' WHERE a = ? AND b = ? AND req_by != ?").bind(a, b, me.id).run();
    else await db.prepare("DELETE FROM friends WHERE a = ? AND b = ?").bind(a, b).run();
    return json({ ok: true });
  }

  // --- meet-ups: same port, same day, from both ships' itineraries; and same ship ---
  if (path === "meets" && method === "GET") {
    const ids = await friendIds(db, me.id); if (!ids.length || !me.ship_key) return json({ meets: [] });
    const td = today();
    const mine = (await db.prepare("SELECT * FROM itins WHERE ship_key = ? AND d >= ? AND sea = 0 ORDER BY d").bind(me.ship_key, td).all()).results.filter(r => inK(me, r.d));
    const fr = (await db.prepare(`SELECT * FROM users WHERE id IN (${ids.map(() => "?").join(",")})`).bind(...ids).all()).results;
    const out = [];
    for (const f of fr) {
      if (!f.ship_key) continue;
      if (f.ship_key === me.ship_key) { out.push({ friend: pub(f), same: true }); continue; }
      const theirs = (await db.prepare("SELECT * FROM itins WHERE ship_key = ? AND d >= ? AND sea = 0").bind(f.ship_key, td).all()).results.filter(r => inK(f, r.d));
      const byD = new Map(theirs.map(r => [r.d, r]));
      for (const r of mine) { const t = byD.get(r.d); if (!t) continue;
        if (r.port_k === t.port_k || (r.lat != null && t.lat != null && km(r, t) < 15)) out.push({ friend: pub(f), d: r.d, port: { k: r.port_k, name: r.port_name, cc: r.cc }, mine: { arr: r.arr, dep: r.dep }, theirs: { arr: t.arr, dep: t.dep } }); }
    }
    out.sort((a, b) => (a.d || "").localeCompare(b.d || ""));
    return json({ meets: out.slice(0, 50) });
  }

  // --- chat between friends ---
  if ((m = /^chat\/([a-f0-9]{16})$/.exec(path))) {
    if (!(await isFriend(db, me.id, m[1]))) return bad("Hanya bisa chat dengan teman", 403);
    const pair = pairOf(me.id, m[1]);
    if (method === "POST") {
      const text = str(body.body, 2000); if (!text) return bad("Pesan kosong");
      const recent = await db.prepare("SELECT COUNT(*) n FROM messages WHERE from_id = ? AND t > ?").bind(me.id, now() - 60000).first();
      if (recent.n > 30) return bad("Terlalu cepat, tunggu sebentar", 429);
      const r = await db.prepare("INSERT INTO messages (pair, from_id, body, t) VALUES (?, ?, ?, ?)").bind(pair, me.id, text, now()).run();
      return json({ id: r.meta.last_row_id, from: me.id, body: text, t: now() });
    }
    const after = +new URL(req.url).searchParams.get("after") || 0;
    const r = await db.prepare("SELECT id, from_id, body, t FROM messages WHERE pair = ? AND id > ? ORDER BY id DESC LIMIT 100").bind(pair, after).all();
    const rows = r.results.reverse();
    if (rows.length) await db.prepare("INSERT OR REPLACE INTO reads (user_id, peer, last_id) VALUES (?, ?, ?)").bind(me.id, m[1], rows.at(-1).id).run();
    return json({ messages: rows.map(x => ({ id: x.id, from: x.from_id, body: x.body, t: x.t })) });
  }

  return bad("Tidak ditemukan", 404);
}
