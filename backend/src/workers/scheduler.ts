// Background worker: expands daily doses, fires medication reminders that repeat
// until the patient acts, and finalizes past-day misses. Runs as its own process
// so it can be scaled / scheduled independently of the API.

import { prisma } from "../lib/prisma.js";
import { isActiveOn, ymd, timeToMinutes } from "../lib/schedule.js";
import { emitToPatient } from "../lib/realtime.js";
import { sendPushToUser } from "../lib/webpush.js";
import { notify } from "../lib/notify.js";
import { computeDemand7d } from "../lib/demand.js";
import { t as tn, mealLabel, formatWhen, resolveLang } from "../lib/notif-i18n.js";

const TICK_MS = 60_000; // every minute
const REPEAT_MS = 30 * 60_000; // re-remind every 30 min while a dose stays pending
// Stop auto-reminding a dose once it's this many minutes past its scheduled time.
// Prevents a missed morning dose from pinging all day and late at night — after
// the window it stays pending and is finalized as "missed" the next day.
const REMINDER_WINDOW_MIN = 120;
const REFILL_LEAD_DAYS = 7; // remind this many days before the supply runs out
// How long past an appointment's start we'll still fire its reminder — lets an
// "at the time" reminder land on the next minute tick and covers brief downtime.
const APPT_REMINDER_GRACE_MS = 120 * 60_000;

// Per-patient reminder switches + language (Profile → Reminder settings / Language).
// Loaded once per tick per reminder type. Missing profile → all reminders on,
// English (safe defaults).
type RemindPrefs = { remindDoses: boolean; remindAppointments: boolean; remindRefills: boolean; lang: string };
async function loadRemindPrefs(patientIds: string[]): Promise<Map<string, RemindPrefs>> {
  const map = new Map<string, RemindPrefs>();
  if (!patientIds.length) return map;
  const profiles = await prisma.patientProfile.findMany({
    where: { userId: { in: [...new Set(patientIds)] } },
    select: { userId: true, remindDoses: true, remindAppointments: true, remindRefills: true, language: true },
  });
  for (const p of profiles) {
    map.set(p.userId, {
      remindDoses: p.remindDoses, remindAppointments: p.remindAppointments, remindRefills: p.remindRefills,
      lang: resolveLang(p.language),
    });
  }
  return map;
}

/** Parse a reminder lead like "1d" / "2h" / "30m" into milliseconds (default 1 day). */
function parseLeadMs(lead: string | null): number {
  const m = (lead || "").match(/^(\d+)\s*([dhm])$/i);
  if (!m) return 86_400_000;
  const n = parseInt(m[1], 10);
  const u = m[2].toLowerCase();
  return n * (u === "d" ? 86_400_000 : u === "h" ? 3_600_000 : 60_000);
}

/** Combine an appointment's date with its "3:30 PM" time string into a Date. */
function appointmentDateTime(date: Date, time: string): Date {
  const dt = new Date(date);
  const m = (time || "").match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (m) {
    let h = parseInt(m[1], 10) % 12;
    if (m[3].toUpperCase() === "PM") h += 12;
    dt.setHours(h, parseInt(m[2], 10), 0, 0);
  }
  return dt;
}

/** Ensure today's DoseLog rows exist for every active medication due today. */
async function expandTodaysDoses() {
  const today = new Date();
  const date = ymd(today);
  const meds = await prisma.medication.findMany({ where: { active: true } });
  for (const m of meds) {
    if (!isActiveOn({ ...m, courseEndDate: m.courseEndDate, createdAt: m.createdAt }, today)) continue;
    await prisma.doseLog.upsert({
      where: { medicationId_date_scheduledTime: { medicationId: m.id, date, scheduledTime: m.time } },
      create: { medicationId: m.id, date, scheduledTime: m.time },
      update: {},
    });
  }
}

/**
 * Fire reminders for today's due, still-pending doses — and keep firing on a
 * repeat cadence until the patient marks the dose taken or skipped. Snooze pushes
 * the next reminder out via nextRemindAt. Inactive (stopped) medicines are skipped.
 */
