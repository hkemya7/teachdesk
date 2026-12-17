import { db } from './schema';

/** The quarter (1–4) that today falls in, from the term dates (defaults to 1). */
export async function currentQuarter(date = new Date().toISOString().slice(0, 10)): Promise<1 | 2 | 3 | 4> {
  const terms = await db.terms.toArray();
  return terms.find((t) => t.startDate <= date && date <= t.endDate)?.quarter ?? 1;
}

/** Which quarter (term) a date falls in, so marks can later be grouped per quarter / semester. */
export async function termIdFor(date: string): Promise<number | undefined> {
  const terms = await db.terms.toArray();
  return terms.find((t) => t.startDate <= date && date <= t.endDate)?.id;
}
