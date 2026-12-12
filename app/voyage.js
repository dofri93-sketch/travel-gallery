/* Waypoint · Pelayaran (for seafarers)
   Port calls logged with one tap (GPS + an offline list of world ports, so it works at sea),
   port calls found automatically in the Timeline, a contract countdown, sea days vs port days,
   nautical miles, home time next to local time, and an "all aboard" reminder.
   Needs window.WP from index.html; reads window.WPTimeline when present. */
(() => {
"use strict";
const WP = window.WP; if(!WP) return;
const $ = (s, r=document) => r.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pad2 = n => String(n).padStart(2,"0");
const MONTHS = ["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Agu","Sep","Okt","Nov","Des"];
const MONTHS_L = ["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];
const DAY = 86400000;
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`; };
const fromKey = k => { const [y,m,d] = k.split("-").map(Number); return new Date(y, m-1, d).getTime(); };
const hm = t => { const d = new Date(t); return `${pad2(d.getHours())}.${pad2(d.getMinutes())}`; };
const fmtD = t => { const d = new Date(t); return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };
const fmtDS = t => { const d = new Date(t); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
const fmtDur = ms => { const m = Math.round(ms/60000); if(m < 60) return `${m} mnt`; const h = Math.floor(m/60); if(h < 48) return m%60 ? `${h} j ${m%60} mnt` : `${h} jam`; return `${Math.round(h/24)} hari`; };
const localInput = t => { const d = new Date(t); return `${dayKey(t)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
const R = 6371, rad = x => x*Math.PI/180;
const km = (a, b) => { const dLat = rad(b.lat-a.lat), dLon = rad(b.lon-a.lon); const h = Math.sin(dLat/2)**2 + Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dLon/2)**2; return 2*R*Math.asin(Math.sqrt(h)); };
const fl = c => WP.flag ? WP.flag(c) : "";
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/* ---------- world ports, offline (ports.js, ~12,000 ports) ---------- */
const PORTS = { list: null, grid: new Map(), ready: null };
function loadPorts(){
  if(PORTS.ready) return PORTS.ready;
  PORTS.ready = new Promise(res => {
    const done = () => {
      const raw = window.WP_PORTS || ""; PORTS.list = [];
      for(const line of raw.split("\n")){ const [cc, name, la, lo, m] = line.split("|"); if(!name) continue;
        const p = { cc, name, lat: +la, lon: +lo, major: m === "1" }; p.k = `${cc}:${name}`; PORTS.list.push(p);
        const g = `${Math.floor(p.lat)},${Math.floor(p.lon)}`; if(!PORTS.grid.has(g)) PORTS.grid.set(g, []); PORTS.grid.get(g).push(p); }
      delete window.WP_PORTS; res(PORTS.list);
    };
    if(window.WP_PORTS) return done();
    const s = document.createElement("script"); s.src = "ports.js"; s.onload = done; s.onerror = () => { PORTS.list = []; res([]); }; document.head.appendChild(s);
  });
  return PORTS.ready;
}
// nearest port within maxKm; big ports win over tiny ones that are only a little closer
function nearest(lat, lon, maxKm=12){
  if(!PORTS.list) return null;
  let best = null, bs = Infinity; const la = Math.floor(lat), lo = Math.floor(lon);
  for(let i = -1; i <= 1; i++) for(let j = -1; j <= 1; j++){
    let jj = lo + j; if(jj < -180) jj += 360; if(jj >= 180) jj -= 360;
    for(const p of PORTS.grid.get(`${la+i},${jj}`) || []){ const d = km({lat, lon}, p); if(d > maxKm) continue;
      const score = p.major ? d - 3 : d; if(score < bs){ bs = score; best = { ...p, km: d }; } } }
  return best;
}
const norm = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
function searchPorts(q){
  if(!PORTS.list) return [];
  const n = norm(q.trim()); if(n.length < 2) return PORTS.list.filter(p=>p.major).slice(0, 0);
  const out = [];
  for(const p of PORTS.list){ const nm = norm(p.name); const cn = norm(WP.cname(p.cc) || "");
    const i = nm.indexOf(n); if(i < 0 && !cn.startsWith(n)) continue;
    out.push([p, (i === 0 ? 0 : i > 0 ? 1 : 2) - (p.major ? 0.5 : 0)]); }
  return out.sort((a,b)=>a[1]-b[1] || a[0].name.localeCompare(b[0].name)).slice(0, 40).map(x=>x[0]);
}
window.WPPorts = { nearest, search: searchPorts, load: loadPorts };

/* ---------- storage: its own small database ---------- */
let db = null; const mem = { calls: new Map(), meta: new Map() };
function openDB(){ return new Promise(res => { try{ const r = indexedDB.open("waypoint-voyage", 1);
  r.onupgradeneeded = () => { const d = r.result; d.createObjectStore("calls", {keyPath:"id"}); d.createObjectStore("meta", {keyPath:"key"}); };
  r.onsuccess = () => { db = r.result; res(); }; r.onerror = () => res(); }catch(e){ res(); } }); }
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
async function getAll(name){ if(!db) return [...mem[name].values()]; return req(db.transaction(name).objectStore(name).getAll()); }
async function putAll(name, rows){ if(!rows.length) return; if(!db){ rows.forEach(r=>mem[name].set(r.id ?? r.key, r)); return; }
  await new Promise((res, rej) => { const tx = db.transaction(name, "readwrite"); const s = tx.objectStore(name); rows.forEach(r=>s.put(r)); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); }
async function delRow(name, key){ if(!db){ mem[name].delete(key); return; } await req(db.transaction(name, "readwrite").objectStore(name).delete(key)); }

const V = { calls: [], contracts: [], home: "Asia/Jakarta", countDocked: true, dismissed: new Set(), aboard: null, scope: "contract" };
const sortCalls = () => V.calls.sort((a,b)=>a.arr-b.arr);
async function saveMeta(){ await putAll("meta", [{ key: "settings", contracts: V.contracts, home: V.home, countDocked: V.countDocked, dismissed: [...V.dismissed], aboard: V.aboard }]); }
async function saveCall(c){ const i = V.calls.findIndex(x=>x.id===c.id); if(i < 0) V.calls.push(c); else V.calls[i] = c; sortCalls(); await putAll("calls", [c]); }
async function removeCall(c){ V.calls = V.calls.filter(x=>x.id!==c.id); if(c.src === "auto") V.dismissed.add(c.akey); await delRow("calls", c.id); await saveMeta(); }
const current = () => { const c = V.calls.at(-1); return c && !c.dep && Date.now() - c.arr < 14*DAY ? c : null; };
const contract = () => { const t = Date.now(); return V.contracts.find(c => fromKey(c.on) <= t && (!c.off || fromKey(c.off) + DAY > t)) || V.contracts.at(-1) || null; };

/* ---------- time: here and at home ---------- */
const TZ_NAMES = { "Asia/Jakarta": "WIB", "Asia/Makassar": "WITA", "Asia/Jayapura": "WIT" };
const tzLabel = z => TZ_NAMES[z] || z.split("/").pop().replace(/_/g, " ");
function timeIn(z, t=Date.now()){ try{ return new Intl.DateTimeFormat("id-ID", { timeZone: z, hour: "2-digit", minute: "2-digit", hour12: false }).format(t).replace(":", "."); }catch(e){ return hm(t); } }
function dayDiffLabel(z){
  try{ const here = new Date().getDate(); const there = +new Intl.DateTimeFormat("en-US", { timeZone: z, day: "numeric" }).format(Date.now());
    return there === here ? "" : (there > here || (here > 25 && there < 5) ? " (besok)" : " (kemarin)"); }catch(e){ return ""; }
}
const homeIsHere = () => { try{ return Intl.DateTimeFormat().resolvedOptions().timeZone === V.home; }catch(e){ return false; } };

/* ---------- port calls found in the Timeline (and in photos with GPS) ---------- */
function inContract(t){ return V.contracts.some(c => fromKey(c.on) - DAY <= t && (!c.off || fromKey(c.off) + 2*DAY > t)); }
async function autoDetect(){
  const TL = window.WPTimeline; if(!TL || !V.contracts.length || WP.S.demo) return 0;
  await loadPorts();
  const found = [];
  for(const s of TL.stops()){
    if(!inContract(s.start)) continue;
    const stayed = s.end - s.start >= 90*60000, photo = s.srcs.has("photo");
    if(!stayed && !photo) continue;
    const p = nearest(s.lat, s.lon, 6); if(!p) continue;
    const last = found.at(-1);
    if(last && last.port.k === p.k && s.start - last.dep < 18*3600000){ last.dep = Math.max(last.dep, s.end); continue; }
    found.push({ port: p, arr: s.start, dep: s.end });
  }
  const add = [];
  for(const f of found){
    const akey = `${f.port.k}|${dayKey(f.arr)}`; if(V.dismissed.has(akey)) continue;
    const clash = V.calls.some(c => c.port.k === f.port.k && f.arr < (c.dep || c.arr) + 18*3600000 && (f.dep || f.arr) > c.arr - 18*3600000);
    if(clash) continue;
    const open = Date.now() - f.dep < 3*3600000; // still there
    add.push({ id: uid(), port: { k: f.port.k, name: f.port.name, cc: f.port.cc, lat: f.port.lat, lon: f.port.lon }, arr: f.arr, dep: open ? null : f.dep, ashore: null, note: "", src: "auto", akey });
  }
  for(const c of add) await saveCall(c);
  if(add.length) WP.refresh(true);
  return add.length;
}

/* ---------- numbers ---------- */
function scopeRange(){
  const k = contract();
  if(V.scope === "contract" && k){ const a = fromKey(k.on), b = Math.min(Date.now(), k.off ? fromKey(k.off) + DAY - 1 : Date.now()); return { a, b, k }; }
  return { a: -Infinity, b: Infinity, k: null };
}
function callDays(c){ const out = []; const end = Math.min(c.dep || Math.max(c.arr, Math.min(Date.now(), c.arr + 2*DAY)), c.arr + 30*DAY);
  for(let t = fromKey(dayKey(c.arr)); t <= end; t += DAY) out.push(dayKey(t)); return out; }
function numbers(){
  const { a, b, k } = scopeRange();
  const calls = V.calls.filter(c => c.arr >= a - DAY && c.arr <= b);
  const ports = new Set(calls.map(c=>c.port.k)), countries = new Set(calls.map(c=>c.port.cc));
  const portDays = new Set(calls.flatMap(callDays).filter(d => fromKey(d) >= fromKey(dayKey(a === -Infinity ? 0 : a)) && fromKey(d) <= b));
  let nm = 0; for(let i = 1; i < calls.length; i++){ if(calls[i].arr - (calls[i-1].dep || calls[i-1].arr) < 21*DAY) nm += km(calls[i-1].port, calls[i].port) / 1.852; }
  const total = k ? Math.max(0, Math.floor((fromKey(dayKey(b)) - fromKey(k.on)) / DAY) + 1) : 0;
  const seaDays = k ? Math.max(0, total - portDays.size) : null;
  const ashore = calls.filter(c=>c.ashore === true).length;
  return { calls, ports: ports.size, countries: countries.size, portDays: portDays.size, seaDays, nm: Math.round(nm), ashore, k };
}
// countries on the map: each port call counts the days in port (unless Boss counts only shore leave)
WP.hooks.summary?.push(() => {
  const m = new Map();
  for(const c of V.calls){ if(!V.countDocked && c.ashore !== true) continue; if(!m.has(c.port.cc)) m.set(c.port.cc, new Set()); callDays(c).forEach(d=>m.get(c.port.cc).add(d)); }
  return m;
});
WP.hooks.backup?.push(async () => ({ voyage: { calls: V.calls, settings: { contracts: V.contracts, home: V.home, countDocked: V.countDocked, dismissed: [...V.dismissed] } } }));
WP.hooks.restore?.push(async data => {
  const v = data.voyage; if(!v) return;
  for(const c of v.calls || []) if(!V.calls.some(x=>x.id===c.id)) V.calls.push(c);
  sortCalls(); await putAll("calls", v.calls || []);
  const s = v.settings || {}; if(s.contracts?.length) V.contracts = s.contracts; if(s.home) V.home = s.home; if(s.countDocked != null) V.countDocked = s.countDocked; (s.dismissed||[]).forEach(x=>V.dismissed.add(x));
  await saveMeta(); render();
});

/* ---------- UI ---------- */
const css = document.createElement("style");
css.textContent = `
body.vy-on #fab{display:none!important}
#voyageView .vy-clock{display:flex;gap:18px;align-items:baseline;margin:-6px 0 14px;font-size:14px;color:var(--muted)}
#voyageView .vy-clock b{font-family:var(--f-display);font-weight:400;font-size:26px;color:var(--ink);font-variant-numeric:tabular-nums;margin-right:6px}
#voyageView .vy-now{display:flex;flex-direction:column;gap:10px}
#voyageView .vy-now h2{margin:0;font-family:var(--f-display);font-weight:400;font-size:30px;line-height:1.05;letter-spacing:-.01em}
#voyageView .vy-now .tm{color:var(--muted);font-size:14px}
#voyageView .vy-big{width:100%;padding:15px 16px;font-size:16px}
#voyageView .vy-nums{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
#voyageView .vy-nums div{display:flex;flex-direction:column;gap:2px;min-width:0}
#voyageView .vy-nums b{font-family:var(--f-display);font-size:28px;font-weight:400;line-height:1.1;font-variant-numeric:tabular-nums}
#voyageView .vy-nums span{font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.06em}
#voyageView .vy-k{display:flex;justify-content:space-between;align-items:baseline;gap:10px}
#voyageView .vy-k h3{margin:0}
#voyageView .vy-k .big{font-family:var(--f-display);font-size:40px;line-height:1;font-variant-numeric:tabular-nums}
#voyageView .vy-month{margin:22px 0 8px;font-size:13px;color:var(--muted);text-transform:uppercase;letter-spacing:.06em}
#voyageView .vy-list{display:flex;flex-direction:column;border-top:1px solid var(--line)}
#voyageView .vy-call{display:flex;gap:12px;align-items:center;padding:12px 2px;border-bottom:1px solid var(--line);background:none;border-left:0;border-right:0;border-top:0;text-align:left;width:100%;color:inherit;font:inherit}
#voyageView .vy-call .fl{font-size:22px;flex:none;width:28px;text-align:center}
#voyageView .vy-call .grow{flex:1;min-width:0}
#voyageView .vy-call b{display:block;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#voyageView .vy-call small{color:var(--muted);font-size:13px}
#voyageView .vy-tag{font-size:11px;border:1px solid var(--line);border-radius:999px;padding:2px 8px;color:var(--muted);white-space:nowrap;flex:none}
#voyageView .vy-tag.on{border-color:var(--accent);color:var(--accent)}
#voyageView .vy-aboard{background:var(--ink);color:#fff;border-color:var(--ink)}
#voyageView .vy-aboard .note{color:rgba(255,255,255,.7)}
#voyageView .vy-aboard .btn{background:rgba(255,255,255,.14);color:#fff}
#voyageView .vy-aboard .btn.primary{background:#fff;color:var(--ink)}
#voyageView .vy-empty{color:var(--muted);text-align:center;padding:22px 12px;line-height:1.5}
.vy-seg{display:flex;gap:6px}
.vy-seg button{flex:1;border:1px solid var(--line);background:var(--surface);border-radius:10px;padding:10px 8px;font-size:14px;color:var(--ink)}
.vy-seg button[aria-pressed="true"]{background:var(--ink);color:#fff;border-color:var(--ink)}
.vy-results{display:flex;flex-direction:column;max-height:46vh;overflow:auto;border-top:1px solid var(--line)}
.vy-results button{display:flex;gap:10px;align-items:center;text-align:left;padding:11px 2px;border:0;border-bottom:1px solid var(--line);background:none;font:inherit;color:inherit}
.vy-results small{color:var(--muted)}
`;
document.head.appendChild(css);

const ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3v13M8 7h8"/><circle cx="12" cy="4.5" r="1.5"/><path d="M4 13c0 4 3.6 7 8 7s8-3 8-7M4 13l-1.5 2M4 13l2 1.4M20 13l1.5 2M20 13l-2 1.4"/></svg>`;
const nav = $("nav.tabs"), main = $("main");
const tab = document.createElement("button"); tab.setAttribute("role", "tab"); tab.dataset.tab = "voyage"; tab.setAttribute("aria-selected", "false"); tab.innerHTML = ICON + "Pelayaran";
const afterMap = nav.querySelector('[data-tab="trips"]'); afterMap ? nav.insertBefore(tab, afterMap) : nav.appendChild(tab);
const view = document.createElement("section"); view.className = "view pad"; view.id = "voyageView"; view.setAttribute("role", "tabpanel"); view.hidden = true;
main.insertBefore(view, $("#fab") || null);
// Timeline lives inside Pelayaran: its own tab button is hidden, and it opens from here
const MERGE_TIMELINE = true;
const tlBtn = () => nav.querySelector('[data-tab="timeline"]');
if(MERGE_TIMELINE){ document.body.classList.add("wp-merged"); const st = document.createElement("style"); st.textContent = `body.wp-merged nav.tabs [data-tab="timeline"]{display:none}`; document.head.appendChild(st); }
nav.addEventListener("click", e => { const b = e.target.closest("button[data-tab]"); if(!b) return; const on = b.dataset.tab === "voyage";
  setTimeout(() => { view.hidden = !on; document.body.classList.toggle("vy-on", on);
    if(on){ nav.querySelectorAll("button[data-tab]").forEach(x=>x.setAttribute("aria-selected", x === b)); render(); }
    if(MERGE_TIMELINE && b.dataset.tab === "timeline") tab.setAttribute("aria-selected", "true"); }); });
const openTimeline = () => { const b = tlBtn(); if(b){ b.click(); window.scrollTo(0, 0); } };
const openVoyage = () => tab.click();
window.WPVoyage = { open: openVoyage, render, get V(){ return V; }, autoDetect };

let tick = null;
function render(){
  if(view.hidden) return;
  const cur = current(), k = contract(), n = numbers();
  const now = Date.now();
  let kHtml = "";
  if(k){ const on = fromKey(k.on), off = k.off ? fromKey(k.off) : null; const day = Math.floor((fromKey(dayKey(now)) - on)/DAY) + 1;
    if(now < on) kHtml = `<div class="vy-k"><h3>${esc(k.ship || "Kontrak berikutnya")}</h3><span class="note">naik ${fmtD(on)}</span></div><p>${Math.ceil((on-now)/DAY)} hari lagi naik kapal.</p>`;
    else if(off && now > off + DAY) kHtml = `<div class="vy-k"><h3>${esc(k.ship || "Kontrak")}</h3><span class="note">selesai</span></div><p>${fmtD(on)} sampai ${fmtD(off)} · ${Math.round((off-on)/DAY)+1} hari di kapal.</p>`;
    else { const total = off ? Math.round((off - on)/DAY) + 1 : null; const left = off ? Math.max(0, Math.round((off - fromKey(dayKey(now)))/DAY)) : null;
      kHtml = `<div class="vy-k"><div><h3>${esc(k.ship || "Kontrak sekarang")}</h3><span class="note">Hari ke-${day}${total ? ` dari ${total}` : ""}</span></div>${left != null ? `<div style="text-align:right"><div class="big">${left}</div><span class="note">hari lagi pulang</span></div>` : ""}</div>
        ${total ? `<div class="meter"><i style="width:${Math.min(100, day/total*100)}%"></i></div><p class="note">Naik ${fmtD(on)} · selesai ${fmtD(off)}</p>` : `<p class="note">Naik ${fmtD(on)}. Tambahkan tanggal selesai untuk hitung mundur.</p>`}`; }
  }
  const ab = V.aboard && V.aboard.t > now - 30*60000 ? V.aboard : null;
  const months = new Map(); for(const c of n.calls.slice().reverse()){ const d = new Date(c.arr); const key = `${MONTHS_L[d.getMonth()]} ${d.getFullYear()}`; if(!months.has(key)) months.set(key, []); months.get(key).push(c); }
  const allCalls = V.calls.length;
  view.innerHTML = `<h1 class="vt">Pelayaran</h1><p class="sub">Pelabuhan, hari di laut, dan kontrak Boss. Jalan tanpa internet.</p>
   <div class="vy-clock"><span><b id="vyHere">${hm(now)}</b>di sini</span>${homeIsHere() ? "" : `<span><b id="vyHome">${timeIn(V.home)}</b>${esc(tzLabel(V.home))}${dayDiffLabel(V.home)}</span>`}</div>
   ${ab ? `<div class="panel vy-aboard"><div class="vy-k"><div><h3>Kembali ke kapal</h3><span class="note">${esc(ab.port || "")}</span></div><div style="text-align:right"><div class="big" id="vyAbT">${hm(ab.t)}</div><span class="note" id="vyAbLeft"></span></div></div>
       <div class="row"><button class="btn primary small" id="vyAbCal">Pasang alarm di Kalender</button><button class="btn small" id="vyAbOff">Sudah di kapal</button></div></div>` : ""}
   <div class="panel vy-now">${cur ? `<span class="note">Sekarang sandar di</span><h2>${fl(cur.port.cc)} ${esc(cur.port.name)}</h2><div class="tm">${esc(WP.cname(cur.port.cc))} · sejak ${fmtDS(cur.arr)}, ${hm(cur.arr)}</div>
       <div class="vy-seg" role="group" aria-label="Turun ke darat?"><button data-ash="1" aria-pressed="${cur.ashore === true}">Turun ke darat</button><button data-ash="0" aria-pressed="${cur.ashore === false}">Hanya di kapal</button></div>
       <div class="row"><button class="btn primary small" id="vyDep">Kapal berangkat</button>${ab ? "" : `<button class="btn ghost small" id="vyAb">Atur jam kembali ke kapal</button>`}</div>`
     : `<button class="btn primary vy-big" id="vyHere1">Sandar di pelabuhan</button><button class="btn ghost small" id="vyPick">Pilih pelabuhan dari daftar</button>
       <p class="note" id="vyMsg">Satu ketuk saat kapal sandar. Waypoint memakai GPS dan daftar ${PORTS.list ? PORTS.list.length.toLocaleString("id") : "12.000"} pelabuhan yang tersimpan di HP, jadi tidak perlu internet.</p>`}</div>
   ${k ? `<div class="panel">${kHtml}<div class="row"><button class="btn ghost small" id="vyK">Ubah kontrak</button></div></div>` : `<div class="panel"><h3>Kontrak</h3><p>Isi tanggal naik kapal dan selesai kontrak. Waypoint menghitung hari di laut, hari di pelabuhan, dan sisa hari sampai pulang.</p><div class="row"><button class="btn primary small" id="vyK">Atur kontrak</button></div></div>`}
   <div class="panel">${k ? `<div class="vy-seg" role="group" aria-label="Rentang"><button data-scope="contract" aria-pressed="${V.scope==="contract"}">Kontrak ini</button><button data-scope="all" aria-pressed="${V.scope!=="contract"}">Semua</button></div>` : ""}
     <div class="vy-nums"><div><b>${n.ports}</b><span>Pelabuhan</span></div><div><b>${n.countries}</b><span>Negara</span></div>
       ${n.seaDays != null ? `<div><b>${n.seaDays}</b><span>Hari di laut</span></div>` : `<div><b>${n.portDays}</b><span>Hari sandar</span></div>`}
       <div><b>${n.nm.toLocaleString("id")}</b><span>Mil laut</span></div></div>
     <p class="note">${n.seaDays != null ? `${n.portDays} hari di pelabuhan. ` : ""}${n.ashore ? `Turun ke darat di ${n.ashore} pelabuhan. ` : ""}Mil laut dihitung garis lurus antar pelabuhan, jadi jarak sebenarnya sedikit lebih jauh.</p></div>
   ${months.size ? [...months.entries()].map(([m, cs]) => `<div class="vy-month">${m}</div><div class="vy-list">${cs.map(c => { const dur = (c.dep || now) - c.arr;
       return `<button class="vy-call" data-call="${c.id}"><span class="fl">${fl(c.port.cc)}</span><span class="grow"><b>${esc(c.port.name)}</b><small>${esc(WP.cname(c.port.cc))} · ${fmtDS(c.arr)}${c.dep && dayKey(c.dep) !== dayKey(c.arr) ? `–${fmtDS(c.dep)}` : ""}${c.dep ? ` · ${fmtDur(dur)}` : " · sekarang"}</small></span>
         ${c.ashore === true ? `<span class="vy-tag on">Darat</span>` : c.ashore === false ? `<span class="vy-tag">Kapal</span>` : ""}${c.src === "auto" ? `<span class="vy-tag">Otomatis</span>` : ""}</button>`; }).join("")}</div>`).join("")
     : `<div class="vy-empty">${allCalls ? "Belum ada pelabuhan di kontrak ini." : "Belum ada pelabuhan.<br>Ketuk <b>Sandar di pelabuhan</b> saat kapal sandar berikutnya."}</div>`}
   <div class="row" style="margin:14px 0"><button class="btn ghost small" id="vyAdd">+ Tambah pelabuhan lama</button></div>
   <div class="panel"><h3>Rekam lokasi dan kota</h3><p>Buka Timeline untuk merekam lokasi selama aplikasi terbuka. Pelabuhan yang disinggahi selama kontrak masuk ke sini otomatis.</p>
     <div class="row"><button class="btn ghost small" id="vyTL">Buka Timeline${window.WPTimeline?.rec ? " · sedang merekam" : ""}</button></div></div>
   <details class="panel fold"><summary><h3>Pengaturan</h3><span class="note">Jam rumah ${esc(tzLabel(V.home))}</span></summary>
     <label class="f">Jam rumah<select class="inp" id="vyHomeTz">${tzOptions()}</select></label>
     <label class="row" style="justify-content:space-between;font-size:14px"><span>Hitung negara walau tidak turun ke darat</span><input type="checkbox" id="vyCount" ${V.countDocked?"checked":""} style="width:22px;height:22px"></label>
     <p class="note">Kalau dimatikan, peta hanya menghitung pelabuhan yang ditandai "Turun ke darat".</p></details>`;
  bind(cur, ab);
  clearInterval(tick); tick = setInterval(() => { if(view.hidden){ clearInterval(tick); return; } const h = $("#vyHere", view); if(h) h.textContent = hm(Date.now()); const o = $("#vyHome", view); if(o) o.textContent = timeIn(V.home); paintAboard(); }, 15000);
  paintAboard();
}
function paintAboard(){ const el = $("#vyAbLeft", view); if(!el || !V.aboard) return; const ms = V.aboard.t - Date.now(); el.textContent = ms > 0 ? `${fmtDur(ms)} lagi` : "sudah lewat"; }
function tzOptions(){
  let zones = []; try{ zones = Intl.supportedValuesOf("timeZone"); }catch(e){ zones = ["Asia/Jakarta","Asia/Makassar","Asia/Jayapura","Asia/Manila","Asia/Singapore","Europe/London","America/New_York"]; }
  const top = ["Asia/Jakarta","Asia/Makassar","Asia/Jayapura"]; const rest = zones.filter(z=>!top.includes(z));
  const opt = z => `<option value="${esc(z)}" ${z===V.home?"selected":""}>${esc(TZ_NAMES[z] ? `${TZ_NAMES[z]} (${z.split("/")[1]})` : z.replace(/_/g," "))}</option>`;
  return top.map(opt).join("") + `<option disabled>──────</option>` + rest.map(opt).join("");
}
function bind(cur, ab){
  $("#vyHere1", view)?.addEventListener("click", hereNow);
  $("#vyPick", view)?.addEventListener("click", () => pickPort(p => logCall(p, Date.now())));
  $("#vyAdd", view).onclick = () => editCall(null);
  $("#vyK", view).onclick = editContract;
  $("#vyTL", view).onclick = openTimeline;
  $("#vyDep", view)?.addEventListener("click", async () => { cur.dep = Date.now(); await saveCall(cur); V.aboard = null; await saveMeta(); WP.toast(`Berangkat dari ${cur.port.name}`); WP.refresh(true); render(); });
  view.querySelectorAll("[data-ash]").forEach(b => b.onclick = async () => { const v = b.dataset.ash === "1"; cur.ashore = cur.ashore === v ? null : v; await saveCall(cur); if(!V.countDocked) WP.refresh(true); render(); });
  $("#vyAb", view)?.addEventListener("click", () => aboardSheet(cur));
  $("#vyAbOff", view)?.addEventListener("click", async () => { V.aboard = null; await saveMeta(); render(); });
  $("#vyAbCal", view)?.addEventListener("click", () => calendarAlarm(V.aboard));
  view.querySelectorAll("[data-scope]").forEach(b => b.onclick = () => { V.scope = b.dataset.scope; render(); });
  view.querySelectorAll("[data-call]").forEach(b => b.onclick = () => editCall(V.calls.find(c=>c.id===b.dataset.call)));
  $("#vyHomeTz", view).onchange = async e => { V.home = e.target.value; await saveMeta(); render(); };
  $("#vyCount", view).onchange = async e => { V.countDocked = e.target.checked; await saveMeta(); WP.refresh(true); };
}

/* ---------- actions ---------- */
function getFix(){ return new Promise((res, rej) => {
  if(!("geolocation" in navigator)) return rej({ code: 0 });
  navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, maximumAge: 120000, timeout: 30000 }); }); }
async function hereNow(){
  const msg = $("#vyMsg", view); const btn = $("#vyHere1", view);
  if(btn){ btn.disabled = true; btn.textContent = "Mencari lokasi…"; }
  await loadPorts();
  let pos; try{ pos = await getFix(); }
  catch(e){ if(btn){ btn.disabled = false; btn.textContent = "Sandar di pelabuhan"; }
    if(msg) msg.textContent = e.code === 1 ? "Izin lokasi ditolak. Buka Setelan iPhone › Privasi › Layanan Lokasi › Safari, pilih Saat Digunakan. Atau pilih pelabuhan dari daftar." : "Lokasi belum didapat. Coba di dek terbuka, atau pilih pelabuhan dari daftar.";
    return; }
  const { latitude: lat, longitude: lon } = pos.coords;
  window.WPTimeline?.addPoint?.(pos); // the Timeline remembers this spot too
  const p = nearest(lat, lon, 15);
  if(btn){ btn.disabled = false; btn.textContent = "Sandar di pelabuhan"; }
  if(p){ confirmPort(p, lat, lon); return; }
  // no port in the list nearby: pick one, starting with the closest few
  const around = PORTS.list.map(x=>[x, km({lat, lon}, x)]).sort((a,b)=>a[1]-b[1]).slice(0, 8).map(x=>({ ...x[0], km: x[1] }));
  pickPort(q => logCall(q, Date.now()), around, "Tidak ada pelabuhan dalam 15 km. Pilih yang benar:");
}
function confirmPort(p, lat, lon){
  const others = PORTS.list.map(x=>[x, km({lat, lon}, x)]).filter(x=>x[1] < 30 && x[0].k !== p.k).sort((a,b)=>a[1]-b[1]).slice(0, 5);
  const sh = WP.sheet("Sandar di sini?", `<div class="vy-now"><h2 style="font-family:var(--f-display);font-weight:400;font-size:30px;margin:0">${fl(p.cc)} ${esc(p.name)}</h2><p class="note" style="margin:0">${esc(WP.cname(p.cc))} · ${p.km < 1 ? "kurang dari 1" : p.km.toFixed(0)} km dari posisi Boss</p>
     <button class="btn primary vy-big" data-ok>Ya, catat sandar ${hm(Date.now())}</button>
     ${others.length ? `<p class="note" style="margin:6px 0 0">Bukan ini? Pelabuhan lain di dekat sini:</p><div class="vy-results">${others.map(([x, d])=>`<button data-k="${esc(x.k)}"><span>${fl(x.cc)}</span><span>${esc(x.name)} <small>· ${d.toFixed(0)} km</small></span></button>`).join("")}</div>` : ""}
     <button class="btn ghost small" data-search>Cari nama pelabuhan</button></div>`);
  sh.querySelector("[data-ok]").onclick = () => { WP.closeSheet(); logCall(p, Date.now()); };
  sh.querySelectorAll("[data-k]").forEach(b => b.onclick = () => { WP.closeSheet(); logCall(PORTS.list.find(x=>x.k===b.dataset.k), Date.now()); });
  sh.querySelector("[data-search]").onclick = () => { WP.closeSheet(); pickPort(q => logCall(q, Date.now())); };
}
async function logCall(p, t){
  const prev = V.calls.at(-1); if(prev && !prev.dep){ prev.dep = Math.max(prev.arr, t - 60000); await saveCall(prev); }
  const c = { id: uid(), port: { k: p.k, name: p.name, cc: p.cc, lat: p.lat, lon: p.lon }, arr: t, dep: null, ashore: null, note: "", src: "tap" };
  await saveCall(c); WP.toast(`Sandar di ${p.name} tercatat`); await WP.refresh(true); render(); return c;
}
async function pickPort(cb, preset=null, hint=""){
  await loadPorts();
  const sh = WP.sheet("Pilih pelabuhan", `<div style="display:flex;flex-direction:column;gap:10px">${hint ? `<p class="note" style="margin:0">${esc(hint)}</p>` : ""}<input class="inp" id="vyQ" placeholder="Nama pelabuhan atau negara" autocomplete="off" enterkeyhint="search"><div class="vy-results" id="vyR"></div></div>`);
  const q = sh.querySelector("#vyQ"), r = sh.querySelector("#vyR");
  const paint = list => { r.innerHTML = list.length ? list.map(x=>`<button data-k="${esc(x.k)}"><span>${fl(x.cc)}</span><span>${esc(x.name)} <small>· ${esc(WP.cname(x.cc))}${x.km != null ? ` · ${x.km.toFixed(0)} km` : ""}</small></span></button>`).join("") : `<p class="note">${q.value.trim().length < 2 ? "Ketik minimal 2 huruf." : "Tidak ditemukan."}</p>`;
    r.querySelectorAll("[data-k]").forEach(b => b.onclick = () => { const p = PORTS.list.find(x=>x.k===b.dataset.k); WP.closeSheet(); cb(p); }); };
  paint(preset || []);
  let t; q.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => paint(searchPorts(q.value)), 120); });
  if(!preset) setTimeout(() => q.focus(), 250);
}
function editCall(c){
  const isNew = !c; const now = Date.now();
  const d = c ? { ...c, port: { ...c.port } } : { id: uid(), port: null, arr: now - DAY, dep: now - DAY + 8*3600000, ashore: null, note: "", src: "manual" };
  const sh = WP.sheet(isNew ? "Tambah pelabuhan" : "Ubah sandar", `<div style="display:flex;flex-direction:column;gap:12px">
    <label class="f">Pelabuhan<button class="inp" id="vyP" style="text-align:left">${d.port ? `${fl(d.port.cc)} ${esc(d.port.name)}` : "Pilih pelabuhan…"}</button></label>
    <label class="f">Tiba<input class="inp" type="datetime-local" id="vyA" value="${localInput(d.arr)}"></label>
    <label class="f">Berangkat<input class="inp" type="datetime-local" id="vyD" value="${d.dep ? localInput(d.dep) : ""}"></label>
    <div class="vy-seg"><button data-ash="1" aria-pressed="${d.ashore === true}">Turun ke darat</button><button data-ash="0" aria-pressed="${d.ashore === false}">Hanya di kapal</button></div>
    <label class="f">Catatan<input class="inp" id="vyN" value="${esc(d.note || "")}" placeholder="Misalnya: makan di pasar ikan"></label>
    <div class="row"><button class="btn primary" id="vyS">Simpan</button>${isNew ? "" : `<span id="vyDelW"><button class="btn danger small" id="vyX">Hapus</button></span>`}</div></div>`);
  sh.querySelector("#vyP").onclick = () => pickPort(p => { d.port = { k: p.k, name: p.name, cc: p.cc, lat: p.lat, lon: p.lon }; sh.querySelector("#vyP").innerHTML = `${fl(p.cc)} ${esc(p.name)}`; });
  sh.querySelectorAll("[data-ash]").forEach(b => b.onclick = () => { const v = b.dataset.ash === "1"; d.ashore = d.ashore === v ? null : v; sh.querySelectorAll("[data-ash]").forEach(x=>x.setAttribute("aria-pressed", d.ashore === (x.dataset.ash === "1"))); });
  sh.querySelector("#vyS").onclick = async () => {
    if(!d.port){ WP.toast("Pilih pelabuhannya dulu"); return; }
    const a = Date.parse(sh.querySelector("#vyA").value), b = sh.querySelector("#vyD").value ? Date.parse(sh.querySelector("#vyD").value) : null;
    if(isNaN(a)){ WP.toast("Isi waktu tiba"); return; }
    d.arr = a; d.dep = b && b > a ? b : null; d.note = sh.querySelector("#vyN").value.trim(); if(d.src === "auto") d.src = "auto-ok";
    await saveCall(d); WP.closeSheet(); WP.toast("Tersimpan"); await WP.refresh(true); render(); };
  sh.querySelector("#vyX")?.addEventListener("click", () => { sh.querySelector("#vyDelW").innerHTML = `<span class="confirm">Hapus sandar ini?<button class="btn danger small" id="vyXY">Ya, hapus</button></span>`;
    sh.querySelector("#vyXY").onclick = async () => { await removeCall(c); WP.closeSheet(); WP.toast("Dihapus"); await WP.refresh(true); render(); }; });
}
function editContract(){
  const k = contract(); const d = k ? { ...k } : { id: uid(), ship: "", on: dayKey(Date.now()), off: "" };
  const sh = WP.sheet(k ? "Ubah kontrak" : "Atur kontrak", `<div style="display:flex;flex-direction:column;gap:12px">
    <label class="f">Nama kapal<input class="inp" id="vyKs" value="${esc(d.ship)}" placeholder="Misalnya: MV Nusantara"></label>
    <label class="f">Naik kapal (sign on)<input class="inp" type="date" id="vyKon" value="${esc(d.on)}"></label>
    <label class="f">Selesai kontrak (sign off)<input class="inp" type="date" id="vyKoff" value="${esc(d.off || "")}"></label>
    <div class="row" id="vyKq"><span class="note">Cepat:</span>${[6,8,9,10].map(m=>`<button class="chip" data-m="${m}">${m} bulan</button>`).join("")}</div>
    <div class="row"><button class="btn primary" id="vyKsave">Simpan</button>${k ? `<button class="btn ghost small" id="vyKnew">Kontrak baru</button>` : ""}</div>
    ${V.contracts.length > 1 ? `<p class="note">Kontrak sebelumnya: ${V.contracts.slice(0,-1).reverse().map(x=>`${esc(x.ship || "Kapal")} (${fmtDS(fromKey(x.on))}${x.off ? `–${fmtD(fromKey(x.off))}` : ""})`).join(", ")}</p>` : ""}</div>`);
  sh.querySelectorAll("[data-m]").forEach(b => b.onclick = () => { const on = sh.querySelector("#vyKon").value || dayKey(Date.now()); const [y,m,dd] = on.split("-").map(Number); sh.querySelector("#vyKoff").value = dayKey(new Date(y, m-1+(+b.dataset.m), dd).getTime()); });
  sh.querySelector("#vyKsave").onclick = async () => {
    d.ship = sh.querySelector("#vyKs").value.trim(); d.on = sh.querySelector("#vyKon").value; d.off = sh.querySelector("#vyKoff").value || "";
    if(!d.on){ WP.toast("Isi tanggal naik kapal"); return; }
    if(d.off && d.off < d.on){ WP.toast("Tanggal selesai harus setelah tanggal naik"); return; }
    const i = V.contracts.findIndex(x=>x.id===d.id); if(i < 0) V.contracts.push(d); else V.contracts[i] = d;
    V.contracts.sort((a,b)=>a.on.localeCompare(b.on)); await saveMeta(); WP.closeSheet(); V.scope = "contract"; const n = await autoDetect(); if(n) WP.toast(`${n} pelabuhan ditemukan dari Timeline`); render(); };
  sh.querySelector("#vyKnew")?.addEventListener("click", () => { WP.closeSheet(); const prev = contract(); if(prev && !prev.off){ prev.off = dayKey(Date.now() - DAY); } V.contracts.push({ id: uid(), ship: prev?.ship || "", on: dayKey(Date.now()), off: "" }); editContract(); });
}
function aboardSheet(cur){
  const def = new Date(Date.now() + 4*3600000); def.setMinutes(def.getMinutes() < 30 ? 0 : 30);
  const sh = WP.sheet("Jam kembali ke kapal", `<div style="display:flex;flex-direction:column;gap:12px"><p class="note" style="margin:0">Waypoint menampilkan hitung mundur. Untuk alarm yang tetap bunyi walau aplikasi ditutup, pasang juga di Kalender.</p>
    <label class="f">All aboard<input class="inp" type="time" id="vyT" value="${pad2(def.getHours())}:${pad2(def.getMinutes())}"></label>
    <div class="row"><button class="btn primary" id="vyTs">Simpan</button><button class="btn ghost small" id="vyTc">Simpan + Kalender</button></div></div>`);
  const save = async cal => { const [h, m] = sh.querySelector("#vyT").value.split(":").map(Number); const d = new Date(); d.setHours(h, m, 0, 0); if(d.getTime() < Date.now() - 3600000) d.setDate(d.getDate()+1);
    V.aboard = { t: d.getTime(), port: cur?.port.name || "" }; await saveMeta(); WP.closeSheet(); render(); if(cal) calendarAlarm(V.aboard); };
  sh.querySelector("#vyTs").onclick = () => save(false); sh.querySelector("#vyTc").onclick = () => save(true);
}
function calendarAlarm(ab){
  if(!ab) return;
  const z = t => new Date(t).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const ics = ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Waypoint//ID","BEGIN:VEVENT",`UID:${uid()}@waypoint`,`DTSTAMP:${z(Date.now())}`,`DTSTART:${z(ab.t)}`,`DTEND:${z(ab.t + 15*60000)}`,
    `SUMMARY:Kembali ke kapal${ab.port ? ` (${ab.port})` : ""}`,"BEGIN:VALARM","ACTION:DISPLAY","DESCRIPTION:All aboard dalam 60 menit","TRIGGER:-PT60M","END:VALARM","BEGIN:VALARM","ACTION:DISPLAY","DESCRIPTION:All aboard dalam 30 menit","TRIGGER:-PT30M","END:VALARM","END:VEVENT","END:VCALENDAR"].join("\r\n");
  const file = new File([ics], "kembali-ke-kapal.ics", { type: "text/calendar" });
  const url = URL.createObjectURL(file); const a = document.createElement("a"); a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  WP.toast("Buka file kalender lalu ketuk Tambah ke Kalender");
}

(async () => {
  await openDB();
  try{ V.calls = await getAll("calls"); sortCalls();
    const s = (await getAll("meta")).find(r=>r.key==="settings");
    if(s){ V.contracts = s.contracts || []; V.home = s.home || V.home; V.countDocked = s.countDocked !== false; (s.dismissed||[]).forEach(x=>V.dismissed.add(x)); V.aboard = s.aboard || null; } }catch(e){}
  if(V.calls.length) WP.refresh(true);
  // the port list loads in the background (cached offline by the service worker)
  setTimeout(() => loadPorts().then(() => { if(!view.hidden) render(); autoDetect(); }), 1500);
  document.addEventListener("visibilitychange", () => { if(document.visibilityState === "visible"){ autoDetect(); render(); } });
})();
})();
