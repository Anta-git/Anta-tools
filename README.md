# anta.tools

Source for [anta.tools](https://anta.tools).

- `worker/` is the weather API and the server for the shared canvas. The weather API caches [Open-Meteo](https://open-meteo.com/) at the edge and serves an old copy if they stop answering.
- `worker/accuracy/` scores weather models against airport thermometers. A cron job runs every five minutes, works through a job table in D1 and stores the results there. Wrangler creates the database on the first deploy, and the job creates its tables.
- `shared/` has the types and response parsing that both the API and the site use.
- `src/features/` has the site's projects: the shared canvas ([notes](src/features/canvas/README.md)), weather forecast, text diff, sorting and the page for Media Manager.
- `public/media-manager/demo/` is built in the media-manager-tool repository by `node demo/record.mjs`. Replace the whole folder to update it.

React, TypeScript, Vite, Tailwind, Cloudflare Workers.

```bash
npm install
npm run dev       # site and API together
npm test
npm run lint
npm run build
npm run deploy
```

Needs Node 22.

## API

```
GET /api/forecast?lat=39.1&lon=-94.58   now, 48 hours, 7 days (metric)
GET /api/places?q=columbia              up to six matches
GET /api/accuracy                       error by model and days ahead (°C)
GET /api/accuracy/KMCI                  last five days at one airport
GET /api/canvas/:name                   WebSocket for one shared canvas
```

`X-Cache` is `HIT`, `MISS` or `STALE`. The accuracy endpoints answer 404 until there is data.
