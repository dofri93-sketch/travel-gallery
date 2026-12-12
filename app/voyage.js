/* Waypoint · Singgah (check-ins for every traveler, with an optional ship mode)
   Check in with one tap (GPS, city name online, offline fallback to a list of world ports),
   a trip countdown, places, countries, days and distance, home time next to local time.
   Ship mode (crew and cruise travelers): port calls, ashore or aboard, sea days, nautical miles,
   contract countdown, port calls found automatically in the Timeline, "all aboard" reminder.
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
const wkS = d => { try{ return new Intl.DateTimeFormat(document.documentElement.lang || "id", { weekday: "short" }).format(d).replace(/\.$/, ""); }catch(e){ return ["Min","Sen","Sel","Rab","Kam","Jum","Sab"][d.getDay()]; } };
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
      // cruise-only stops (private islands, cruise piers) that port lists leave out
      for(const [cc, name, lat, lon] of EXTRA_PORTS){ const p = { cc, name, lat, lon, major: true, k: `${cc}:${name}` }; PORTS.list.push(p); const g = `${Math.floor(lat)},${Math.floor(lon)}`; if(!PORTS.grid.has(g)) PORTS.grid.set(g, []); PORTS.grid.get(g).push(p); }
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
const EXTRA_PORTS = [["BS","Perfect Day at CocoCay",25.818,-77.940],["HT","Labadee",19.783,-72.247],["BS","Castaway Cay",26.083,-77.533],["BS","Ocean Cay",25.420,-79.205],["BS","Half Moon Cay",24.578,-75.930],["BS","Great Stirrup Cay",25.825,-77.910],["BS","Princess Cays",24.700,-76.180],["BZ","Harvest Caye",16.468,-88.330],["HN","Mahogany Bay, Roatan",16.330,-86.480],["DO","Amber Cove",19.805,-70.755],["MX","Costa Maya",18.713,-87.708],["BS","Lookout Cay",24.380,-76.130],["BS","Celebration Key",26.600,-78.690],["NO","Geiranger",62.101,7.206],["VG","Tortola (Road Town)",18.421,-64.617],["VG","Spanish Town, Virgin Gorda",18.449,-64.437],["BL","Gustavia",17.896,-62.852],["VI","Charlotte Amalie, St. Thomas",18.336,-64.928],["VI","Cruz Bay, St. John",18.331,-64.794],["VI","Frederiksted, St. Croix",17.713,-64.884],["TC","Grand Turk",21.430,-71.146],["KY","George Town, Grand Cayman",19.295,-81.385],["MQ","Fort-de-France",14.600,-61.070],["GP","Pointe-a-Pitre",16.236,-61.535],["DM","Roseau",15.300,-61.390],["LC","Castries",14.012,-60.995],["BB","Bridgetown",13.103,-59.632],["GD","St. George's, Grenada",12.050,-61.752],["AW","Oranjestad",12.520,-70.035],["CW","Willemstad",12.110,-68.935],["BQ","Kralendijk, Bonaire",12.150,-68.277]];
// English names that differ from the local port name in the list
const ALIASES = { naples:"IT:Napoli", venice:"IT:Venezia", genoa:"IT:Genova", leghorn:"IT:Livorno", syracuse:"IT:Siracusa", athens:"GR:Piraeus", lisbon:"PT:Lisboa", copenhagen:"DK:København", gothenburg:"SE:Goteborg", santorini:"GR:Thira", heraklion:"GR:Iraklion", antwerp:"BE:Antwerpen", ephesus:"TR:Kusadasi", warnemunde:"DE:Rostock", "st. petersburg":"RU:Sankt-Peterburg", "st petersburg":"RU:Sankt-Peterburg", reykjavik:"IS:Reykjavik", florence:"IT:Livorno", rome:"IT:Civitavecchia", paris:"FR:Le Havre", bruges:"BE:Zeebrugge", brussels:"BE:Zeebrugge", berlin:"DE:Rostock", london:"GB:Southampton", cococay:"BS:Perfect Day at CocoCay", tortola:"VG:Tortola (Road Town)", "road town":"VG:Tortola (Road Town)", "virgin gorda":"VG:Spanish Town, Virgin Gorda", "spanish town":"VG:Spanish Town, Virgin Gorda", "saint thomas":"VI:Charlotte Amalie, St. Thomas", "st thomas":"VI:Charlotte Amalie, St. Thomas", "st. thomas":"VI:Charlotte Amalie, St. Thomas", "charlotte amalie":"VI:Charlotte Amalie, St. Thomas", "saint john island":"VI:Cruz Bay, St. John", "st john island":"VI:Cruz Bay, St. John", "st. john island":"VI:Cruz Bay, St. John", "cruz bay":"VI:Cruz Bay, St. John", "saint croix":"VI:Frederiksted, St. Croix", "st croix":"VI:Frederiksted, St. Croix", "st. croix":"VI:Frederiksted, St. Croix", "grand cayman":"KY:George Town, Grand Cayman", "st. barts":"BL:Gustavia", "st barts":"BL:Gustavia", "st. maarten":"SX:Philipsburg", "st maarten":"SX:Philipsburg", "sint maarten":"SX:Philipsburg", "bonaire":"BQ:Kralendijk, Bonaire", aruba:"AW:Oranjestad", curacao:"CW:Willemstad", barbados:"BB:Bridgetown", "st. lucia":"LC:Castries", "saint lucia":"LC:Castries",  "coco cay":"BS:Perfect Day at CocoCay", roatan:"HN:Mahogany Bay, Roatan", "puerto plata":"DO:Amber Cove", flam:"NO:Flam", "kotor bay":"ME:Kotor" };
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

const V = { calls: [], contracts: [], home: "Asia/Jakarta", countDocked: true, dismissed: new Set(), aboard: null, scope: "contract", ship: true };
const sortCalls = () => V.calls.sort((a,b)=>a.arr-b.arr);
async function saveMeta(){ await putAll("meta", [{ key: "settings", contracts: V.contracts, home: V.home, countDocked: V.countDocked, dismissed: [...V.dismissed], aboard: V.aboard, crewMode: V.ship }]); }
async function saveCall(c){ const i = V.calls.findIndex(x=>x.id===c.id); if(i < 0) V.calls.push(c); else V.calls[i] = c; sortCalls(); await putAll("calls", [c]); }
async function removeCall(c){ if(c.virtual){ V.dismissed.add(c.id); await saveMeta(); return; } V.calls = V.calls.filter(x=>x.id!==c.id); if(c.src === "auto") V.dismissed.add(c.akey); await delRow("calls", c.id); await saveMeta(); }
const current = () => { const c = allCalls().at(-1); return c && !c.dep && Date.now() - c.arr < 14*DAY ? c : null; };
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
  const TL = window.WPTimeline; if(!V.ship || !TL || !V.contracts.length || WP.S.demo) return 0;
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
  const calls = allCalls().filter(c => c.arr >= a - DAY && c.arr <= b);
  const ports = new Set(calls.map(c=>c.port.k)), countries = new Set(calls.map(c=>c.port.cc));
  const portDays = new Set(calls.flatMap(callDays).filter(d => fromKey(d) >= fromKey(dayKey(a === -Infinity ? 0 : a)) && fromKey(d) <= b));
  let nm = 0; for(let i = 1; i < calls.length; i++){ if(calls[i].arr - (calls[i-1].dep || calls[i-1].arr) < 21*DAY) nm += km(calls[i-1].port, calls[i].port) / 1.852; }
  const total = k ? Math.max(0, Math.floor((fromKey(dayKey(b)) - fromKey(k.on)) / DAY) + 1) : 0;
  const seaDays = k ? Math.max(0, total - portDays.size) : null;
  const ashore = calls.filter(c=>c.ashore === true).length;
  return { calls, ports: ports.size, countries: countries.size, portDays: portDays.size, seaDays, nm: Math.round(nm), km: Math.round(nm*1.852), ashore, k, total };
}
// countries on the map: each port call counts the days in port (unless Boss counts only shore leave)
WP.hooks.summary?.push(() => {
  const m = new Map();
  for(const c of allCalls()){ if(V.ship && !V.countDocked && c.ashore === false) continue; if(!m.has(c.port.cc)) m.set(c.port.cc, new Set()); callDays(c).forEach(d=>m.get(c.port.cc).add(d)); }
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

/* ---------- ship itinerary (per contract): port calls follow it automatically ---------- */
const atTime = (dk, hhmm, def) => { const t = fromKey(dk); const m = /^(\d{1,2})[:.](\d{2})$/.exec(hhmm || ""); return t + (m ? (+m[1])*3600000 + (+m[2])*60000 : def); };
function itinCalls(){
  const out = []; const now = Date.now(); const realDays = new Set(V.calls.map(c=>dayKey(c.arr)));
  for(const k of V.contracts) for(const s of k.itin || []){
    if(!s.port) continue; const id = `it-${k.id}-${s.d}`;
    if(V.dismissed.has(id) || realDays.has(s.d)) continue;
    const arr = atTime(s.d, s.arr, 8*3600000); if(arr > now) continue;
    const dep = atTime(s.d, s.dep, 18*3600000);
    out.push({ id, port: s.port, arr, dep: dep > now ? null : dep, ashore: null, note: "", src: "itin", virtual: true }); }
  return out;
}
const allCalls = () => [...V.calls, ...itinCalls()].sort((a,b)=>a.arr-b.arr);
// a planned stop becomes a real entry as soon as Boss changes it (ashore, departure, note)
async function materialize(c){ if(!c.virtual) return c; const r = { ...c, id: uid(), src: "itin-ok" }; delete r.virtual; await saveCall(r); return r; }
function upcoming(k, n=4){
  if(!k?.itin?.length) return []; const now = Date.now(), today = dayKey(now);
  return k.itin.filter(s => s.d > today || (s.d === today && atTime(s.d, s.arr, 8*3600000) > now)).slice(0, n);
}
const MON = { jan:0, feb:1, mar:2, apr:3, may:4, mei:4, jun:5, jul:6, aug:7, agu:7, agt:7, ags:7, sep:8, oct:9, okt:9, nov:10, dec:11, des:11 };
const MON_RE = "(jan(?:uary|uari)?|feb(?:ruary|ruari)?|mar(?:ch|et)?|apr(?:il)?|may|mei|jun(?:e|i)?|jul(?:y|i)?|aug(?:ust)?|agu(?:stus)?|agt|ags|sep(?:t(?:ember)?)?|oct(?:ober)?|okt(?:ober)?|nov(?:ember)?|dec(?:ember)?|des(?:ember)?)";
const SEA_RE = /\b(at sea|sea day|day at sea|cruising|scenic cruising|di laut|hari di laut|navigazione|seetag|en mer)\b/i;
const NOISE_RE = /\b(mon(day)?|tue(s(day)?)?|wed(nesday)?|thu(rs(day)?)?|fri(day)?|sat(urday)?|sun(day)?|senin|selasa|rabu|kamis|jumat|sabtu|minggu|arrive|arrival|depart(ure)?|arr|dep|embark(ation)?|disembark(ation)?|tiba|berangkat|port|day|hari ke|hari|all aboard|docked|tender|overnight|pelabuhan|port of)\b/gi;
// country names in a line ("Naples, Italy") steer the match; so does distance from the previous port
let CC_NAMES = null;
function ccNames(){
  if(CC_NAMES) return CC_NAMES; CC_NAMES = new Map();
  let en = null; try{ en = new Intl.DisplayNames(["en"], { type: "region" }); }catch(e){}
  const ccs = new Set((PORTS.list || []).map(p=>p.cc));
  const add = (n, cc) => { if(!n || n === cc || n.length <= 3) return; n = norm(n); [n, n.replace(/ & /g, " and "), n.replace(/\bst\.? /g, "saint "), n.replace(/\bst\. /g, "st ")].forEach(v => { if(!CC_NAMES.has(v)) CC_NAMES.set(v, cc); }); };
  for(const cc of ccs){ [en?.of(cc), WP.cname(cc)].forEach(n => add(n, cc)); }
  [["saint barthelemy","BL"],["st. barts","BL"],["us virgin islands","VI"],["u.s. virgin islands","VI"],["usvi","VI"],["bvi","VG"],["british virgin islands","VG"],["united states of america","US"],["florida","US"]].forEach(([n,c])=>CC_NAMES.set(n,c));
  [["usa","US"],["uk","GB"],["england","GB"],["scotland","GB"],["holland","NL"],["turkey","TR"],["the bahamas","BS"],["st. maarten","SX"],["st maarten","SX"],["uae","AE"]].forEach(([n,c])=>CC_NAMES.set(n,c));
  return CC_NAMES;
}
function ccHint(text){ const n = " " + norm(text).replace(/[^a-z0-9 .]/g, " ") + " "; let best = null; for(const [name, cc] of ccNames()){ if(n.includes(" " + name + " ") && (!best || name.length > best[0].length)) best = [name, cc]; } return best?.[1] || null; }
function aliasPort(t){ const n = norm(t).trim(); const a = ALIASES[n]; if(!a) return null; const [cc, name] = a.split(":"); return PORTS.list.find(x => x.cc === cc && norm(x.name) === norm(name)) || PORTS.list.find(x => x.cc === cc && norm(x.name).startsWith(norm(name))) || null; }
function ccStrip(text){ const n = " " + norm(text).replace(/[^a-z0-9 .',]/g, " ").replace(/,/g, " , ").replace(/\s+/g, " ") + " "; let best = null; for(const [name, cc] of ccNames()){ if(n.includes(" " + name + " ") && (!best || name.length > best[0].length)) best = [name, cc]; }
  if(!best) return null; const rest = n.replace(" " + best[0] + " ", " ").replace(/ , /g, ", ").replace(/[ ,]+$/, "").trim(); return rest.length > 1 ? rest : null; }
function matchPort(text, prev){
  const cc = ccHint(text); const bare = ccStrip(text); if(bare && bare !== norm(text).trim()) text = bare + (text.includes(",") ? "" : "");
  for(const p of [bare, text.split(",")[0], text.split("(")[0], text.split("(")[1]?.split(")")[0] || ""]){ const a = p && aliasPort(p); if(a && (!cc || a.cc === cc || ["VI","VG","SX","BL","US","PR"].includes(a.cc))) return a; }
  if(/,/.test(text)){ const a = aliasPort(text.split(",")[1] || ""); if(a) return a; }
  for(const p of [text.split(",")[0], text.split("(")[0], text.split("(")[1]?.split(")")[0] || ""]){ const a = p && aliasPort(p); if(a && (!cc || a.cc === cc)) return a; }
  const w = text.split(",")[0].trim().split(/\s+/);
  const parts = [...new Set([text, text.split(",")[0], text.split("(")[0], text.split(" - ")[0], text.split("/")[0], w.length > 2 ? w.slice(0, 2).join(" ") : "", w.length > 1 ? w[0] : ""].map(s=>s.trim()).filter(s=>s.length > 3))];
  let best = null, bs = -Infinity;
  for(const p of parts){ const n = norm(p);
    for(const x of searchPorts(p)){ const xn = norm(x.name); let sc = xn === n ? 4 : xn.startsWith(n) || n.startsWith(xn) ? 2 : 0;
      if(cc) sc += x.cc === cc ? 5 : -3; if(x.major) sc += 1.5; if(prev){ const d = km(prev, x); sc += d < 1500 ? 2 : d > 4000 ? -2 : 0; }
      if(p === parts[0]) sc += 0.5; if(sc > bs){ bs = sc; best = x; } } }
  return bs >= 2 ? best : null;
}
function parseItin(text, k){
  const on = fromKey(k.on); let y0 = new Date(on).getFullYear(); const out = []; let pending = null, last = null;
  for(const raw of String(text).split(/\r?\n/)){
    let line = " " + raw.replace(/\s+/g, " ") + " "; if(!raw.trim()) continue;
    let d = null, m;
    if((m = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(line))){ d = new Date(+m[1], m[2]-1, +m[3]); line = line.replace(m[0], " "); }
    else if((m = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?[ .-]*${MON_RE}\\.?(?:[ ,.-]*(\\d{4}))?`, "i").exec(line))){ d = new Date(m[3] ? +m[3] : y0, MON[m[2].slice(0,3).toLowerCase()], +m[1]); d.noYear = !m[3]; line = line.replace(m[0], " "); }
    else if((m = new RegExp(`\\b${MON_RE}\\.? (\\d{1,2})(?:st|nd|rd|th)?(?:,? (\\d{4}))?`, "i").exec(line))){ d = new Date(m[3] ? +m[3] : y0, MON[m[1].slice(0,3).toLowerCase()], +m[2]); d.noYear = !m[3]; line = line.replace(m[0], " "); }
    else if((m = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(line))){ let a = +m[1], b = +m[2]; if(a <= 12 && b > 12) [a, b] = [b, a]; const y = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : y0; d = new Date(y, b-1, a); d.noYear = !m[3]; line = line.replace(m[0], " "); }
    else if((m = /\b(?:day|hari ke)[ -]?(\d{1,3})\b/i.exec(line))){ d = new Date(on + (+m[1]-1)*DAY); line = line.replace(m[0], " "); }
    // times: 07:00, 7.00, 7am
    const times = []; line = line.replace(/\b(\d{1,2})[:.](\d{2})\s*(am|pm)?\b/gi, (_, h, mi, ap) => { let H = +h; if(ap){ if(/pm/i.test(ap) && H < 12) H += 12; if(/am/i.test(ap) && H === 12) H = 0; } if(H < 24 && +mi < 60) times.push(`${pad2(H)}:${mi}`); return " "; })
      .replace(/\b(\d{1,2})\s*(am|pm)\b/gi, (_, h, ap) => { let H = +h % 12; if(/pm/i.test(ap)) H += 12; times.push(`${pad2(H)}:00`); return " "; });
    if(d && d.noYear && out.length === 0 && d < on - 7*DAY) d.setFullYear(d.getFullYear() + 1);
    if(d && last && d < last - DAY && d.noYear){ d.setFullYear(d.getFullYear() + 1); }
    const sea = SEA_RE.test(line);
    let name = line.replace(SEA_RE, " ").replace(NOISE_RE, " ").replace(/[|•·*\t]+/g, " ").replace(/\s[-–—]\s/g, " ").replace(/^[\s,.:;-]+|[\s,.:;-]+$/g, "").replace(/\s+/g, " ").trim();
    if(!d && pending && (name || sea)) d = pending;
    if(!d){ continue; }
    if(!name && !sea){ pending = d; continue; }
    pending = null; last = d.getTime();
    const dk = dayKey(d.getTime());
    if(sea){ out.push({ d: dk, port: null, sea: true }); continue; }
    const p = matchPort(name, out.filter(r=>r.port).at(-1)?.port);
    out.push({ d: dk, port: p ? { k: p.k, name: p.name, cc: p.cc, lat: p.lat, lon: p.lon, kind: "port" } : null, raw: name, arr: times[0] || "", dep: times[1] || "" });
  }
  // one row per day: keep the first port of a day (an overnight stop shows on both days)
  const seen = new Set(); return out.filter(s => { const key = s.d + (s.port?.k || s.raw || "sea"); if(seen.has(key)) return false; seen.add(key); return true; }).sort((a,b)=>a.d.localeCompare(b.d));
}
// the ship's itinerary as one table: date, port, country, arrival and departure; past days dimmed, today marked
function itinView(k){
  if(!k) return;
  const today = dayKey(Date.now()); let hidePast = false, portsOnly = false;
  const rows = (k.itin || []).slice().sort((a,b)=>a.d.localeCompare(b.d));
  const nP = rows.filter(r=>r.port).length, nS = rows.filter(r=>r.sea).length, nC = new Set(rows.filter(r=>r.port).map(r=>r.port.cc)).size;
  const sh = WP.sheet("Itinerary kapal", `<div class="vy-it">
    <div class="vy-it-sum"><span><b>${nP}</b> pelabuhan</span><span><b>${nC}</b> negara</span><span><b>${nS}</b> hari di laut</span></div>
    <div class="vy-seg" role="group"><button data-f="all" aria-pressed="true">Semua</button><button data-f="next" aria-pressed="false">Mulai hari ini</button><button data-f="ports" aria-pressed="false">Pelabuhan saja</button></div>
    <div class="vy-it-t" role="table"><div class="vy-it-h" role="row"><span>Tanggal</span><span>Pelabuhan</span><span>Tiba – Berangkat</span></div><div id="vyItBody"></div></div>
    <div class="row"><button class="btn primary small" id="vyItEdit">Ubah atau tempel jadwal</button></div>
    <p class="note" style="margin:0">Pelabuhan yang sudah lewat masuk ke daftar otomatis.${window.WPCrew?.state?.me ? " Crew lain di kapal yang sama bisa memakai jadwal ini." : ""}</p></div>`, esc(k.ship || "Kontrak"));
  const paint = () => {
    const list = rows.filter(r => (!hidePast || r.d >= today) && (!portsOnly || r.port));
    let lastM = "";
    sh.querySelector("#vyItBody").innerHTML = list.length ? list.map(r => { const dt = new Date(fromKey(r.d)); const m = `${MONTHS_L[dt.getMonth()]} ${dt.getFullYear()}`; const head = m !== lastM ? `<div class="vy-it-m">${m}</div>` : ""; lastM = m;
      const cls = r.d < today ? "past" : r.d === today ? "now" : "";
      return `${head}<div class="vy-it-r ${cls}" role="row" ${r.d === today ? 'id="vyItNow"' : ""}><span class="d"><b>${dt.getDate()}</b>${wkS(dt)}</span>
        <span class="p">${r.port ? `<b>${fl(r.port.cc)} ${esc(r.port.name)}</b><small>${esc(WP.cname(r.port.cc))}</small>` : r.sea ? `<b class="sea">Di laut</b>` : `<b>${esc(r.raw || "?")}</b><small style="color:var(--warn)">pelabuhan belum dikenali</small>`}${r.d === today ? `<small class="tag">hari ini</small>` : ""}</span>
        <span class="t">${r.arr || r.dep ? `${esc(r.arr || "")}${r.dep ? `<br>${esc(r.dep)}` : ""}` : ""}</span></div>`; }).join("") : `<p class="note" style="padding:14px 0">Tidak ada hari di rentang ini.</p>`;
  };
  paint();
  sh.querySelectorAll("[data-f]").forEach(b => b.onclick = () => { sh.querySelectorAll("[data-f]").forEach(x => x.setAttribute("aria-pressed", x === b)); hidePast = b.dataset.f === "next"; portsOnly = b.dataset.f === "ports"; paint(); });
  sh.querySelector("#vyItEdit").onclick = () => { WP.closeSheet(); itinSheet(k); };
  setTimeout(() => sh.querySelector("#vyItNow")?.scrollIntoView({ block: "center" }), 60);
}
function itinSheet(k){
  if(!k) return;
  let rows = (k.itin || []).map(s => ({ ...s }));
  const sh = WP.sheet("Itinerary kapal", `<div style="display:flex;flex-direction:column;gap:12px">
    <p class="note" style="margin:0">Tempel jadwal dari crew portal atau website cruise line. Waypoint membaca tanggal, pelabuhan, dan jamnya. Pelabuhan yang sudah lewat masuk ke daftar otomatis.</p>
    <textarea class="inp" id="vyItT" placeholder="Contoh:&#10;14 Dec Barcelona 17:00&#10;15 Dec At Sea&#10;16 Dec Palma de Mallorca 08:00 17:00"></textarea>
    <div class="row"><button class="btn primary small" id="vyItRead">Baca jadwal</button><button class="btn ghost small" id="vyItAdd">+ Tambah hari</button></div>
    <div id="vyItRows"></div>
    <div class="row"><button class="btn primary" id="vyItSave">Simpan itinerary</button>${rows.length ? `<button class="btn ghost small" id="vyItClear">Kosongkan</button>` : ""}</div></div>`, esc(k.ship || "Kontrak"));
  const paint = () => {
    const bad = rows.filter(r => !r.port && !r.sea).length;
    sh.querySelector("#vyItRows").innerHTML = rows.length ? `${bad ? `<p class="note" style="color:var(--warn)">${bad} pelabuhan belum dikenali. Ketuk untuk memilih.</p>` : ""}<div class="vy-results" style="max-height:none">${rows.map((r, i) => `<button data-row="${i}"><span style="width:62px;flex:none;color:var(--muted);font-size:13px">${fmtDS(fromKey(r.d))}</span><span>${r.sea ? "🌊 Di laut" : r.port ? `${fl(r.port.cc)} ${esc(r.port.name)}` : `<span style="color:var(--warn)">? ${esc(r.raw || "Pilih pelabuhan")}</span>`}${r.arr || r.dep ? ` <small>· ${esc(r.arr || "")}${r.dep ? `–${esc(r.dep)}` : ""}</small>` : ""}</span></button>`).join("")}</div>` : "";
    sh.querySelectorAll("[data-row]").forEach(b => b.onclick = () => rowSheet(rows[+b.dataset.row], r => { if(r === null) rows.splice(+b.dataset.row, 1); else rows[+b.dataset.row] = r; rows.sort((a,b)=>a.d.localeCompare(b.d)); paint(); }));
  };
  paint();
  sh.querySelector("#vyItRead").onclick = async () => { await loadPorts(); const got = parseItin(sh.querySelector("#vyItT").value, k);
    if(!got.length){ WP.toast("Tidak ada tanggal yang terbaca. Pastikan setiap baris punya tanggal."); return; }
    const days = new Set(got.map(r=>r.d)); rows = [...rows.filter(r=>!days.has(r.d)), ...got].sort((a,b)=>a.d.localeCompare(b.d)); sh.querySelector("#vyItT").value = ""; paint();
    WP.toast(`${got.length} hari terbaca`); };
  sh.querySelector("#vyItAdd").onclick = () => { const lastD = rows.at(-1)?.d; rowSheet({ d: lastD ? dayKey(fromKey(lastD) + DAY) : dayKey(Math.max(Date.now(), fromKey(k.on))), port: null, arr: "", dep: "" }, r => { if(r){ rows = [...rows.filter(x=>x.d !== r.d), r].sort((a,b)=>a.d.localeCompare(b.d)); paint(); } }); };
  sh.querySelector("#vyItClear")?.addEventListener("click", () => { rows = []; paint(); });
  sh.querySelector("#vyItSave").onclick = async () => { k.itin = rows.filter(r => r.port || r.sea); await saveMeta(); WP.closeSheet(); WP.toast(`Itinerary tersimpan: ${k.itin.filter(r=>r.port).length} pelabuhan`); window.WPCrew?.shareItin?.(k); await WP.refresh(true); render(); };
}
function rowSheet(r, done){
  const d = { ...r };
  const sh = WP.sheet("Satu hari", `<div style="display:flex;flex-direction:column;gap:12px">
    <label class="f">Tanggal<input class="inp" type="date" id="vyRd" value="${esc(d.d)}"></label>
    <div class="vy-seg"><button data-kind="port" aria-pressed="${!d.sea}">Di pelabuhan</button><button data-kind="sea" aria-pressed="${!!d.sea}">Di laut</button></div>
    <label class="f" id="vyRpW">Pelabuhan<button class="inp" id="vyRp" style="text-align:left">${d.port ? `${fl(d.port.cc)} ${esc(d.port.name)}` : esc(d.raw ? `? ${d.raw}` : "Pilih pelabuhan…")}</button></label>
    <div class="row" id="vyRtW" style="flex-wrap:nowrap"><label class="f" style="flex:1">Tiba<input class="inp" type="time" id="vyRa" value="${esc(d.arr || "")}"></label><label class="f" style="flex:1">Berangkat<input class="inp" type="time" id="vyRe" value="${esc(d.dep || "")}"></label></div>
    <div class="row"><button class="btn primary" id="vyRs">Simpan</button><button class="btn danger small" id="vyRx">Hapus hari ini</button></div></div>`);
  const kind = () => { sh.querySelector("#vyRpW").hidden = !!d.sea; sh.querySelector("#vyRtW").hidden = !!d.sea; sh.querySelectorAll("[data-kind]").forEach(x=>x.setAttribute("aria-pressed", (x.dataset.kind === "sea") === !!d.sea)); };
  kind();
  sh.querySelectorAll("[data-kind]").forEach(b => b.onclick = () => { d.sea = b.dataset.kind === "sea"; kind(); });
  sh.querySelector("#vyRp").onclick = () => pickPlace(p => { d.port = { k: p.k, name: p.name, cc: p.cc, lat: p.lat, lon: p.lon, kind: "port" }; sh.querySelector("#vyRp").innerHTML = `${fl(p.cc)} ${esc(p.name)}`; }, null, d.raw ? `Tertulis: "${d.raw}"` : "");
  sh.querySelector("#vyRs").onclick = () => { d.d = sh.querySelector("#vyRd").value || d.d; d.arr = sh.querySelector("#vyRa").value; d.dep = sh.querySelector("#vyRe").value; if(d.sea){ d.port = null; } else if(!d.port){ WP.toast("Pilih pelabuhannya dulu"); return; } WP.closeSheet(); done(d); };
  sh.querySelector("#vyRx").onclick = () => { WP.closeSheet(); done(null); };
}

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
#voyageView .vy-aboard{background:var(--ink);color:var(--bg);border-color:var(--ink)}
#voyageView .vy-aboard .note{color:inherit;opacity:.72}
#voyageView .vy-aboard .btn{background:color-mix(in srgb, var(--bg) 16%, transparent);color:var(--bg)}
#voyageView .vy-aboard .btn.primary{background:var(--bg);color:var(--ink)}
#voyageView .vy-empty{color:var(--muted);text-align:center;padding:22px 12px;line-height:1.5}
.vy-switch{appearance:none;-webkit-appearance:none;width:46px;height:28px;border-radius:999px;background:var(--line);position:relative;flex:none;cursor:pointer;transition:background .2s;border:0;margin:0}
.vy-switch::after{content:"";position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.25);transition:transform .2s}
.vy-switch:checked{background:var(--ink)}
.vy-switch:checked::after{transform:translateX(18px)}
.vy-seg{display:flex;gap:6px}
.vy-it{display:flex;flex-direction:column;gap:12px}
.vy-it-sum{display:flex;gap:16px;font-size:14px;color:var(--muted)}
.vy-it-sum b{font-family:var(--f-display);font-weight:400;font-size:22px;color:var(--ink);margin-right:4px}
.vy-it-t{border:1px solid var(--line);border-radius:12px;overflow:hidden;background:var(--surface)}
.vy-it-h,.vy-it-r{display:grid;grid-template-columns:54px 1fr auto;gap:10px;align-items:center;padding:10px 12px}
.vy-it-h{background:var(--chip);font-size:12px;letter-spacing:.04em;text-transform:uppercase;color:var(--muted);position:sticky;top:0}
.vy-it-h span:last-child,.vy-it-r .t{text-align:right}
.vy-it-m{padding:8px 12px 4px;font-size:12px;color:var(--muted);letter-spacing:.04em;text-transform:uppercase;border-top:1px solid var(--line)}
.vy-it-r{border-top:1px solid var(--line)}
.vy-it-r .d{display:flex;flex-direction:column;align-items:center;font-size:12px;color:var(--muted);line-height:1.1}
.vy-it-r .d b{font-family:var(--f-display);font-weight:400;font-size:24px;color:var(--ink)}
.vy-it-r .p{min-width:0;display:flex;flex-direction:column;gap:2px}
.vy-it-r .p b{font-weight:600;font-size:15px}
.vy-it-r .p b.sea{font-weight:400;color:var(--muted)}
.vy-it-r .p small{font-size:13px;color:var(--muted)}
.vy-it-r .t{font-size:13px;font-variant-numeric:tabular-nums;color:var(--ink);white-space:nowrap;line-height:1.35}
.vy-it-r.past{opacity:.45}
.vy-it-r.now{background:color-mix(in srgb, var(--accent) 12%, transparent);box-shadow:inset 3px 0 0 var(--accent)}
.vy-it-r .tag{color:var(--accent)!important;font-weight:600}
#voyageView .vy-next{display:flex;flex-direction:column;gap:0;border-top:1px solid var(--line);padding-top:8px}
#voyageView .vy-nx{display:flex;gap:10px;align-items:baseline;padding:6px 0;border-bottom:1px solid var(--line);font-size:15px}
#voyageView .vy-nx .d{width:56px;flex:none;color:var(--muted);font-size:13px;font-variant-numeric:tabular-nums}
#voyageView .vy-nx .grow{flex:1;min-width:0}
.vy-seg button{flex:1;border:1px solid var(--line);background:var(--surface);border-radius:10px;padding:10px 8px;font-size:14px;color:var(--ink)}
.vy-seg button[aria-pressed="true"]{background:var(--ink);color:var(--bg);border-color:var(--ink)}
.vy-results{display:flex;flex-direction:column;max-height:46vh;overflow:auto;border-top:1px solid var(--line)}
.vy-results button{display:flex;gap:10px;align-items:center;text-align:left;padding:11px 2px;border:0;border-bottom:1px solid var(--line);background:none;font:inherit;color:inherit}
.vy-results small{color:var(--muted)}
`;
document.head.appendChild(css);

const ICON_PIN = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg>`;
const ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3v13M8 7h8"/><circle cx="12" cy="4.5" r="1.5"/><path d="M4 13c0 4 3.6 7 8 7s8-3 8-7M4 13l-1.5 2M4 13l2 1.4M20 13l1.5 2M20 13l-2 1.4"/></svg>`;
const nav = $("nav.tabs"), main = $("main");
const tab = document.createElement("button"); tab.setAttribute("role", "tab"); tab.dataset.tab = "voyage"; tab.setAttribute("aria-selected", "false");
const paintTab = () => { tab.innerHTML = V.ship ? ICON + "Pelayaran" : ICON_PIN + "Singgah"; const b = $("#tlBack"); if(b) b.textContent = `‹ ${V.ship ? "Pelayaran" : "Singgah"}`; };
paintTab();
const afterMap = nav.querySelector('[data-tab="trips"]'); afterMap ? nav.insertBefore(tab, afterMap) : nav.appendChild(tab);
const view = document.createElement("section"); view.className = "view pad"; view.id = "voyageView"; view.setAttribute("role", "tabpanel"); view.hidden = true;
main.insertBefore(view, $("#fab") || null);
// Timeline lives inside Singgah: its own tab button is hidden, and it opens from here
const MERGE_TIMELINE = true;
const tlBtn = () => nav.querySelector('[data-tab="timeline"]');
if(MERGE_TIMELINE){ document.body.classList.add("wp-merged"); const st = document.createElement("style"); st.textContent = `body.wp-merged nav.tabs [data-tab="timeline"]{display:none}`; document.head.appendChild(st); }
nav.addEventListener("click", e => { const b = e.target.closest("button[data-tab]"); if(!b) return; const on = b.dataset.tab === "voyage";
  setTimeout(() => { view.hidden = !on; document.body.classList.toggle("vy-on", on);
    if(on){ nav.querySelectorAll("button[data-tab]").forEach(x=>x.setAttribute("aria-selected", x === b)); render(); }
    if(MERGE_TIMELINE && b.dataset.tab === "timeline") tab.setAttribute("aria-selected", "true"); }); });
const openTimeline = () => { const b = tlBtn(); if(b){ b.click(); window.scrollTo(0, 0); } };
const openVoyage = () => tab.click();
async function setItin(k, rows){ k.itin = rows; await saveMeta(); await WP.refresh(true); render(); }
window.WPVoyage = { open: openVoyage, render, get V(){ return V; }, autoDetect, contract, setItin, searchPorts: async q => { await loadPorts(); return searchPorts(q); } };

let tick = null;
function render(){
  if(view.hidden) return;
  const cur = current(), k = contract(), n = numbers(), ship = V.ship;
  const now = Date.now();
  const kName = ship ? "Kontrak" : "Perjalanan";
  let kHtml = "";
  if(k){ const on = fromKey(k.on), off = k.off ? fromKey(k.off) : null; const day = Math.floor((fromKey(dayKey(now)) - on)/DAY) + 1;
    const title = esc(k.ship || (ship ? "Kontrak sekarang" : "Perjalanan sekarang"));
    if(now < on) kHtml = `<div class="vy-k"><h3>${title}</h3><span class="note">${ship ? "naik" : "berangkat"} ${fmtD(on)}</span></div><p>${Math.ceil((on-now)/DAY)} hari lagi ${ship ? "naik kapal" : "berangkat"}.</p>`;
    else if(off && now > off + DAY) kHtml = `<div class="vy-k"><h3>${title}</h3><span class="note">selesai</span></div><p>${fmtD(on)} sampai ${fmtD(off)} · ${Math.round((off-on)/DAY)+1} hari.</p>`;
    else { const total = off ? Math.round((off - on)/DAY) + 1 : null; const left = off ? Math.max(0, Math.round((off - fromKey(dayKey(now)))/DAY)) : null;
      kHtml = `<div class="vy-k"><div><h3>${title}</h3><span class="note">Hari ke-${day}${total ? ` dari ${total}` : ""}</span></div>${left != null ? `<div style="text-align:right"><div class="big">${left}</div><span class="note">hari lagi pulang</span></div>` : ""}</div>
        ${total ? `<div class="meter"><i style="width:${Math.min(100, day/total*100)}%"></i></div><p class="note">${ship ? "Naik" : "Berangkat"} ${fmtD(on)} · pulang ${fmtD(off)}</p>` : `<p class="note">${ship ? "Naik" : "Berangkat"} ${fmtD(on)}. Tambahkan tanggal pulang untuk hitung mundur.</p>`}`; }
  }
  const ab = ship && V.aboard && V.aboard.t > now - 30*60000 ? V.aboard : null;
  const months = new Map(); for(const c of n.calls.slice().reverse()){ const d = new Date(c.arr); const key = `${MONTHS_L[d.getMonth()]} ${d.getFullYear()}`; if(!months.has(key)) months.set(key, []); months.get(key).push(c); }
  const anyCalls = allCalls().length;
  const nums = ship
    ? [[n.ports,"Pelabuhan"],[n.countries,"Negara"], n.seaDays != null ? [n.seaDays,"Hari di laut"] : [n.portDays,"Hari sandar"], [n.nm.toLocaleString("id"),"Mil laut"]]
    : [[n.ports,"Tempat"],[n.countries,"Negara"],[n.portDays,"Hari"],[n.km.toLocaleString("id"),"Km"]];
  view.innerHTML = `<h1 class="vt">${ship ? "Pelayaran" : "Singgah"}</h1><p class="sub">${ship ? "Untuk crew kapal pesiar: pelabuhan, hari di laut, kontrak, dan jam kembali ke kapal. Jalan tanpa internet." : "Check-in di setiap tempat yang Boss singgahi. Satu ketuk, tanpa mengetik."}</p>
   <div class="vy-clock"><span><b id="vyHere">${hm(now)}</b>di sini</span>${homeIsHere() ? "" : `<span><b id="vyHome">${timeIn(V.home)}</b>${esc(tzLabel(V.home))}${dayDiffLabel(V.home)}</span>`}</div>
   ${ab ? `<div class="panel vy-aboard"><div class="vy-k"><div><h3>Kembali ke kapal</h3><span class="note">${esc(ab.port || "")}</span></div><div style="text-align:right"><div class="big" id="vyAbT">${hm(ab.t)}</div><span class="note" id="vyAbLeft"></span></div></div>
       <div class="row"><button class="btn primary small" id="vyAbCal">Pasang alarm di Kalender</button><button class="btn small" id="vyAbOff">Sudah di kapal</button></div></div>` : ""}
   <div class="panel vy-now">${cur ? `<span class="note">${ship && cur.port.kind !== "city" ? "Sekarang sandar di" : "Sekarang di"}</span><h2>${fl(cur.port.cc)} ${esc(cur.port.name)}</h2><div class="tm">${esc(WP.cname(cur.port.cc))} · sejak ${fmtDS(cur.arr)}, ${hm(cur.arr)}</div>
       ${ship ? `<div class="vy-seg" role="group" aria-label="Turun ke darat?"><button data-ash="1" aria-pressed="${cur.ashore === true}">Turun ke darat</button><button data-ash="0" aria-pressed="${cur.ashore === false}">Hanya di kapal</button></div>` : ""}
       <div class="row"><button class="btn primary small" id="vyDep">${ship ? "Kapal berangkat" : "Pergi dari sini"}</button>${ship && !ab ? `<button class="btn ghost small" id="vyAb">Atur jam kembali ke kapal</button>` : ""}<button class="btn ghost small" id="vyHere2">Check-in tempat lain</button></div>`
     : `<button class="btn primary vy-big" id="vyHere1">${ship ? "Sandar di pelabuhan" : "Check-in di sini"}</button><button class="btn ghost small" id="vyPick">${ship ? "Pilih pelabuhan dari daftar" : "Cari nama tempat"}</button>
       <p class="note" id="vyMsg">${ship ? `Satu ketuk saat kapal sandar. Waypoint memakai GPS dan daftar ${PORTS.list ? PORTS.list.length.toLocaleString("id") : "12.000"} pelabuhan yang tersimpan di HP, jadi tidak perlu internet.` : "Waypoint membaca lokasi lewat GPS dan mencatat kota serta negaranya. Tanpa internet pun negara tetap tercatat, nama kotanya menyusul."}</p>`}</div>
   ${k ? `<div class="panel">${kHtml}
       ${ship ? (() => { const up = upcoming(k); const nP = (k.itin || []).filter(s=>s.port).length;
         return nP ? `<div class="vy-next"><span class="note">Berikutnya</span>${up.length ? up.map(s=>`<div class="vy-nx"><span class="d">${fmtDS(fromKey(s.d))}</span><span class="grow">${s.port ? `${fl(s.port.cc)} ${esc(s.port.name)}` : "Di laut"}</span>${s.arr || s.dep ? `<span class="note">${esc(s.arr || "")}${s.dep ? `–${esc(s.dep)}` : ""}</span>` : ""}</div>`).join("") : `<p class="note">Itinerary sudah selesai.</p>`}</div>` : `<p class="note">Isi itinerary kapal, dan pelabuhan akan tercatat sendiri sesuai jadwal.</p>`; })() : ""}
       <div class="row"><button class="btn ghost small" id="vyK">Ubah ${kName.toLowerCase()}</button>${ship ? `<button class="btn ${(k.itin||[]).length ? "ghost" : "primary"} small" id="vyIt">${(k.itin||[]).length ? "Itinerary" : "Isi itinerary kapal"}</button>` : ""}</div></div>`
       : `<div class="panel"><h3>${kName}</h3><p>${ship ? "Isi tanggal naik kapal dan selesai kontrak. Waypoint menghitung hari di laut, hari di pelabuhan, dan sisa hari sampai pulang." : "Isi tanggal berangkat dan pulang. Waypoint menghitung sisa hari, dan angka di bawah hanya untuk perjalanan ini."}</p><div class="row"><button class="btn primary small" id="vyK">Atur ${kName.toLowerCase()}</button></div></div>`}
   ${ship ? `<div id="vyCrew"></div>` : ""}
   <div class="panel">${k ? `<div class="vy-seg" role="group" aria-label="Rentang"><button data-scope="contract" aria-pressed="${V.scope==="contract"}">${ship ? "Kontrak ini" : "Perjalanan ini"}</button><button data-scope="all" aria-pressed="${V.scope!=="contract"}">Semua</button></div>` : ""}
     <div class="vy-nums">${nums.map(([v,l])=>`<div><b>${v}</b><span>${l}</span></div>`).join("")}</div>
     <p class="note">${ship && n.seaDays != null ? `${n.portDays} hari di pelabuhan. ` : ""}${ship && n.ashore ? `Turun ke darat di ${n.ashore} pelabuhan. ` : ""}Jarak dihitung garis lurus antar tempat, jadi jarak sebenarnya sedikit lebih jauh.</p></div>
   ${months.size ? [...months.entries()].map(([m, cs]) => `<div class="vy-month">${m}</div><div class="vy-list">${cs.map(c => { const dur = (c.dep || now) - c.arr;
       return `<button class="vy-call" data-call="${c.id}"><span class="fl">${fl(c.port.cc)}</span><span class="grow"><b>${esc(c.port.name)}</b><small>${esc(WP.cname(c.port.cc))} · ${fmtDS(c.arr)}${c.dep && dayKey(c.dep) !== dayKey(c.arr) ? `–${fmtDS(c.dep)}` : ""}${c.dep ? ` · ${fmtDur(dur)}` : " · sekarang"}</small></span>
         ${ship && c.ashore === true ? `<span class="vy-tag on">Darat</span>` : ship && c.ashore === false ? `<span class="vy-tag">Kapal</span>` : ""}${c.src === "auto" ? `<span class="vy-tag">Otomatis</span>` : c.virtual ? `<span class="vy-tag">Jadwal</span>` : ""}</button>`; }).join("")}</div>`).join("")
     : `<div class="vy-empty">${anyCalls ? `Belum ada check-in di ${ship ? "kontrak" : "perjalanan"} ini.` : (ship ? `Belum ada pelabuhan.<br>Ketuk <b>Sandar di pelabuhan</b> saat kapal sandar berikutnya.` : `Belum ada check-in.<br>Ketuk <b>Check-in di sini</b> di tempat berikutnya.`)}</div>`}
   <div class="row" style="margin:14px 0"><button class="btn ghost small" id="vyAdd">+ Tambah tempat yang sudah lewat</button></div>
   <div class="panel"><h3>Rekam lokasi otomatis</h3><p>Timeline merekam lokasi dan kota selama aplikasi terbuka, tanpa perlu check-in.${ship ? " Pelabuhan yang disinggahi selama kontrak masuk ke sini otomatis." : ""}</p>
     <div class="row"><button class="btn ghost small" id="vyTL">Buka Timeline${window.WPTimeline?.rec ? " · sedang merekam" : ""}</button></div></div>
   <details class="panel fold"><summary><h3>Pengaturan</h3><span class="note">${ship ? "Mode crew · " : ""}Jam rumah ${esc(tzLabel(V.home))}</span></summary>
     <label class="f">Jam rumah<select class="inp" id="vyHomeTz">${tzOptions()}</select></label>
     <label class="row" style="justify-content:space-between;font-size:14px;flex-wrap:nowrap"><span><b style="color:var(--ink)">Mode crew kapal pesiar</b><br><span class="note">Pelabuhan, turun ke darat, hari di laut, mil laut, kontrak, dan jam kembali ke kapal. Matikan untuk check-in kota biasa saat liburan.</span></span><input type="checkbox" class="vy-switch" id="vyShip" ${ship?"checked":""}></label>
     ${ship ? `<label class="row" style="justify-content:space-between;font-size:14px;flex-wrap:nowrap"><span>Hitung negara walau tidak turun ke darat</span><input type="checkbox" class="vy-switch" id="vyCount" ${V.countDocked?"checked":""}></label>` : ""}<div data-prefs></div></details>`;
  bind(cur, ab);
  const crewEl = $("#vyCrew", view); if(crewEl) window.WPCrew?.mount?.(crewEl);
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
function bind(cur0, ab){ let cur = cur0;
  $("#vyHere1", view)?.addEventListener("click", hereNow);
  $("#vyHere2", view)?.addEventListener("click", hereNow);
  $("#vyPick", view)?.addEventListener("click", () => pickPlace(p => logCall(p, Date.now())));
  $("#vyAdd", view).onclick = () => editCall(null);
  $("#vyK", view).onclick = editContract;
  $("#vyIt", view)?.addEventListener("click", () => { const k = contract(); (k?.itin || []).length ? itinView(k) : itinSheet(k); });
  $("#vyTL", view).onclick = openTimeline;
  $("#vyDep", view)?.addEventListener("click", async () => { cur = await materialize(cur); cur.dep = Date.now(); await saveCall(cur); V.aboard = null; await saveMeta(); WP.toast(V.ship ? `Berangkat dari ${cur.port.name}` : `Selesai di ${cur.port.name}`); WP.refresh(true); render(); });
  view.querySelectorAll("[data-ash]").forEach(b => b.onclick = async () => { cur = await materialize(cur); const v = b.dataset.ash === "1"; cur.ashore = cur.ashore === v ? null : v; await saveCall(cur); if(!V.countDocked) WP.refresh(true); render(); });
  $("#vyAb", view)?.addEventListener("click", () => aboardSheet(cur));
  $("#vyAbOff", view)?.addEventListener("click", async () => { V.aboard = null; await saveMeta(); render(); });
  $("#vyAbCal", view)?.addEventListener("click", () => calendarAlarm(V.aboard));
  view.querySelectorAll("[data-scope]").forEach(b => b.onclick = () => { V.scope = b.dataset.scope; render(); });
  view.querySelectorAll("[data-call]").forEach(b => b.onclick = () => editCall(allCalls().find(c=>c.id===b.dataset.call)));
  $("#vyHomeTz", view).onchange = async e => { V.home = e.target.value; await saveMeta(); render(); };
  $("#vyShip", view).onchange = async e => { V.ship = e.target.checked; await saveMeta(); paintTab(); tab.setAttribute("aria-selected", "true"); WP.refresh(true); if(V.ship) autoDetect(); render(); $("#voyageView details.fold")?.setAttribute("open", ""); };
  $("#vyCount", view)?.addEventListener("change", async e => { V.countDocked = e.target.checked; await saveMeta(); WP.refresh(true); });
}

/* ---------- actions ---------- */
function getFix(){ return new Promise((res, rej) => {
  if(!("geolocation" in navigator)) return rej({ code: 0 });
  navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, maximumAge: 15000, timeout: 30000 }); }); }
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(0), ms))]);
// city name for a check-in: online services first, then the offline port list, then just the country
async function cityAt(lat, lon){
  if(navigator.onLine){
    try{ const j = await withTimeout(fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=id`).then(r=>r.ok ? r.json() : Promise.reject(0)), 6000);
      const city = j.city || j.locality || j.principalSubdivision; const cc = (j.countryCode || "").toUpperCase();
      if(city && cc) return { k: `${cc}:${city}`, name: city, cc, lat, lon, kind: "city" }; }catch(e){}
    try{ const j = await withTimeout(fetch(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}&limit=1&lang=default`).then(r=>r.ok ? r.json() : Promise.reject(0)), 6000);
      const pr = j.features?.[0]?.properties || {}; const city = pr.city || pr.town || pr.village || pr.county || pr.state; const cc = (pr.countrycode || "").toUpperCase();
      if(city && cc) return { k: `${cc}:${city}`, name: city, cc, lat, lon, kind: "city" }; }catch(e){}
  }
  const p = nearest(lat, lon, 15); if(p) return { ...p, kind: "port" };
  const cc = WP.countryAt(lon, lat); if(cc) return { k: `${cc}:?`, name: WP.cname(cc), cc, lat, lon, kind: "country" };
  return null;
}
async function hereNow(){
  const msg = $("#vyMsg", view); const btn = $("#vyHere1", view) || $("#vyHere2", view); const label = btn?.textContent;
  if(btn){ btn.disabled = true; btn.textContent = "Mencari lokasi…"; }
  await loadPorts();
  let pos; try{ pos = await getFix(); }
  catch(e){ if(btn){ btn.disabled = false; btn.textContent = label; }
    const t = e.code === 1 ? "Izin lokasi ditolak. Buka Setelan iPhone › Privasi › Layanan Lokasi › Safari, pilih Saat Digunakan. Atau cari nama tempatnya." : "Lokasi belum didapat. Coba di tempat terbuka, atau cari nama tempatnya.";
    if(msg) msg.textContent = t; else WP.toast(t); return; }
  const { latitude: lat, longitude: lon } = pos.coords;
  window.WPTimeline?.addPoint?.(pos); // the Timeline remembers this spot too
  if(V.ship){
    const p = nearest(lat, lon, 15);
    if(btn){ btn.disabled = false; btn.textContent = label; }
    if(p){ confirmPlace({ ...p, kind: "port" }, lat, lon); return; }
    const around = PORTS.list.map(x=>[x, km({lat, lon}, x)]).sort((a,b)=>a[1]-b[1]).slice(0, 8).map(x=>({ ...x[0], km: x[1], kind: "port" }));
    pickPlace(q => logCall(q, Date.now()), around, "Tidak ada pelabuhan dalam 15 km. Pilih yang benar, atau cari nama kota:"); return;
  }
  if(btn) btn.textContent = "Mencari nama kota…";
  const p = await cityAt(lat, lon);
  if(btn){ btn.disabled = false; btn.textContent = label; }
  if(!p){ pickPlace(q => logCall(q, Date.now()), null, "Lokasi ini tidak dikenali. Cari nama tempatnya:"); return; }
  confirmPlace({ ...p, km: km({lat, lon}, p) }, lat, lon);
}
function confirmPlace(p, lat, lon){
  const others = V.ship ? PORTS.list.map(x=>[x, km({lat, lon}, x)]).filter(x=>x[1] < 30 && x[0].k !== p.k).sort((a,b)=>a[1]-b[1]).slice(0, 5) : [];
  const where = p.kind === "city" ? WP.cname(p.cc) : p.kind === "port" ? `${WP.cname(p.cc)} · ${p.km < 1 ? "kurang dari 1" : p.km.toFixed(0)} km dari posisi Boss` : "Nama kota menyusul saat ada internet";
  const sh = WP.sheet("Check-in di sini?", `<div class="vy-now"><h2 style="font-family:var(--f-display);font-weight:400;font-size:30px;margin:0">${fl(p.cc)} ${esc(p.name)}</h2><p class="note" style="margin:0">${esc(where)}</p>
     <button class="btn primary vy-big" data-ok>Ya, check-in ${hm(Date.now())}</button>
     ${others.length ? `<p class="note" style="margin:6px 0 0">Bukan ini? Pelabuhan lain di dekat sini:</p><div class="vy-results">${others.map(([x, d])=>`<button data-k="${esc(x.k)}"><span>${fl(x.cc)}</span><span>${esc(x.name)} <small>· ${d.toFixed(0)} km</small></span></button>`).join("")}</div>` : ""}
     <button class="btn ghost small" data-search>Bukan ini? Cari nama tempat</button></div>`);
  sh.querySelector("[data-ok]").onclick = () => { WP.closeSheet(); logCall(p, Date.now()); };
  sh.querySelectorAll("[data-k]").forEach(b => b.onclick = () => { WP.closeSheet(); logCall({ ...PORTS.list.find(x=>x.k===b.dataset.k), kind: "port" }, Date.now()); });
  sh.querySelector("[data-search]").onclick = () => { WP.closeSheet(); pickPlace(q => logCall(q, Date.now())); };
}
async function logCall(p, t){
  const prev = V.calls.at(-1); if(prev && !prev.dep){ prev.dep = Math.max(prev.arr, t - 60000); await saveCall(prev); }
  const c = { id: uid(), port: { k: p.k, name: p.name, cc: p.cc, lat: p.lat, lon: p.lon, kind: p.kind || "port" }, arr: t, dep: null, ashore: null, note: "", src: "tap" };
  await saveCall(c); WP.toast(`Check-in di ${p.name} tercatat`); await WP.refresh(true); render(); return c;
}
// search: cities and places online (Photon), ports offline; ports first in ship mode
async function searchOnline(q){
  if(!navigator.onLine) return [];
  try{ const j = await withTimeout(fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=8`).then(r=>r.ok ? r.json() : Promise.reject(0)), 6000);
    return (j.features || []).map(f => { const pr = f.properties || {}; const [lon, lat] = f.geometry?.coordinates || []; const cc = (pr.countrycode || "").toUpperCase(); const name = pr.name || pr.city;
      return name && cc && isFinite(lat) ? { k: `${cc}:${name}`, name, cc, lat, lon, kind: "city", sub: [pr.city !== name ? pr.city : "", pr.state].filter(Boolean).join(", ") } : null; }).filter(Boolean);
  }catch(e){ return []; }
}
async function pickPlace(cb, preset=null, hint=""){
  await loadPorts();
  const sh = WP.sheet(V.ship ? "Pilih pelabuhan atau kota" : "Cari tempat", `<div style="display:flex;flex-direction:column;gap:10px">${hint ? `<p class="note" style="margin:0">${esc(hint)}</p>` : ""}<input class="inp" id="vyQ" placeholder="${V.ship ? "Nama pelabuhan, kota, atau negara" : "Nama kota atau tempat"}" autocomplete="off" enterkeyhint="search"><div class="vy-results" id="vyR"></div></div>`);
  const q = sh.querySelector("#vyQ"), r = sh.querySelector("#vyR"); let shown = [];
  const paint = (list, loading=false) => { shown = list;
    r.innerHTML = list.length ? list.map((x, i)=>`<button data-i="${i}"><span>${fl(x.cc)}</span><span>${esc(x.name)} <small>· ${x.kind === "port" ? "pelabuhan · " : ""}${esc(x.sub || WP.cname(x.cc))}${x.km != null ? ` · ${x.km.toFixed(0)} km` : ""}</small></span></button>`).join("") + (loading ? `<p class="note">Mencari…</p>` : "")
      : `<p class="note">${loading ? "Mencari…" : q.value.trim().length < 2 ? "Ketik minimal 2 huruf." : navigator.onLine ? "Tidak ditemukan." : "Tidak ditemukan. Tanpa internet, hanya nama pelabuhan yang bisa dicari."}</p>`;
    r.querySelectorAll("[data-i]").forEach(b => b.onclick = () => { const p = shown[+b.dataset.i]; WP.closeSheet(); cb(p); }); };
  paint(preset || []);
  let t, seq = 0;
  q.addEventListener("input", () => { clearTimeout(t); const my = ++seq; const v = q.value;
    t = setTimeout(async () => {
      const ports = searchPorts(v).slice(0, V.ship ? 20 : 6).map(p=>({ ...p, kind: "port" }));
      if(v.trim().length < 2){ paint([]); return; }
      paint(V.ship ? ports : [], true);
      const online = await searchOnline(v); if(my !== seq) return;
      paint(V.ship ? [...ports, ...online] : [...online, ...ports]);
    }, 300); });
  if(!preset) setTimeout(() => q.focus(), 250);
}
function editCall(c){
  const isNew = !c; const now = Date.now();
  const d = c ? { ...c, port: { ...c.port } } : { id: uid(), port: null, arr: now - DAY, dep: now - DAY + 8*3600000, ashore: null, note: "", src: "manual" };
  const sh = WP.sheet(isNew ? "Tambah tempat" : "Ubah check-in", `<div style="display:flex;flex-direction:column;gap:12px">
    <label class="f">Tempat<button class="inp" id="vyP" style="text-align:left">${d.port ? `${fl(d.port.cc)} ${esc(d.port.name)}` : "Pilih tempat…"}</button></label>
    <label class="f">Tiba<input class="inp" type="datetime-local" id="vyA" value="${localInput(d.arr)}"></label>
    <label class="f">Pergi<input class="inp" type="datetime-local" id="vyD" value="${d.dep ? localInput(d.dep) : ""}"></label>
    ${V.ship ? `<div class="vy-seg"><button data-ash="1" aria-pressed="${d.ashore === true}">Turun ke darat</button><button data-ash="0" aria-pressed="${d.ashore === false}">Hanya di kapal</button></div>` : ""}
    <label class="f">Catatan<input class="inp" id="vyN" value="${esc(d.note || "")}" placeholder="Misalnya: makan di pasar ikan"></label>
    <div class="row"><button class="btn primary" id="vyS">Simpan</button>${isNew ? "" : `<span id="vyDelW"><button class="btn danger small" id="vyX">Hapus</button></span>`}</div></div>`);
  sh.querySelector("#vyP").onclick = () => pickPlace(p => { d.port = { k: p.k, name: p.name, cc: p.cc, lat: p.lat, lon: p.lon, kind: p.kind || "port" }; sh.querySelector("#vyP").innerHTML = `${fl(p.cc)} ${esc(p.name)}`; });
  sh.querySelectorAll("[data-ash]").forEach(b => b.onclick = () => { const v = b.dataset.ash === "1"; d.ashore = d.ashore === v ? null : v; sh.querySelectorAll("[data-ash]").forEach(x=>x.setAttribute("aria-pressed", d.ashore === (x.dataset.ash === "1"))); });
  sh.querySelector("#vyS").onclick = async () => {
    if(!d.port){ WP.toast("Pilih tempatnya dulu"); return; }
    const a = Date.parse(sh.querySelector("#vyA").value), b = sh.querySelector("#vyD").value ? Date.parse(sh.querySelector("#vyD").value) : null;
    if(isNaN(a)){ WP.toast("Isi waktu tiba"); return; }
    d.arr = a; d.dep = b && b > a ? b : null; d.note = sh.querySelector("#vyN").value.trim(); if(d.src === "auto") d.src = "auto-ok";
    if(d.virtual){ V.dismissed.add(d.id); await saveMeta(); d.id = uid(); d.src = "itin-ok"; delete d.virtual; }
    await saveCall(d); WP.closeSheet(); WP.toast("Tersimpan"); await WP.refresh(true); render(); };
  sh.querySelector("#vyX")?.addEventListener("click", () => { sh.querySelector("#vyDelW").innerHTML = `<span class="confirm">Hapus check-in ini?<button class="btn danger small" id="vyXY">Ya, hapus</button></span>`;
    sh.querySelector("#vyXY").onclick = async () => { await removeCall(c); WP.closeSheet(); WP.toast("Dihapus"); await WP.refresh(true); render(); }; });
}
function editContract(){
  const ship = V.ship; const k = contract(); const d = k ? { ...k } : { id: uid(), ship: "", on: dayKey(Date.now()), off: "" };
  const quick = ship ? [["6 bulan","m6"],["8 bulan","m8"],["9 bulan","m9"],["10 bulan","m10"]] : [["1 minggu","d6"],["2 minggu","d13"],["1 bulan","m1"],["3 bulan","m3"]];
  const sh = WP.sheet(`${k ? "Ubah" : "Atur"} ${ship ? "kontrak" : "perjalanan"}`, `<div style="display:flex;flex-direction:column;gap:12px">
    <label class="f">${ship ? "Kapal" : "Nama perjalanan"}<input class="inp" id="vyKs" value="${esc(d.ship)}" placeholder="${ship ? "Ketik nama kapal, misalnya Wonder" : "Misalnya: Eropa bareng keluarga"}" autocomplete="off"></label>
    ${ship ? `<div class="vy-results" id="vyKsL" style="max-height:30vh"></div>` : ""}
    <label class="f">${ship ? "Naik kapal (sign on)" : "Berangkat"}<input class="inp" type="date" id="vyKon" value="${esc(d.on)}"></label>
    <label class="f">${ship ? "Selesai kontrak (sign off)" : "Pulang"}<input class="inp" type="date" id="vyKoff" value="${esc(d.off || "")}"></label>
    <div class="row" id="vyKq"><span class="note">Cepat:</span>${quick.map(([l,v])=>`<button class="chip" data-q="${v}">${l}</button>`).join("")}</div>
    <div class="row"><button class="btn primary" id="vyKsave">Simpan</button>${k ? `<button class="btn ghost small" id="vyKnew">${ship ? "Kontrak baru" : "Perjalanan baru"}</button>` : ""}</div>
    ${V.contracts.length > 1 ? `<p class="note">Sebelumnya: ${V.contracts.slice(0,-1).reverse().map(x=>`${esc(x.ship || (ship ? "Kapal" : "Perjalanan"))} (${fmtDS(fromKey(x.on))}${x.off ? `–${fmtD(fromKey(x.off))}` : ""})`).join(", ")}</p>` : ""}</div>`);
  if(ship){ const inp = sh.querySelector("#vyKs"), list = sh.querySelector("#vyKsL");
    const all = Object.entries(window.WP_SHIPS || {}).flatMap(([line, ss]) => ss.map(n => ({ n, line })));
    const paintS = () => { const q = norm(inp.value.trim()); const hit = q.length < 2 ? [] : all.filter(x => norm(x.n).includes(q) || norm(x.line).includes(q)).slice(0, 30);
      list.innerHTML = hit.filter(x => x.n !== inp.value).map(x => `<button data-ship="${esc(x.n)}" data-line="${esc(x.line)}"><span>🚢</span><span>${esc(x.n)} <small>· ${esc(x.line)}</small></span></button>`).join("");
      list.querySelectorAll("[data-ship]").forEach(b => b.onclick = () => { inp.value = b.dataset.ship; d.line = b.dataset.line; list.innerHTML = ""; }); };
    inp.addEventListener("input", () => { d.line = all.find(x => x.n === inp.value)?.line || ""; paintS(); }); }
  sh.querySelectorAll("[data-q]").forEach(b => b.onclick = () => { const on = sh.querySelector("#vyKon").value || dayKey(Date.now()); const [y,m,dd] = on.split("-").map(Number); const v = b.dataset.q, n = +v.slice(1);
    sh.querySelector("#vyKoff").value = dayKey(v[0] === "m" ? new Date(y, m-1+n, dd).getTime() : new Date(y, m-1, dd+n).getTime()); });
  sh.querySelector("#vyKsave").onclick = async () => {
    d.ship = sh.querySelector("#vyKs").value.trim(); d.on = sh.querySelector("#vyKon").value; d.off = sh.querySelector("#vyKoff").value || "";
    if(!d.on){ WP.toast("Isi tanggal berangkat"); return; }
    if(d.off && d.off < d.on){ WP.toast("Tanggal pulang harus setelah tanggal berangkat"); return; }
    const i = V.contracts.findIndex(x=>x.id===d.id); if(i < 0) V.contracts.push(d); else V.contracts[i] = d;
    V.contracts.sort((a,b)=>a.on.localeCompare(b.on)); await saveMeta(); WP.closeSheet(); window.WPCrew?.syncProfile?.();
    if(ship && d.ship){ const got = await window.WPCrew?.autoItin?.(d); if(got){ WP.toast(`Itinerary ${d.ship} diisi otomatis dari crew lain: ${got} pelabuhan`); await WP.refresh(true); } } V.scope = "contract"; const n = await autoDetect(); if(n) WP.toast(`${n} pelabuhan ditemukan dari Timeline`); render(); };
  sh.querySelector("#vyKnew")?.addEventListener("click", () => { WP.closeSheet(); const prev = contract(); if(prev && !prev.off){ prev.off = dayKey(Date.now() - DAY); } V.contracts.push({ id: uid(), ship: ship ? prev?.ship || "" : "", on: dayKey(Date.now()), off: "" }); editContract(); });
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
    if(s){ V.contracts = s.contracts || []; V.home = s.home || V.home; V.countDocked = s.countDocked !== false; (s.dismissed||[]).forEach(x=>V.dismissed.add(x)); V.aboard = s.aboard || null; V.ship = s.crewMode !== false; } }catch(e){}
  paintTab();
  if(V.calls.length) WP.refresh(true);
  // the port list loads in the background (cached offline by the service worker)
  setTimeout(() => loadPorts().then(() => { if(!view.hidden) render(); autoDetect(); }), 1500);
  document.addEventListener("visibilitychange", () => { if(document.visibilityState === "visible"){ autoDetect(); render(); } });
})();
})();
