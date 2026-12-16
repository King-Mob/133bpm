// Live countdown to the next scheduled broadcast (NEXT_SHOW_UTC in
// lib/config.ts), rendered on /guest when the host isn't on camera. Uses
// Temporal (native in current browsers) to parse the show date and diff it;
// re-renders every second, and drops the notice once the date has passed.
import { useEffect, useState } from "react";
import { NEXT_SHOW_UTC } from "../lib/config";

export interface BroadcastCountdown {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  /** false once NEXT_SHOW_UTC is in the past — the notice should disappear */
  upcoming: boolean;
}

const EMPTY: BroadcastCountdown = {
  days: 0,
  hours: 0,
  minutes: 0,
  seconds: 0,
  upcoming: false,
};


export function useBroadcastNotice(): BroadcastCountdown {
  // The show date is parsed once: an invalid edit shows up in the console and
  // the hook stays "not upcoming" instead of crashing the page.
  const [targetMs] = useState<number | null>(() => {
    try {
      return Temporal.ZonedDateTime.from(NEXT_SHOW_UTC).epochMilliseconds;
    } catch (e) {
      console.error(`Invalid NEXT_SHOW_UTC "${NEXT_SHOW_UTC}"`, e);
      return null;
    }
  });

  const [remaining, setRemaining] = useState<BroadcastCountdown>(EMPTY);

  useEffect(() => {
    if (targetMs === null) return;
    const update = () => {
      const target = Temporal.Instant.fromEpochMilliseconds(targetMs);
      const dur = target.until(Temporal.Now.instant()).abs();
      const r = dur.round({ largestUnit: "day", smallestUnit: "second" });
      setRemaining({
        days: r.days,
        hours: r.hours,
        minutes: r.minutes,
        seconds: r.seconds,
        upcoming: dur.sign > 0,
      });
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [targetMs]);

  return remaining;
}
