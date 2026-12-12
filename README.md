# Travel gallery

Static site, no build step.

- `/` — public travel gallery (English). Content comes from `gallery.json` and `photos/`.
- `/app/` — Waypoint, the private travel tracker PWA. All its data stays on the phone; nothing is stored on this site.

## Updating the gallery

1. In Waypoint, mark photos with ☆, then Statistik › Galeri website › Ekspor untuk website.
2. `node tools/import-gallery.js waypoint-website-YYYY-MM-DD.json .`
3. Commit and push; Cloudflare Pages redeploys automatically.

Cloudflare Pages settings: build command empty, build output directory `/`.

## Crew features (friends, chat, shared itineraries)

`functions/api/[[path]].js` is a Cloudflare Pages Function backed by the D1 database `waypoint-crew` (binding `DB`, see `wrangler.toml`). Schema is in `functions/schema.sql`.

## Deploying

Pages needs the functions next to the site folder, so deploy from a staging copy:

```sh
rm -rf /tmp/wp && mkdir -p /tmp/wp/public && git archive HEAD | tar -x -C /tmp/wp/public
cd /tmp/wp && mv public/functions public/wrangler.toml .
npx wrangler pages deploy --branch <branch>   # main = production
```
