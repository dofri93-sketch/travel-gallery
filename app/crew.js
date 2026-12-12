/* Waypoint · Teman crew
   Crew friends by crew code or link, "ketemu di pelabuhan" (two ships in the same port on the same day),
   chat between friends, and ship itineraries shared by everyone on the same ship.
   Talks to /api (Cloudflare Pages Functions + D1). Without internet it shows the last known list.
   Needs window.WP and window.WPVoyage. */
(() => {
"use strict";
const WP = window.WP; if(!WP) return;
const $ = (s, r=document) => r.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pad2 = n => String(n).padStart(2,"0");
const MONTHS = ["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Agu","Sep","Okt","Nov","Des"];
const DAYS = ["Min","Sen","Sel","Rab","Kam","Jum","Sab"];
const fromKey = k => { const [y,m,d] = k.split("-").map(Number); return new Date(y, m-1, d); };
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`; };
const fmtDay = k => { const d = fromKey(k); return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`; };
const hm = t => { const d = new Date(t); return `${pad2(d.getHours())}.${pad2(d.getMinutes())}`; };
const fl = c => WP.flag ? WP.flag(c) : "";
const inDays = k => { const n = Math.round((fromKey(k) - fromKey(dayKey(Date.now()))) / 86400000); return n === 0 ? "hari ini" : n === 1 ? "besok" : n > 1 ? `${n} hari lagi` : ""; };
const fmtCode = c => c ? `WP-${c}` : "";

/* ---------- state, kept on the phone ---------- */
const LS = { get(k, d=null){ try{ const v = localStorage.getItem("wp-crew-"+k); return v ? JSON.parse(v) : d; }catch(e){ return d; } }, set(k, v){ try{ localStorage.setItem("wp-crew-"+k, JSON.stringify(v)); }catch(e){} } };
const C = { me: LS.get("me"), friends: LS.get("friends", []), meets: LS.get("meets", []), seenMeets: new Set(LS.get("seenMeets", [])), shared: null, busy: false, err: "" };
const joined = () => !!C.me?.token;

async function api(path, opt={}){
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 10000);
  try{
    const r = await fetch("/api/" + path, { method: opt.method || "GET", signal: ctl.signal, headers: { "content-type": "application/json", ...(C.me?.token ? { authorization: `Bearer ${C.me.token}` } : {}) }, body: opt.body ? JSON.stringify(opt.body) : undefined });
    const j = await r.json().catch(() => ({}));
    if(!r.ok) throw Object.assign(new Error(j.error || "Gagal"), { status: r.status });
    return j;
  } finally { clearTimeout(t); }
}

