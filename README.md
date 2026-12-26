# anta.tools

My portfolio site: four web projects, each with a working page, its source, its tests and notes on how it was built.

| Project | What it does | Worth a look |
| --- | --- | --- |
| [Sorting](https://anta.tools/sorting) | Plays five sorting algorithms step by step, in either direction, and counts their work | [`trace.ts`](src/features/sorting/trace.ts) rebuilds any step from periodic checkpoints |
| [Text diff](https://anta.tools/diff) | Compares texts by line and by word, and exports a patch | [`myers.ts`](src/features/diff/myers.ts) implements Myers' O(ND) algorithm without a library |
| [Canvas](https://anta.tools/canvas) | Drawing, pictures and chat on a canvas shared live with anyone who has the link | [`room.ts`](shared/canvas/room.ts) orders everyone's edits, and [`client.ts`](src/features/canvas/client.ts) survives lost connections |
| [Forecast](https://anta.tools/forecast) | Shows a week of weather for any place | [`api.ts`](worker/api.ts) is a caching API that survives upstream failures |

## Stack

React 19, TypeScript, Vite, Tailwind CSS v4 and Cloudflare Workers. Tests run on Vitest. GitHub Actions lints, tests and builds every pull request.

## Development

Needs Node 22 or newer.

```bash
npm install
npm run dev       # local server, including the API
npm test          # unit and property tests
npm run lint      # ESLint with type-checked rules
npm run build     # type-check and production build
npm run preview   # build, then serve with wrangler
npm run deploy    # build, then deploy to Cloudflare
```

## Layout

```
src/
  features/     one folder per project: logic, UI and tests together
  components/   shared page parts
  pages/        home and 404
  site.ts       public name and links
shared/         types and parsing used by both the browser and the Worker
worker/         the /api endpoints
```

The logic in each feature is plain TypeScript with no React in it, which is what makes it easy to test.

## API

| Endpoint | Returns |
| --- | --- |
| `GET /api/forecast?lat=39.1&lon=-94.58` | Current conditions, 48 hours and 7 days, in metric units |
| `GET /api/canvas/:name` | A WebSocket for one shared canvas |
| `GET /api/places?q=columbia` | Up to six matching places |

The `X-Cache` response header is `HIT`, `MISS` or `STALE`. Weather data comes from [Open-Meteo](https://open-meteo.com/).
