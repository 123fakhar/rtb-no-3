"use client";

import React from "react";
import { useAuth } from "@/context/AuthContext";

const MESSAGE = "Please recite Durood Shareef and send blessings upon our beloved Prophet Muhammad ﷺ.";

function storageKey(userId: string) {
  return `durood-popup-seen:${userId}`;
}

export function DuroodPopup() {
  const { user } = useAuth();
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    if (!user?.id) return;
    const role = user.role;
    if (role !== "ADMIN" && role !== "MANAGER" && role !== "CLOSER" && role !== "AGENT") return;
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
