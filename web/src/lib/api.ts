import type {
  Advice,
  Language,
  OptimiseResult,
  ParsedLimits,
  PeopleMeasurement,
  PoseFrame,
  PostureTime,
  SearchUpdate,
  Station,
  StationInput,
  VideoMeasurement,
} from "@/contracts/types";
import sampleAdvice from "@/contracts/advice.json";
import sampleStations from "@/contracts/stations.json";

/**
 * With no API address, a published copy of the site shows the sample stations.
 * It must not go looking for a server on the visitor's own computer.
 */
const BASE =
  process.env.NEXT_PUBLIC_API_URL ??
  (process.env.NODE_ENV === "development" ? "http://localhost:8000" : null);

export const samples = sampleStations as unknown as Station[];

/** Seconds to wait on a first page. Free hosting can take a minute to wake up. */
const WAKING = 70;

/** The API answered, and the answer was no. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Nothing answered. */
export class OfflineError extends Error {
  constructor() {
    super("The ShiftTwin service is not running, so this can't be done right now.");
  }
}

async function ask(path: string, init: RequestInit, seconds: number): Promise<Response> {
  if (!BASE) throw new OfflineError();
  let response: Response;
  try {
    response = await fetch(BASE + path, { ...init, signal: AbortSignal.timeout(seconds * 1000) });
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError")
      throw new ApiError("This is taking too long. Please try again.", 408);
    throw new OfflineError();
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const detail = typeof body?.detail === "string" ? body.detail : null;
    throw new ApiError(
      detail ??
        (response.status === 422
          ? "Some of these numbers are outside what we can work with."
          : "Something went wrong on our side. Please try again."),
      response.status,
    );
  }
  return response;
}

async function call<T>(path: string, init: RequestInit = {}, seconds = 20): Promise<T> {
  const response = await ask(path, init, seconds);
  return response.status === 204 ? (undefined as T) : response.json();
}

const send = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export interface Loaded<T> {
  data: T;
  /** False when the bundled samples are standing in for the API. */
  live: boolean;
}

export async function listStations(): Promise<Loaded<Station[]>> {
  try {
    return { data: await call<Station[]>("/stations", {}, WAKING), live: true };
  } catch (error) {
    if (error instanceof OfflineError) return { data: samples, live: false };
    throw error;
  }
}

export async function getStation(id: string): Promise<Loaded<Station>> {
  try {
    return { data: await call<Station>(`/stations/${encodeURIComponent(id)}`, {}, WAKING), live: true };
  } catch (error) {
    const sample = samples.find((s) => s.id === id);
    if (error instanceof OfflineError && sample) return { data: sample, live: false };
    throw error;
  }
}

export const createStation = (input: StationInput) =>
  call<Station>("/stations", send("POST", input));

export const updateStation = (id: string, input: StationInput) =>
  call<Station>(`/stations/${id}`, send("PUT", input));

export const deleteStation = (id: string) =>
  call<void>(`/stations/${id}`, { method: "DELETE" });

/** Searches for a better layout, and passes on every round while it runs. `who`
    is someone else in the clip, instead of the station's own lift. */
export async function searchStation(
  id: string,
  onUpdate: (update: SearchUpdate) => void,
  who?: string,
): Promise<OptimiseResult> {
  const query = who ? `?who=${encodeURIComponent(who)}` : "";
  const response = await ask(`/stations/${id}/search${query}`, { method: "POST" }, 120);
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let text = "";
  for (;;) {
    const { done, value } = await reader.read().catch(() => {
      throw new ApiError("The connection dropped during the search. Please try again.", 0);
    });
    const lines = (text + (value ?? "")).split("\n");
    text = lines.pop()!;
    for (const line of lines) {
      const update = JSON.parse(line) as SearchUpdate;
      if (update.problem) throw new ApiError(update.problem, 422);
      onUpdate(update);
      if (update.result) return update.result;
    }
    if (done) throw new ApiError("The search stopped early. Please try again.", 0);
  }
}

/** The furthest anyone here can reach, in cm, or null if everyone can already do
    this lift. A clip shows one person, and someone shorter may not reach as far. */
export async function furthestReach(
  task: Station["task"],
  population: Station["population"],
): Promise<number | null> {
  const { pick_distance_cm: pick, place_distance_cm: place } = task.layout;
  for (let cap = Math.max(pick, place); cap >= 30; cap -= 3) {
    const layout = {
      ...task.layout,
      pick_distance_cm: Math.min(pick, cap),
      place_distance_cm: Math.min(place, cap),
    };
    try {
      await call("/engine/assess", send("POST", { task: { ...task, layout }, population }));
      return cap < Math.max(pick, place) ? cap : null;
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 422)) throw error;
    }
  }
  return null;
}

export const readLimits = (text: string, task: Station["task"]) =>
  call<ParsedLimits>("/advisor/limits", send("POST", { text, task }), 60);

/** Null when there is nothing to say about this station in particular. */
export async function getAdvice(station: Station, language: Language): Promise<Advice | null> {
  if (!station.result) return null;
  let advice: Advice;
  try {
    advice = await call<Advice>(
      "/advisor/explain",
      send("POST", { task: station.task, result: station.result, language }),
      60,
    );
  } catch (error) {
    if (!(error instanceof OfflineError)) throw error;
    advice = sampleAdvice as Advice;
  }
  // The sample advice is about the first sample station and no other.
  if (advice.written_by !== "sample") return advice;
  const about = JSON.stringify(samples[0].result?.changes.map((c) => [c.field, c.before, c.after]));
  const ours = JSON.stringify(station.result.changes.map((c) => [c.field, c.before, c.after]));
  return about === ours && language === "en" ? advice : null;
}

/** True when a server is running, but is too old to know about this request. */
const missing = (error: unknown) =>
  error instanceof ApiError && (error.status === 404 || error.status === 405);

/** Measures everyone in the clip, or the one main worker on an older server. */
export async function measureVideo(video: File, statureCm: number): Promise<PeopleMeasurement> {
  const form = new FormData();
  form.append("video", video);
  form.append("stature_cm", String(statureCm));
  const init = { method: "POST", body: form };
  try {
    return await call<PeopleMeasurement>("/vision/people", init, 240);
  } catch (error) {
    if (!missing(error)) throw error;
  }
  const measurement = await call<VideoMeasurement>("/vision/measure", init, 180);
  return {
    people: [{ label: "Worker 1", stature_cm: statureCm, boxes: [], measurement }],
    warnings: [],
  };
}

/** Time spent in risky postures. Null when the server can't work that out. */
export async function scorePostures(frames: PoseFrame[]): Promise<PostureTime | null> {
  if (frames.length < 2) return null;
  try {
    return await call<PostureTime>("/engine/posture", send("POST", { frames }), 60);
  } catch (error) {
    if (missing(error)) return null;
    throw error;
  }
}
