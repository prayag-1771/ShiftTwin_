"use client";

import { useRouter } from "next/navigation";
import { useDeferredValue, useMemo, useRef, useState, type ReactNode } from "react";
import { ClipStage } from "@/components/ClipStage";
import { useSearchShow } from "@/components/SearchShow";
import { StationStage } from "@/components/StationStage";
import { Button } from "@/components/ui/Button";
import { NumberField, SliderField, TextField } from "@/components/ui/Fields";
import { Segmented } from "@/components/ui/Segmented";
import type {
  Clip,
  Grip,
  Layout,
  LayoutLimits,
  LiftTask,
  StationInput,
  VideoMeasurement,
  Worker,
} from "@/contracts/types";
import { createStation, furthestReach, samples, searchStation } from "@/lib/api";
import { cn } from "@/lib/cn";
import { number } from "@/lib/format";
import { FIELDS, FIELD_TEXT, stageView, totalLifts, withUnit, type Field } from "@/lib/station";
import { VideoPicker } from "./VideoPicker";

const SLIDER: Record<Field, [min: number, max: number]> = {
  pick_height_cm: [10, 180],
  pick_distance_cm: [20, 80],
  place_height_cm: [10, 180],
  place_distance_cm: [20, 80],
  turn_deg: [0, 120],
};
const START: Layout = {
  pick_height_cm: 40,
  pick_distance_cm: 45,
  place_height_cm: 90,
  place_distance_cm: 45,
  turn_deg: 45,
};
/** Below this, the camera is guessing and the user should measure by hand. */
const UNSURE = 0.65;

const STAGE = "graph-dark h-[380px] lg:h-[calc(100svh-7rem)] lg:max-h-[760px]";

/** What the user can set for one person. The job's load and rate stand in until
    this person gets their own. */
interface Draft {
  layout: Layout;
  limits: LayoutLimits;
  load?: number;
  rate?: number;
  /** The longest reach that everyone here can manage, when the clip showed more. */
  reach?: number;
}
const BY_HAND = ""; // the draft that nobody in a clip belongs to

// What the clip says, kept inside the slider.
const read = (m: VideoMeasurement, f: Field) =>
  Math.min(SLIDER[f][1], Math.max(SLIDER[f][0], Math.round(m[f].value)));

/** With no lift in the clip every number is 0, so what the user typed stays. */
const layoutFrom = (m: VideoMeasurement, typed: Layout): Layout =>
  m.source === "video" && m.lifts_seen
    ? (Object.fromEntries(FIELDS.map((f) => [f, read(m, f)])) as unknown as Layout)
    : typed;

const within = (v: number, min: number, max: number) => Number.isFinite(v) && v >= min && v <= max;