/* ---------- sync ---------- */
function profileFromContract(){
  const k = window.WPVoyage?.contract?.(); return { name: C.me?.name, role: C.me?.role || "", ship: k?.ship || "", line: k?.line || "", k_on: k?.on || "", k_off: k?.off || "" };
}
async function syncProfile(){ if(!joined() || !navigator.onLine) return; try{ await api("me", { method: "PUT", body: profileFromContract() }); }catch(e){} }
async function shareItin(k){ if(!joined() || !k?.ship || !k.itin?.length || !navigator.onLine) return; try{ await syncProfile(); await api("itin", { method: "POST", body: { ship: k.ship, rows: k.itin } }); }catch(e){} }
async function refresh(quiet=true){
  if(!joined() || !navigator.onLine || C.busy) return; C.busy = true;
  try{
    const f = await api("friends"); C.friends = f.friends; LS.set("friends", C.friends);
    if(f.me){ Object.assign(C.me, { code: f.me.code, name: f.me.name, role: f.me.role, hidden: !!f.me.hidden }); LS.set("me", C.me); }
    const m = await api("meets"); C.meets = m.meets; LS.set("meets", C.meets);
    // a new meet-up: say it once
    const fresh = C.meets.filter(x => x.d && !C.seenMeets.has(`${x.friend.id}|${x.d}`));
    if(fresh.length && !quiet){ const x = fresh[0]; WP.toast(`${x.friend.name} juga di ${x.port.name}, ${fmtDay(x.d)}`); }
    fresh.forEach(x => C.seenMeets.add(`${x.friend.id}|${x.d}`)); LS.set("seenMeets", [...C.seenMeets]);
    await checkShared();
    C.err = "";
  }catch(e){ C.err = e.status === 401 ? "Akun crew tidak dikenali lagi. Gabung ulang." : ""; if(e.status === 401){ C.me = null; LS.set("me", null); } }
  finally{ C.busy = false; paintBadge(); paint(); }
}
// a ship's itinerary from other crew on the same ship
async function checkShared(){
  const k = window.WPVoyage?.contract?.(); C.shared = null; if(!k?.ship) return;
  try{ const r = await api("itin?ship=" + encodeURIComponent(k.ship)); const today = dayKey(Date.now());
    const theirs = (r.rows || []).filter(x => x.d >= (k.on || "") && (!k.off || x.d <= k.off));
    const mineDays = new Set((k.itin || []).map(x => x.d)); const extra = theirs.filter(x => !mineDays.has(x.d) && x.d >= today);
    if(extra.length) C.shared = { rows: theirs, extra: extra.length, ports: theirs.filter(x=>!x.sea).length };
  }catch(e){}
}
// a new contract: take the ship's itinerary that other crew already entered, for the contract's dates (no account needed)
async function autoItin(k){
  if(!k?.ship || !navigator.onLine) return 0;
  try{ const r = await api("itin?ship=" + encodeURIComponent(k.ship));
    const theirs = (r.rows || []).filter(x => x.d >= (k.on || "") && (!k.off || x.d <= k.off)); if(!theirs.length) return 0;
    const byD = new Map((k.itin || []).map(x => [x.d, x])); let added = 0;
    for(const x of theirs){ if(byD.has(x.d)) continue; added++; byD.set(x.d, x.sea ? { d: x.d, port: null, sea: true } : { d: x.d, port: { k: x.port_k, name: x.port_name, cc: x.cc, lat: x.lat, lon: x.lon, kind: "port" }, arr: x.arr || "", dep: x.dep || "" }); }
    if(!added) return 0;
    const rows = [...byD.values()].sort((a,b)=>a.d.localeCompare(b.d)); await window.WPVoyage.setItin(k, rows);
    return rows.filter(x => x.port).length;
  }catch(e){ return 0; }
}
function useShared(){
  const k = window.WPVoyage?.contract?.(); if(!k || !C.shared) return;
  const rows = C.shared.rows.map(x => x.sea ? { d: x.d, port: null, sea: true } : { d: x.d, port: { k: x.port_k, name: x.port_name, cc: x.cc, lat: x.lat, lon: x.lon, kind: "port" }, arr: x.arr || "", dep: x.dep || "" });
  const byD = new Map((k.itin || []).map(r => [r.d, r])); rows.forEach(r => { if(!byD.has(r.d)) byD.set(r.d, r); });
  window.WPVoyage.setItin(k, [...byD.values()].sort((a,b)=>a.d.localeCompare(b.d)));
  C.shared = null; WP.toast("Itinerary kapal dipakai"); paint();
}

/* ---------- UI ---------- */
const css = document.createElement("style");
css.textContent = `
.cw-code{display:flex;align-items:center;justify-content:space-between;gap:10px;background:var(--chip);border-radius:10px;padding:10px 12px}
.cw-code b{font-family:var(--f-display);font-weight:400;font-size:24px;letter-spacing:.04em}
.cw-meet{display:flex;gap:10px;align-items:center;padding:10px 0;border-bottom:1px solid var(--line)}
.cw-meet .fl{font-size:22px;width:28px;text-align:center;flex:none}
.cw-meet .grow{flex:1;min-width:0}
.cw-meet b{display:block;font-weight:600}
.cw-meet small{color:var(--muted);font-size:13px}
.cw-fr{display:flex;gap:12px;align-items:center;padding:11px 2px;border:0;border-bottom:1px solid var(--line);background:none;width:100%;text-align:left;font:inherit;color:inherit}
.cw-av{width:36px;height:36px;border-radius:50%;background:var(--v1);color:var(--v4);display:grid;place-items:center;font-weight:600;flex:none}
.cw-fr .grow{flex:1;min-width:0}
.cw-fr b{display:block;font-weight:600}
.cw-fr small{color:var(--muted);font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
.cw-badge{min-width:20px;height:20px;border-radius:10px;background:var(--accent);color:var(--accent-ink);font-size:12px;font-weight:600;display:grid;place-items:center;padding:0 6px}
nav.tabs [data-tab="voyage"]{position:relative}
nav.tabs [data-tab="voyage"].cw-dot::after{content:"";position:absolute;top:6px;right:calc(50% - 18px);width:8px;height:8px;border-radius:50%;background:var(--accent);box-shadow:0 0 0 2px var(--surface)}
.cw-chat{display:flex;flex-direction:column;gap:6px;min-height:40vh;max-height:56vh;overflow:auto;padding:4px 0 8px}
.cw-msg{max-width:80%;padding:8px 12px;border-radius:14px;line-height:1.4;font-size:15px;white-space:pre-wrap;word-wrap:break-word}
.cw-msg.me{align-self:flex-end;background:var(--accent);color:var(--accent-ink);border-bottom-right-radius:4px}
.cw-msg.them{align-self:flex-start;background:var(--chip);border-bottom-left-radius:4px}
.cw-msg small{display:block;font-size:11px;opacity:.7;margin-top:2px}
.cw-find{display:flex;align-items:center;gap:10px;width:100%;border:1px solid var(--line);background:var(--surface);border-radius:999px;padding:11px 16px;font:inherit;color:var(--muted);text-align:left;margin-bottom:12px}
.cw-find svg{flex:none}
.cw-sbar{display:flex;align-items:center;gap:8px;border:1px solid var(--line);border-radius:999px;padding:4px 6px 4px 14px;background:var(--surface)}
.cw-sbar input{flex:1;border:0;background:none;font:inherit;font-size:16px;padding:8px 0;outline:none;color:var(--ink)}
.cw-res{display:flex;flex-direction:column}
.cw-res .cw-fr small{white-space:normal}
.cw-ic{width:36px;height:36px;border-radius:50%;background:var(--chip);display:grid;place-items:center;flex:none;font-size:18px}
.cw-count{font-size:13px;color:var(--muted);text-align:center;padding:8px 0}
.cw-send{display:flex;gap:8px;align-items:flex-end}
.cw-send textarea{flex:1;min-height:44px;max-height:120px;resize:none}
`;
document.head.appendChild(css);

