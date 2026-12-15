# Baseline, before the improvement work

Measured on 13 Dec 2026 at `upstream/main` 1d3ac24, which includes PRs #4, #5 and #6.
Every number below comes from a run on this machine. Anything we did not run says so.

**Machine:** a Windows 11 laptop, Python 3.11.9 and Node 24.20.0. CI uses Node 22, so a
Node-only difference could show up in CI and not here.

## Tests

Each module runs on its own, the same way CI runs it. A single `pytest` over all five
modules fails with "import file mismatch", because `engine/tests/test_service.py` and
`advisor/tests/test_service.py` share a name. That was already the case before this work.

| Module | Result | Time |
|---|---|---|
| contracts | 13 passed | 0.28 s |
| engine | 88 passed | 31.41 s |
| vision | 30 **xpassed** | 1.32 s |
| advisor | 25 passed | 0.72 s |
| api | 10 passed | 16.95 s |

Vision's tests are counted as "xpassed" (expected to fail, but passed) because
`vision/tests/conftest.py` still marks every test xfail on `NotImplementedError`. The code
is written, so that hook is dead code. The vision venv here has no `video` extra (no
OpenCV or MediaPipe), so tests that need a real clip did not run.

## Web

| Step | Result |
|---|---|
| `npm ci` | 388 packages |
| `npm run lint` | clean |
| `npm run types` (`tsc --noEmit`) | clean. Not run in CI yet. |
| `npm run build` | compiled in 8.3 s |

Built routes: `/`, `/method`, `/stations` and `/stations/new` are static;
`/stations/[id]` and `/stations/[id]/report` are rendered when requested. The build also printed an "Experiments:
agentUpgrade" notice, which is a Next.js notice and not an error.

## Docker

**Not run: Docker is not installed on this machine.** CI's container job already builds
the image, imports OpenCV and MediaPipe, and runs an optimise call with 1 CPU and 2 GB of
memory against Postgres. That job is the only Docker evidence we have.

## Optimiser timing: `POST /stations/bin-pick/optimise`

This is through HTTP against a local uvicorn with a SQLite database.

| Setup | Runs | Layouts tried | Lifting index |
|---|---|---|---|
| All cores | 3.49 s, 4.15 s, 4.32 s | 3,182 | 2.125 → 0.999 |

To check the 1-CPU budget, the engine was pinned to one core (`OMP_NUM_THREADS`,
`OPENBLAS_NUM_THREADS` and `MKL_NUM_THREADS` set to 1, plus CPU affinity) and the search
was run directly:

| Station | Time | Layouts tried |
|---|---|---|
| bin-pick | 1.6 s | 3,182 |
| pallet-load | 2.7 s | 3,314 |
| crate-shelf | 3.15 s | 3,037 |

One core is faster than all cores, because the threads stop competing with each other.
All three stations fit inside the 10-second budget.

**Open risk:** `population` has no upper limit in the contracts. Time grows by about 0.35 s
per worker (2.4 s for 3 workers, 13.1 s for 30, 32.1 s for 90), so a request with
1,000 workers ties the server up for minutes.

## Memory

On Render's free tier (512 MB), the API used about 95 MB after an optimise. Pose detection
peaked at about 240 MB on a clip with no person in it. Both were measured earlier, with
psutil.

## Pages

Screenshots are in [`baseline/`](baseline/). Each is a full-page JPEG at quality 70, taken
with headless Chromium through Playwright. The site ran from `npm run start` against the
local API with the three sample stations. "Studio" is `/stations/bin-pick`.

| Page | Desktop 1440×900 | Mobile 390×844 |
|---|---|---|
| Home `/` | [home-desktop](baseline/home-desktop.jpg) | [home-mobile](baseline/home-mobile.jpg) |
| Stations | [stations-desktop](baseline/stations-desktop.jpg) | [stations-mobile](baseline/stations-mobile.jpg) |
| New station | [new-desktop](baseline/new-desktop.jpg) | [new-mobile](baseline/new-mobile.jpg) |
| Studio | [studio-desktop](baseline/studio-desktop.jpg) | [studio-mobile](baseline/studio-mobile.jpg) |
| Report | [report-desktop](baseline/report-desktop.jpg) | [report-mobile](baseline/report-mobile.jpg) |
| Method | [method-desktop](baseline/method-desktop.jpg) | [method-mobile](baseline/method-mobile.jpg) |
| Not found | [not-found-desktop](baseline/not-found-desktop.jpg) | [not-found-mobile](baseline/not-found-mobile.jpg) |

Largest Contentful Paint (LCP), from the browser's own `largest-contentful-paint` entry:

| Page | Desktop | Mobile viewport |
|---|---|---|
| `/` | 268 ms | 144 ms |
| `/stations` | 156 ms | 100 ms |
| `/stations/new` | 76 ms | 64 ms |
| `/stations/bin-pick` | 64 ms | 52 ms |
| `/stations/bin-pick/report` | 72 ms | 64 ms |
| `/method` | 76 ms | 72 ms |
| `/nope` (404) | 56 ms | 52 ms |

**These are not the LCP budget numbers.** They ran on a laptop CPU, over localhost, with
no throttling. The budget is "under 2.5 s on mid-range mobile", which needs Lighthouse with
mobile CPU and network throttling. That is **not measured yet**. An earlier run gave
mobile LCPs between 80 and 252 ms, so these numbers move from run to run.

**Console:** on desktop `/`, three.js logged `THREE.WebGLProgram` shader errors for
`MeshDepthMaterial` (`VALIDATE_STATUS false`). Headless Chromium draws with SwiftShader,
a software GPU, which is the likely cause. It is not proven to be a real bug, and it should
be checked once on a real GPU. The 404 on `/nope` is expected.

## Budgets

| Budget | Now |
|---|---|
| Optimiser under 10 s on 1 CPU | Passes: 1.6 to 3.15 s |
| Docker scores a station with 1 CPU and 2 GB | Checked by CI only; not run here |
| A 30-second CCTV clip in under 60 s on a laptop CPU | Not measured yet: no real clip, and no OpenCV or MediaPipe in this venv |
| Landing LCP under 2.5 s on mid-range mobile | Not measured yet (see above) |
| CI green on Python 3.11 and Node 22 | Green on main at 1d3ac24 |
