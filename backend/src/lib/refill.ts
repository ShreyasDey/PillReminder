// Consumption-aware refill math. Pure functions, no DB/I-O — unit tested.
//
// Turns a dispensed quantity into an estimated run-out date by working out how
// many units a medicine actually burns per calendar day: units-per-dose × the
// number of dose-times a day × the fraction of days the schedule is active
// (a weekly or cyclic medicine consumes less per calendar day than a daily one).

import type { Schedule } from "./schedule.js";

// Fallback when no dispensed quantity is captured — a typical monthly refill.
export const DEFAULT_SUPPLY_DAYS = 30;

export interface ConsumptionInput {
  dose: string | null; // "1 tablet", "2 tablets", "5 ml" — units per single dose
  dosesPerDay: number; // how many times a day it's taken (dose-time rows in the group)
  schedule: Schedule;
  weeklyDays?: number[]; // 0=Sun..6=Sat — days it's taken when schedule="weekly"
  cyclicOn?: number | null;
  cyclicOff?: number | null;
}

/** Parse the leading number from a dose string ("2 tablets" → 2). Defaults to 1. */
export function unitsPerDose(dose: string | null): number {
  const m = (dose || "").match(/(\d+(?:\.\d+)?)/);
  const n = m ? parseFloat(m[1]) : NaN;
  return Number.isFinite(n) && n > 0 ? n : 1;
}

/**
 * Fraction of calendar days the medicine is actually taken (0–1).
 * daily → 1; weekly → takenDays/7; cyclic → on/(on+off). Unspecified → 1.
 */
export function activeDayFraction(med: ConsumptionInput): number {
  if (med.schedule === "weekly") {
    const d = med.weeklyDays?.length ?? 0;
    return d > 0 ? d / 7 : 1; // no days chosen → treat as daily (matches isActiveOn)
  }
  if (med.schedule === "cyclic") {
    const on = med.cyclicOn ?? 0;
    const off = med.cyclicOff ?? 0;
    const cycle = on + off;
    return on > 0 && cycle > 0 ? on / cycle : 1;
  }
  return 1; // daily
}

/** Average units consumed per calendar day. Always > 0. */
export function dailyUnits(med: ConsumptionInput): number {
  const perDay = unitsPerDose(med.dose) * Math.max(1, med.dosesPerDay) * activeDayFraction(med);
  return perDay > 0 ? perDay : unitsPerDose(med.dose); // guard against a 0 fraction
}

/**
 * Whole days a dispensed `quantity` of units will last at the medicine's
 * consumption rate. Clamped to [1, 3650] so a tiny order still reminds soon and
 * a huge one can't overflow. Returns null when quantity is missing/invalid.
 */
export function daysOfSupply(quantity: number | null | undefined, med: ConsumptionInput): number | null {
  if (quantity == null || !Number.isFinite(quantity) || quantity <= 0) return null;
  const days = Math.floor(quantity / dailyUnits(med));
  return Math.min(3650, Math.max(1, days));
}

/**
 * Estimated run-out date. Uses consumption math when a quantity is known,
 * otherwise falls back to a standard monthly supply from `from`.
 */
export function estimateRefillDueAt(
  quantity: number | null | undefined,
  med: ConsumptionInput,
  from: Date = new Date(),
): Date {
  const days = daysOfSupply(quantity, med) ?? DEFAULT_SUPPLY_DAYS;
  return new Date(from.getTime() + days * 86_400_000);
}
