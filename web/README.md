# web

The website, the 3D replay and the report. **Owner: Prayag.**

```bash
npm install
npm run dev          # http://localhost:3000
```

## Pages

| Page | What it shows |
|---|---|
| `/` | What ShiftTwin is, with a live 3D station |
| `/stations` | Every station, hardest on the back first |
| `/stations/new` | Add a CCTV clip or type in a lift, check the numbers, save |
| `/stations/[id]` | The studio: replay, scores, site limits, trade-offs, the fix |
| `/stations/[id]/report` | One page to print for a safety manager |
| `/method` | The equations, their limits and the sources |

## Rules

- **The design is final.** Keep the pages, colours, 3D stage, opening sequence and
  animations as they are in commit `deb5907`. Fix bugs and connect live data
  without changing how the site looks or moves. Ask Prayag before anything else.
- Anything with `"source": "sample"` shows a "Sample data" badge.
- A result that belongs to a different layout is never shown. The station page
  says it hasn't been scored instead.
- The site calculates no scores. Every one comes from the API. `src/lib/pose.ts`
  works out postures for drawing only.

## Where things are

| Path | What it does |
|---|---|
| `src/lib/api.ts` | Every call to the API. Falls back to samples when nothing answers. |
| `src/lib/station.ts` | Turns a station into what the stage and the charts need |
| `src/lib/scene.ts` | The 3D workstation: surfaces, box and dimension lines |
| `src/lib/figure.ts` | The worker. The spine fills up as load builds. |
| `src/lib/motion.ts` | Movement between the engine's poses |
| `src/contracts/` | Generated. Run `npm run contracts` after `contracts/` changes. |

## Settings

Set `NEXT_PUBLIC_API_URL` to the address of the API, as in `.env.example`.
`npm run dev` uses http://localhost:8000 by default. A published copy with no
address shows the samples and never looks for a server.

## Before you push

```bash
npm run lint
npm run build
```
