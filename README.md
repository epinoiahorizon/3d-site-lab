# 3D site lab — self-contained WebGL builds

Every page here builds to **one HTML file with zero external requests**, so a shared
link works on any network: no CDN, no import map, no CORS, no offline failure.

## Why this exists
A page that imports `three` from `unpkg.com` renders on the author's machine and
shows a dead black screen for everyone whose network blocks that CDN (corporate
proxy, campus wifi, some mobile carriers). A shared link must not depend on a third
party being reachable.

## Build
```
npm install
node build.mjs src/index.html src/scene.js dist/index.html --minify
```
`build.mjs` refuses to finish (exit 2) if the output would load anything external.

## Verify before sharing (both are required)
1. **Offline file test** — open `dist/index.html` from disk with the network blocked;
   the scene must still render.
2. **Live URL test** — open the deployed URL in a fresh profile and confirm a canvas
   with draw calls > 0.

Passing only #1 means the file is good but not hosted; passing only #2 means it works
for you but may be cached/CDN-dependent for others.
