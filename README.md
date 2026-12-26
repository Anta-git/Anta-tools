# anta.tools

Source for [anta.tools](https://anta.tools).

- `worker/` is the weather API. It caches [Open-Meteo](https://open-meteo.com/) at the edge and serves an old copy if they stop answering.
- `shared/` has the types and response parsing that both the API and the site use.
- `src/features/` has the site's projects: forecast, text diff, sorting, and the board on the home page.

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
```

`X-Cache` is `HIT`, `MISS` or `STALE`.