let host = null;
function mount(el){ host = el; paint(); if(joined() && navigator.onLine && Date.now() - (mount.last || 0) > 30000){ mount.last = Date.now(); refresh(); } }
const FIND = `<button class="cw-find" id="cwFind"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><span>Cari crew, kapal, atau pelabuhan</span></button>`;
function paint(){
  if(!host || !host.isConnected) return;
  if(!joined()){
    host.innerHTML = `${FIND}<div class="panel"><h3>Teman crew</h3><p>Lihat kapal teman, dapat kabar saat kalian sandar di pelabuhan yang sama, dan chat langsung. Cukup nama, tanpa email atau nomor HP.</p>
      ${LS.get("pendingCode") ? `<p class="note">Undangan dari ${esc(fmtCode(LS.get("pendingCode")))} menunggu. Gabung dulu untuk menerimanya.</p>` : ""}
      <div class="row"><button class="btn primary small" id="cwJoin">Gabung jaringan crew</button></div></div>`;
    $("#cwJoin", host).onclick = joinSheet; $("#cwFind", host).onclick = () => searchSheet(); return;
  }
  const ok = C.friends.filter(f => f.status === "ok"), inc = C.friends.filter(f => f.incoming), out = C.friends.filter(f => f.status === "pending" && !f.incoming);
  const meets = C.meets.filter(x => x.d), same = C.meets.filter(x => x.same);
  host.innerHTML = `${FIND}
    ${C.shared ? `<div class="panel"><h3>Itinerary dari crew lain</h3><p>Crew lain di ${esc(window.WPVoyage.contract()?.ship || "kapal ini")} sudah mengisi jadwal: ${C.shared.ports} pelabuhan, ${C.shared.extra} hari belum ada di itinerary di HP ini.</p><div class="row"><button class="btn primary small" id="cwUse">Pakai jadwal ini</button></div></div>` : ""}
    ${meets.length || same.length ? `<div class="panel"><h3>Ketemu di pelabuhan</h3>
      ${meets.slice(0, 6).map(x => `<div class="cw-meet"><span class="fl">${fl(x.port.cc)}</span><span class="grow"><b>${esc(x.friend.name)} juga di ${esc(x.port.name)}</b><small>${fmtDay(x.d)} · ${inDays(x.d)}${x.theirs?.arr || x.theirs?.dep ? ` · kapalnya ${esc(x.theirs.arr || "")}${x.theirs.dep ? `–${esc(x.theirs.dep)}` : ""}` : ""} · ${esc(x.friend.ship)}</small></span><button class="btn ghost small" data-chat="${x.friend.id}">Chat</button></div>`).join("")}
      ${same.map(x => `<div class="cw-meet"><span class="fl">🚢</span><span class="grow"><b>${esc(x.friend.name)} satu kapal</b><small>${esc(x.friend.ship)}</small></span><button class="btn ghost small" data-chat="${x.friend.id}">Chat</button></div>`).join("")}</div>` : ""}
    <div class="panel"><div class="vy-k"><h3>Teman crew</h3>${C.busy ? `<span class="note">memuat…</span>` : ""}</div>
      ${inc.map(f => `<div class="cw-meet"><span class="cw-av">${esc(f.name[0] || "?")}</span><span class="grow"><b>${esc(f.name)} ingin berteman</b><small>${esc([f.role, f.ship].filter(Boolean).join(" · ") || fmtCode(f.code))}</small></span><button class="btn primary small" data-acc="${f.id}">Terima</button><button class="btn ghost small" data-rej="${f.id}">Tolak</button></div>`).join("")}
      ${ok.length ? ok.map(f => `<button class="cw-fr" data-chat="${f.id}"><span class="cw-av">${esc(f.name[0] || "?")}</span><span class="grow"><b>${esc(f.name)}</b><small>${esc([f.role, f.ship].filter(Boolean).join(" · ") || "Belum isi kapal")}</small></span>${f.unread ? `<span class="cw-badge">${f.unread}</span>` : ""}</button>`).join("") : `<p class="note">Belum ada teman. Bagikan kode crew, atau masukkan kode teman.</p>`}
      ${out.length ? `<p class="note">Menunggu diterima: ${out.map(f => esc(f.name)).join(", ")}</p>` : ""}
      <div class="cw-code"><span><span class="note">Kode crew saya</span><br><b>${esc(fmtCode(C.me.code))}</b></span><button class="btn ghost small" id="cwShare">Bagikan</button></div>
      <div class="row"><button class="btn primary small" id="cwAdd">Tambah teman</button><button class="btn ghost small" id="cwRef">Perbarui</button></div>
      ${C.err ? `<p class="note" style="color:var(--warn)">${esc(C.err)}</p>` : !navigator.onLine ? `<p class="note">Tanpa internet: menampilkan data terakhir.</p>` : ""}
      <details class="note"><summary>Apa yang dikirim ke server?</summary><p style="margin:6px 0 0">Nama, jabatan, kapal, tanggal kontrak, itinerary kapal, daftar teman, dan chat. Foto, lokasi GPS, dan Timeline tetap di HP. Itinerary kapal bisa dilihat crew lain di kapal yang sama.</p>
        <label class="row" style="justify-content:space-between;flex-wrap:nowrap;margin:8px 0;color:var(--ink)"><span>Bisa ditemukan lewat pencarian</span><input type="checkbox" class="vy-switch" id="cwVis" ${C.me.hidden ? "" : "checked"}></label><button class="btn danger small" id="cwLeave" style="margin-top:8px">Keluar dan hapus akun crew</button></details></div>`;
  $("#cwUse", host)?.addEventListener("click", useShared);
  $("#cwShare", host).onclick = shareCode;
  $("#cwAdd", host).onclick = () => addSheet();
  $("#cwRef", host).onclick = () => refresh(false);
  $("#cwLeave", host).onclick = leave;
  $("#cwFind", host).onclick = () => searchSheet();
  $("#cwVis", host).onchange = async e => { C.me.hidden = !e.target.checked; LS.set("me", C.me); try{ await api("me", { method: "PUT", body: { hidden: C.me.hidden } }); }catch(err){ WP.toast(err.message); } };
  host.querySelectorAll("[data-chat]").forEach(b => b.onclick = () => openChat(C.friends.find(f => f.id === b.dataset.chat) || C.meets.find(x => x.friend.id === b.dataset.chat)?.friend));
  host.querySelectorAll("[data-acc]").forEach(b => b.onclick = async () => { try{ await api(`friends/${b.dataset.acc}/accept`, { method: "POST" }); refresh(); }catch(e){ WP.toast(e.message); } });
  host.querySelectorAll("[data-rej]").forEach(b => b.onclick = async () => { try{ await api(`friends/${b.dataset.rej}/remove`, { method: "POST" }); refresh(); }catch(e){ WP.toast(e.message); } });
}
function paintBadge(){ const t = $('nav.tabs [data-tab="voyage"]'); if(t) t.classList.toggle("cw-dot", C.friends.some(f => f.unread || f.incoming)); }

