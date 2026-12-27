# Teleprompter

A free, browser-based teleprompter for solo recording and beam-splitter rigs. Keep scripts in your browser, mirror the display for glass, and control a take from a second phone or laptop without an account.

## Use it

1. Write or paste a script in the library. Start a line with `# ` or `## ` for a jump point; add uppercase bracketed cues such as `[PAUSE]` for reminders that don't count toward reading time.
2. Select **Open Prompter**. Use **Mirror** for beam-splitter glass, or adjust the type, countdown, and eye-line guide under **Display settings**. Tap to play or pause, drag to scrub, or select **Back 1 Line** for a retake.
3. For a second device, select **Pair remote** on the display. Scan the QR code or enter the five-character code in **Remote Control**. The remote has playback, display settings, and a live editor.

Keyboard: **Space** plays or pauses, **↑/↓** adjusts speed, **←** goes back one line, **R** restarts, and **M** toggles horizontal mirror. To hide Safari's address bar on iOS, add the app to your Home Screen from Safari's Share menu.

Scripts are saved locally on the originating browser. A paired script and its playback state are shared with the room, not saved back to the local library. Anyone with the room code can read and edit the paired copy, so use it only with people you trust and avoid pairing confidential scripts. Inactive rooms are deleted after 30 minutes with no connections.

## Develop

Use Node.js 22.12+ and npm.

```sh
npm ci
npm run dev
npm run typecheck
npm test
npm run build
npm run preview
```

The dev server and production preview run the frontend and Worker together. `npm test` runs unit tests, then runs the Durable Object integration suite in `workerd`. Run `npm run types` after changing bindings in `wrangler.jsonc`.

## Deploy

1. Verify `wrangler whoami` is the intended Cloudflare account, then find its Workers subdomain in the Cloudflare dashboard. The first release uses the free Workers plan and a SQLite-backed Durable Object.
2. Set the public origin and deploy: `VITE_SITE_URL=https://teleprompter.<workers-subdomain>.workers.dev npm run deploy`. `VITE_SITE_URL` keeps the canonical URL, Open Graph tags, JSON-LD, and sitemap consistent. Local builds without it use a localhost origin.
3. On the live URL, verify `/`, `/robots.txt`, `/sitemap.xml`, and `POST /api/rooms`, then pair two browsers and test remote playback and script editing. Check Worker analytics for unexpected errors or quota usage.

After getting a custom domain into Cloudflare DNS, add it as a Worker custom domain in `wrangler.jsonc`, redeploy with that HTTPS origin in `VITE_SITE_URL`, and verify the apex URL and sitemap. Then verify the domain property in Google Search Console via DNS and submit `/sitemap.xml`.

For subsequent releases, use **Deployments → Roll back** in the Workers dashboard if a release breaks health or pairing, then verify the previous version. Cloudflare code rollbacks do not undo Durable Object migrations. For an initial release with no previous version, disable its public route if it must be taken offline.
