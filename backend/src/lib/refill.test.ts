import { describe, it, expect } from "vitest";
import {
  unitsPerDose,
  activeDayFraction,
  dailyUnits,
  daysOfSupply,
  estimateRefillDueAt,
  DEFAULT_SUPPLY_DAYS,
} from "./refill.js";

describe("unitsPerDose", () => {
  it("parses the leading number", () => {
    expect(unitsPerDose("1 tablet")).toBe(1);
    expect(unitsPerDose("2 tablets")).toBe(2);
    expect(unitsPerDose("0.5 tablet")).toBe(0.5);
    expect(unitsPerDose("5 ml")).toBe(5);
  });
  it("defaults to 1 for missing/invalid/zero", () => {
    expect(unitsPerDose(null)).toBe(1);
    expect(unitsPerDose("a tablet")).toBe(1);
    expect(unitsPerDose("0 tablet")).toBe(1);
  });
});

describe("activeDayFraction", () => {
  const base = { dose: "1 tablet", dosesPerDay: 1 } as const;
  it("daily = 1", () => {
    expect(activeDayFraction({ ...base, schedule: "daily" })).toBe(1);
  });
  it("weekly = takenDays / 7", () => {
    expect(activeDayFraction({ ...base, schedule: "weekly", weeklyDays: [1, 4] })).toBeCloseTo(2 / 7);
  });
  it("weekly with no days chosen falls back to daily", () => {
    expect(activeDayFraction({ ...base, schedule: "weekly", weeklyDays: [] })).toBe(1);
  });
  it("cyclic = on / (on + off)", () => {
    expect(activeDayFraction({ ...base, schedule: "cyclic", cyclicOn: 21, cyclicOff: 7 })).toBeCloseTo(21 / 28);
  });
});

describe("dailyUnits", () => {
  it("multiplies units/dose × doses/day × active fraction", () => {
    // 2 tablets, 3× a day, every day = 6/day
    expect(dailyUnits({ dose: "2 tablets", dosesPerDay: 3, schedule: "daily" })).toBe(6);
    // 1 tablet, once a day, twice a week ≈ 2/7 per day
    expect(dailyUnits({ dose: "1 tablet", dosesPerDay: 1, schedule: "weekly", weeklyDays: [1, 4] })).toBeCloseTo(2 / 7);
  });
});

describe("daysOfSupply", () => {
  const thrice = { dose: "1 tablet", dosesPerDay: 3, schedule: "daily" } as const;
  const once = { dose: "1 tablet", dosesPerDay: 1, schedule: "daily" } as const;
  it("a 3×/day med runs out sooner than a 1×/day med for the same quantity", () => {
    expect(daysOfSupply(30, thrice)).toBe(10);
    expect(daysOfSupply(30, once)).toBe(30);
  });
  it("returns null for missing/invalid quantity", () => {
    expect(daysOfSupply(null, once)).toBeNull();
    expect(daysOfSupply(0, once)).toBeNull();
    expect(daysOfSupply(-5, once)).toBeNull();
  });
  it("clamps a tiny order to at least 1 day", () => {
    expect(daysOfSupply(1, thrice)).toBe(1); // 1/3 → floor 0 → clamped to 1
  });
});

describe("estimateRefillDueAt", () => {
  const from = new Date("2026-07-08T00:00:00Z");
  it("uses consumption math when quantity is known", () => {
    const due = estimateRefillDueAt(30, { dose: "1 tablet", dosesPerDay: 3, schedule: "daily" }, from);
    expect(Math.round((due.getTime() - from.getTime()) / 86_400_000)).toBe(10);
  });
  it("falls back to a monthly supply when quantity is missing", () => {
    const due = estimateRefillDueAt(null, { dose: "1 tablet", dosesPerDay: 1, schedule: "daily" }, from);
    expect(Math.round((due.getTime() - from.getTime()) / 86_400_000)).toBe(DEFAULT_SUPPLY_DAYS);
  });
});