function joinSheet(){
  const sh = WP.sheet("Gabung jaringan crew", `<div style="display:flex;flex-direction:column;gap:12px">
    <label class="f">Nama panggilan<input class="inp" id="cwN" maxlength="40" placeholder="Nama yang dilihat teman" autocomplete="nickname"></label>
    <label class="f">Jabatan (boleh kosong)<input class="inp" id="cwR" maxlength="40" placeholder="Misalnya: Waiter, Bartender, Cabin Steward"></label>
    <p class="note" style="margin:0">Tidak perlu email atau nomor HP. Akun tersimpan di HP ini dan ikut di file cadangan Waypoint.</p>
    <div class="row"><button class="btn primary" id="cwGo">Gabung</button></div></div>`);
  sh.querySelector("#cwGo").onclick = async () => {
    const name = sh.querySelector("#cwN").value.trim(), role = sh.querySelector("#cwR").value.trim();
    if(name.length < 2){ WP.toast("Isi nama minimal 2 huruf"); return; }
    if(!navigator.onLine){ WP.toast("Perlu internet untuk gabung. Coba lagi saat ada sinyal atau Wi-Fi."); return; }
    try{ const r = await api("register", { method: "POST", body: { name } }); C.me = { id: r.id, token: r.token, code: r.code, name, role }; LS.set("me", C.me);
      await syncProfile(); const k = window.WPVoyage?.contract?.(); if(k?.itin?.length) shareItin(k);
      WP.closeSheet(); WP.toast(`Selamat datang, ${name}`);
      const pc = LS.get("pendingCode"); if(pc){ LS.set("pendingCode", null); await addFriend(pc); }
      refresh(); paint();
    }catch(e){ WP.toast(e.message || "Gagal gabung. Coba lagi."); }
  };
  setTimeout(() => sh.querySelector("#cwN").focus(), 250);
}
function addSheet(){
  const sh = WP.sheet("Tambah teman", `<div style="display:flex;flex-direction:column;gap:12px">
    <label class="f">Kode crew teman<input class="inp" id="cwC" placeholder="WP-XXXXX" autocapitalize="characters" autocomplete="off" style="letter-spacing:.06em"></label>
    <div class="row"><button class="btn primary" id="cwCgo">Kirim permintaan</button></div>
    <p class="note" style="margin:0">Atau minta teman membagikan link-nya. Membuka link itu langsung menambahkan teman.</p></div>`);
  sh.querySelector("#cwCgo").onclick = async () => { const code = sh.querySelector("#cwC").value.trim(); if(code.length < 4){ WP.toast("Isi kode crew teman"); return; } if(await addFriend(code)) WP.closeSheet(); };
  setTimeout(() => sh.querySelector("#cwC").focus(), 250);
}
async function addFriend(code){
  try{ const r = await api("friends", { method: "POST", body: { code } });
    WP.toast(r.status === "ok" ? `${r.friend.name} sekarang berteman` : `Permintaan terkirim ke ${r.friend.name}`); refresh(); return true;
  }catch(e){ WP.toast(e.status === 0 || !navigator.onLine ? "Perlu internet untuk menambah teman" : e.message); return false; }
}
async function shareCode(){
  const url = `${location.origin}${location.pathname}#crew=${C.me.code}`;
  const text = `Tambahkan aku di Waypoint, aplikasi untuk crew kapal. Kode crew: ${fmtCode(C.me.code)}`;
  try{ if(navigator.share){ await navigator.share({ title: "Waypoint", text, url }); return; } }catch(e){ if(e.name === "AbortError") return; }
  try{ await navigator.clipboard.writeText(`${text}\n${url}`); WP.toast("Link disalin"); }catch(e){ WP.toast(fmtCode(C.me.code)); }
}
async function leave(){
  if(!confirmLeave.armed){ confirmLeave.armed = true; WP.toast("Ketuk sekali lagi untuk menghapus akun crew"); setTimeout(() => confirmLeave.armed = false, 4000); return; }
  try{ await api("me", { method: "DELETE" }); }catch(e){}
  C.me = null; C.friends = []; C.meets = []; ["me","friends","meets"].forEach(k => LS.set(k, null)); WP.toast("Akun crew dihapus"); paint(); paintBadge();
}
const confirmLeave = {};