export function StationEditor() {
  const router = useRouter();
  const [way, setWay] = useState<"type" | "cctv">("type");
  const [name, setName] = useState("");
  const [site, setSite] = useState("");
  const [load, setLoad] = useState(12);
  const [rate, setRate] = useState(60);
  const [hours, setHours] = useState(8);
  const [grip, setGrip] = useState<Grip>("fair");
  const [drafts, setDrafts] = useState<Record<string, Draft>>({
    [BY_HAND]: { layout: START, limits: {} },
  });
  const [people, setPeople] = useState<Worker[]>(samples[0].population);
  const [seen, setSeen] = useState<Record<string, VideoMeasurement>>({});
  const [clip, setClip] = useState<Clip | null>(null);
  const [who, setWho] = useState(BY_HAND);
  const [stage, setStage] = useState<"clip" | "sketch">("clip");
  const video = useRef<HTMLVideoElement>(null);
  const [busy, setBusy] = useState(false);
  const [show, watch] = useSearchShow();
  const [problem, setProblem] = useState<string | null>(null);

  const mine = way === "cctv" ? who : BY_HAND;
  const draft = drafts[mine];
  const { layout, limits } = draft;
  const change = (patch: (old: Draft) => Partial<Draft>) =>
    setDrafts((old) => ({ ...old, [mine]: { ...old[mine], ...patch(old[mine]) } }));

  const taskFor = (d: Draft): LiftTask => ({
    name: name.trim() || "New station",
    load_kg: d.load ?? load,
    lifts_per_hour: d.rate ?? rate,
    shift_hours: hours,
    grip,
    layout: d.layout,
  });
  // Everyone seen lifting is scored. Without a 3D replay there is no way to show
  // who is who, so then it is only the person on screen.
  const lifting = Object.keys(seen).filter((label) => seen[label].lifts_seen > 0);
  const main = way === "cctv" && clip ? clip.lift_by : mine;
  const others = way === "cctv" && clip ? lifting.filter((label) => label !== main) : [];
  const several = others.length > 0;
  const idle = several && !lifting.includes(mine);
  const middle = people[Math.floor(people.length / 2)];
  const stature = within(middle.stature_cm, 120, 220) ? middle.stature_cm : 165;
  const drawn = useDeferredValue(layout);
  const view = useMemo(
    () =>
      stageView(
        // The stage depends on the layout alone, not on the load or the name.
        { name: "", load_kg: 1, lifts_per_hour: 1, shift_hours: 1, layout: drawn },
        drawn,
        { label: "Middle", mass_kg: 62, stature_cm: stature },
        "before",
      ),
    [drawn, stature],
  );
  const clipView = useMemo(() => ({ measured: { label: mine, layout: drawn } }), [mine, drawn]);

  const replay = clip !== null && way === "cctv" && stage === "clip";
  const ok =
    [main, ...others].every((label) => {
      const { load_kg, lifts_per_hour } = taskFor(drafts[label]);
      return within(load_kg, 0.5, 100) && within(lifts_per_hour, 1, 900);
    }) &&
    within(hours, 0.5, 12) &&
    people.every((p) => within(p.stature_cm, 120, 220) && within(p.mass_kg, 30, 200));
  const unsure = (f: Field) => {
    const m = seen[mine];
    return m?.source === "video" && m.lifts_seen > 0 && m[f].confidence < UNSURE && layout[f] === read(m, f);
  };

  // The station is judged by whoever has it worst, so nobody may be left out of reach.
  const fitted = async (d: Draft): Promise<Draft> => {
    const reach = await furthestReach(taskFor(d), people as StationInput["population"]).catch(() => null);
    if (reach === null) return d;
    const { pick_distance_cm: pick, place_distance_cm: place } = d.layout;
    const layout = {
      ...d.layout,
      pick_distance_cm: Math.min(pick, reach),
      place_distance_cm: Math.min(place, reach),
    };
    return { ...d, layout, reach };
  };
  const draftFor = (m: VideoMeasurement, old: Draft): Draft => ({
    ...old,
    layout: layoutFrom(m, old.layout),
    reach: undefined,
  });
  const fit = (label: string, d: Draft) =>
    void fitted(d).then((better) =>
      // Unless the user has changed something meanwhile.
      setDrafts((old) => (old[label] === d ? { ...old, [label]: better } : old)),
    );

  const measured = (found: Record<string, VideoMeasurement>, lead: string, moved: Clip | null) => {
    const fresh = Object.fromEntries(
      Object.entries(found).map(([label, m]) => [label, draftFor(m, drafts[BY_HAND])]),
    );
    setSeen(found);
    setClip(moved);
    setWho(lead);
    setDrafts((old) => ({ [BY_HAND]: old[BY_HAND], ...fresh }));
    for (const label of Object.keys(found)) if (found[label].lifts_seen) fit(label, fresh[label]);
  };
  const resized = (label: string, m: VideoMeasurement, moved: Clip | null) => {
    const next = draftFor(m, drafts[label]);
    setSeen((old) => ({ ...old, [label]: m }));
    setClip(moved);
    setDrafts((old) => ({ ...old, [label]: next }));
    if (m.lifts_seen) fit(label, next);
  };
  const shortest = Math.min(...people.map((p) => p.stature_cm));
  const shortened = (f: Field) =>
    draft.reach === layout[f] && f.endsWith("distance_cm") && !!seen[mine] && read(seen[mine], f) > layout[f];

  const save = async () => {
    setBusy(true);
    setProblem(null);
    const liftFor = (label: string) => {
      const d = drafts[label];
      const fixed = FIELDS.filter((f) => d.limits[f]);
      return {
        task: taskFor(d),
        limits: Object.fromEntries(fixed.map((f) => [f, { min: d.layout[f], max: d.layout[f] }])),
      };
    };
    const input: StationInput = {
      name: name.trim(),
      site: site.trim(),
      ...liftFor(main),
      population: people as StationInput["population"],
      clip: way === "cctv" ? clip : null,
      others: others.map((label) => ({ label, ...liftFor(label) })) as StationInput["others"],
    };
    try {
      let id = "";
      const search = watch(
        input.task,
        input.population,
        true,
        async (tell) => {
          ({ id } = await createStation(input));
          return searchStation(id, tell);
        },
        several ? main : undefined,
        others.map((label) => ({ label, search: () => searchStation(id, () => {}, label) })),
      );
      // Once the station is saved, its own page can say that it isn't scored.
      await search.catch((error) => {
        if (!id) throw error;
      });
      router.push(`/stations/${id}`);
    } catch (error) {
      setProblem((error as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto grid max-w-7xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-12 lg:py-12">
      <form
        className="order-2 space-y-12 lg:order-1"
        onSubmit={(e) => {
          e.preventDefault();
          if (ok && name.trim() && !busy) void save();
        }}
      >
        <div className="max-lg:hidden">
          <Intro />
        </div>

        <Part title="The job">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Name" value={name} onChange={setName} placeholder="Bin pick" />
            <TextField label="Where it is" value={site} onChange={setSite} placeholder="Line 2" />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <NumberField label="Load" unit="kg" min={0.5} max={100} step={0.5} value={load} onChange={setLoad} />
            <NumberField label="Rate" unit="lifts/hour" min={1} max={900} value={rate} onChange={setRate} />
            <NumberField label="Shift" unit="hours" min={0.5} max={12} step={0.5} value={hours} onChange={setHours} />
          </div>
          <div>
            <p className="mb-1.5 text-sm font-medium">How good is the grip?</p>
            <Segmented
              label="How good is the grip?"
              value={grip}
              onChange={setGrip}
              options={[
                { value: "good", label: "Handles" },
                { value: "fair", label: "Okay" },
                { value: "poor", label: "Slippery or bulky" },
              ]}
            />
          </div>
        </Part>

        <Part title="The station">
          <Segmented
            label="How to enter it"
            value={way}
            onChange={setWay}
            options={[
              { value: "type", label: "Use a tape measure" },
              { value: "cctv", label: "Use a CCTV clip" },
            ]}
          />
          {way === "cctv" && (
            <VideoPicker
              video={video}
              who={who}
              onChoose={setWho}
              onMeasured={measured}
              onResized={resized}
            />
          )}
          {several && !idle && (
            <div className="space-y-4 pt-2">
              <h3 className="text-lg font-semibold">{mine}&apos;s lift</h3>
              <div className="grid grid-cols-2 gap-4">
                <NumberField label="Load" unit="kg" min={0.5} max={100} step={0.5} value={draft.load ?? load} onChange={(v) => change(() => ({ load: v }))} />
                <NumberField label="Rate" unit="lifts/hour" min={1} max={900} value={draft.rate ?? rate} onChange={(v) => change(() => ({ rate: v }))} />
              </div>
            </div>
          )}
          <div className={cn("space-y-5", idle && "hidden")}>
            {FIELDS.map((field) => (
              <SliderField
                key={field}
                label={FIELD_TEXT[field].label}
                help={FIELD_TEXT[field].help}
                min={SLIDER[field][0]}
                max={SLIDER[field][1]}
                value={layout[field]}
                shown={withUnit(field, layout[field])}
                color="var(--color-before)"
                onChange={(v) => change((old) => ({ layout: { ...old.layout, [field]: v } }))}
              >
                <div className="flex flex-wrap items-center justify-between gap-x-4 text-sm">
                  <label className="flex min-h-7 cursor-pointer items-center gap-2 text-text-dim">
                    <input
                      type="checkbox"
                      className="size-4 accent-[var(--color-text)]"
                      checked={!!limits[field]}
                      onChange={(e) =>
                        change((old) => ({
                          limits: {
                            ...old.limits,
                            [field]: e.target.checked ? { min: layout[field], max: layout[field] } : undefined,
                          },
                        }))
                      }
                    />
                    This can&apos;t change
                  </label>
                  {unsure(field) && (
                    <span className="text-before">The camera isn&apos;t sure. Please measure this one.</span>
                  )}
                  {shortened(field) && (
                    <span className="text-before">
                      The clip shows {withUnit(field, read(seen[mine], field))}. Someone {shortest} cm tall
                      can&apos;t reach that far, so please measure this one.
                    </span>
                  )}
                </div>
              </SliderField>
            ))}
          </div>
        </Part>

        <Part title="The people">
          <p className="text-[15px] text-text-dim">
            Every layout is scored for all of these and judged by whoever has it worst. Use the
            shortest, middle and tallest people who work here.
          </p>
          <div className="space-y-3">
            {people.map((p, i) => {
              const edit = (patch: Partial<Worker>) =>
                setPeople((old) => old.map((q, n) => (n === i ? { ...q, ...patch } : q)));
              return (
                <fieldset key={p.label} className="grid grid-cols-2 gap-4 sm:grid-cols-[6rem_1fr_1fr] sm:items-center">
                  <legend className="float-left text-[15px] font-medium max-sm:col-span-2 sm:pt-6">
                    {p.label}
                  </legend>
                  <NumberField label="Height" unit="cm" min={120} max={220} value={p.stature_cm} onChange={(v) => edit({ stature_cm: v })} />
                  <NumberField label="Weight" unit="kg" min={30} max={200} value={p.mass_kg} onChange={(v) => edit({ mass_kg: v })} />
                </fieldset>
              );
            })}
          </div>
        </Part>

        <div className="border-t border-rule pt-6">
          <Button type="submit" look="accent" disabled={!ok || !name.trim() || busy}>
            {busy ? "Searching…" : "Save and score"}
          </Button>
          <p role="status" className={cn("mt-3 text-sm", problem ? "text-before" : "text-text-dim")}>
            {problem ??
              (!name.trim()
                ? "Give the station a name first."
                : ok
                  ? `${number(totalLifts(taskFor(drafts[main])))} lifts a shift${several ? ` for ${main}` : ""}.`
                  : "Some numbers above need fixing first.")}
          </p>
        </div>
        {show}
      </form>

      <div className="order-1 lg:order-2">
        <div className="mb-6 lg:hidden">
          <Intro />
        </div>
        <div className="sticky top-20 overflow-hidden rounded-card">
          {replay ? (
            <ClipStage clip={clip} view={clipView} chosen={mine} video={video} className={STAGE} />
          ) : (
            <StationStage view={view} load={0} orbit insetBottom={56} className={STAGE} />
          )}
          {clip && way === "cctv" && (
            <Segmented
              dark
              label="What to show"
              className="absolute top-4 left-4"
              value={stage}
              onChange={setStage}
              options={[
                { value: "clip", label: "Your clip" },
                { value: "sketch", label: "Your numbers" },
              ]}
            />
          )}
          <p className="absolute inset-x-0 bottom-0 px-4 py-3 text-sm text-bone-dim">
            {replay
              ? "Your clip in 3D. The spine lights up as the back bends. Drag to look around."
              : "A sketch of your numbers. The scores come after you save."}
          </p>
        </div>
      </div>
    </div>
  );
}

function Intro() {
  return (
    <>
      <h1 className="text-4xl font-semibold sm:text-5xl">Add a station</h1>
      <p className="mt-3 max-w-prose text-lg text-text-dim">
        Pick one lift that gets repeated all day. You need a tape measure and about two minutes.
      </p>
    </>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-5">
      <h2 className="border-b border-rule pb-2 text-2xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}
