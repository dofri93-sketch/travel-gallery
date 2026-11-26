// node tools/import-gallery.js <waypoint-website-*.json> <outDir>
const fs=require('fs'),path=require('path');
const [inp,out]=process.argv.slice(2);
const d=JSON.parse(fs.readFileSync(inp,'utf8'));
if(d.format!=='jejak-gallery') throw new Error('not a Waypoint website export');
fs.mkdirSync(path.join(out,'photos'),{recursive:true});
for(const f of fs.readdirSync(path.join(out,'photos'))) fs.unlinkSync(path.join(out,'photos',f));
const photos=d.photos.map((p,i)=>{const id='p'+String(i+1).padStart(3,'0');const b=Buffer.from(p.data.split(',')[1],'base64');fs.writeFileSync(path.join(out,'photos',id+'.jpg'),b);return {old:p.id,id,src:`photos/${id}.jpg`,w:p.w,h:p.h,country:p.country,date:p.date,trip:p.trip,caption:p.caption};});
const map=Object.fromEntries(photos.map(p=>[p.old,p.id]));photos.forEach(p=>delete p.old);
const trips=d.trips.map(t=>({...t,cover:map[t.cover]||null}));
const cover=(photos.find(p=>p.w>p.h)||photos[0])?.id;
fs.writeFileSync(path.join(out,'gallery.json'),JSON.stringify({sample:false,site:{...d.site,cover},countries:d.countries,trips,photos},null,1));
console.log(`${photos.length} photos, ${trips.length} trips, ${d.countries.length} countries -> ${out}`);