/* ---------- search: crew, ships, ports ---------- */
const ALL_SHIPS = () => { const out = []; for(const [line, ships] of Object.entries(window.WP_SHIPS || {})) for(const n of ships) out.push({ name: n, line }); return out; };
const nrm = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function relBtn(u){
  if(u.rel === "ok") return `<button class="btn ghost small" data-chat="${esc(u.id)}">Chat</button>`;
  if(u.rel === "sent") return `<span class="note">Terkirim</span>`;
  if(u.rel === "incoming") return `<button class="btn primary small" data-acc="${esc(u.id)}">Terima</button>`;
  return `<button class="btn primary small" data-add="${esc(u.code)}">Tambah</button>`;
}
function crewRow(u){ return `<div class="cw-meet"><span class="cw-av">${esc(u.name[0] || "?")}</span><span class="grow"><b>${esc(u.name)}</b><small>${esc([u.role, u.ship].filter(Boolean).join(" · ") || "Belum isi kapal")}</small></span>${relBtn(u)}</div>`; }
function bindCrew(box, list, again){
  box.querySelectorAll("[data-add]").forEach(b => b.onclick = async () => { b.disabled = true; if(await addFriend(b.dataset.add)) again(); else b.disabled = false; });
  box.querySelectorAll("[data-acc]").forEach(b => b.onclick = async () => { try{ await api(`friends/${b.dataset.acc}/accept`, { method: "POST" }); refresh(); again(); }catch(e){ WP.toast(e.message); } });
  box.querySelectorAll("[data-chat]").forEach(b => b.onclick = () => openChat(list.find(u => u.id === b.dataset.chat)));
}
function searchSheet(tab0){
  let tab = tab0 || (joined() ? "crew" : "ship"), q = "", t = null, seq = 0;
  const sh = WP.sheet("Cari", `<div style="display:flex;flex-direction:column;gap:12px">
    <div class="cw-sbar"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="cwQ" type="search" placeholder="Nama crew, kapal, atau pelabuhan" autocomplete="off"></div>
    <div class="vy-seg" role="group"><button data-t="crew">Crew</button><button data-t="ship">Kapal pesiar</button><button data-t="port">Lokasi</button></div>
    <div id="cwR" class="cw-res"></div></div>`);
  const box = sh.querySelector("#cwR"), inp = sh.querySelector("#cwQ");
  const segs = () => sh.querySelectorAll("[data-t]").forEach(b => b.setAttribute("aria-pressed", b.dataset.t === tab));
  const run = async () => { const my = ++seq; const n = nrm(q).trim();
    if(tab === "crew"){
      if(!joined()){ box.innerHTML = `<p class="note">Gabung jaringan crew dulu untuk mencari crew lain.</p><div class="row"><button class="btn primary small" id="cwJ2">Gabung jaringan crew</button></div>`; box.querySelector("#cwJ2").onclick = () => { WP.closeSheet(); joinSheet(); }; return; }
      if(n.length < 2){ box.innerHTML = `<p class="note">Ketik nama, jabatan, atau kapal. Minimal 2 huruf.</p>`; return; }
      if(!navigator.onLine){ box.innerHTML = `<p class="note">Pencarian crew butuh internet.</p>`; return; }
      box.innerHTML = `<p class="note">Mencari…</p>`;
      try{ const r = await api("search/crew?q=" + encodeURIComponent(q.trim())); if(my !== seq) return;
        box.innerHTML = `<div class="cw-count">${r.crew.length ? `Ditemukan ${r.crew.length} crew` : "Tidak ditemukan."}</div>${r.crew.map(crewRow).join("")}`; bindCrew(box, r.crew, run);
      }catch(e){ box.innerHTML = `<p class="note">${esc(e.message)}</p>`; }
    } else if(tab === "ship"){
      const all = ALL_SHIPS(); const list = n ? all.filter(x => nrm(x.name).includes(n) || nrm(x.line).includes(n)) : [];
      const mine = window.WPVoyage?.contract?.()?.ship;
      const extra = n.length > 2 && !list.some(x => nrm(x.name) === n) ? [{ name: q.trim(), line: "" }] : [];
      const rows = (list.length ? list : extra).slice(0, 60);
      box.innerHTML = !n ? (mine ? `<button class="cw-fr" data-ship="${esc(mine)}"><span class="cw-ic">🚢</span><span class="grow"><b>${esc(mine)}</b><small>Kapal saya</small></span></button>` : "") + `<p class="note">Ketik nama kapal atau perusahaan, misalnya Wonder atau Carnival.</p>`
        : `<div class="cw-count">Ditemukan ${list.length} kapal</div>${rows.map(x => `<button class="cw-fr" data-ship="${esc(x.name)}"><span class="cw-ic">🚢</span><span class="grow"><b>${esc(x.name)}</b><small>${esc(x.line || "Kapal lain")}</small></span></button>`).join("")}`;
      box.querySelectorAll("[data-ship]").forEach(b => b.onclick = () => shipSheet(b.dataset.ship, all.find(x => x.name === b.dataset.ship)?.line || ""));
    } else {
      if(n.length < 2){ box.innerHTML = `<p class="note">Ketik nama pelabuhan atau kota. Lihat kapal mana saja yang sandar di sana dan kapan.</p>`; return; }
      const ports = (await window.WPVoyage.searchPorts(q)).slice(0, 30); if(my !== seq) return;
      box.innerHTML = ports.length ? `<div class="cw-count">Ditemukan ${ports.length} pelabuhan</div>${ports.map((p, i) => `<button class="cw-fr" data-pi="${i}"><span class="cw-ic">${fl(p.cc)}</span><span class="grow"><b>${esc(p.name)}</b><small>${esc(WP.cname(p.cc))}</small></span></button>`).join("")}` : `<p class="note">Tidak ditemukan.</p>`;
      box.querySelectorAll("[data-pi]").forEach(b => b.onclick = () => portSheet(ports[+b.dataset.pi]));
    } };
  sh.querySelectorAll("[data-t]").forEach(b => b.onclick = () => { tab = b.dataset.t; segs(); run(); });
  inp.addEventListener("input", () => { q = inp.value; clearTimeout(t); t = setTimeout(run, tab === "crew" ? 350 : 120); });
  segs(); run(); setTimeout(() => inp.focus(), 250);
}
async function shipSheet(name, line){
  const sh = WP.sheet(esc(name), `<div id="cwS" style="display:flex;flex-direction:column;gap:12px"><p class="note">Memuat…</p></div>`, esc(line));
  const box = sh.querySelector("#cwS");
  if(!navigator.onLine){ box.innerHTML = `<p class="note">Butuh internet untuk melihat crew dan jadwal kapal ini.</p>`; return; }
  try{
    const r = joined() ? await api("ship?ship=" + encodeURIComponent(name)) : { crew: null, rows: (await api("itin?ship=" + encodeURIComponent(name))).rows.filter(x => x.d >= dayKey(Date.now())) };
    const ports = r.rows.filter(x => !x.sea).slice(0, 12);
    box.innerHTML = `<div><h3 style="margin:0 0 6px">Jadwal berikutnya</h3>${ports.length ? ports.map(x => `<div class="cw-meet"><span class="fl">${fl(x.cc)}</span><span class="grow"><b>${esc(x.port_name)}</b><small>${fmtDay(x.d)}${x.arr || x.dep ? ` · ${esc(x.arr || "")}${x.dep ? `–${esc(x.dep)}` : ""}` : ""}</small></span></div>`).join("") : `<p class="note">Belum ada crew yang mengisi jadwal kapal ini.</p>`}</div>
      ${r.crew ? `<div><h3 style="margin:8px 0 6px">Crew di kapal ini</h3>${r.crew.length ? r.crew.map(crewRow).join("") : `<p class="note">Belum ada crew Waypoint di kapal ini.</p>`}</div>` : `<p class="note">Gabung jaringan crew untuk melihat crew di kapal ini.</p>`}`;
    if(r.crew) bindCrew(box, r.crew, () => { WP.closeSheet(); shipSheet(name, line); });
  }catch(e){ box.innerHTML = `<p class="note">${esc(e.message)}</p>`; }
}
async function portSheet(p){
  const sh = WP.sheet(`${fl(p.cc)} ${esc(p.name)}`, `<div id="cwP"><p class="note">Memuat…</p></div>`, esc(WP.cname(p.cc)));
  const box = sh.querySelector("#cwP");
  if(!joined()){ box.innerHTML = `<p class="note">Gabung jaringan crew untuk melihat kapal yang akan sandar di sini.</p>`; return; }
  if(!navigator.onLine){ box.innerHTML = `<p class="note">Butuh internet.</p>`; return; }
  try{ const r = await api("port?k=" + encodeURIComponent(p.k || `${p.cc}:${p.name}`));
    box.innerHTML = r.calls.length ? `<h3 style="margin:0 0 6px">Kapal yang akan sandar</h3>${r.calls.map(x => `<button class="cw-fr" data-ship="${esc(x.ship)}"><span class="cw-ic">🚢</span><span class="grow"><b>${esc(x.ship)}</b><small>${fmtDay(x.d)} · ${inDays(x.d) || ""}${x.arr || x.dep ? ` · ${esc(x.arr || "")}${x.dep ? `–${esc(x.dep)}` : ""}` : ""}${x.friends.length ? ` · teman: ${esc(x.friends.join(", "))}` : ""}${x.crew ? ` · ${x.crew} crew` : ""}</small></span></button>`).join("")}`
      : `<p class="note">Belum ada jadwal kapal ke pelabuhan ini dari crew Waypoint.</p>`;
    box.querySelectorAll("[data-ship]").forEach(b => b.onclick = () => shipSheet(b.dataset.ship, ""));
  }catch(e){ box.innerHTML = `<p class="note">${esc(e.message)}</p>`; }
}

