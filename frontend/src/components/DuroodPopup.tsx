"use client";

import React from "react";
import { useAuth } from "@/context/AuthContext";

const MESSAGE = "Please recite Durood Shareef and send blessings upon our beloved Prophet Muhammad ﷺ.";

/** Shift day starts at 6:30 PM Pakistan time and lasts until the next 6:30 PM. */
function shiftDayKey(now = new Date()) {
  const pkt = new Date(now.getTime() + 5 * 60 * 60 * 1000);
  let year = pkt.getUTCFullYear();
  let month = pkt.getUTCMonth();
  let day = pkt.getUTCDate();
  const minutes = pkt.getUTCHours() * 60 + pkt.getUTCMinutes();
  if (minutes < 18 * 60 + 30) {
    const previous = new Date(Date.UTC(year, month, day - 1));
    year = previous.getUTCFullYear();
    month = previous.getUTCMonth();
    day = previous.getUTCDate();
  }
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function storageKey(userId: string) {
  return `durood-popup-seen:${userId}:${shiftDayKey()}`;
}

export function DuroodPopup() {
  const { user } = useAuth();
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    if (!user?.id) return;
    const role = user.role;
    if (role !== "ADMIN" && role !== "MANAGER" && role !== "CLOSER" && role !== "AGENT") return;
    window.localStorage.removeItem(`durood-popup-seen:${user.id}`);
    if (window.localStorage.getItem(storageKey(user.id)) === "1") return;
    setOpen(true);
  }, [user?.id, user?.role]);

  if (!open || !user) return null;

  const dismiss = () => {
    window.localStorage.setItem(storageKey(user.id), "1");
    setOpen(false);
  };

  return (
    <div className="fixed inset-0 z-[90] bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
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
