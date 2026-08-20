// Real numbers for the Offers & Promotions screen, learned from this
// pharmacy's own Dispense history — replaces the two hardcoded heuristics
// that used to live in the frontend (a flat "₹450/mo spend" assumption and a
// flat "18% of patients order per 10% discount" assumption).
//
// Every counter sale already records which offer (if any) was active at the
// time (`Dispense.offer`, set in the pharmacy portal's sale flow) — so past
// promotions' real performance is sitting in the database already. This just
// aggregates it.

import { prisma } from "./prisma.js";

const SPEND_WINDOW_DAYS = 90; // averaged down to a monthly figure
const BASELINE_WINDOW_DAYS = 90;

type DispenseRow = { patientId: string | null; total: number; at: Date; offer: unknown };

/** Real average per-patient spend at this pharmacy over the last ~90 days, scaled to a monthly figure. Paise. Null if there's no purchase history yet. */
export async function computeAvgMonthlySpend(pharmacyId: string): Promise<number | null> {
  const since = new Date(Date.now() - SPEND_WINDOW_DAYS * 86_400_000);
  const dispenses = await prisma.dispense.findMany({
    where: { pharmacyId, patientId: { not: null }, at: { gte: since } },
    select: { patientId: true, total: true },
  });
  if (dispenses.length === 0) return null;

  const byPatient = new Map<string, number>();
  for (const d of dispenses) byPatient.set(d.patientId!, (byPatient.get(d.patientId!) ?? 0) + d.total);

  const totalAcrossPatients = [...byPatient.values()].reduce((a, b) => a + b, 0);
  const avgOverWindow = totalAcrossPatients / byPatient.size;
  return Math.round(avgOverWindow * (30 / SPEND_WINDOW_DAYS));
}

function offerMatches(row: DispenseRow, label: string, discount: number): boolean {
  const o = row.offer as { label?: string; discount?: number } | null;
  return !!o && o.label === label && o.discount === discount;
}

/**
 * Real orders placed under each of this pharmacy's past (inactive) offers,
 * matched by the offer snapshot recorded on each Dispense at sale time —
 * more reliable than a date-range guess, since an offer's exact end time
 * isn't otherwise recorded once it's manually deactivated.
 *
 * Also returns liftPerDiscountPoint: extra dispenses per day, per 1% of
 * discount, averaged across past offers relative to this pharmacy's normal
 * (no-offer) daily order rate. Null if there's no past-offer history yet —
 * deliberately not backfilled with a guess.
 */
export async function computeOfferInsights(pharmacyId: string) {
  const pastOffers = await prisma.offer.findMany({
    where: { pharmacyId, active: false },
    orderBy: { createdAt: "desc" },
  });

  const since = new Date(Date.now() - BASELINE_WINDOW_DAYS * 86_400_000);
  const dispenses = (await prisma.dispense.findMany({
    where: { pharmacyId, at: { gte: since } },
    select: { patientId: true, total: true, at: true, offer: true },
  })) as DispenseRow[];

  const noOfferCount = dispenses.filter((d) => !d.offer).length;
  const baselineDailyOrders = noOfferCount / BASELINE_WINDOW_DAYS;

  const ordersByOfferId = new Map<string, number>();
  const liftSamples: number[] = [];

  for (const offer of pastOffers) {
    const matched = dispenses.filter((d) => offerMatches(d, offer.label, offer.discount));
    ordersByOfferId.set(offer.id, matched.length);
    if (matched.length === 0 || offer.discount <= 0) continue;

    const start = offer.createdAt.getTime();
    const end = (offer.expiry ?? new Date()).getTime();
    const durationDays = Math.max(1, (end - start) / 86_400_000);
    const offerDailyOrders = matched.length / durationDays;

    liftSamples.push((offerDailyOrders - baselineDailyOrders) / offer.discount);
  }

  const liftPerDiscountPoint = liftSamples.length
    ? liftSamples.reduce((a, b) => a + b, 0) / liftSamples.length
    : null;

  return {
    baselineDailyOrders,
    liftPerDiscountPoint, // extra orders/day, per 1% discount — null if no past-offer history
    ordersByOfferId, // offer id -> real order count, for the Past Offers list
  };
}

/** Project extra orders for a proposed offer from this pharmacy's own historical lift. Null if there's not enough history to project from yet. */
export function projectExtraOrders(liftPerDiscountPoint: number | null, discount: number, durationDays: number): number | null {
  if (liftPerDiscountPoint === null) return null;
  return Math.max(0, Math.round(liftPerDiscountPoint * discount * durationDays));
}
