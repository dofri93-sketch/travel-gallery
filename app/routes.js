/* Waypoint · Rute
   Each trip can hold an ordered list of legs (from → to, by a transport mode).
   Legs are drawn on the trip's own map (animated: the line grows and the
   vehicle travels along it) and on the main world map. Plane legs arc through
   the air, ship legs follow the sea, road legs follow the road when a route is
   available. Legs live on the trip object (trips store), so backups keep them.
   Needs window.WP from index.html. */
(() => {
"use strict";
const WP = window.WP; if(!WP) return;
const $ = (s, r=document) => r.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2,8);
const pad2 = n => String(n).padStart(2,"0");
const MONTHS = ["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Agu","Sep","Okt","Nov","Des"];
const fmtDate = d => { if(!d) return ""; const [y,m,dd] = d.split("-").map(Number); return `${dd} ${MONTHS[m-1]} ${y}`; };
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`; };
const km = (a, b) => d3.geoDistance([a.lon,a.lat],[b.lon,b.lat]) * 6371;
const fmtKm = n => n < 10 ? n.toFixed(1).replace(".", ",") + " km" : Math.round(n).toLocaleString("id-ID") + " km";
const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/* ---------- transport modes ---------- */
const P = {
  plane: "M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z",
  car: "M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.5 16c-.83 0-1.5-.67-1.5-1.5S5.67 13 6.5 13s1.5.67 1.5 1.5S7.33 16 6.5 16zm11 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM5 11l1.5-4.5h11L19 11H5z",
  moto: "M19.44 9.03 15.41 5H11v2h3.59l2 2H5c-2.8 0-5 2.2-5 5s2.2 5 5 5c2.46 0 4.45-1.69 4.9-4h1.65l2.77-2.77c-.21.54-.32 1.14-.32 1.77 0 2.8 2.2 5 5 5s5-2.2 5-5c0-2.65-1.97-4.77-4.56-4.97zM7.82 15C7.4 16.150 6.28 17 5 17c-1.63 0-3-1.37-3-3s1.37-3 3-3c1.28 0 2.4.85 2.82 2H5v2h2.82zM19 17c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3z",
  bus: "M4 16c0 .88.39 1.67 1 2.22V20c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h8v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1.78c.61-.55 1-1.34 1-2.22V6c0-3.5-3.58-4-8-4s-8 .5-8 4v10zm3.5 1c-.83 0-1.5-.67-1.5-1.5S6.67 14 7.5 14s1.5.67 1.5 1.5S8.33 17 7.5 17zm9 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm1.5-6H6V6h12v5z",
  train: "M12 2c-4 0-8 .5-8 4v9.5C4 17.43 5.57 19 7.5 19L6 20.5v.5h2.23l2-2H14l2 2h2v-.5L16.5 19c1.93 0 3.5-1.57 3.5-3.5V6c0-3.5-3.58-4-8-4zM7.5 17c-.83 0-1.5-.67-1.5-1.5S6.67 14 7.5 14s1.5.67 1.5 1.5S8.33 17 7.5 17zm3.5-7H6V6h5v4zm2 0V6h5v4h-5zm3.5 7c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5z",
  ship: "M20 21c-1.39 0-2.78-.47-4-1.32-2.44 1.71-5.56 1.71-8 0C6.78 20.530 5.39 21 4 21H2v2h2c1.38 0 2.74-.35 4-.99 2.52 1.29 5.48 1.29 8 0 1.26.65 2.62.99 4 .99h2v-2h-2zM3.95 19H4c1.6 0 3.02-.88 4-2 .98 1.12 2.4 2 4 2s3.02-.88 4-2c.98 1.12 2.4 2 4 2h.05l1.89-6.68c.08-.26.06-.54-.06-.78s-.34-.42-.6-.5L20 10.62V6c0-1.1-.9-2-2-2h-3V1H9v3H6c-1.1 0-2 .9-2 2v4.62l-1.29.42c-.26.08-.48.26-.6.5s-.15.52-.06.78L3.95 19zM6 6h12v3.97L12 8 6 9.97V6z",
  walk: "M13.5 5.5c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zM9.8 8.9 7 23h2.1l1.8-8 2.1 2v6h2v-7.5l-2.1-2 .6-3C14.8 12 16.8 13 19 13v-2c-1.9 0-3.5-1-4.3-2.4l-1-1.6c-.4-.6-1-1-1.7-1-.3 0-.5.1-.8.1L6 8.3V13h2V9.6l1.8-.7",
  bike: "M15.5 5.5c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zM5 12c-2.8 0-5 2.2-5 5s2.2 5 5 5 5-2.2 5-5-2.2-5-5-5zm0 8.5c-1.9 0-3.5-1.6-3.5-3.5s1.6-3.5 3.5-3.5 3.5 1.6 3.5 3.5-1.6 3.5-3.5 3.5zm5.8-10 2.4-2.4.8.8c1.3 1.3 3 2.1 5.1 2.1V9c-1.5 0-2.7-.6-3.6-1.5l-1.9-1.9c-.5-.4-1-.6-1.6-.6s-1.1.2-1.4.6L7.8 8.4c-.4.4-.6.9-.6 1.4 0 .6.2 1.1.6 1.4L11 14v5h2v-6.2l-2.2-2.3zM19 12c-2.8 0-5 2.2-5 5s2.2 5 5 5 5-2.2 5-5-2.2-5-5-5zm0 8.5c-1.9 0-3.5-1.6-3.5-3.5s1.6-3.5 3.5-3.5 3.5 1.6 3.5 3.5-1.6 3.5-3.5 3.5z"
};
// dash: line pattern; road: follows roads (OSRM profile); arc: lifted through the air; ties: railway sleepers
const MODES = {
  plane: { label:"Pesawat", via:"udara", color:"#4E6E85", dash:"7 5", w:1.8, arc:true, rotate:true },
  car:   { label:"Mobil", via:"darat", color:"#1F2A33", dash:"", w:2.2, road:"driving" },
  moto:  { label:"Motor", via:"darat", color:"#6A5A86", dash:"", w:1.8, road:"driving" },
  bus:   { label:"Bus", via:"darat", color:"#A8741E", dash:"10 3", w:2.2, road:"driving" },
  train: { label:"Kereta", via:"rel", color:"#7A4B3A", dash:"", w:2, ties:true },
  ship:  { label:"Kapal", via:"laut", color:"#2F7F86", dash:"2 5", w:2.4, wave:true },
  walk:  { label:"Jalan kaki", via:"darat", color:"#6E6E6C", dash:"0.1 4.5", w:2.6, road:"foot" },
  bike:  { label:"Sepeda", via:"darat", color:"#4F7A4A", dash:"5 3 1 3", w:2, road:"bike" }
};
const ORDER = ["plane","car","moto","bus","train","ship","walk","bike"];
const icon = (m, size=18, color="currentColor") => `<svg class="rt-ic" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path fill="${color}" d="${P[m]}"/></svg>`;

/* ---------- styles ---------- */
const css = document.createElement("style");
css.textContent = `
.rt-card{background:var(--surface);border:1px solid var(--line);border-radius:12px;overflow:hidden}
.rt-maphead{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid var(--line)}
.rt-maphead .t{font-family:"DM Mono",ui-monospace,Menlo,monospace;font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}
.rt-pill{font-family:"DM Mono",ui-monospace,Menlo,monospace;font-size:11px;background:var(--ink);color:var(--bg);border-radius:999px;padding:4px 10px;font-variant-numeric:tabular-nums}
.rt-map{display:block;width:100%;height:280px;background:var(--ocean);touch-action:pan-y}
.rt-map .country{pointer-events:none}
.rt-map .country.on{fill:var(--v1)}
.rt-foot{display:flex;align-items:center;gap:8px;padding:10px 12px;border-top:1px solid var(--line);flex-wrap:wrap}
.rt-foot .sum{flex:1;min-width:0;font-family:var(--f-display);font-size:18px;line-height:1.15}
.rt-modes{display:flex;gap:6px;flex-wrap:wrap}
.rt-mchip{display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--muted);background:var(--chip);border-radius:999px;padding:4px 9px 4px 6px;font-variant-numeric:tabular-nums}
.rt-legs{display:flex;flex-direction:column}
.rt-leg{display:flex;align-items:center;gap:12px;width:100%;text-align:left;background:none;border:0;border-bottom:1px solid var(--line);padding:12px 2px}
.rt-leg:last-child{border-bottom:0}
.rt-leg .ib{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;flex:none;background:var(--chip)}
.rt-leg .tx{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.rt-leg .pl{font-family:var(--f-display);font-size:18px;line-height:1.15;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rt-leg .pl i{font-style:normal;color:var(--muted);padding:0 4px}
.rt-leg .mt{font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rt-leg .chev{width:8px;height:8px;border-right:1.5px solid var(--muted);border-top:1.5px solid var(--muted);transform:rotate(45deg);flex:none;margin-right:4px}
.rt-ticket{margin:6px 0;border:1px solid var(--line);border-radius:12px;padding:12px 14px;background:var(--surface);display:flex;flex-direction:column;gap:6px;text-align:left;width:100%;position:relative}
.rt-ticket::before,.rt-ticket::after{content:"";position:absolute;top:50%;width:14px;height:14px;border-radius:50%;background:var(--bg);border:1px solid var(--line);transform:translateY(-50%)}
.rt-ticket::before{left:-8px;border-left-color:transparent;border-bottom-color:transparent;transform:translateY(-50%) rotate(45deg)}
.rt-ticket::after{right:-8px;border-right-color:transparent;border-top-color:transparent;transform:translateY(-50%) rotate(45deg)}
.rt-ticket .lab{font-family:"DM Mono",ui-monospace,Menlo,monospace;font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:var(--muted);display:flex;justify-content:space-between}
.rt-ticket .ends{display:flex;align-items:center;gap:10px}
.rt-ticket .ends b{font-family:var(--f-display);font-weight:400;font-size:24px;line-height:1.05;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rt-ticket .ends b:last-child{text-align:right}
.rt-ticket .mid{flex:none;display:flex;align-items:center;gap:4px;color:var(--accent)}
.rt-ticket .mid span{display:block;width:18px;border-top:1.5px dashed var(--v2)}
.rt-ticket .mid svg{transform:rotate(90deg)}
.rt-ticket .meta{font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums}
.rt-empty{padding:14px 12px;color:var(--muted);font-size:14px;line-height:1.5}
.rt-mode-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
.rt-mode{display:flex;flex-direction:column;align-items:center;gap:4px;border:1px solid var(--line);background:var(--surface);border-radius:12px;padding:10px 4px;font-size:12px;color:var(--muted)}
.rt-mode[aria-pressed="true"]{border-color:var(--ink);color:var(--ink);box-shadow:inset 0 0 0 1px var(--ink)}
.rt-place{display:flex;align-items:center;gap:8px;justify-content:space-between;text-align:left}
.rt-place .v{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rt-place .v.ph{color:var(--muted)}
.rt-results{display:flex;flex-direction:column}
.rt-res{display:flex;flex-direction:column;gap:2px;text-align:left;border:0;border-bottom:1px solid var(--line);background:none;padding:11px 4px}
.rt-res b{font-weight:500}
.rt-res span{font-size:12px;color:var(--muted)}
.rt-glabel{font-family:var(--f-body);font-size:11px;font-weight:600;fill:var(--ink);paint-order:stroke;stroke:var(--ocean);stroke-width:3.5px;stroke-linejoin:round;pointer-events:none}
.rt-stop{fill:var(--surface);stroke:var(--ink);stroke-width:1.6px;vector-effect:non-scaling-stroke}
.rt-line{fill:none;stroke-linecap:round;stroke-linejoin:round;vector-effect:non-scaling-stroke}
.rt-veh circle{fill:var(--surface);stroke-width:1.4px;vector-effect:non-scaling-stroke;filter:drop-shadow(0 1px 2px rgba(0,0,0,.2))}
.mapbtns .iconbtn[aria-pressed="true"]{background:var(--ink);color:var(--bg);border-color:var(--ink)}
.rt-stat{display:flex;flex-direction:column;gap:8px}
.rt-dates{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.rt-dates .inp{font-size:15px;padding:9px 10px}
.rt-vid{position:fixed;inset:0;z-index:60;background:rgba(10,20,20,.6);display:grid;place-items:center;padding:16px}
.rt-vbox{background:var(--bg);border-radius:16px;padding:16px;width:min(360px,100%);display:flex;flex-direction:column;gap:12px;box-shadow:var(--shadow)}
.rt-vprev{display:flex;justify-content:center}
.rt-vprev canvas,.rt-vprev video{width:auto;height:min(52vh,440px);aspect-ratio:9/16;border-radius:10px;border:1px solid var(--line);background:#FAFAF9}
.rt-vtxt{display:flex;flex-direction:column;gap:2px}
.rt-vtxt b{font-family:var(--f-display);font-weight:400;font-size:22px}
.rt-vtxt span{font-size:13px;color:var(--muted)}
.rt-vbox .row .btn{text-decoration:none}
.rt-stat .r{display:grid;grid-template-columns:20px 84px 1fr auto;align-items:center;gap:10px;font-size:14px}
.rt-stat .r .n{font-variant-numeric:tabular-nums;color:var(--muted);text-align:right;min-width:72px}
.rt-stat .bar{height:6px;border-radius:99px;background:var(--chip);overflow:hidden}
.rt-stat .bar i{display:block;height:100%}
`;
document.head.appendChild(css);

/* ---------- geometry ---------- */
// is the straight line between two places mostly over water?
function overSea(a, b){
  const ip = d3.geoInterpolate([a.lon,a.lat],[b.lon,b.lat]); let sea = 0, n = 0;
  for(let i=1;i<10;i++){ const [lo,la] = ip(i/10); n++; if(!landAt(lo,la)) sea++; }
  return sea / n >= 0.5;
}
function landAt(lon, lat){ for(const f of WP.features) if(inBox(f,lon,lat) && d3.geoContains(f,[lon,lat])) return true; return false; }
function inBox(f, lon, lat){ const [[x0,y0],[x1,y1]] = f.bbox; if(lat < y0 || lat > y1) return false; if(x0 <= x1) return lon >= x0 && lon <= x1; return lon >= x0 || lon <= x1; }
function guessMode(a, b, hours){
  const d = km(a, b), sp = hours > 0 ? d / hours : 0;
  if(d < 2.5) return "walk";
  if(d > 900 || sp > 220) return "plane";
  if(overSea(a, b)) return d > 450 || sp > 90 ? "plane" : "ship";
  if(d > 650) return "plane";
  return "car";
}
// lon/lat points describing the leg on the globe (before projection)
function geoPoints(leg){
  if(leg.geo && leg.geo.length > 1 && MODES[leg.mode]?.road) return leg.geo;
  const a = [leg.from.lon, leg.from.lat], b = [leg.to.lon, leg.to.lat];
  const ip = d3.geoInterpolate(a, b); const d = km(leg.from, leg.to); const n = Math.max(12, Math.min(96, Math.round(d / 40)));
  const out = []; for(let i=0;i<=n;i++) out.push(ip(i/n)); return out;
}
// project, then shape: plane legs lift into an arc, ship legs get a gentle swell. Splits at the map's seam.
function screenPoints(leg, proj, noWave=false){
  const m = MODES[leg.mode] || MODES.car;
  const pts = geoPoints(leg).map(p => proj(p)).filter(p => p && isFinite(p[0]));
  if(pts.length < 2) return [pts];
  const parts = [[pts[0]]];
  for(let i=1;i<pts.length;i++){ const prev = pts[i-1], p = pts[i]; if(Math.abs(p[0]-prev[0]) > 200 && Math.abs(p[0]-prev[0]) > Math.abs(p[1]-prev[1])*4) parts.push([]); parts.at(-1).push(p); }
  if(parts.length === 1 && (m.arc || (m.wave && !noWave))){
    const P0 = pts[0], P1 = pts.at(-1), dx = P1[0]-P0[0], dy = P1[1]-P0[1], L = Math.hypot(dx, dy) || 1;
    const nx = dy/L, ny = -dx/L; // bulge to the left of the direction of travel, so a return flight takes its own arc
    const n = pts.length - 1;
    return [pts.map((p,i) => { const t = i/n;
      const off = m.arc ? Math.sin(Math.PI*t) * Math.min(L*0.2, 160) : Math.sin(t*Math.PI*Math.max(2, Math.round(L/26))) * Math.min(2.2, L*0.02);
      return [p[0] + nx*off, p[1] + ny*off]; })];
  }
  return parts;
}
const dOf = parts => parts.filter(p=>p.length>1).map(p => "M" + p.map(q => q[0].toFixed(1)+","+q[1].toFixed(1)).join("L")).join("");
function cumLen(pts){ const c = [0]; for(let i=1;i<pts.length;i++) c.push(c[i-1] + Math.hypot(pts[i][0]-pts[i-1][0], pts[i][1]-pts[i-1][1])); return c; }
function pointAt(pts, cum, t){ // t 0..1 along the polyline → [x,y,angle, index]
  const L = cum.at(-1) * t; let i = 1; while(i < cum.length-1 && cum[i] < L) i++;
  const a = pts[i-1], b = pts[i], seg = (cum[i]-cum[i-1]) || 1, u = Math.max(0, Math.min(1, (L-cum[i-1])/seg));
  return [a[0]+(b[0]-a[0])*u, a[1]+(b[1]-a[1])*u, Math.atan2(b[1]-a[1], b[0]-a[0])*180/Math.PI, i];
}
// draw one leg into a d3 group; returns handles for animation
function drawLeg(g, leg, proj, k=1){
  const m = MODES[leg.mode] || MODES.car; const parts = screenPoints(leg, proj);
  const lg = g.append("g").attr("class","rt-legg");
  if(m.ties) lg.append("path").attr("class","rt-line rt-ties").attr("stroke", m.color).attr("stroke-width", m.w*3.2).attr("stroke-dasharray","1.2 6").attr("stroke-linecap","butt").attr("d", dOf(parts));
  const line = lg.append("path").attr("class","rt-line").attr("stroke", m.color).attr("stroke-width", m.w).attr("stroke-dasharray", m.dash || null).attr("d", dOf(parts));
  const veh = lg.append("g").attr("class","rt-veh");
  veh.append("circle").attr("r", 11).attr("stroke", m.color);
  const inner = veh.append("g"); inner.append("path").attr("d", P[leg.mode] || P.car).attr("fill", m.color).attr("transform","translate(-7,-7) scale(.5833)");
  const main = parts.reduce((a,b)=>b.length>a.length?b:a, parts[0] || []);
  const cum = cumLen(main);
  const place = (t) => { if(main.length < 2) return; const [x,y,ang] = pointAt(main, cum, t);
    veh.attr("transform", `translate(${x},${y}) scale(${1/k})`); inner.attr("transform", m.rotate ? `rotate(${ang+90})` : (Math.abs(ang) > 90 ? "scale(-1,1)" : null)); };
  const len = cum.at(-1) || 0;
  place(0.5);
  return { leg, parts, line, short: len*k < 46, ties: lg.select(".rt-ties"), veh, place, len,
    grow(t){ const sub = parts.map(p=>p); // grow along all parts in order
      const total = parts.reduce((s,p)=>s+cumLen(p).at(-1),0) * t; let acc = 0; const out = [];
      for(const p of sub){ const c = cumLen(p), L = c.at(-1); if(acc + L <= total){ out.push(p); acc += L; continue; }
        const need = total - acc; if(need > 0){ const [x,y,,i] = pointAt(p, c, need/L); out.push([...p.slice(0,i), [x,y]]); } break; }
      const d = dOf(out); line.attr("d", d); this.ties.attr("d", d); },
    setK(nk){ k = nk; this.short = len*k < 46; place(this._t ?? 0.5); } };
}

/* ---------- data helpers ---------- */
const legsOf = t => (t.legs || []);
const sumKm = legs => legs.reduce((s,l)=>s+km(l.from,l.to),0);
async function saveTrip(t){ await WP.put("trips", t); }
function placesOf(legs){ const m = new Map(); for(const l of legs) for(const p of [l.from,l.to]){ const k = p.lat.toFixed(3)+","+p.lon.toFixed(3); if(!m.has(k)) m.set(k,p); } return [...m.values()]; }

/* road shape: OSRM public router (only when online; straight line otherwise) */
async function roadShape(leg){
  const m = MODES[leg.mode]; if(!m?.road || km(leg.from, leg.to) > 1500) return null;
  const prof = m.road === "foot" ? "foot" : m.road === "bike" ? "bike" : "driving";
  const base = prof === "driving" ? "https://router.project-osrm.org/route/v1/driving/" : `https://routing.openstreetmap.de/routed-${prof}/route/v1/driving/`;
  try{
    const ctl = new AbortController(); const to = setTimeout(()=>ctl.abort(), 9000);
    const r = await fetch(`${base}${leg.from.lon},${leg.from.lat};${leg.to.lon},${leg.to.lat}?overview=full&geometries=geojson`, { signal: ctl.signal }); clearTimeout(to);
    if(!r.ok) return null; const j = await r.json(); const c = j.routes?.[0]?.geometry?.coordinates; if(!c || c.length < 2) return null;
    const step = Math.max(1, Math.ceil(c.length / 160)); const out = c.filter((_,i)=>i%step===0); if(out.at(-1) !== c.at(-1)) out.push(c.at(-1));
    return { geo: out.map(p=>[+p[0].toFixed(5), +p[1].toFixed(5)]), roadKm: (j.routes[0].distance||0)/1000 };
  }catch(e){ return null; }
}
async function shapeLeg(leg){ leg.geo = null; leg.roadKm = null; leg.geoMode = leg.mode; const s = await roadShape(leg); if(s){ leg.geo = s.geo; leg.roadKm = s.roadKm; } }
const legKm = l => (l.geo && l.roadKm && MODES[l.mode]?.road && l.geoMode === l.mode) ? l.roadKm : km(l.from, l.to);

/* place names: reverse geocode (cached per ~2 km in memory + localStorage) */
const nameCache = (() => { try{ return JSON.parse(localStorage.getItem("wp-rt-names") || "{}"); }catch(e){ return {}; } })();
const saveNames = () => { try{ localStorage.setItem("wp-rt-names", JSON.stringify(nameCache)); }catch(e){} };
const sleep = ms => new Promise(r=>setTimeout(r, ms));
async function nameAt(lat, lon){
  const k = (Math.round(lat*50)/50).toFixed(2)+","+(Math.round(lon*50)/50).toFixed(2); if(nameCache[k]) return nameCache[k];
  let name = null;
  try{ const r = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=id`); if(r.ok){ const j = await r.json(); name = j.city || j.locality || j.principalSubdivision || null; } }catch(e){}
  if(name){ nameCache[k] = name; saveNames(); await sleep(350); return name; }
  const cc = WP.countryAt(lon, lat); return cc ? WP.cname(cc) : `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
}
/* place search: Photon (OpenStreetMap), made for type-ahead */
async function searchPlaces(q){
  const r = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=7`); if(!r.ok) throw 0; const j = await r.json();
  return (j.features||[]).map(f => { const p = f.properties||{}, [lon,lat] = f.geometry.coordinates;
    const name = p.name || p.city || p.county || p.state || p.country; const sub = [p.city && p.city!==name ? p.city : "", p.state && p.state!==name ? p.state : "", p.country && p.country!==name ? p.country : ""].filter(Boolean).join(", ");
    const type = p.osm_value === "aerodrome" ? "Bandara" : p.osm_value === "station" || p.railway ? "Stasiun" : (p.osm_value === "ferry_terminal" || p.amenity === "ferry_terminal") ? "Pelabuhan" : "";
    return { name, sub: [type, sub].filter(Boolean).join(" · "), lat:+lat.toFixed(5), lon:+lon.toFixed(5) }; }).filter(x=>x.name);
}

/* ---------- auto: build legs from the trip's photos and recorded timeline ---------- */
function photoTime(p){ const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(p.takenAt || ""); return m ? new Date(+m[1], m[2]-1, +m[3], +m[4], +m[5]).getTime() : null; }
// the trip's dates: from its photos, widened by dates Boss set on the trip itself
function tripRange(t){
  const days = WP.S.photos.filter(p => p.tripId === t.id).map(p=>p.day).filter(Boolean).sort();
  let d0 = days[0] || null, d1 = days.at(-1) || null;
  if(t.start && (!d0 || t.start < d0)) d0 = t.start;
  if(t.end && (!d1 || t.end > d1)) d1 = t.end;
  if(d0 && !d1) d1 = d0; if(d1 && !d0) d0 = d1;
  return [d0, d1];
}
function timelineStopsIn(d0, d1){
  if(!d0 || !window.WPTimeline?.stops) return [];
  try{ return window.WPTimeline.stops().filter(s => { const dk = dayKey(s.start); return dk >= d0 && dk <= d1; }); }catch(e){ return []; }
}
function tripStops(t){
  const ps = WP.S.photos.filter(p => p.tripId === t.id);
  const [r0, r1] = tripRange(t);
  const pts = [];
  for(const p of ps){ if(p.lat == null) continue; pts.push({ t: photoTime(p) ?? Date.parse(p.day), lat:p.lat, lon:p.lon }); }
  // add timeline stops recorded during the trip's days
  for(const s of timelineStopsIn(r0, r1)) pts.push({ t: s.start, lat: s.lat, lon: s.lon });
  pts.sort((a,b)=>a.t-b.t);
  // a new place starts when we are more than 25 km from the current one
  const out = []; let cur = null;
  for(const p of pts){ if(cur && km(cur, p) < 25){ cur.n++; cur.end = p.t; continue; } cur = { lat:p.lat, lon:p.lon, start:p.t, end:p.t, n:1 }; out.push(cur); }
  // drop one-off blips (a single point between two visits of the same place)
  return out.filter((s,i,a) => !(s.n === 1 && a[i-1] && a[i+1] && km(a[i-1], a[i+1]) < 25));
}
async function autoLegs(t, onProg){
  const stops = tripStops(t); if(stops.length < 2) return [];
  for(let i=0;i<stops.length;i++){ onProg?.(`Mencari nama tempat ${i+1}/${stops.length}…`); stops[i].name = await nameAt(stops[i].lat, stops[i].lon); }
  const legs = [];
  for(let i=1;i<stops.length;i++){ const a = stops[i-1], b = stops[i];
    if(a.name === b.name && km(a,b) < 40) continue;
    const hours = (b.start - a.end) / 3600000;
    legs.push({ id: uid(), mode: guessMode(a, b, hours), auto: true, from:{ name:a.name, lat:+a.lat.toFixed(5), lon:+a.lon.toFixed(5) }, to:{ name:b.name, lat:+b.lat.toFixed(5), lon:+b.lon.toFixed(5) }, date: dayKey(b.start), note:"" }); }
  for(let i=0;i<legs.length;i++){ if(MODES[legs[i].mode].road){ onProg?.(`Menyusun jalur darat ${i+1}/${legs.length}…`); await shapeLeg(legs[i]); } }
  return legs;
}

/* ---------- the route map (trip sheet) ---------- */
function routeMap(svgEl, legs, opts={}){
  const svg = d3.select(svgEl); svg.selectAll("*").remove();
  const W = svgEl.clientWidth || 340, H = svgEl.clientHeight || 280; svg.attr("viewBox", `0 0 ${W} ${H}`);
  const all = legs.flatMap(l => geoPoints(l));
  const proj = d3.geoNaturalEarth1();
  const span = d3.max(legs, l => km(l.from, l.to)) || 0;
  // fit to the route, padded; tiny routes still show the surrounding region
  const feat = { type:"MultiPoint", coordinates: all };
  proj.fitExtent([[34, 40],[W-34, H-26]], feat);
  if(span < 30 || proj.scale() > 9000){ const c = d3.geoCentroid(feat); proj.fitExtent([[34,40],[W-34,H-26]], { type:"Feature", geometry: d3.geoCircle().center(c).radius(0.35)() }); }
  const path = d3.geoPath(proj);
  const visited = new Set(legs.flatMap(l => [WP.countryAt(l.from.lon,l.from.lat), WP.countryAt(l.to.lon,l.to.lat)]).filter(Boolean));
  svg.append("g").selectAll("path").data(WP.features).join("path").attr("class", f => "country" + (visited.has(f.id) ? " on" : "")).attr("d", path);
  const g = svg.append("g");
  const hs = legs.map(l => drawLeg(g, l, proj));
  const stops = svg.append("g");
  const pl = placesOf(legs);
  const placed = [];
  pl.forEach(p => { const xy = proj([p.lon,p.lat]); if(!xy) return;
    stops.append("circle").attr("class","rt-stop").attr("r", 4).attr("cx", xy[0]).attr("cy", xy[1]);
    const label = p.name.length > 22 ? p.name.slice(0,21)+"…" : p.name; const w = label.length * 6.4 + 4;
    const right = xy[0] < W - w - 12; const tx = right ? xy[0] + 8 : xy[0] - 8; const ty = xy[1] - 7;
    const box = right ? [tx, ty-11, tx+w, ty+3] : [tx-w, ty-11, tx, ty+3];
    if(placed.some(b => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) return;
    placed.push(box);
    stops.append("text").attr("class","rt-glabel").attr("x", tx).attr("y", ty).attr("text-anchor", right ? "start" : "end").text(label); });
  const rest = () => hs.forEach(h => { h._t = 0.5; h.place(0.5); h.veh.attr("display", h.short && hs.length > 1 ? "none" : null); });
  let stop = false;
  const play = async () => {
    stop = false;
    hs.forEach(h => { h.grow(0); h.veh.attr("opacity", 0).attr("display", null); });
    for(const h of hs){ if(stop) return;
      const dur = Math.max(700, Math.min(1800, h.len * 6)); const t0 = performance.now(); h.veh.attr("opacity", 1);
      await new Promise(res => { const step = now => { if(stop) return res(); const u = Math.min(1, (now - t0) / dur); const e = u < .5 ? 2*u*u : 1 - Math.pow(-2*u+2, 2)/2;
        h.grow(e); h._t = e; h.place(Math.max(0.001, e)); if(u < 1) requestAnimationFrame(step); else res(); }; requestAnimationFrame(step); });
      if(hs.length > 1){ h._t = 0.5; h.place(0.5); h.veh.attr("display", h.short ? "none" : null); }
    }
    rest();
  };
  if(opts.animate && !reduced()) play(); else { hs.forEach(h => h.grow(1)); rest(); }
  return { play, stop(){ stop = true; } };
}


/* ---------- route video (vertical 9:16, recorded in the browser) ---------- */
const VW = 1080, VH = 1920;
function pickMime(){
  if(!window.MediaRecorder) return null;
  for(const m of ["video/mp4;codecs=avc1.42E01E","video/mp4;codecs=avc1","video/mp4","video/webm;codecs=vp9","video/webm;codecs=vp8","video/webm"]) if(MediaRecorder.isTypeSupported?.(m)) return m;
  return "";
}
function partial(parts, t){ const total = parts.reduce((s,p)=>s+cumLen(p).at(-1),0) * t; let acc = 0; const out = [];
  for(const p of parts){ const c = cumLen(p), L = c.at(-1); if(acc + L <= total){ out.push(p); acc += L; continue; }
    const need = total - acc; if(need > 0){ const [x,y,,i] = pointAt(p, c, need/L); out.push([...p.slice(0,i), [x,y]]); } break; }
  return out; }
function roundRect(ctx, x, y, w, h, r){ ctx.beginPath(); ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r); ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath(); }
function fitText(ctx, text, maxW){ if(ctx.measureText(text).width <= maxW) return text; let s = text; while(s.length > 1 && ctx.measureText(s+"…").width > maxW) s = s.slice(0,-1); return s+"…"; }
const SERIF = '"Instrument Serif", Georgia, serif', SANS = '"DM Sans", system-ui, sans-serif', MONO = '"DM Mono", ui-monospace, Menlo, monospace';
function videoScene(t){
  const legs = legsOf(t);
  const MX = 60, MY = 470, MW = VW - 120, MH = 1060, CX = MX + MW/2, CY0 = MY + MH/2;
  // one base projection fitted to the whole trip; the "camera" then flies (zoom + pan) over it, leg by leg
  const proj = d3.geoNaturalEarth1();
  const feat = { type:"MultiPoint", coordinates: legs.flatMap(l => geoPoints(l)) };
  proj.fitExtent([[MX+90, MY+110],[MX+MW-90, MY+MH-80]], feat);
  if((d3.max(legs, l => km(l.from, l.to)) || 0) < 30) proj.fitExtent([[MX+90,MY+110],[MX+MW-90,MY+MH-80]], { type:"Feature", geometry: d3.geoCircle().center(d3.geoCentroid(feat)).radius(0.35)() });
  const visited = new Set(legs.flatMap(l => [WP.countryAt(l.from.lon,l.from.lat), WP.countryAt(l.to.lon,l.to.lat)]).filter(Boolean));
  const V0 = [CX, CY0, MW];
  const FLY = 0.9, INTRO = 1.0, AFTER = 0.3, HOLD = 2.4;
  const items = legs.map(l => { const parts = screenPoints(l, proj, true); const main = parts.reduce((a,b)=>b.length>a.length?b:a, parts[0]||[]);
    const pts = parts.flat(); const xs = pts.map(p=>p[0]), ys = pts.map(p=>p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    let w = Math.max((x1-x0) * 1.5, (y1-y0) * 1.6 * MW / MH, MW / 45); w = Math.min(w, MW);
    const view = [(x0+x1)/2, (y0+y1)/2, w];
    const len = parts.reduce((s,p)=>s+cumLen(p).at(-1),0) * (MW / w); // length on screen while the camera follows it
    return { l, m: MODES[l.mode] || MODES.car, parts, main, cum: cumLen(main), view, dur: Math.max(1.5, Math.min(3.2, len / 420)) }; });
  let tt = INTRO; items.forEach(it => { tt += FLY; it.t0 = tt; tt += it.dur + AFTER; });
  const outro = tt, total = tt + FLY + HOLD;
  const dates = legs.map(l=>l.date).filter(Boolean).sort(); const [q0, q1] = tripRange(t);
  const d0 = q0 || dates[0], d1 = q1 || dates.at(-1);
  const dateTxt = d0 ? (d0 === d1 ? fmtDate(d0) : `${fmtDate(d0)} – ${fmtDate(d1)}`) : "";
  const kmAll = legs.reduce((s,l)=>s+legKm(l),0);
  const places = placesOf(legs);
  const pathGen = d3.geoPath(proj);
  const ease = u => u < .5 ? 2*u*u : 1 - Math.pow(-2*u+2, 2)/2;
  const icons = {}; for(const k in P) icons[k] = new Path2D(P[k]);
  const countries = WP.features.map(f => ({ id: f.id, p: new Path2D(pathGen(f) || "") }));
  function camera(time){
    let prev = V0;
    for(const it of items){ if(time < it.t0 - FLY) return prev; if(time < it.t0) return d3.interpolateZoom(prev, it.view)(ease((time - it.t0 + FLY) / FLY)); if(time < it.t0 + it.dur + AFTER) return it.view; prev = it.view; }
    if(time < outro + FLY) return d3.interpolateZoom(prev, V0)(ease((time - outro) / FLY));
    return V0;
  }
  function draw(ctx, time){
    ctx.fillStyle = "#FAFAF9"; ctx.fillRect(0,0,VW,VH);
    // header
    ctx.fillStyle = "#6E6E6C"; ctx.font = `500 26px ${MONO}`; ctx.textBaseline = "alphabetic";
    if(ctx.letterSpacing !== undefined) ctx.letterSpacing = "6px";
    ctx.fillText("WAYPOINT · RUTE PERJALANAN", MX, 150);
    if(ctx.letterSpacing !== undefined) ctx.letterSpacing = "0px";
    ctx.fillStyle = "#141414"; ctx.font = `400 104px ${SERIF}`; ctx.fillText(fitText(ctx, t.name || "Trip", VW-2*MX), MX, 270);
    ctx.fillStyle = "#6E6E6C"; ctx.font = `400 34px ${SANS}`;
    ctx.fillText([dateTxt, `${places.length} tempat`].filter(Boolean).join("  ·  "), MX, 335);
    // km pill counts up as the route is travelled
    const cur = items.find(it => time >= it.t0 - FLY && time < it.t0 + it.dur + AFTER);
    let kmNow = items.filter(it => time >= it.t0 + it.dur).reduce((s,it)=>s+legKm(it.l),0);
    if(cur && time >= cur.t0 && time < cur.t0 + cur.dur) kmNow += legKm(cur.l) * ease((time-cur.t0)/cur.dur);
    if(time >= outro) kmNow = kmAll;
    const pill = fmtKm(kmNow); ctx.font = `500 32px ${MONO}`; const pw = ctx.measureText(pill).width + 48;
    ctx.fillStyle = "#141414"; roundRect(ctx, MX, 375, pw, 60, 30); ctx.fill(); ctx.fillStyle = "#FAFAF9"; ctx.fillText(pill, MX+24, 416);
    // map card, seen through the camera
    const [vx, vy, vw] = camera(time); const k = MW / vw;
    const S = p => [(p[0]-vx)*k + CX, (p[1]-vy)*k + CY0];
    ctx.save(); roundRect(ctx, MX, MY, MW, MH, 28); ctx.clip();
    ctx.fillStyle = "#F3F3F1"; ctx.fillRect(MX, MY, MW, MH);
    ctx.save(); ctx.translate(CX - vx*k, CY0 - vy*k); ctx.scale(k, k);
    ctx.lineWidth = 1.2 / k; ctx.strokeStyle = "#D2D2CE";
    for(const c of countries){ ctx.fillStyle = visited.has(c.id) ? "#D6E0E8" : "#E4E4E1"; ctx.fill(c.p); ctx.stroke(c.p); }
    const LW = 2.4 / k; ctx.lineCap = "round"; ctx.lineJoin = "round";
    for(const it of items){ if(time < it.t0) continue; const u = Math.min(1, (time - it.t0) / it.dur); const parts = u >= 1 ? it.parts : partial(it.parts, ease(u));
      const p2 = new Path2D(dOf(parts));
      if(it.m.ties){ ctx.save(); ctx.strokeStyle = it.m.color; ctx.lineWidth = it.m.w*3.2*LW; ctx.lineCap = "butt"; ctx.setLineDash([1.2*LW, 6*LW]); ctx.stroke(p2); ctx.restore(); }
      ctx.strokeStyle = it.m.color; ctx.lineWidth = it.m.w * LW; ctx.setLineDash(it.m.dash ? it.m.dash.split(" ").map(x=>+x*LW) : []); ctx.stroke(p2); ctx.setLineDash([]); }
    ctx.restore();
    // stops + labels (a place appears once the route reaches it)
    const shown = new Set(); if(items[0]) shown.add(items[0].l.from.name);
    items.forEach(it => { if(time >= it.t0) shown.add(it.l.from.name); if(time >= it.t0 + it.dur) shown.add(it.l.to.name); });
    const boxes = [];
    for(const p of places){ if(!shown.has(p.name)) continue; const q = proj([p.lon,p.lat]); if(!q) continue; const xy = S(q);
      ctx.beginPath(); ctx.arc(xy[0], xy[1], 10, 0, Math.PI*2); ctx.fillStyle = "#fff"; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = "#141414"; ctx.stroke();
      ctx.font = `600 30px ${SANS}`; const label = fitText(ctx, p.name, 360); const w = ctx.measureText(label).width;
      const right = xy[0] + 20 + w < MX + MW - 20; const x = right ? xy[0] + 20 : xy[0] - 20 - w, y = xy[1] - 14;
      const box = [x-4, y-30, x+w+4, y+8]; if(boxes.some(b => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue; boxes.push(box);
      ctx.lineWidth = 9; ctx.strokeStyle = "#F3F3F1"; ctx.strokeText(label, x, y); ctx.fillStyle = "#141414"; ctx.fillText(label, x, y); }
    // the vehicle travelling the current leg
    if(cur && time >= cur.t0 && cur.main.length > 1){ const u = Math.min(1, (time - cur.t0) / cur.dur); const [x0,y0,ang] = pointAt(cur.main, cur.cum, Math.max(0.001, ease(u))); const [x,y] = S([x0,y0]);
      ctx.save(); ctx.translate(x, y); ctx.shadowColor = "rgba(0,0,0,.18)"; ctx.shadowBlur = 12; ctx.shadowOffsetY = 3;
      ctx.beginPath(); ctx.arc(0,0,34,0,Math.PI*2); ctx.fillStyle = "#fff"; ctx.fill(); ctx.shadowColor = "transparent"; ctx.lineWidth = 3.5; ctx.strokeStyle = cur.m.color; ctx.stroke();
      if(cur.m.rotate) ctx.rotate((ang+90)*Math.PI/180); else if(Math.abs(ang) > 90) ctx.scale(-1,1);
      ctx.scale(1.6,1.6); ctx.translate(-12,-12); ctx.fillStyle = cur.m.color; ctx.fill(icons[cur.l.mode] || icons.car); ctx.restore(); }
    ctx.restore();
    ctx.lineWidth = 2; ctx.strokeStyle = "#E8E8E6"; roundRect(ctx, MX, MY, MW, MH, 28); ctx.stroke();
    // caption under the map: the leg being travelled, then the summary
    const CY = MY + MH + 90;
    if(cur && time < outro){
      ctx.save(); ctx.translate(MX, CY - 52); ctx.beginPath(); ctx.arc(36,36,36,0,Math.PI*2); ctx.fillStyle = "#F0F0EE"; ctx.fill(); ctx.translate(16,16); ctx.scale(1.66,1.66); ctx.fillStyle = cur.m.color; ctx.fill(icons[cur.l.mode] || icons.car); ctx.restore();
      ctx.fillStyle = "#141414"; ctx.font = `400 60px ${SERIF}`; ctx.fillText(fitText(ctx, `${cur.l.from.name} → ${cur.l.to.name}`, VW - 2*MX - 100), MX + 100, CY);
      ctx.fillStyle = "#6E6E6C"; ctx.font = `400 32px ${SANS}`; ctx.fillText(fitText(ctx, [cur.m.label, fmtKm(legKm(cur.l)), cur.l.date ? fmtDate(cur.l.date) : "", cur.l.note || ""].filter(Boolean).join("  ·  "), VW - 2*MX - 100), MX + 100, CY + 52);
    } else if(time >= outro){
      ctx.fillStyle = "#141414"; ctx.font = `400 60px ${SERIF}`; ctx.fillText(`${fmtKm(kmAll)} perjalanan`, MX, CY);
      let x = MX, y = CY + 50; ctx.font = `400 30px ${SANS}`;
      for(const [m,d] of modeTotals(legs)){ const txt = `${MODES[m].label} ${fmtKm(d)}`; const w = ctx.measureText(txt).width + 84; if(x + w > VW - MX){ x = MX; y += 74; }
        ctx.fillStyle = "#F0F0EE"; roundRect(ctx, x, y, w, 60, 30); ctx.fill();
        ctx.save(); ctx.translate(x+18, y+12); ctx.scale(1.5,1.5); ctx.fillStyle = MODES[m].color; ctx.fill(icons[m]); ctx.restore();
        ctx.fillStyle = "#6E6E6C"; ctx.fillText(txt, x + 64, y + 41); x += w + 14; }
    }
    ctx.fillStyle = "#A0A09E"; ctx.font = `400 26px ${SANS}`; ctx.textAlign = "center"; ctx.fillText("Dibuat dengan Waypoint", VW/2, VH - 60); ctx.textAlign = "start";
  }
  return { draw, total };
}
async function makeVideo(t){
  const legs = legsOf(t); if(!legs.length) return;
  const mime = pickMime();
  const canvas = document.createElement("canvas"); canvas.width = VW; canvas.height = VH;
  if(mime === null || !canvas.captureStream){ WP.toast("Browser ini belum bisa merekam video. Coba buka di Safari atau Chrome terbaru."); return; }
  try{ await Promise.all([document.fonts.load(`400 104px "Instrument Serif"`), document.fonts.load(`600 30px "DM Sans"`), document.fonts.load(`500 26px "DM Mono"`)]); }catch(e){}
  const scene = videoScene(t); const ctx = canvas.getContext("2d");
  const ov = document.createElement("div"); ov.className = "rt-vid";
  ov.innerHTML = `<div class="rt-vbox"><div class="rt-vprev"></div><div class="rt-vtxt"><b>Merekam video…</b><span id="rtVProg">Biarkan layar tetap terbuka</span></div><div class="meter"><i id="rtVBar" style="width:0%"></i></div><div class="row" id="rtVActs"><button class="btn ghost small" id="rtVCancel">Batal</button></div></div>`;
  document.body.appendChild(ov); canvas.className = "rt-vcanvas"; $(".rt-vprev", ov).appendChild(canvas);
  scene.draw(ctx, 0);
  const stream = canvas.captureStream(30);
  let rec; try{ rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 6_000_000 } : { videoBitsPerSecond: 6_000_000 }); }catch(e){ try{ rec = new MediaRecorder(stream); }catch(e2){ ov.remove(); WP.toast("Perekaman video gagal dimulai di browser ini."); return; } }
  const chunks = []; rec.ondataavailable = e => { if(e.data && e.data.size) chunks.push(e.data); };
  let cancelled = false, raf = 0;
  $("#rtVCancel", ov).onclick = () => { cancelled = true; cancelAnimationFrame(raf); try{ rec.stop(); }catch(e){} ov.remove(); };
  const stopped = new Promise(res => { rec.onstop = res; });
  rec.start(500);
  const start = performance.now();
  await new Promise(res => { const step = now => { if(cancelled) return res(); const time = (now - start) / 1000;
      scene.draw(ctx, Math.min(time, scene.total)); $("#rtVBar", ov).style.width = Math.min(100, time/scene.total*100) + "%";
      $("#rtVProg", ov).textContent = `${Math.min(Math.ceil(time), Math.ceil(scene.total))} dari ${Math.ceil(scene.total)} detik · biarkan layar tetap terbuka`;
      if(time < scene.total + 0.4) raf = requestAnimationFrame(step); else res(); }; raf = requestAnimationFrame(step); });
  if(cancelled) return;
  rec.stop(); await stopped;
  const type = (rec.mimeType || mime || "video/webm").split(";")[0]; const ext = type.includes("mp4") ? "mp4" : "webm";
  const blob = new Blob(chunks, { type });
  const fname = `rute-${(t.name || "trip").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"") || "trip"}.${ext}`;
  const file = new File([blob], fname, { type });
  const url = URL.createObjectURL(blob);
  $(".rt-vprev", ov).innerHTML = `<video src="${url}" autoplay loop muted playsinline></video>`;
  $(".rt-vtxt", ov).innerHTML = `<b>Video siap</b><span>${Math.round(scene.total)} detik · ${(blob.size/1048576).toFixed(1).replace(".", ",")} MB · ${ext.toUpperCase()}</span>`;
  $(".meter", ov).remove();
  const canShare = !!(navigator.canShare && navigator.canShare({ files: [file] }));
  $("#rtVActs", ov).innerHTML = `${canShare ? `<button class="btn primary" id="rtVShare">Simpan ke Foto / Bagikan</button>` : ""}<a class="btn ${canShare ? "ghost" : "primary"}" id="rtVDl" href="${url}" download="${esc(fname)}">Unduh</a><button class="btn ghost" id="rtVClose">Tutup</button>`;
  if(canShare) $("#rtVShare", ov).onclick = async () => { try{ await navigator.share({ files: [file], title: t.name || "Rute perjalanan" }); }catch(e){} };
  $("#rtVClose", ov).onclick = () => { ov.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); };
}

/* ---------- trip sheet section ---------- */
function legRow(l, i){
  const m = MODES[l.mode] || MODES.car; const d = legKm(l);
  if(l.mode === "plane") return `<button class="rt-ticket" data-leg="${l.id}"><div class="lab"><span>${esc(fmtDate(l.date) || "Penerbangan")}</span><span>${esc(l.note || "Pesawat")}</span></div>
    <div class="ends"><b>${esc(l.from.name)}</b><span class="mid"><span></span>${icon("plane", 16, "var(--accent)")}<span></span></span><b>${esc(l.to.name)}</b></div>
    <div class="meta">${fmtKm(d)} lewat udara</div></button>`;
  return `<button class="rt-leg" data-leg="${l.id}"><span class="ib" style="color:${m.color}">${icon(l.mode, 18, m.color)}</span>
    <span class="tx"><span class="pl">${esc(l.from.name)}<i>→</i>${esc(l.to.name)}</span><span class="mt">${m.label} · ${fmtKm(d)}${l.date ? " · " + fmtDate(l.date) : ""}${l.note ? " · " + esc(l.note) : ""}</span></span><span class="chev"></span></button>`;
}
function modeTotals(legs){ const m = new Map(); for(const l of legs) m.set(l.mode, (m.get(l.mode)||0) + legKm(l)); return [...m.entries()].sort((a,b)=>b[1]-a[1]); }
function mountTrip(t, sh){
  const host = $("#tRoute", sh); if(!host) return;
  const legs = legsOf(t); const total = legs.reduce((s,l)=>s+legKm(l),0);
  const nPlaces = placesOf(legs).length;
  const photoLoc = WP.S.photos.filter(p => p.tripId === t.id && p.lat != null).length;
  const [r0, r1] = tripRange(t); const tlStops = timelineStopsIn(r0, r1).length;
  const hasLoc = photoLoc + tlStops >= 2;
  const srcTxt = [photoLoc ? `${photoLoc} foto berlokasi` : "", tlStops ? `${tlStops} titik Timeline` : ""].filter(Boolean).join(" dan ");
  host.innerHTML = `<div class="rt-card">
    <div class="rt-maphead"><span class="t">Rute perjalanan</span>${legs.length ? `<span class="rt-pill">${fmtKm(total)}</span>` : ""}</div>
    ${legs.length ? `<svg class="rt-map" aria-label="Peta rute trip"></svg>
      <div class="rt-foot"><span class="sum">${nPlaces} tempat · ${legs.length} perjalanan</span><button class="btn small ghost" data-rt="play">▶ Putar</button><button class="btn small ghost" data-rt="video">Simpan video</button></div>
      <div class="rt-foot" style="border-top:0;padding-top:0"><div class="rt-modes">${modeTotals(legs).map(([m,d])=>`<span class="rt-mchip">${icon(m, 14, MODES[m].color)}${MODES[m].label} ${fmtKm(d)}</span>`).join("")}</div></div>`
    : `<div class="rt-empty">Gambar rute trip ini di peta: pesawat lewat udara, kapal lewat laut, mobil atau motor lewat darat. ${hasLoc ? `Waypoint bisa menyusunnya otomatis dari ${srcTxt}.` : r0 ? "Belum ada lokasi foto atau rekaman Timeline di tanggal ini. Nyalakan perekaman di tab Timeline saat bepergian, atau tambahkan perjalanan sendiri." : "Isi tanggal trip di bawah agar rute bisa disusun otomatis dari rekaman Timeline, atau tambahkan perjalanan sendiri."}</div>`}
  </div>
  ${legs.length ? `<div class="rt-legs">${legs.map(legRow).join("")}</div>` : ""}
  <div class="rt-dates"><label class="f">Tanggal mulai<input class="inp" type="date" id="rtD0" value="${esc(r0||"")}"></label><label class="f">Tanggal selesai<input class="inp" type="date" id="rtD1" value="${esc(r1||"")}"></label></div>
  <div class="row"><button class="btn small primary" data-rt="add">+ Tambah perjalanan</button>${hasLoc ? `<button class="btn small ghost" data-rt="auto">${legs.length ? "Susun ulang otomatis" : "Susun otomatis"}</button>` : ""}</div>
  <div id="rtConfirm"></div>`;
  const setDates = async () => { let a = $("#rtD0", host).value || null, b = $("#rtD1", host).value || null;
    if(a && b && b < a) [a, b] = [b, a]; t.start = a; t.end = b; await saveTrip(t); mountTrip(t, sh); };
  $("#rtD0", host).addEventListener("change", setDates); $("#rtD1", host).addEventListener("change", setDates);
  let rm = null;
  if(legs.length){ requestAnimationFrame(() => { rm = routeMap($(".rt-map", host), legs, { animate: true }); }); }
  host.onclick = async ev => {
    const lb = ev.target.closest("[data-leg]"); if(lb){ editLeg(t, legs.find(l=>l.id===lb.dataset.leg), () => mountTrip(t, sh)); return; }
    const b = ev.target.closest("[data-rt]"); if(!b) return; const act = b.dataset.rt;
    if(act === "play"){ rm?.stop(); rm?.play(); }
    if(act === "video"){ rm?.stop(); makeVideo(t); }
    if(act === "add"){ const last = legs.at(-1); editLeg(t, null, () => mountTrip(t, sh), last ? { from: last.to, date: last.date } : {}); }
    if(act === "auto"){
      const run = async () => { b.disabled = true; const old = b.textContent;
        const legsNew = await autoLegs(t, msg => { b.textContent = msg; });
        b.disabled = false; b.textContent = old;
        if(!legsNew.length){ WP.toast("Belum cukup lokasi berbeda di foto trip ini untuk membuat rute."); return; }
        t.legs = legsNew; await saveTrip(t); mountTrip(t, sh); drawMain(); WP.toast(`${legsNew.length} perjalanan disusun. Ketuk salah satunya untuk mengganti kendaraan.`); };
      if(legs.length){ $("#rtConfirm", host).innerHTML = `<div class="confirm">Ganti ${legs.length} perjalanan yang ada dengan susunan otomatis? <button class="btn danger small" id="rtYes">Ya, ganti</button><button class="btn ghost small" id="rtNo">Batal</button></div>`;
        $("#rtNo", host).onclick = () => { $("#rtConfirm", host).innerHTML = ""; }; $("#rtYes", host).onclick = () => { $("#rtConfirm", host).innerHTML = ""; run(); }; }
      else run();
    }
  };
}

/* ---------- edit one leg ---------- */
function editLeg(t, leg, done, preset={}){
  const isNew = !leg;
  const L = leg ? JSON.parse(JSON.stringify(leg)) : { id: uid(), mode: "plane", from: preset.from || null, to: null, date: preset.date || "", note: "" };
  const known = placesOf(legsOf(t));
  const placeBtn = (k, label) => `<label class="f">${label}<button type="button" class="inp rt-place" data-pick="${k}"><span class="v ${L[k]?"":"ph"}">${L[k] ? esc(L[k].name) : "Pilih tempat"}</span><span>⌕</span></button></label>`;
  const body = `<div class="rt-mode-grid" role="group" aria-label="Kendaraan">${ORDER.map(m=>`<button type="button" class="rt-mode" data-mode="${m}" aria-pressed="${L.mode===m}">${icon(m, 22, MODES[m].color)}${MODES[m].label}</button>`).join("")}</div>
    ${placeBtn("from","Dari")}${placeBtn("to","Ke")}
    <div class="row" style="flex-wrap:nowrap"><label class="f" style="flex:1">Tanggal<input class="inp" type="date" id="lgDate" value="${esc(L.date||"")}"></label></div>
    <label class="f">Catatan <span style="font-size:12px">(no. penerbangan, kursi, nama kapal…)</span><input class="inp" id="lgNote" value="${esc(L.note||"")}" placeholder="Contoh: TK 57 · kursi 14A"></label>
    <div class="note" id="lgInfo"></div>
    <div class="row"><button class="btn primary" id="lgSave">${isNew ? "Tambahkan" : "Simpan"}</button>${isNew ? "" : `<button class="btn ghost small" id="lgUp">↑ Naikkan</button><button class="btn ghost small" id="lgDown">↓ Turunkan</button>`}</div>
    ${isNew ? "" : `<div id="lgDelWrap" class="row"><button class="btn danger small" id="lgDel">Hapus perjalanan ini</button></div>`}`;
  const sh = WP.sheet(isNew ? "Tambah perjalanan" : "Ubah perjalanan", body, esc(t.name));
  const info = () => { const el = $("#lgInfo", sh); if(L.from && L.to){ const d = km(L.from, L.to); el.textContent = `Jarak garis lurus ${fmtKm(d)}. ${MODES[L.mode].road ? "Jalur darat mengikuti jalan bila tersedia." : MODES[L.mode].arc ? "Digambar melengkung lewat udara." : MODES[L.mode].wave ? "Digambar lewat laut." : ""}`; } else el.textContent = ""; };
  info();
  sh.addEventListener("click", async ev => {
    const mb = ev.target.closest("[data-mode]"); if(mb){ L.mode = mb.dataset.mode; sh.querySelectorAll("[data-mode]").forEach(x=>x.setAttribute("aria-pressed", x===mb)); info(); return; }
    const pb = ev.target.closest("[data-pick]"); if(pb){ const k = pb.dataset.pick; pickPlace(known, k==="from" ? "Berangkat dari" : "Tiba di", p => { L[k] = p; pb.querySelector(".v").textContent = p.name; pb.querySelector(".v").classList.remove("ph");
      if(L.from && L.to && isNew && !L._modeTouched) { const g = guessMode(L.from, L.to, 0); L.mode = g; sh.querySelectorAll("[data-mode]").forEach(x=>x.setAttribute("aria-pressed", x.dataset.mode===g)); } info(); }); return; }
  });
  sh.querySelectorAll("[data-mode]").forEach(x => x.addEventListener("click", () => { L._modeTouched = true; }));
  $("#lgSave", sh).onclick = async () => {
    if(!L.from || !L.to){ WP.toast("Pilih tempat asal dan tujuan dulu."); return; }
    L.date = $("#lgDate", sh).value; L.note = $("#lgNote", sh).value.trim(); delete L._modeTouched;
    const btn = $("#lgSave", sh); btn.disabled = true;
    const moved = !leg || leg.from.lat !== L.from.lat || leg.from.lon !== L.from.lon || leg.to.lat !== L.to.lat || leg.to.lon !== L.to.lon || leg.mode !== L.mode;
    if(moved){ if(MODES[L.mode].road){ btn.textContent = "Menyusun jalur…"; await shapeLeg(L); } else { L.geo = null; L.roadKm = null; } }
    L.auto = false;
    t.legs = legsOf(t).slice(); const ix = t.legs.findIndex(x=>x.id===L.id);
    if(ix >= 0) t.legs[ix] = L; else t.legs.push(L);
    await saveTrip(t); WP.closeSheet(); done(); drawMain();
  };
  const move = async dir => { const arr = legsOf(t).slice(); const i = arr.findIndex(x=>x.id===L.id), j = i + dir; if(i < 0 || j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; t.legs = arr; await saveTrip(t); WP.closeSheet(); done(); drawMain(); };
  if(!isNew){ $("#lgUp", sh).onclick = () => move(-1); $("#lgDown", sh).onclick = () => move(1);
    $("#lgDel", sh).onclick = () => { $("#lgDelWrap", sh).innerHTML = `<div class="confirm">Hapus perjalanan ini dari rute?<button class="btn danger small" id="lgDelYes">Ya, hapus</button><button class="btn ghost small" id="lgDelNo">Batal</button></div>`;
      $("#lgDelNo", sh).onclick = () => { $("#lgDelWrap", sh).innerHTML = ""; };
      $("#lgDelYes", sh).onclick = async () => { t.legs = legsOf(t).filter(x=>x.id!==L.id); await saveTrip(t); WP.closeSheet(); done(); drawMain(); }; }; }
}
function pickPlace(known, title, cb){
  const body = `<div class="cp-search"><input class="inp" id="plQ" type="search" placeholder="Cari kota, bandara, pelabuhan…" autocomplete="off" enterkeyhint="search"></div>
    <div id="plHere"></div><div class="rt-results" id="plRes">${known.length ? `<div class="cp-group">Tempat di trip ini</div>` + known.map((p,i)=>`<button class="rt-res" data-k="${i}"><b>${esc(p.name)}</b><span>${p.lat.toFixed(3)}, ${p.lon.toFixed(3)}</span></button>`).join("") : ""}</div>`;
  const sh = WP.sheet(title, body); sh.classList.add("cp-scrim");
  let results = []; const q = $("#plQ", sh); setTimeout(()=>q.focus(), 200);
  const here = $("#plHere", sh);
  if("geolocation" in navigator){ here.innerHTML = `<button class="rt-res" id="plGps"><b>📍 Lokasi saya sekarang</b><span>Pakai GPS HP</span></button>`;
    $("#plGps", sh).onclick = () => { $("#plGps b", sh).textContent = "Mencari lokasi…"; navigator.geolocation.getCurrentPosition(async pos => { const lat = +pos.coords.latitude.toFixed(5), lon = +pos.coords.longitude.toFixed(5); const name = await nameAt(lat, lon); WP.closeSheet(); cb({ name, lat, lon }); }, () => { WP.toast("Lokasi tidak bisa dibaca. Coba cari nama tempatnya."); }, { enableHighAccuracy:true, timeout:15000, maximumAge:60000 }); }; }
  let tmr, seq = 0;
  q.addEventListener("input", () => { clearTimeout(tmr); const v = q.value.trim(); if(v.length < 2) return; tmr = setTimeout(async () => { const my = ++seq;
    $("#plRes", sh).innerHTML = `<div class="cp-empty">Mencari…</div>`;
    try{ results = await searchPlaces(v); if(my !== seq) return;
      $("#plRes", sh).innerHTML = results.length ? results.map((p,i)=>`<button class="rt-res" data-r="${i}"><b>${esc(p.name)}</b><span>${esc(p.sub)}</span></button>`).join("") : `<div class="cp-empty">Tidak ketemu. Coba ejaan lain atau nama kota terdekat.</div>`; }
    catch(e){ if(my === seq) $("#plRes", sh).innerHTML = `<div class="cp-empty">Pencarian butuh internet. Coba lagi saat online.</div>`; } }, 350); });
  sh.addEventListener("click", ev => { const r = ev.target.closest("[data-r]"), k = ev.target.closest("[data-k]");
    if(r){ const p = results[+r.dataset.r]; WP.closeSheet(); cb({ name:p.name, lat:p.lat, lon:p.lon }); }
    if(k){ const p = known[+k.dataset.k]; WP.closeSheet(); cb({ ...p }); } });
}

/* ---------- main world map overlay ---------- */
let showMain = (() => { try{ return localStorage.getItem("wp-rt-main") !== "0"; }catch(e){ return true; } })();
let mainHandles = [], mainStops = null;
function drawMain(){
  const g = WP.gRoutes; if(!g) return; g.selectAll("*").remove(); mainHandles = [];
  const btn = $("#rtToggle"); const legs = WP.S.demo ? [] : WP.S.trips.flatMap(t => legsOf(t));
  if(btn){ btn.hidden = !legs.length; btn.setAttribute("aria-pressed", showMain); }
  if(!showMain || !legs.length) return;
  const k = WP.curK;
  mainHandles = legs.map(l => { const h = drawLeg(g, l, WP.projection, k); h.grow(1); return h; });
  mainStops = g.append("g");
  placesOf(legs).forEach(p => { const xy = WP.projection([p.lon,p.lat]); if(xy) mainStops.append("circle").attr("class","rt-stop").attr("cx", xy[0]).attr("cy", xy[1]).attr("r", 2.2/k).style("stroke-width","1.2px"); });
}
function rescaleMain(k){ mainHandles.forEach(h => h.setK(k)); mainStops?.selectAll("circle").attr("r", 2.2/k);
  // hide vehicles that would sit on top of each other at this zoom
  const seen = []; mainHandles.forEach(h => { const m = /translate\(([-\d.]+),([-\d.]+)\)/.exec(h.veh.attr("transform") || ""); if(!m) return; const x = +m[1]*k, y = +m[2]*k;
    const hit = h.short || seen.some(s => Math.hypot(s[0]-x, s[1]-y) < 26); h.veh.attr("display", hit ? "none" : null); if(!hit) seen.push([x,y]); }); }
function addToggle(){
  const box = $(".mapbtns"); if(!box || $("#rtToggle")) return;
  const b = document.createElement("button"); b.className = "iconbtn"; b.id = "rtToggle"; b.setAttribute("aria-label", "Tampilkan rute perjalanan"); b.hidden = true;
  b.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="5" cy="18" r="2.2"/><circle cx="19" cy="6" r="2.2"/><path d="M7 17c6-1 2-8 8-10" stroke-dasharray="2.5 2.5"/></svg>`;
  b.onclick = () => { showMain = !showMain; try{ localStorage.setItem("wp-rt-main", showMain ? "1" : "0"); }catch(e){} drawMain(); WP.toast(showMain ? "Rute ditampilkan di peta" : "Rute disembunyikan"); };
  box.appendChild(b);
}

/* ---------- statistics panel ---------- */
function renderStat(){
  const v = $("#moreView"); if(!v || WP.S.demo) return; $("#rtStat")?.remove();
  const legs = WP.S.trips.flatMap(t => legsOf(t)); if(!legs.length) return;
  const tot = modeTotals(legs); const all = tot.reduce((s,x)=>s+x[1],0); const max = tot[0][1] || 1;
  const earth = all / 40075;
  const el = document.createElement("div"); el.className = "panel"; el.id = "rtStat";
  el.innerHTML = `<h3>Jarak tempuh</h3><p>${fmtKm(all)} dari ${legs.length} perjalanan${earth >= 0.05 ? `, setara ${earth.toLocaleString("id-ID",{maximumFractionDigits:1})}× keliling bumi` : ""}.</p>
    <div class="rt-stat">${tot.map(([m,d])=>`<div class="r">${icon(m, 18, MODES[m].color)}<span>${MODES[m].label}</span><span class="bar"><i style="width:${Math.max(4, d/max*100)}%;background:${MODES[m].color}"></i></span><span class="n">${fmtKm(d)}</span></div>`).join("")}</div>`;
  const h = v.querySelector("h1"); if(h && h.nextElementSibling) h.nextElementSibling.after(el); else v.prepend(el);
}

WP.hooks.scale.push(k => rescaleMain(k));
WP.hooks.layout.push(() => drawMain());
WP.hooks.refresh.push(() => { drawMain(); renderStat(); });
addToggle(); drawMain(); renderStat();
window.WPRoutes = { mountTrip, routeMap, guessMode, autoLegs, tripStops, MODES, makeVideo, videoScene };
})();
