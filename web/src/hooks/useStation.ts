"use client";

import { useCallback, useEffect, useState } from "react";
import type { Station } from "@/contracts/types";
import { ApiError, getStation } from "@/lib/api";

export type StationState =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "error"; message: string }
  | { status: "ready"; station: Station; live: boolean };

export function useStation(id: string) {
  const [state, setState] = useState<StationState>({ status: "loading" });

  useEffect(() => {
    let current = true;
    getStation(id)
      .then(({ data, live }) => current && setState({ status: "ready", station: data, live }))
      .catch((error: Error) => {
        if (!current) return;
        setState(
          error instanceof ApiError && error.status !== 404
            ? { status: "error", message: error.message }
            : { status: "missing" },
        );
      });
    return () => {
      current = false;
    };
  }, [id]);

  const update = useCallback(
    (station: Station) => setState({ status: "ready", station, live: true }),
    [],
  );
  return [state, update] as const;
}
