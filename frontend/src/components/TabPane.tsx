"use client";

import React, { useEffect, useState } from "react";
import { TabActiveContext } from "@/lib/liveRefresh";

export function TabPane({
  tab,
  current,
  children,
}: {
  tab: string;
  current: string;
  children: React.ReactNode;
}) {
  const active = current === tab;
  const [seen, setSeen] = useState(active);

  useEffect(() => {
    if (active) setSeen(true);
  }, [active]);

  if (!seen && !active) return null;

  return (
    <TabActiveContext.Provider value={active}>
      <div hidden={!active} className={active ? undefined : "hidden"}>{children}</div>
    </TabActiveContext.Provider>
  );
}