/* ---------- chat ---------- */
let chatT = null;
function openChat(f){
  if(!f) return;
  const sh = WP.sheet(esc(f.name), `<div class="cw-chat" id="cwMsgs"><p class="note" style="text-align:center">Memuat…</p></div>
    <div class="cw-send"><textarea class="inp" id="cwT" rows="1" placeholder="Tulis pesan" maxlength="2000"></textarea><button class="btn primary" id="cwS">Kirim</button></div>`, esc([f.role, f.ship].filter(Boolean).join(" · ")));
  const box = sh.querySelector("#cwMsgs"), ta = sh.querySelector("#cwT"); let last = 0, msgs = [];
  const draw = () => { box.innerHTML = msgs.length ? msgs.map(m => `<div translate="no" class="cw-msg ${m.from === C.me.id ? "me" : "them"}">${esc(m.body)}<small>${dayKey(m.t) === dayKey(Date.now()) ? "" : fmtDay(dayKey(m.t)) + " "}${hm(m.t)}</small></div>`).join("") : `<p class="note" style="text-align:center">Belum ada pesan. Sapa ${esc(f.name)}!</p>`; box.scrollTop = box.scrollHeight; };
  const pull = async () => {
    if(!sh.isConnected){ clearInterval(chatT); return; }
    if(!navigator.onLine){ if(!msgs.length) box.innerHTML = `<p class="note" style="text-align:center">Chat butuh internet.</p>`; return; }
    try{ const r = await api(`chat/${f.id}?after=${last}`); if(r.messages.length){ msgs = msgs.concat(r.messages); last = msgs.at(-1).id; draw(); } else if(!msgs.length) draw(); }catch(e){ if(!msgs.length) box.innerHTML = `<p class="note" style="text-align:center">${esc(e.message)}</p>`; }
  };
  const send = async () => { const body = ta.value.trim(); if(!body) return; ta.value = "";
    try{ const m = await api(`chat/${f.id}`, { method: "POST", body: { body } }); if(m.id > last){ msgs.push(m); last = m.id; draw(); } }catch(e){ ta.value = body; WP.toast(navigator.onLine ? e.message : "Tidak ada internet. Pesan belum terkirim."); } };
  sh.querySelector("#cwS").onclick = send;
  ta.addEventListener("keydown", e => { if(e.key === "Enter" && !e.shiftKey){ e.preventDefault(); send(); } });
  clearInterval(chatT); pull(); chatT = setInterval(pull, 4000);
  const fr = C.friends.find(x => x.id === f.id); if(fr){ fr.unread = 0; paintBadge(); }
}