async function fireReminders() {
  const now = new Date();
  const date = ymd(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const due = await prisma.doseLog.findMany({
    where: { date, status: "pending", medication: { active: true } },
    include: { medication: true },
  });

  const prefs = await loadRemindPrefs(due.map((d) => d.medication.patientId));

  for (const d of due) {
    if (prefs.get(d.medication.patientId)?.remindDoses === false) continue; // medicine reminders off
    if (!d.medication.remindersOn) continue; // reminders muted for this medicine
    // A medicine can have several reminder head-starts (e.g. 30 min early, 10 min
    // early AND at the scheduled time). Fire when we cross each trigger point;
    // after the last trigger, keep repeating every REPEAT_MS until acted on.
    const offsets = d.medication.remindOffsets.length
      ? d.medication.remindOffsets
      : [d.medication.remindBeforeMin || 0];
    const schedMin = timeToMinutes(d.scheduledTime);
    const passedTriggers = offsets.map((o) => schedMin - o).filter((m) => m <= nowMinutes);
    if (!passedTriggers.length) continue; // earliest trigger not reached yet
    // Past the reminder window → stop nagging (a morning dose shouldn't ping at
    // night). A snoozed dose is honoured up to its nextRemindAt even if late.
    if (nowMinutes - schedMin > REMINDER_WINDOW_MIN && !(d.nextRemindAt && d.nextRemindAt > now)) continue;
    if (d.nextRemindAt && d.nextRemindAt > now) continue; // snoozed
    if (d.lastRemindedAt) {
      const lastMin = d.lastRemindedAt.getHours() * 60 + d.lastRemindedAt.getMinutes();
      const latestTrigger = Math.max(...passedTriggers);
      const newTriggerCrossed = lastMin < latestTrigger; // a configured point passed since last fire
      const repeatDue = now.getTime() - d.lastRemindedAt.getTime() >= REPEAT_MS;
      if (!newTriggerCrossed && !repeatDue) continue;
    }

    const med = d.medication;
    const lang = prefs.get(med.patientId)?.lang ?? "en";
    const mealPart = med.meal ? " • " + mealLabel(lang, med.meal) : "";
    await sendPushToUser(med.patientId, {
      title: tn(lang, "dose.title", { drug: med.drug }),
      body: tn(lang, "dose.body", { dose: med.dose, time: d.scheduledTime, meal: mealPart }),
      tag: `dose-${d.id}`,
      url: "/",
      requireInteraction: true,
      data: { doseId: d.id, kind: "dose-reminder" },
      // Browsers cap notifications at 2 buttons — "Yes" plus a drop-up that
      // opens the in-app sheet (snooze / doctor stopped / side effects).
      actions: [
        { action: "take", title: tn(lang, "dose.take") },
        { action: "options", title: tn(lang, "dose.options") },
      ],
    });
    emitToPatient(med.patientId, "dose.reminder", {
      doseId: d.id,
      drug: med.drug,
      dose: med.dose,
      time: d.scheduledTime,
      meal: med.meal,
    });
    await prisma.doseLog.update({ where: { id: d.id }, data: { lastRemindedAt: now, nextRemindAt: null } });
  }
}

/** Finalize unacted doses from previous days as missed (today keeps reminding). */
async function finalizeOldDoses() {
  const today = ymd(new Date());
  const stale = await prisma.doseLog.findMany({
    where: { status: "pending", date: { lt: today } },
    include: { medication: true },
  });
  for (const d of stale) {
    const updated = await prisma.doseLog.update({ where: { id: d.id }, data: { status: "missed" } });
    emitToPatient(d.medication.patientId, "dose.updated", updated);
  }
}

/**
 * Fire a one-time reminder for each upcoming doctor appointment, at (appointment
 * time − reminderLead). A lead of "0m" means remind at the appointment time
 * itself. `remindedAt` guards against re-sending.
 */
async function fireAppointmentReminders() {
  const now = new Date();
  const appts = await prisma.appointment.findMany({ where: { remindedAt: null } });
  const prefs = await loadRemindPrefs(appts.map((a) => a.patientId));
  for (const a of appts) {
    if (prefs.get(a.patientId)?.remindAppointments === false) continue; // appointment reminders off
    if (!a.reminderLead || a.reminderLead === "none") continue; // reminder turned off for this appointment
    const when = appointmentDateTime(a.date, a.time);
    const triggerAt = when.getTime() - parseLeadMs(a.reminderLead);
    if (now.getTime() < triggerAt) continue; // too early — lead window not reached
    // Fire from the trigger point up to a short grace past the appointment. The
    // grace lets an "at the time" (lead 0) reminder land on the next tick and
    // covers brief worker downtime, without pinging for long-gone appointments.
    if (now.getTime() > when.getTime() + APPT_REMINDER_GRACE_MS) continue;
    const atTime = parseLeadMs(a.reminderLead) === 0;
    const lang = prefs.get(a.patientId)?.lang ?? "en";
    const whenLabel = formatWhen(lang, when);
    await notify({
      userId: a.patientId,
      kind: "appointment-reminder",
      title: tn(lang, atTime ? "appt.title_now" : "appt.title", { doctor: a.doctor }),
      body: tn(lang, "appt.body", {
        specialty: a.specialty ? a.specialty + " · " : "",
        when: whenLabel,
        time: a.time,
        location: a.location ? " · " + a.location : "",
      }),
    });
    emitToPatient(a.patientId, "appointment.reminder", { id: a.id, doctor: a.doctor, specialty: a.specialty, date: a.date, time: a.time, location: a.location, reason: a.reason });
    await prisma.appointment.update({ where: { id: a.id }, data: { remindedAt: now } });
  }
}

/**
 * Fire a one-time refill reminder per medicine (grouped by drug) when its estimated
 * supply is within REFILL_LEAD_DAYS of running out. Cleared/reset when a refill is
 * ordered, so it recurs each cycle.
 */
async function fireRefillReminders() {
  const now = new Date();
  const soon = new Date(now.getTime() + REFILL_LEAD_DAYS * 86_400_000);
  const meds = await prisma.medication.findMany({
    where: { active: true, refillRemindedAt: null, refillDueAt: { not: null, lte: soon } },
    orderBy: { refillDueAt: "asc" },
  });
  const prefs = await loadRemindPrefs(meds.map((m) => m.patientId));
  const seenGroup = new Set<string>();
  for (const m of meds) {
    if (prefs.get(m.patientId)?.remindRefills === false) continue; // refill reminders off
    const key = m.patientId + "|" + m.groupId;
    // Only one reminder per medicine (a drug can have several dose-time rows).
    if (!seenGroup.has(key)) {
      seenGroup.add(key);
      const daysLeft = Math.max(0, Math.ceil((m.refillDueAt!.getTime() - now.getTime()) / 86_400_000));
      const lang = prefs.get(m.patientId)?.lang ?? "en";
      await notify({
        userId: m.patientId,
        kind: "refill-reminder",
        title: tn(lang, "refill.title", { drug: m.drug }),
        body: daysLeft <= 0
          ? tn(lang, "refill.body_out", { drug: m.drug })
          : tn(lang, "refill.body_days", { days: daysLeft, dayWord: daysLeft === 1 ? "day" : "days", drug: m.drug }),
      });
      emitToPatient(m.patientId, "refill.reminder", { drug: m.drug, dose: m.dose, daysLeft });
    }
    await prisma.medication.update({ where: { id: m.id }, data: { refillRemindedAt: now } });
  }
}

// In-memory throttle so each pharmacy gets at most one restock reminder per day.
const lowStockNotified = new Set<string>();

/**
 * Restock reminders for pharmacists: for each pharmacy, compare live stock against
 * demand learned from real ordering data (counter sales + app refill orders) and
 * send one consolidated reminder per day when items won't cover the coming week.
 */
async function notifyLowStock() {
  const now = new Date();
  const today = ymd(now);
  const pharmacies = await prisma.pharmacy.findMany({
    select: { id: true, name: true, restockRemindersOn: true, restockRemindHour: true, restockLeadDays: true },
  });
  for (const ph of pharmacies) {
    if (!ph.restockRemindersOn) continue;
    // Send from the pharmacy's chosen hour onwards (default 9 AM), once per day —
    // ">= hour" instead of "== hour" so a worker restart can't skip the day.
    if (now.getHours() < ph.restockRemindHour) continue;
    const key = ph.id + "|" + today;
    if (lowStockNotified.has(key)) continue;
    const demand = await computeDemand7d(ph.id);
    const inv = await prisma.inventoryItem.findMany({ where: { pharmacyId: ph.id } });
    const leadDays = ph.restockLeadDays || 7;
    const low = inv.filter((i) => {
      const d7 = demand.get(i.name) ?? 0;
      const needed = (d7 / 7) * leadDays; // demand over the configured cover window
      return d7 > 0 && i.stock <= needed;
    });
    if (!low.length) continue;
    const pharmacists = await prisma.user.findMany({
      where: { pharmacyId: ph.id, role: "pharmacist" },
      select: { id: true },
    });
    if (!pharmacists.length) continue;
    const names = low.slice(0, 5).map((i) => i.name).join(", ");
    const body = `${low.length} item${low.length === 1 ? "" : "s"} won't cover the next ${leadDays} days of demand: ${names}${low.length > 5 ? "…" : ""}. Reorder to avoid stockouts.`;
    for (const p of pharmacists) {
      await notify({ userId: p.id, kind: "low-stock", title: "📦 Restock reminder", body });
    }
    lowStockNotified.add(key);
  }
}

async function tick() {
  try {
    await expandTodaysDoses();
    await fireReminders();
    await fireAppointmentReminders();
    await fireRefillReminders();
    await notifyLowStock();
    await finalizeOldDoses();
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("[scheduler] tick error", err);
  }
}

// eslint-disable-next-line no-console
console.log("Arogya scheduler started");
void tick();
setInterval(tick, TICK_MS);
