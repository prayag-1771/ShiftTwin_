<div align="center">

<img src="web/src/app/icon.svg" width="76" alt="">

# ShiftTwin

### Fix the workstation, not the worker.

Take one lift from the CCTV you already have.<br>
ShiftTwin replays it across a whole shift, tries thousands of station layouts,<br>
and tells you what to move.

[![Live demo](https://img.shields.io/badge/live_demo-open-e8693a?style=for-the-badge)](https://shift-twin.vercel.app/)
[![Tests](https://img.shields.io/github/actions/workflow/status/prayag-1771/ShiftTwin/ci.yml?branch=main&style=for-the-badge&label=tests&color=1f8f78)](https://github.com/prayag-1771/ShiftTwin/actions/workflows/ci.yml)
[![Limits model trained on Adaption](https://img.shields.io/badge/limits_model-trained_on_Adaption-171611?style=for-the-badge)](#the-limits-model-trained-on-adaption)

[See it work](#see-it-work) ·
[How it works](#how-it-works) ·
[The science](#the-science) ·
[Run it](#run-it) ·
[What we don't claim](#what-we-claim-and-what-we-dont)

<a href="https://shift-twin.vercel.app/"><img src="docs/images/hero.webp" width="100%" alt="The home page. A worker bends to a low bin again and again while the shift clock runs to 155% of the limit. Then the bin moves, and the same shift ends at 25%."></a>

<sub>Team T37 · HealthTech Buildathon · Track 04, Catching Injuries Before They Happen</sub>

</div>

## One lift looks fine. 760 don't.

Most checks score one lift and stop there. A lower back doesn't: it keeps count
all day. And the usual answer, "bend your knees", puts the fix on the person
instead of on the bin that is too low.

ShiftTwin asks a different question: **what is the least we can move so that this
job is easier on everyone who does it?**

This is our sample station, for the worker who has it worst:

| | Today | After moving the station |
|---|:---:|:---:|
| Back load over the shift, as a share of the limit | 155% | **28%** |
| Lifting index, where 1.0 or less is the target | 2.12 | **1.00** |
| Posture score, where lower is better | 10 | **7** |

Same box, same 760 lifts, nobody retrained. The bin went up by 15 cm and came
24 cm closer, and the worker steps in and turns less.

## See it work

### The same shift, before and after

<table>
<tr>
<td width="50%"><img src="docs/images/today.webp" alt="Today: the worker bends to a bin at 35 cm. At 16:00 the back load is 155% of the limit, past it since 13:10."></td>
<td width="50%"><img src="docs/images/suggested.webp" alt="Suggested: the bin sits at 50 cm and close to the worker. At 16:00 the back load is 25% of the limit."></td>
</tr>
<tr>
<td align="center"><b>Today.</b> Past the limit since 13:10</td>
<td align="center"><b>Suggested.</b> The same person ends the day at 25%</td>
</tr>
</table>

### Watch it search

Every figure is a layout being scored, live. Green ones keep every worker under
both limits. ShiftTwin tries about 3,000 layouts on three body sizes in a few
seconds, then picks the smallest change that is enough.

<img src="docs/images/search.webp" width="100%" alt="A wall of small figures, each a different layout with its score. Most are orange. A few turn green, and the search ends on the best of 3,182 layouts.">

### Everyone in the clip, in 3D

Upload a clip and ShiftTwin follows up to three people. **Today** replays what was
filmed. **Suggested** replays the same work with each person's own better layout.

<img src="docs/images/clip.webp" width="100%" alt="Two workers from one clip replayed as 3D figures, first at their stations as filmed, then with the stations moved.">

### Say it the way you would to a colleague

<table>
<tr>
<td width="50%" valign="top"><img src="docs/images/limits.webp" alt="The sentence 'We can't move the conveyor, and the bin can't go above 45 cm' is read as two limits."></td>
<td width="50%" valign="top"><img src="docs/images/hindi.webp" alt="The four things to move, explained in Hindi."></td>
</tr>
<tr>
<td align="center"><b>Type what can't move.</b> The search stays inside it</td>
<td align="center"><b>Get clear steps,</b> in English or Hindi</td>
</tr>
</table>

<details>
<summary><b>More screens:</b> every layout on one chart, the printed report, and the phone view</summary>

<br>

**Every layout it tried.** Further left means less to move, lower means easier on
the back. Click any dot to see that layout in 3D.

<img src="docs/images/ways.webp" width="100%" alt="A chart of the layouts tried. A green line marks the best result for each amount of change.">

**One page for the safety manager**, with a place to sign.

<div align="center"><img src="docs/images/report.webp" width="62%" alt="The printed report: what to move, the scores before and after, and the result for three body sizes."></div>

**It all works on a phone.**

<div align="center"><img src="docs/images/phone.webp" width="82%" alt="Three phone screens: the home page, a station and its scores."></div>

</details>

## How it works

```mermaid
flowchart LR
    A["🎥 CCTV clip"] --> B["<b>vision</b><br>finds the joints,<br>measures the lift"]
    B --> C["<b>engine</b><br>scores the shift,<br>searches layouts"]
    L["💬 'We can't move<br>the conveyor'"] --> D["<b>advisor</b><br>reads the limits,<br>explains the fix"]
    D --> C
    C --> W["<b>web</b><br>3D replay<br>and report"]
    D --> W
    classDef part fill:#171611,stroke:#e8693a,color:#f3f1ec;
    classDef input fill:#eae7df,stroke:#b9b4a6,color:#171611;
    class B,C,D,W part;
    class A,L input;
```

1. **Measure.** The clip gives five numbers: how high and how far away the pick and
   place points are, and how much the body turns. Each comes with how sure we are.
   You check them, and type in the weight and the rate.
2. **Repeat.** The twin does that lift for the whole shift, for a shorter, a middle
   and a taller worker, and adds up what reaches the lower back.
3. **Search.** It moves the bin and the table thousands of ways, inside the limits
   you set. When a bin moves, the body moves with it, so every layout gets its own
   posture.
4. **Choose.** It recommends the smallest move that is enough. Nobody's back load
   may go up, and nobody may end up in a high-risk posture.

## The science

We didn't invent the scoring. What is new is running it over a whole shift, for
several body sizes, on thousands of layouts.

| Method | What it answers | Source |
|---|---|---|
| **NIOSH lifting equation** | Is this load too heavy for this reach, height and twist? | Waters et al., 1993 |
| **LiFFT** | How much does a day of these lifts add up to in the lower back? | [Gallagher et al., 2017](https://doi.org/10.1016/j.apergo.2017.04.016) |
| **REBA** | How awkward is the worst posture? | Hignett and McAtamney, 2000 |

Our LiFFT matches the [published worked example](https://doi.org/10.1016/j.apergo.2021.103619),
and our NIOSH and REBA tables match published copies cell by cell. What we have and
haven't checked is in [engine/README.md](engine/README.md#what-has-been-checked).

**Is this new?** Other tools already use CCTV or phone video to find risky lifts.
We haven't found one that replays the whole shift and then searches for a better
layout inside your site's limits. See [our comparison](docs/research/competitors.md).

## The limits model, trained on Adaption

Limits arrive in plain words: "we can't move the conveyor, and the bin can't go
above 90 cm". We fine-tuned a small language model, Qwen3.5-2B, on
[Adaption](https://adaptionlabs.ai) to turn such sentences into numbers the search
can obey.

| | |
|---|---|
| Training data | 3,000 sentences with answers, generated by us. No personal data. |
| Training | LoRA with Adaption's AutoScientist, 18 minutes, 15 December 2026 |
| Against the original model | The trained one gave the better answer **56%** of the time, judged by Adaption. Its target was 70%. |
| On 100 sentences it had never seen | The trained model got 5 fully right. Our hand-written rules got 89. |

**So the website uses the rules.** This first run was a light one, a single pass over
the data, and that was too little to learn the job. The model takes over only if a
later run beats the rules. The script, a sample of the data and the record of the run
are in [`advisor/training/adaption/`](advisor/training/adaption).

## Run it

You need Python 3.11 or newer, and Node 20.9 or newer.

**1. The API**

```bash
git clone https://github.com/prayag-1771/ShiftTwin.git
cd ShiftTwin
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -e contracts -e engine -e "vision[video]" -e advisor -e "api[dev]"
uvicorn shifttwin_api.main:app --port 8000 --reload
```

**2. The website**, in a second terminal

```bash
cd web
npm install
npm run dev
```

Open http://localhost:3000. No key, account or database is needed. Without the API,
the site still opens and shows the sample stations.

<details>
<summary><b>API routes and tests</b></summary>

<br>

Try them all at http://localhost:8000/docs.

| Route | What it does |
|---|---|
| `POST /vision/people` | Follows up to three people in a clip and measures each one |
| `POST /engine/assess` | Scores one layout |
| `POST /engine/replay` | Plays a whole shift |
| `POST /engine/optimise` | Searches for a better layout |
| `POST /engine/posture` | Adds up the time spent in risky postures |
| `POST /advisor/limits` | Turns a sentence into limits |
| `POST /advisor/explain` | Explains the fix in English or Hindi |
| `POST /stations/{id}/search` | Searches and streams every round to the website |

Each part is tested on its own, and GitHub runs them all on every push:

```bash
for part in contracts engine vision advisor api; do pytest $part; done
```

`vision[video]` is a large download, because it adds OpenCV and MediaPipe. Clips
can't be measured without it.

</details>

## What's in here

| Folder | What it does | Built with | Owner |
|---|---|---|---|
| [`engine/`](engine) | Scores a station, replays the shift, searches layouts | NumPy, Optuna | Prayag |
| [`vision/`](vision) | Turns a clip into station measurements | MediaPipe, OpenCV | Rishabh |
| [`advisor/`](advisor) | Reads limits in plain words and explains the fix | Python, Adaption | Arnav |
| [`api/`](api) | Stores stations and joins the parts | FastAPI | Arnav |
| [`web/`](web) | The website, the 3D replay and the report | Next.js, three.js | Prayag |
| [`contracts/`](contracts) | The data shapes everyone shares | Pydantic | Prayag |
| [`docs/`](docs) | Research, checks and pitch | | Veer |

Want to join in? Read [TEAM.md](TEAM.md) for the jobs and
[CONTRIBUTING.md](CONTRIBUTING.md) to set up.

## What we claim, and what we don't

- **We compare layouts.** We use published equations. We don't measure the force
  inside anyone's spine.
- **Risk belongs to the job, not the person.** The LiFFT figure is the chance that a
  job like this would be classed as high-risk. It is not anyone's chance of getting
  hurt.
- **A camera gives a first guess.** Check the measurements at the station before you
  move anything.
- **Language models never calculate a score.** Every number comes from a formula.
- **Nobody is identified, named or ranked.** The footage is deleted after measuring.
  Only joint positions are kept.
- **It helps a safety team decide.** It doesn't replace an ergonomist.

## Credits

Parts of the website and the shift simulation are adapted from an earlier project,
Anukriti. The pose model is Google's MediaPipe. Details and licences are in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