/* ---------- links, backup, background refresh ---------- */
function readHash(){
  const m = /[#&]crew=([A-Z0-9-]{4,12})/i.exec(location.hash); if(!m) return;
  history.replaceState(null, "", location.pathname + location.search);
  const code = m[1].toUpperCase().replace(/^WP-?/, "");
  if(joined()){ if(code !== C.me.code) addFriend(code); } else { LS.set("pendingCode", code); WP.toast("Gabung jaringan crew di tab Pelayaran untuk menambah teman ini"); }
  window.WPVoyage?.open?.();
}
WP.hooks.backup?.push(async () => (C.me ? { crew: { me: C.me } } : {}));
WP.hooks.restore?.push(async data => { if(data.crew?.me?.token && !joined()){ C.me = data.crew.me; LS.set("me", C.me); refresh(); } });
document.addEventListener("visibilitychange", () => { if(document.visibilityState === "visible") refresh(false); });
window.addEventListener("online", () => refresh(false));
setInterval(() => { if(document.visibilityState === "visible") refresh(false); }, 90000);
window.addEventListener("hashchange", readHash);
window.WPCrew = { mount, refresh, shareItin, syncProfile, autoItin, search: searchSheet, get state(){ return C; } };
setTimeout(() => { readHash(); refresh(true); paintBadge(); }, 1200);
})();
