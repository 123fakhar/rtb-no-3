"use client";

import React from "react";
import { useAuth } from "@/context/AuthContext";

const MESSAGE = "Please offer the Isha prayer.";
const ISHA_MINUTES = 22 * 60 + 45;
const NIGHT_END_MINUTES = 6 * 60 + 30;

/** Pakistan time parts for the current moment. */
function pktParts(now = new Date()) {
  const pkt = new Date(now.getTime() + 5 * 60 * 60 * 1000);
  return {
    year: pkt.getUTCFullYear(),
    month: pkt.getUTCMonth(),
    day: pkt.getUTCDate(),
    minutes: pkt.getUTCHours() * 60 + pkt.getUTCMinutes(),
  };
}

/**
 * Isha reminder belongs to the night that starts at 10:45 PM Pakistan time
 * and stays available until 6:30 AM the next morning.
 */
function ishaNightKey(now = new Date()) {
  const pkt = pktParts(now);
  let year = pkt.year;
  let month = pkt.month;
  let day = pkt.day;
  if (pkt.minutes < ISHA_MINUTES) {
    const previous = new Date(Date.UTC(year, month, day - 1));
    year = previous.getUTCFullYear();
    month = previous.getUTCMonth();
    day = previous.getUTCDate();
  }
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function inIshaWindow(now = new Date()) {
  const minutes = pktParts(now).minutes;
  return minutes >= ISHA_MINUTES || minutes < NIGHT_END_MINUTES;
}

function storageKey(userId: string, now = new Date()) {
  return `isha-prayer-popup-seen:${userId}:${ishaNightKey(now)}`;
}

function msUntilNextCheck(now = new Date()) {
  const pkt = pktParts(now);
  const seconds = new Date(now.getTime() + 5 * 60 * 60 * 1000).getUTCSeconds();
  if (inIshaWindow(now)) {
    const end = pkt.minutes >= ISHA_MINUTES ? 24 * 60 + NIGHT_END_MINUTES : NIGHT_END_MINUTES;
    const remainingMinutes = end - pkt.minutes;
    return Math.max(1000, remainingMinutes * 60 * 1000 - seconds * 1000);
  }
  const remainingMinutes = ISHA_MINUTES - pkt.minutes;
  return Math.max(1000, remainingMinutes * 60 * 1000 - seconds * 1000);
}

export function IshaPrayerPopup() {
  const { user } = useAuth();
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    if (!user?.id) return;
    const role = user.role;
    if (role !== "ADMIN" && role !== "MANAGER" && role !== "CLOSER" && role !== "AGENT") return;

    let timer = 0;
    const sync = () => {
      const now = new Date();
      const shouldShow = inIshaWindow(now) && window.localStorage.getItem(storageKey(user.id, now)) !== "1";
      setOpen(shouldShow);
      timer = window.setTimeout(sync, msUntilNextCheck(now));
    };

    sync();
    return () => window.clearTimeout(timer);
  }, [user?.id, user?.role]);

  if (!open || !user) return null;

  const dismiss = () => {
    window.localStorage.setItem(storageKey(user.id), "1");
    setOpen(false);
  };

  return (
    <div className="fixed inset-0 z-[95] bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="kukie-card w-full max-w-md border border-slate-200/80 p-6 sm:p-8 text-center">
        <p className="text-base sm:text-lg font-semibold text-slate-900 leading-relaxed">
          {MESSAGE}
        </p>
        <button
          type="button"
          onClick={dismiss}
          className="btn-primary mt-6 w-full py-3 text-xs rounded-2xl"
        >
          Continue
        </button>
      </div>
    </div>
  );
}
