"use client";

import { useEffect, useState } from "react";
import { formatDashboardDate, formatDashboardTime } from "@/lib/dashboard-clock-format";


export function DashboardClock({
  initialDate,
  initialTime,
}: {
  initialDate: string;
  initialTime: string;
}) {
  const [clock, setClock] = useState({ date: initialDate, time: initialTime });

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      setClock({
        date: formatDashboardDate(now),
        time: formatDashboardTime(now),
      });
    };
    const intervalId = window.setInterval(updateClock, 1_000);
    return () => window.clearInterval(intervalId);
  }, []);

  return (
    <div aria-live="off">
      <p className="font-semibold uppercase">{clock.date}</p>
      <p className="mt-1 text-sm text-white/80">{clock.time}</p>
    </div>
  );
}
