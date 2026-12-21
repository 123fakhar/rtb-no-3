const PKT_OFFSET_MS = 5 * 60 * 60 * 1000;

export interface ShiftParts {
  year: number;
  month: number;
  day: number;
  weekday: number;
}

/** Shift starts at 6:30 PM Pakistan time and runs until 6:30 PM the next day. */
export function shiftParts(date: Date): ShiftParts {
  const pkt = new Date(date.getTime() + PKT_OFFSET_MS);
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
  return {
    year,
    month,
    day,
    weekday: new Date(Date.UTC(year, month, day)).getUTCDay(),
  };
}

export function shiftKey(parts: ShiftParts) {
  const month = String(parts.month + 1).padStart(2, "0");
  const day = String(parts.day).padStart(2, "0");
  return `${parts.year}-${month}-${day}`;
}

/** 6:30 PM Pakistan time on the shift's evening, as a UTC instant. */
export function shiftStartInstant(parts: Pick<ShiftParts, "year" | "month" | "day">) {
  return new Date(Date.UTC(parts.year, parts.month, parts.day, 13, 30, 0));
}

/** The business month starts on the 21st at 6:30 PM and runs until the next 21st. */
export function businessMonthStart(parts: Pick<ShiftParts, "year" | "month" | "day">) {
  if (parts.day >= 21) return { year: parts.year, month: parts.month, day: 21 };
  const previous = new Date(Date.UTC(parts.year, parts.month - 1, 21));
  return { year: previous.getUTCFullYear(), month: previous.getUTCMonth(), day: 21 };
}

export function businessMonthKey(parts: Pick<ShiftParts, "year" | "month" | "day">) {
  const start = businessMonthStart(parts);
  const month = String(start.month + 1).padStart(2, "0");
  return `${start.year}-${month}-21`;
}

export type PeriodRange = "day" | "week" | "month" | "quarter" | "year";

export function periodStart(range: PeriodRange, now = new Date()) {
  const parts = shiftParts(now);
  if (range === "year") return shiftStartInstant({ year: parts.year, month: 0, day: 1 });
  if (range === "quarter") {
    return shiftStartInstant({ year: parts.year, month: Math.floor(parts.month / 3) * 3, day: 1 });
  }
  if (range === "month") return shiftStartInstant(businessMonthStart(parts));
  if (range === "week") {
    const back = parts.weekday === 0 ? 6 : parts.weekday - 1;
    const monday = new Date(Date.UTC(parts.year, parts.month, parts.day - back));
    return shiftStartInstant({
      year: monday.getUTCFullYear(),
      month: monday.getUTCMonth(),
      day: monday.getUTCDate(),
    });
  }
  return shiftStartInstant(parts);
}
