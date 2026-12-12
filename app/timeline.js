/* Waypoint · Timeline
   Records where Boss goes (while the app is open), groups the points into
   stops, names each stop's city, counts cities, and lets photos attach to a
   stop automatically (by time) or with one tap. Needs window.WP from index.html. */
(() => {
"use strict";
const WP = window.WP; if(!WP) return;
const $ = (s, r=document) => r.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pad2 = n => String(n).padStart(2,"0");
const MONTHS = ["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Agu","Sep","Okt","Nov","Des"];
const DAYS_L = ["Minggu","Senin","Selasa","Rabu","Kamis","Jumat","Sabtu"];
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`; };
const hm = t => { const d = new Date(t); return `${pad2(d.getHours())}.${pad2(d.getMinutes())}`; };
const fmtDayL = k => { const [y,m,d] = k.split("-").map(Number); const dt = new Date(y,m-1,d); return `${DAYS_L[dt.getDay()]}, ${d} ${MONTHS[m-1]} ${y}`; };
const photoTime = p => { const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(p.takenAt || ""); return m ? new Date(+m[1], m[2]-1, +m[3], +m[4], +m[5]).getTime() : null; };
const R = 6371000, rad = x => x*Math.PI/180;
const dist = (a, b) => { const dLat = rad(b.lat-a.lat), dLon = rad(b.lon-a.lon); const h = Math.sin(dLat/2)**2 + Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dLon/2)**2; return 2*R*Math.asin(Math.sqrt(h)); };
const fmtDur = ms => { const m = Math.round(ms/60000); if(m < 60) return `${m} mnt`; const h = Math.floor(m/60), r = m%60; return r ? `${h} j ${r} mnt` : `${h} jam`; };

/* ---------- storage: its own small database, so the main one is untouched ---------- */
let db = null; const memPts = new Map(), memPlaces = new Map();
function openDB(){ return new Promise(res => { try{ const r = indexedDB.open("waypoint-timeline", 1);
  r.onupgradeneeded = () => { const d = r.result; d.createObjectStore("points", {keyPath:"t"}); d.createObjectStore("places", {keyPath:"k"}); };
  r.onsuccess = () => { db = r.result; res(); }; r.onerror = () => res(); }catch(e){ res(); } }); }
const st = (name, mode="readonly") => db.transaction(name, mode).objectStore(name);
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
async function getAll(name){ if(!db) return [...(name==="points"?memPts:memPlaces).values()]; return req(st(name).getAll()); }
async function putAll(name, rows){ if(!rows.length) return; if(!db){ const m = name==="points"?memPts:memPlaces; rows.forEach(r=>m.set(r.t ?? r.k, r)); return; }
  await new Promise((res, rej) => { const tx = db.transaction(name, "readwrite"); const s = tx.objectStore(name); rows.forEach(r=>s.put(r)); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); }
async function clearStore(name){ if(!db){ (name==="points"?memPts:memPlaces).clear(); return; } await req(st(name, "readwrite").clear()); }

const T = { points: [], places: new Map(), rec: false, watch: null, last: null, status: "", city: null, wake: null, wantWake: false, filter: null };
const LS = { get(k){ try{ return localStorage.getItem("wp-tl-"+k); }catch(e){ return null; } }, set(k, v){ try{ localStorage.setItem("wp-tl-"+k, v); }catch(e){} } };

/* ---------- recording (foreground only: iOS stops web apps in the background) ---------- */
async function addPoint(pos, src="live"){
  const c = pos.coords; if(!isFinite(c.latitude) || (c.accuracy && c.accuracy > 1500)) return;
  const p = { t: pos.timestamp || Date.now(), lat: +c.latitude.toFixed(6), lon: +c.longitude.toFixed(6), acc: Math.round(c.accuracy || 0), src };
  T.last = p; T.status = "ok";
  const prev = T.points.filter(x=>x.src==="live").at(-1);
  // keep a point when we moved ~120 m, or every 10 minutes while staying put (so a stay has a length)
  if(prev && dist(prev, p) < Math.max(120, p.acc) && p.t - prev.t < 10*60000){ paintRec(); return; }
  T.points.push(p); await putAll("points", [p]);
  scheduleRender(); queueGeocode();
  // first point in a country that day: update the map and header counts
  const cc = WP.countryAt(p.lon, p.lat), key = cc && `${cc}|${dayKey(p.t)}`;
  if(key && !seenCD.has(key)){ seenCD.add(key); if(seenCD.size > 1 || T.points.length > 1) WP.refresh(true); }
}
function geoErr(e){ T.status = e.code === 1 ? "denied" : "err"; paintRec(); if(e.code === 1) stopRec(false); }
function startRec(save=true){
  if(!("geolocation" in navigator)){ WP.toast("HP ini tidak memberi akses lokasi ke aplikasi web."); return; }
  if(T.watch != null) return;
  T.rec = true; if(save) LS.set("rec", "1"); T.status = "wait";
  T.watch = navigator.geolocation.watchPosition(p=>addPoint(p), geoErr, { enableHighAccuracy: true, maximumAge: 30000, timeout: 60000 });
  if(T.wantWake) keepAwake(true);
  paintRec();
}
function stopRec(save=true){ if(T.watch != null) navigator.geolocation.clearWatch(T.watch); T.watch = null; T.rec = false; if(save) LS.set("rec", "0"); keepAwake(false); paintRec(); }
async function keepAwake(on){
  try{ if(on && "wakeLock" in navigator && document.visibilityState === "visible"){ if(!T.wake) T.wake = await navigator.wakeLock.request("screen"); T.wake.onrelease = () => { T.wake = null; }; }
    if(!on && T.wake){ await T.wake.release(); T.wake = null; } }catch(e){}
}
document.addEventListener("visibilitychange", () => {
  if(document.visibilityState !== "visible" || !T.rec) return;
  // coming back to the app: take a fresh fix right away, and re-arm the watch (iOS may have dropped it)
  navigator.geolocation.getCurrentPosition(p=>addPoint(p), ()=>{}, { enableHighAccuracy: true, maximumAge: 60000, timeout: 30000 });
  if(T.watch != null){ navigator.geolocation.clearWatch(T.watch); T.watch = null; startRec(false); }
  if(T.wantWake) keepAwake(true);
});

/* ---------- city names (reverse geocoding, cached on the phone) ---------- */
const cellKey = (lat, lon) => `${(Math.round(lat*50)/50).toFixed(2)},${(Math.round(lon*50)/50).toFixed(2)}`; // ~2 km cells
const placeOf = s => T.places.get(cellKey(s.lat, s.lon));
// open sea: not inside any country and not near a known port. No city to look up out there.
const isSea = s => { if(s.sea == null) s.sea = !WP.countryAt(s.lon, s.lat) && !(window.WPPorts?.nearest(s.lat, s.lon, 15)); return s.sea; };
let geoBusy = false, geoFail = 0;
async function lookup(lat, lon){
  const tries = [
    async () => { const r = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=id`); if(!r.ok) throw 0; const j = await r.json();
      const admin = (j.localityInfo?.administrative || []).slice().sort((a,b)=>(b.adminLevel||0)-(a.adminLevel||0));
      const city = j.city || admin.find(a=>a.adminLevel>=5 && a.adminLevel<=8)?.name || j.locality || j.principalSubdivision;
      if(!city) throw 0; return { city, area: j.locality && j.locality !== city ? j.locality : "", region: j.principalSubdivision || "", cc: (j.countryCode || "").toUpperCase() }; },
    async () => { const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=12&accept-language=id&lat=${lat}&lon=${lon}`); if(!r.ok) throw 0; const j = await r.json(); const a = j.address || {};
      const city = a.city || a.town || a.municipality || a.village || a.county || a.state_district || a.state; if(!city) throw 0;
      return { city, area: a.suburb || a.neighbourhood || "", region: a.state || "", cc: (a.country_code || "").toUpperCase() }; }
  ];
  for(const f of tries){ try{ return await f(); }catch(e){} }
  return null;
}
async function queueGeocode(){
  if(geoBusy || !navigator.onLine) return; geoBusy = true;
  try{
    for(;;){
      const need = [...new Map(stops().filter(s=>!placeOf(s) && !isSea(s)).map(s=>[cellKey(s.lat, s.lon), s])).values()];
      if(!need.length || geoFail >= 3) break;
      paintGeo(need.length);
      const s = need[0], k = cellKey(s.lat, s.lon);
      const r = await lookup(+k.split(",")[0], +k.split(",")[1]);
      if(r){ geoFail = 0; const row = { k, ...r, at: Date.now() }; T.places.set(k, row); await putAll("places", [row]); scheduleRender(); }
      else { geoFail++; }
      await new Promise(r=>setTimeout(r, 1100)); // be polite to the free services
    }
  } finally { geoBusy = false; paintGeo(0); }
  // ship Wi-Fi often says "online" while nothing gets through: try again in a few minutes instead of giving up
  if(geoFail >= 3){ clearTimeout(geoRetry); geoRetry = setTimeout(() => { geoFail = 0; queueGeocode(); }, 5*60000); }
}
let geoRetry = null; const seenCD = new Set();
window.addEventListener("online", () => { geoFail = 0; queueGeocode(); });

/* ---------- from points to stops, cities and days ---------- */
function allPoints(){
  const pts = T.points.slice();
  for(const p of WP.S.photos){ if(p.lat == null || p.locFrom === "timeline") continue; const t = photoTime(p); if(t) pts.push({ t, lat: p.lat, lon: p.lon, src: "photo", pid: p.id }); }
  return pts.sort((a,b)=>a.t-b.t);
}
let stopCache = null, stopSig = "";
function stops(){
  const pts = allPoints(); const sig = pts.length + ":" + (pts.at(-1)?.t || 0) + ":" + (pts[0]?.t || 0);
  if(stopCache && sig === stopSig) return stopCache;
  const out = []; let cur = null;
  for(const p of pts){
    // same stop when close by (500 m) and not hours apart; long gaps start a new stop even at the same spot
    if(cur && dist(cur, p) < 500 && p.t - cur.end < 4*3600000){
      cur.n++; cur.lat += (p.lat-cur.lat)/cur.n; cur.lon += (p.lon-cur.lon)/cur.n; cur.end = p.t; cur.srcs.add(p.src); if(p.pid) cur.pids.push(p.pid);
    } else { cur = { lat: p.lat, lon: p.lon, start: p.t, end: p.t, n: 1, srcs: new Set([p.src]), pids: p.pid ? [p.pid] : [] }; out.push(cur); }
  }
  stopCache = out; stopSig = sig; return out;
}
const cityKey = pl => pl ? `${pl.city}|${pl.cc}` : null;
function segments(){
  // merge consecutive stops that sit in the same city into one visit; split at midnight for the day list
  const segs = []; let cur = null;
  for(const s of stops()){
    const sea = isSea(s);
    const pl = sea ? null : placeOf(s); const ck = sea ? "~sea" : (cityKey(pl) || ("?" + (WP.countryAt(s.lon, s.lat) || cellKey(s.lat, s.lon))));
    // a sea passage stays one entry, even across midnight
    if(cur && cur.ck === ck && (sea ? s.start - cur.end < 12*3600000 : dayKey(cur.end) === dayKey(s.start) && s.start - cur.end < 6*3600000)){ cur.end = s.end; cur.stops.push(s); }
    else { cur = { ck, pl, sea, start: s.start, end: s.end, stops: [s], lat: s.lat, lon: s.lon }; segs.push(cur); }
  }
  return segs;
}
function cities(segs){
  const m = new Map();
  for(const g of segs){ if(!g.pl) continue; let c = m.get(g.ck); if(!c){ c = { ck: g.ck, pl: g.pl, days: new Set(), first: g.start, last: g.end, segs: 0 }; m.set(g.ck, c); }
    c.days.add(dayKey(g.start)); c.days.add(dayKey(g.end)); c.segs++; c.first = Math.min(c.first, g.start); c.last = Math.max(c.last, g.end); }
  return [...m.values()].sort((a,b)=>b.last-a.last);
}
// photos that belong to a visit: located inside it, or taken during it (±45 min) while having no location
function photosFor(g){
  const ids = new Set(g.stops.flatMap(s=>s.pids)); const lo = g.start - 45*60000, hi = g.end + 45*60000;
  return WP.S.photos.filter(p => { if(ids.has(p.id)) return true; if(p.lat != null && p.locFrom !== "timeline") return false; const t = photoTime(p); return t != null && t >= lo && t <= hi && (p.locFrom !== "timeline" || dist(p, g) < 3000); })
    .sort((a,b)=>(a.takenAt||"").localeCompare(b.takenAt||""));
}
// give photos without GPS the location of the visit they were taken in — no manual typing
async function autoLocate(segs){
  if(!WP.S.photos.length || WP.S.demo) return 0;
  const live = segs.filter(g => g.stops.some(s=>s.srcs.has("live") || s.srcs.has("gtl")));
  const upd = [];
  for(const p of WP.S.photos){ if(p.lat != null) continue; const t = photoTime(p); if(t == null) continue;
    const g = live.find(g => t >= g.start - 45*60000 && t <= g.end + 45*60000); if(!g) continue;
    upd.push({ ...p, lat: +g.lat.toFixed(5), lon: +g.lon.toFixed(5), country: p.country || WP.countryAt(g.lon, g.lat) || null, locFrom: "timeline" }); }
  if(!upd.length) return 0;
  await WP.putMany("photos", upd); await WP.refresh(true); return upd.length;
}

/* ---------- Google Timeline import (the iPhone's Google Maps records in the background) ---------- */
function parseLL(v){
  if(typeof v === "string"){ const m = v.match(/(-?\d+(?:\.\d+)?)°?\s*,\s*(-?\d+(?:\.\d+)?)/); return m ? [+m[1], +m[2]] : null; }
  if(v && typeof v === "object"){ if(isFinite(v.latitudeE7)) return [v.latitudeE7/1e7, v.longitudeE7/1e7]; if(v.latLng) return parseLL(v.latLng); if(isFinite(v.lat) && isFinite(v.lng)) return [v.lat, v.lng]; }
  return null;
}
const ts = v => { if(v == null) return null; if(typeof v === "number" || /^\d{10,}$/.test(v)) return +v; const t = Date.parse(v); return isNaN(t) ? null : t; };
function collectGoogle(root){
  const out = []; const add = (ll, t) => { if(ll && t && Math.abs(ll[0]) <= 90 && Math.abs(ll[1]) <= 180 && !(ll[0]===0 && ll[1]===0)) out.push({ t, lat: +ll[0].toFixed(6), lon: +ll[1].toFixed(6), src: "gtl" }); };
  const walk = (o, ctx) => {
    if(Array.isArray(o)){ for(const x of o) walk(x, ctx); return; }
    if(!o || typeof o !== "object") return;
    const s = ts(o.startTime) ?? ts(o.duration?.startTimestamp) ?? ts(o.duration?.startTimestampMs);
    const e = ts(o.endTime) ?? ts(o.duration?.endTimestamp) ?? ts(o.duration?.endTimestampMs);
    const c = s ? { s, e: e || s } : ctx;
    if(o.visit && c){ const ll = parseLL(o.visit.topCandidate?.placeLocation); add(ll, c.s); add(ll, c.e); }
    if(o.placeVisit){ const ll = parseLL(o.placeVisit.location); const ps = ts(o.placeVisit.duration?.startTimestamp) ?? ts(o.placeVisit.duration?.startTimestampMs), pe = ts(o.placeVisit.duration?.endTimestamp) ?? ts(o.placeVisit.duration?.endTimestampMs); add(ll, ps); add(ll, pe); }
    if(o.activity && c){ add(parseLL(o.activity.start), c.s); add(parseLL(o.activity.end), c.e); }
    if(o.activitySegment){ const a = o.activitySegment; add(parseLL(a.startLocation), ts(a.duration?.startTimestamp) ?? ts(a.duration?.startTimestampMs)); add(parseLL(a.endLocation), ts(a.duration?.endTimestamp) ?? ts(a.duration?.endTimestampMs)); }
    if(o.point){ add(parseLL(o.point), ts(o.time) ?? c?.s); }
    if(isFinite(o.latitudeE7) && (o.timestamp || o.timestampMs)){ add(parseLL(o), ts(o.timestamp) ?? ts(o.timestampMs)); }
    for(const k in o){ const v = o[k]; if(v && typeof v === "object" && !["visit","placeVisit","activity","activitySegment","point"].includes(k)) walk(v, c); }
  };
  walk(root, null);
  return out;
}
async function importGoogle(files){
  let pts = [];
  try{ for(const f of files) pts = pts.concat(collectGoogle(JSON.parse(await f.text()))); }
  catch(e){ WP.toast("File ini tidak bisa dibaca. Pilih file .json hasil ekspor Linimasa."); return; }
  if(!pts.length){ WP.toast("Tidak ada lokasi di file ini."); return; }
  // thin dense raw tracks: keep a point per ~150 m or 15 minutes
  pts.sort((a,b)=>a.t-b.t); const keep = []; for(const p of pts){ const q = keep.at(-1); if(!q || dist(q, p) > 150 || p.t - q.t > 15*60000) keep.push(p); }
  const have = new Set(T.points.map(p=>p.t)); const fresh = keep.filter(p=>!have.has(p.t));
  await putAll("points", fresh); T.points = (await getAll("points")).sort((a,b)=>a.t-b.t); stopCache = null;
  WP.toast(`${fresh.length.toLocaleString("id")} titik lokasi diimpor dari Google Timeline`);
  render(); queueGeocode();
}

/* ---------- attach photos to a visit ---------- */
let attachTo = null;
const pick = document.createElement("input"); pick.type = "file"; pick.accept = "image/*"; pick.multiple = true; pick.hidden = true; document.body.appendChild(pick);
const gpick = document.createElement("input"); gpick.type = "file"; gpick.accept = "application/json,.json"; gpick.multiple = true; gpick.hidden = true; document.body.appendChild(gpick);
gpick.addEventListener("change", () => { const f = [...gpick.files]; if(f.length) importGoogle(f); });
pick.addEventListener("change", async () => {
  const files = [...pick.files]; const g = attachTo; if(!files.length || !g) return;
  const prog = document.createElement("div"); prog.className = "progress"; document.body.appendChild(prog);
  const out = []; let failed = 0;
  for(let i=0;i<files.length;i++){
    prog.innerHTML = `<div><b>Menyimpan foto ${i+1} dari ${files.length}</b><div class="meter"><i style="width:${Math.round(i/files.length*100)}%"></i></div></div>`;
    try{ const p = await WP.processFile(files[i]);
      if(p.lat == null){ p.lat = +g.lat.toFixed(5); p.lon = +g.lon.toFixed(5); p.country = WP.countryAt(g.lon, g.lat) || null; p.gps = false; p.locFrom = "timeline"; }
      const t = photoTime(p);
      if(t == null || t < g.start - 12*3600000 || t > g.end + 12*3600000){ // photo has no usable date: put it at the visit's time
        const d = new Date(g.start); p.day = dayKey(g.start); p.takenAt = `${p.day}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`; }
      out.push(p);
    }catch(e){ failed++; }
  }
  prog.remove();
  if(out.length){ await WP.putMany("photos", out); await WP.refresh(true); stopCache = null; render(); }
  WP.toast(out.length ? `${out.length} foto ditambahkan ke ${g.pl?.city || "kunjungan ini"}` + (failed ? ` · ${failed} gagal` : "") : "Foto tidak bisa dibaca.");
});

const seaNm = g => { let m = 0; for(let i = 1; i < g.stops.length; i++) m += dist(g.stops[i-1], g.stops[i]); return m/1852; };

/* ---------- feed the map, backups ---------- */
// days per country from recorded places on land (the map and header count these too)
WP.hooks.summary?.push(() => {
  const m = new Map();
  for(const s of stops()){ if(isSea(s)) continue; const cc = placeOf(s)?.cc || WP.countryAt(s.lon, s.lat); if(!cc) continue;
    if(!m.has(cc)) m.set(cc, new Set()); m.get(cc).add(dayKey(s.start)); m.get(cc).add(dayKey(s.end)); }
  return m;
});
WP.hooks.backup?.push(async () => ({ timeline: { points: await getAll("points"), places: await getAll("places") } }));
WP.hooks.restore?.push(async data => {
  const t = data.timeline; if(!t) return;
  await putAll("points", t.points || []); await putAll("places", t.places || []);
  T.points = (await getAll("points")).sort((a,b)=>a.t-b.t); (await getAll("places")).forEach(p=>T.places.set(p.k, p)); stopCache = null; scheduleRender();
});

/* ---------- UI ---------- */
const css = document.createElement("style");
css.textContent = `
body.tl-on #fab{display:none!important}
#timelineView .tl-rec{display:flex;align-items:center;gap:12px}
#timelineView .tl-dot{width:12px;height:12px;border-radius:50%;background:var(--line);flex:none}
#timelineView .tl-dot.on{background:var(--accent);box-shadow:0 0 0 0 var(--accent);animation:tlpulse 2s infinite}
@keyframes tlpulse{0%{box-shadow:0 0 0 0 color-mix(in srgb,var(--accent) 45%,transparent)}70%{box-shadow:0 0 0 10px transparent}100%{box-shadow:0 0 0 0 transparent}}
#timelineView .tl-rec .grow{flex:1;min-width:0}
#timelineView .tl-rec b{display:block}
#timelineView .tl-rec small{color:var(--muted);font-size:13px}
#timelineView .tl-nums{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
#timelineView .tl-nums div{display:flex;flex-direction:column;gap:2px}
#timelineView .tl-nums b{font-family:var(--f-display);font-size:28px;font-weight:400;line-height:1.1;font-variant-numeric:tabular-nums}
#timelineView .tl-nums span{font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.06em}
#timelineView .tl-day{margin:22px 0 8px;font-size:13px;color:var(--muted);text-transform:uppercase;letter-spacing:.06em}
#timelineView .tl-list{position:relative;display:flex;flex-direction:column;gap:0;border-left:1px solid var(--line);margin:0 0 18px 6px}
#timelineView .tl-seg{position:relative;padding:2px 0 16px 18px}
#timelineView .tl-seg::before{content:"";position:absolute;left:-5px;top:6px;width:9px;height:9px;border-radius:50%;background:var(--surface);border:1.5px solid var(--ink)}
#timelineView .tl-seg h4{margin:0;font-size:20px;font-weight:400;font-family:var(--f-display);line-height:1.15}
#timelineView .tl-seg .tm{font-size:13px;color:var(--muted);margin-top:2px}
#timelineView .tl-seg .grid{margin-top:8px}
#timelineView .tl-add{margin-top:8px}
#timelineView .tl-chips{display:flex;flex-wrap:wrap;gap:6px}
#timelineView .tl-chips button small{color:var(--muted);margin-left:4px}
#timelineView .tl-switch{appearance:none;-webkit-appearance:none;width:46px;height:28px;border-radius:999px;background:var(--line);position:relative;flex:none;cursor:pointer;transition:background .2s;border:0}
#timelineView .tl-switch::after{content:"";position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.25);transition:transform .2s}
#timelineView .tl-switch:checked{background:var(--ink)}
#timelineView .tl-switch:checked::after{transform:translateX(18px)}
#timelineView .tl-opt{display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:14px}
#timelineView .tl-empty{color:var(--muted);text-align:center;padding:28px 12px;line-height:1.5}
`;
document.head.appendChild(css);

const ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>`;
const nav = $("nav.tabs"), main = $("main");
const tab = document.createElement("button"); tab.setAttribute("role", "tab"); tab.dataset.tab = "timeline"; tab.setAttribute("aria-selected", "false"); tab.innerHTML = ICON + "Timeline";
const albumBtn = nav.querySelector('[data-tab="album"]'); albumBtn ? nav.insertBefore(tab, albumBtn) : nav.appendChild(tab);
const view = document.createElement("section"); view.className = "view pad"; view.id = "timelineView"; view.setAttribute("role", "tabpanel"); view.hidden = true;
main.insertBefore(view, $("#fab") || null);
// the main app hides its own views; we show ours and hide the add-photo button while here
nav.addEventListener("click", e => { const b = e.target.closest("button[data-tab]"); if(!b) return; const on = b.dataset.tab === "timeline";
  setTimeout(() => { view.hidden = !on; document.body.classList.toggle("tl-on", on); if(on){ nav.querySelectorAll("button[data-tab]").forEach(x=>x.setAttribute("aria-selected", x === b)); render(); } }); });

let rT = null; function scheduleRender(){ if(view.hidden) return; clearTimeout(rT); rT = setTimeout(render, 250); }
function paintRec(){
  const el = $("#tlRec", view); if(!el) return;
  const st = T.status; let sub;
  if(!T.rec) sub = "Mati. Nyalakan untuk merekam tempat yang Boss datangi.";
  else if(st === "wait") sub = "Mencari lokasi…";
  else if(st === "denied") sub = "Izin lokasi ditolak. Buka Setelan iPhone › Privasi › Layanan Lokasi › Safari, pilih Saat Digunakan.";
  else if(st === "err") sub = "Lokasi belum didapat. Coba di tempat terbuka.";
  else sub = `Merekam · terakhir ${T.last ? hm(T.last.t) : "–"}${T.last?.acc ? ` · akurasi ${T.last.acc} m` : ""}`;
  el.querySelector(".tl-dot").classList.toggle("on", T.rec && st === "ok");
  el.querySelector("small").textContent = sub;
  const sw = $("#tlSwitch", view); if(sw) sw.checked = T.rec;
}
function paintGeo(n){ const el = $("#tlGeo", view); if(el) el.textContent = geoFail >= 3 || !navigator.onLine ? "Nama kota dicari lagi saat ada internet." : n ? `Mencari nama kota… ${n} tempat lagi` : ""; }

let autoBusy = false;
async function render(){
  if(view.hidden) return;
  const segs = segments(); const cs = cities(segs);
  const countries = new Set(cs.map(c=>c.pl.cc).filter(Boolean));
  const days = new Set(segs.filter(g=>!g.sea).flatMap(g=>[dayKey(g.start), dayKey(g.end)]));
  if(!autoBusy){ autoBusy = true; let n = 0; try{ n = await autoLocate(segs); } finally { autoBusy = false; } if(n){ WP.toast(`${n} foto tanpa lokasi otomatis diberi lokasi dari timeline`); stopCache = null; return render(); } }
  const shown = T.filter ? segs.filter(g=>g.ck === T.filter) : segs;
  const byDay = new Map(); for(const g of shown.slice().reverse()){ const k = dayKey(g.start); if(!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(g); }
  const dayList = [...byDay.entries()].slice(0, T.more || 30);
  const fl = WP.flag || (() => "");
  view.innerHTML = `${document.body.classList.contains("wp-merged") ? `<button class="btn ghost small" id="tlBack" style="margin:0 0 10px">‹ ${window.WPVoyage?.V?.ship === false ? "Singgah" : "Pelayaran"}</button>` : ""}<h1 class="vt">Timeline</h1><p class="sub">Tempat dan kota yang Boss kunjungi, terekam otomatis.</p>
   <div class="panel">
     <div class="tl-rec" id="tlRec"><span class="tl-dot"></span><div class="grow"><b>Rekam lokasi</b><small></small></div><input type="checkbox" class="tl-switch" id="tlSwitch" aria-label="Rekam lokasi"></div>
     <div class="tl-opt"><span>Jaga layar tetap menyala saat merekam</span><input type="checkbox" class="tl-switch" id="tlWake" ${T.wantWake?"checked":""} aria-label="Jaga layar tetap menyala"></div>
     <details class="note"><summary>Kenapa harus dibuka?</summary><p style="margin:6px 0 0">iPhone hanya mengizinkan aplikasi web membaca lokasi saat aplikasinya terbuka di layar. Jadi Waypoint merekam setiap kali Boss membukanya. Celah di antaranya diisi otomatis dari foto ber-GPS dan dari impor Google Timeline (Google Maps di iPhone bisa merekam di latar belakang). Untuk rekam 24 jam tanpa membuka aplikasi, perlu aplikasi iPhone asli dari App Store.</p></details>
   </div>
   <div class="panel"><div class="tl-nums"><div><b>${cs.length}</b><span>Kota</span></div><div><b>${countries.size}</b><span>Negara</span></div><div><b>${segs.filter(g=>!g.sea).length}</b><span>Singgah</span></div><div><b>${days.size}</b><span>Hari</span></div></div>
     <p class="note" id="tlGeo"></p></div>
   ${cs.length ? `<div class="panel"><h3>Kota yang dikunjungi</h3><div class="tl-chips">${T.filter ? `<button class="chip" data-tlcity="">Semua</button>` : ""}${cs.map(c=>`<button class="chip" aria-pressed="${T.filter===c.ck}" data-tlcity="${esc(c.ck)}">${fl(c.pl.cc)} ${esc(c.pl.city)}<small>${c.days.size} hari</small></button>`).join("")}</div></div>` : ""}
   ${dayList.length ? dayList.map(([k, gs]) => `<div class="tl-day">${fmtDayL(k)}</div><div class="tl-list">${gs.map(g => { const i = segs.indexOf(g); const ph = photosFor(g); const dur = g.end - g.start;
       const port = !g.sea && !g.pl ? window.WPPorts?.nearest(g.lat, g.lon, 6) : null; // offline: name the port while the city name waits for internet
       const title = g.sea ? `Di laut` : g.pl ? esc(g.pl.city) : port ? `${fl(port.cc)} ${esc(port.name)} <span class="note">· pelabuhan</span>` : `${fl(WP.countryAt(g.lon, g.lat))} ${esc(WP.cname(WP.countryAt(g.lon, g.lat)) || "Lokasi")} <span class="note">· mencari nama kota</span>`;
       const sub = g.sea ? `${g.stops.length} titik${dur > 3600000 ? ` · sekitar ${Math.round(seaNm(g))} mil laut` : ""}` : g.pl ? [g.pl.area, g.pl.region, WP.cname(g.pl.cc)].filter((x,j,a)=>x && a.indexOf(x)===j).map(esc).join(" · ") : "";
       return `<div class="tl-seg"><h4>${title}</h4><div class="tm">${hm(g.start)}${dur > 60000 ? `–${hm(g.end)} · ${fmtDur(dur)}` : ""}${sub ? ` · ${sub}` : ""}</div>
         ${ph.length ? `<div class="grid">${ph.slice(0, 12).map(p=>`<button data-photo="${p.id}" style="background-image:url('${WP.thumbURL(p)}')" aria-label="Foto"></button>`).join("")}</div>${ph.length > 12 ? `<p class="note">+${ph.length-12} foto lagi</p>` : ""}` : ""}
         ${g.sea ? "" : `<button class="btn ghost small tl-add" data-tladd="${i}">+ Foto ke sini</button>`}</div>`; }).join("")}</div>`).join("")
       + (byDay.size > dayList.length ? `<div class="row" style="justify-content:center;margin-top:12px"><button class="btn ghost small" id="tlMore">Tampilkan hari sebelumnya</button></div>` : "")
     : `<div class="tl-empty">Belum ada tempat terekam.<br>Nyalakan <b>Rekam lokasi</b>, tambahkan foto ber-GPS, atau impor Google Timeline.</div>`}
   <div class="panel"><h3>Riwayat dari Google Maps</h3>
     <p>Google Maps di iPhone bisa merekam perjalanan di latar belakang. Impor file Linimasa-nya, dan semua tempat serta kota langsung masuk ke sini.</p>
     <div class="row"><button class="btn primary small" id="tlGImport">Impor Google Timeline</button></div>
     <details class="note"><summary>Cara ekspor dari iPhone</summary><ol style="padding-left:18px;margin:8px 0 0;display:flex;flex-direction:column;gap:4px">
       <li>Buka Google Maps, ketuk foto profil, lalu <b>Linimasa Anda</b>.</li>
       <li>Ketuk <b>⋯</b> di kanan atas, pilih <b>Setelan Lokasi dan privasi</b>.</li>
       <li>Ketuk <b>Ekspor data Linimasa</b> dan simpan ke <b>File</b>.</li>
       <li>Kembali ke sini dan ketuk <b>Impor Google Timeline</b>.</li></ol></details></div>
   <div class="panel"><h3>Privasi</h3><p>Titik lokasi hanya disimpan di HP ini. Untuk nama kota, koordinat kasar (sekitar 2 km) dikirim ke layanan peta gratis BigDataCloud atau OpenStreetMap.</p>
     <div class="row" id="tlWipeWrap"><button class="btn danger small" id="tlWipe">Hapus riwayat lokasi</button></div></div>`;
  paintRec(); paintGeo(geoBusy ? 1 : 0);
  $("#tlBack", view)?.addEventListener("click", () => window.WPVoyage?.open());
  $("#tlSwitch", view).onchange = e => e.target.checked ? startRec() : stopRec();
  $("#tlWake", view).onchange = e => { T.wantWake = e.target.checked; LS.set("wake", T.wantWake ? "1" : "0"); keepAwake(T.wantWake && T.rec); };
  $("#tlGImport", view).onclick = () => { gpick.value = ""; gpick.click(); };
  $("#tlMore", view)?.addEventListener("click", () => { T.more = (T.more || 30) + 30; render(); });
  view.querySelectorAll("[data-tlcity]").forEach(b => b.onclick = () => { T.filter = b.dataset.tlcity && T.filter !== b.dataset.tlcity ? b.dataset.tlcity : null; render(); view.scrollTop = 0; });
  view.querySelectorAll("[data-tladd]").forEach(b => b.onclick = () => { attachTo = segs[+b.dataset.tladd]; pick.value = ""; pick.click(); });
  $("#tlWipe", view).onclick = () => { $("#tlWipeWrap", view).innerHTML = `<div class="confirm">Semua titik lokasi dan nama kota yang terekam akan dihapus. Foto tidak ikut terhapus.<button class="btn danger small" id="tlWYes">Ya, hapus</button><button class="btn ghost small" id="tlWNo">Batal</button></div>`;
    $("#tlWNo", view).onclick = render; $("#tlWYes", view).onclick = async () => { await clearStore("points"); await clearStore("places"); T.points = []; T.places.clear(); stopCache = null; render(); WP.toast("Riwayat lokasi dihapus"); }; };
  queueGeocode();
}

(async () => {
  await openDB();
  try{ T.points = (await getAll("points")).sort((a,b)=>a.t-b.t); (await getAll("places")).forEach(p=>T.places.set(p.k, p)); }catch(e){}
  T.wantWake = LS.get("wake") === "1";
  if(LS.get("rec") === "1") startRec(false);
  window.WPTimeline = { stops, segments, cities, collectGoogle, render, isSea, get points(){ return T.points; }, start: startRec, stop: stopRec, get rec(){ return T.rec; }, addPoint }; // used by voyage.js, handy for testing
  if(T.points.length) WP.refresh(true); // recorded places count on the map
})();
})();
