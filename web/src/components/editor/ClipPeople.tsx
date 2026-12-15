"use client";

import { useEffect, useId, useState, type RefObject } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/Fields";
import { Segmented } from "@/components/ui/Segmented";
import type { Clip, PeopleMeasurement, PersonBox, PostureTime, VideoMeasurement } from "@/contracts/types";
import { scorePostures } from "@/lib/api";
import { clipOf } from "@/lib/clip";
import { PostureStrip } from "./PostureStrip";

/** Where someone is at this moment, or null while we can't see them. */
function boxAt(boxes: PersonBox[], seconds: number): PersonBox | null {
  const after = boxes.findIndex((b) => b.seconds >= seconds);
  const b = boxes[after < 0 ? boxes.length - 1 : after];
  const a = boxes[after - 1] ?? b;
  if (!b || Math.min(Math.abs(b.seconds - seconds), Math.abs(a.seconds - seconds)) > 1) return null;
  const u = b.seconds > a.seconds ? Math.min(1, (seconds - a.seconds) / (b.seconds - a.seconds)) : 0;
  const mix = (side: "left" | "top" | "right" | "bottom") => a[side] + (b[side] - a[side]) * u;
  return { seconds, left: mix("left"), top: mix("top"), right: mix("right"), bottom: mix("bottom") };
}

/** Every distance in a clip grows with the height it was scaled to. Angles don't. */
function atHeight(m: VideoMeasurement, from: number, to: number): VideoMeasurement {
  const scaled = (n: VideoMeasurement["turn_deg"]) => ({ ...n, value: (n.value * to) / from });
  return {
    ...m,
    pick_height_cm: scaled(m.pick_height_cm),
    pick_distance_cm: scaled(m.pick_distance_cm),
    place_height_cm: scaled(m.place_height_cm),
    place_distance_cm: scaled(m.place_distance_cm),
  };
}

const jumpTo = (player: HTMLVideoElement, seconds: number) => {
  player.pause();
  player.currentTime = seconds;
  player.scrollIntoView({ block: "nearest", behavior: "smooth" });
};

/**
 * Everyone we could follow in a clip. The user checks each person's numbers and
 * says how tall they are. Nobody is named, and nobody is compared with anyone.
 */
export function ClipPeople({
  clip,
  found,
  video,
  who,
  onChoose,
  onResized,
}: {
  clip: File;
  found: PeopleMeasurement;
  /** The player, so that the 3D replay can keep time with it. */
  video: RefObject<HTMLVideoElement | null>;
  who: string;
  onChoose: (label: string) => void;
  /** Someone's height changed, and every distance of theirs with it. */
  onResized: (label: string, measurement: VideoMeasurement, clip: Clip | null) => void;
}) {
  const { people } = found;
  const lead = people.find((p) => p.measurement.lifts_seen > 0);
  const [source, setSource] = useState<string | null>(null);
  const [now, setNow] = useState(0);
  const [heights, setHeights] = useState(() =>
    Object.fromEntries(people.map((p) => [p.label, p.stature_cm])),
  );
  const [postures, setPostures] = useState<Record<string, PostureTime>>({});
  const heading = useId();
  const person = people.find((p) => p.label === who) ?? people[0];
  const { measurement } = person;
  const boxed = people.some((p) => p.boxes.length > 0);

  // The clip plays from the user's own computer. The server has deleted its copy.
  useEffect(() => {
    if (!boxed) return;
    const url = URL.createObjectURL(clip);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address only exists in the browser
    setSource(url);
    return () => URL.revokeObjectURL(url);
  }, [clip, boxed]);

  useEffect(() => {
    if (!source) return;
    let request = 0;
    const tick = () => {
      setNow(video.current?.currentTime ?? 0);
      request = requestAnimationFrame(tick);
    };
    request = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(request);
  }, [source, video]);

  useEffect(() => {
    let current = true;
    for (const { label, measurement: m } of people)
      scorePostures(m.frames)
        .then((time) => current && time && setPostures((old) => ({ ...old, [label]: time })))
        .catch(() => null); // an extra: the numbers for the station don't need it
    return () => {
      current = false;
    };
  }, [people]);

  const resize = (height: number) => {
    const tall = { ...heights, [who]: height };
    setHeights(tall);
    if (Object.values(tall).every((h) => h >= 120 && h <= 220))
      onResized(
        who,
        atHeight(measurement, person.stature_cm, height),
        clipOf(found, tall, (lead ?? people[0]).label),
      );
  };

  const seek = (seconds: number) => {
    if (video.current) jumpTo(video.current, seconds);
  };

  const lifts = measurement.lifts_seen;
  const posture = postures[who];

  return (
    <section aria-labelledby={heading} className="space-y-5 rounded-card border border-rule bg-card p-4 sm:p-5">
      <div>
        <h3 id={heading} className="text-lg font-semibold">
          {people.length === 1 ? "We followed one person" : `We followed ${people.length} people`}
        </h3>
        {people.length > 1 && (
          <p className="mt-1 text-sm text-text-dim">
            Numbered from left to right. Each person gets their own scores and their own better
            layout. Choose one to check their numbers.
          </p>
        )}
      </div>

      {source && (
        <div className="relative mx-auto w-fit overflow-hidden rounded-lg bg-ink-950">
          <video
            ref={video}
            src={source}
            controls
            muted
            playsInline
            loop
            autoPlay
            // AVI and MKV clips can be measured, but most browsers can't play them.
            onError={() => setSource(null)}
            className="max-h-[360px] max-w-full"
          />
          {people.map((p) => {
            const box = boxAt(p.boxes, now);
            if (!box) return null;
            const on = p.label === who;
            return (
              <div
                key={p.label}
                aria-hidden
                className={`pointer-events-none absolute rounded-md border-2 ${on ? "border-bone" : "border-bone/45"}`}
                style={{
                  left: `${box.left * 100}%`,
                  top: `${box.top * 100}%`,
                  width: `${(box.right - box.left) * 100}%`,
                  height: `${(box.bottom - box.top) * 100}%`,
                }}
              >
                <span
                  className={`absolute -top-0.5 -left-0.5 rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap ${
                    on ? "bg-bone text-ink-950" : "bg-ink-950/75 text-bone"
                  }`}
                >
                  {p.label}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {people.length > 1 && (
        <Segmented
          label="Whose numbers to check"
          value={who}
          onChange={onChoose}
          options={people.map((p) => ({ value: p.label, label: p.label }))}
        />
      )}

      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <p className="max-w-72 text-[15px]">
          {lifts > 0
            ? `Found ${lifts} ${lifts === 1 ? "lift" : "lifts"}. The numbers below are filled in. Please check them.`
            : lead
              ? `We saw no lift here, so there is nothing to score for ${who}. They stay in the 3D view.`
              : "We saw no lift here, so we can't fill in the numbers below. Please type them in."}
        </p>
        {people.length > 1 && (
          <div className="w-40">
            <NumberField
              label={`Height of ${who}`}
              unit="cm"
              min={120}
              max={220}
              value={heights[who]}
              onChange={resize}
            />
          </div>
        )}
      </div>

      {posture && (
        <div className="border-t border-rule pt-5">
          <PostureStrip time={posture} now={source ? now : undefined} />
          {source && posture.worst_reba.score >= 4 && (
            <Button look="outline" size="sm" className="mt-3" onClick={() => seek(posture.worst.seconds)}>
              Show the hardest moment
            </Button>
          )}
        </div>
      )}

      {[...found.warnings, ...measurement.warnings].map((warning) => (
        <p key={warning} className="text-sm text-text-dim">
          {warning}
        </p>
      ))}
    </section>
  );
}
