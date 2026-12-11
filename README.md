# Travel gallery

Static site, no build step.

- `/` — public travel gallery (English). Content comes from `gallery.json` and `photos/`.
- `/app/` — Waypoint, the private travel tracker PWA. All its data stays on the phone; nothing is stored on this site.

## Updating the gallery

1. In Waypoint, mark photos with ☆, then Statistik › Galeri website › Ekspor untuk website.
2. `node tools/import-gallery.js waypoint-website-YYYY-MM-DD.json .`
3. Commit and push; Cloudflare Pages redeploys automatically.

Cloudflare Pages settings: build command empty, build output directory `/`.
