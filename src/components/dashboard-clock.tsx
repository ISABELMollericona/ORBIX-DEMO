"use client";

import { useEffect, useState } from "react";

const dateFormatter = new Intl.DateTimeFormat("es-BO", {
  dateStyle: "full",
  timeZone: "America/La_Paz",
});
const timeFormatter = new Intl.DateTimeFormat("es-BO", {
  timeStyle: "medium",
  timeZone: "America/La_Paz",
});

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
        date: dateFormatter.format(now),
        time: timeFormatter.format(now),
      });
    };
    const intervalId = window.setInterval(updateClock, 1_000);
    return () => window.clearInterval(intervalId);
  }, []);

  return (
    <div aria-live="off">
      <p className="font-semibold capitalize">{clock.date}</p>
      <p className="mt-1 text-sm text-white/80">{clock.time}</p>
    </div>
  );
}
