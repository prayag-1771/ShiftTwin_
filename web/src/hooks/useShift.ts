"use client";

import { useCallback, useEffect, useState } from "react";

/** A clock that runs a whole shift in a few seconds. */
export function useShift(hours: number, seconds = 14, start = 0) {
  const [hour, setHour] = useState(start);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    let request = 0;
    let last = 0;
    const tick = (now: number) => {
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      setHour((h) => Math.min(hours, h + (dt / seconds) * hours));
      request = requestAnimationFrame(tick);
    };
    request = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(request);
  }, [playing, hours, seconds]);

  const done = hour >= hours;
  const running = playing && !done;

  const toggle = useCallback(() => {
    if (running) return setPlaying(false);
    if (done) setHour(0);
    setPlaying(true);
  }, [running, done]);
  const seek = useCallback((h: number) => {
    setPlaying(false);
    setHour(h);
  }, []);
  const restart = useCallback(() => {
    setHour(0);
    setPlaying(true);
  }, []);

  return { hour, playing: running, done, toggle, seek, restart };
}
