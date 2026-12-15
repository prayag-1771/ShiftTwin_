import type { Metadata } from "next";
import { StationList } from "@/components/StationList";

export const metadata: Metadata = { title: "Stations" };

export default function Stations() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14">
      <h1 className="text-4xl font-semibold sm:text-5xl">Stations</h1>
      <p className="mt-3 mb-8 max-w-prose text-lg text-text-dim">
        The hardest ones on the back come first.
      </p>
      <StationList />
    </div>
  );
}
