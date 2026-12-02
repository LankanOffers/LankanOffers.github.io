"use client";

import { useEffect, useState } from "react";
import { colomboDate } from "@/lib/dates";

/**
 * Today's date in Asia/Colombo. The first render uses the build-time date so the
 * static HTML hydrates without mismatches; after mounting it switches to the
 * visitor's real date and re-checks every minute (midnight rollover).
 */
export function useToday(buildToday: string): string {
  const [today, setToday] = useState(buildToday);
  useEffect(() => {
    const update = () => setToday(colomboDate(new Date()));
    update();
    const timer = window.setInterval(update, 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return today;
}
