import type { StationState } from "@/hooks/useStation";
import { ButtonLink } from "./ui/Button";

/** What to show while a station is loading, or when it can't be shown. */
export function StationMessage({ state }: { state: Exclude<StationState, { status: "ready" }> }) {
  if (state.status === "loading")
    return (
      <div className="graph-dark grid min-h-[70svh] place-items-center text-bone-dim">
        <p role="status" className="animate-pulse">
          Setting up the station…
        </p>
      </div>
    );
  return (
    <div className="mx-auto max-w-xl px-4 py-28">
      <h1 className="text-4xl font-semibold">
        {state.status === "missing" ? "We can't find that station" : "This station didn't load"}
      </h1>
      <p className="mt-4 text-lg text-text-dim">
        {state.status === "missing"
          ? "It may have been deleted, or the service that stores it isn't running."
          : state.message}
      </p>
      <ButtonLink href="/stations" className="mt-8">
        See all stations
      </ButtonLink>
    </div>
  );
}
