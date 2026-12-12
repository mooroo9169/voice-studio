import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { appSettings, members, usage } from "@/db/schema";

/** Characters per member per month until an admin changes it. */
export const DEFAULT_ALLOWANCE = 100_000;
const DEFAULT_KEY = "default_allowance";

export interface Identity {
  id: string;
  email: string;
}

/** YYYY-MM of `now` in UTC: allowances reset on the first of each month. */
export function currentMonth(now = new Date()): string {
  return now.toISOString().slice(0, 7);
}

/** Creates the member's record on first sight and keeps the email current. */
export async function ensureMember(user: Identity): Promise<void> {
  await db
    .insert(members)
    .values({ id: user.id, email: user.email })
    .onConflictDoUpdate({ target: members.id, set: { email: user.email } });
}

export async function getDefaultAllowance(): Promise<number> {
  const [row] = await db
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, DEFAULT_KEY));
  const value = row ? Number(row.value) : NaN;
  return Number.isFinite(value) ? value : DEFAULT_ALLOWANCE;
}

export interface UsageSummary {
  month: string;
  used: number;
  allowance: number;
  remaining: number;
}

export async function getUsage(userId: string): Promise<UsageSummary> {
  const month = currentMonth();
  const [member] = await db
    .select({ override: members.allowanceOverride })
    .from(members)
    .where(eq(members.id, userId));
  const [row] = await db
    .select({ chars: usage.chars })
    .from(usage)
    .where(and(eq(usage.userId, userId), eq(usage.month, month)));
  const allowance = member?.override ?? (await getDefaultAllowance());
  const used = row?.chars ?? 0;
  return { month, used, allowance, remaining: Math.max(0, allowance - used) };
}

/** A refusal message when `chars` more would pass the allowance, else null. */
export async function checkAllowance(
  userId: string,
  chars: number,
): Promise<string | null> {
  const summary = await getUsage(userId);
  if (chars <= summary.remaining) return null;
  return `This needs ${chars.toLocaleString("en-US")} characters, but only ${summary.remaining.toLocaleString("en-US")} are left in your monthly allowance.`;
}

/** The statement that counts `chars` against this month, for a batch. */
export function addUsage(userId: string, chars: number) {
  return db
    .insert(usage)
    .values({ userId, month: currentMonth(), chars })
    .onConflictDoUpdate({
      target: [usage.userId, usage.month],
      set: { chars: sql`${usage.chars} + ${chars}` },
    });
}

export const setDefaultInput = z
  .object({ allowance: z.number().int().min(0).max(100_000_000) })
  .strict();
export const setOverrideInput = z
  .object({
    userId: z.string().min(1),
    allowance: z.number().int().min(0).max(100_000_000).nullable(),
  })
  .strict();

export async function setDefaultAllowance(allowance: number): Promise<void> {
  await db
    .insert(appSettings)
    .values({ key: DEFAULT_KEY, value: String(allowance) })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: String(allowance) } });
}

export async function setOverride({
  userId,
  allowance,
}: z.infer<typeof setOverrideInput>): Promise<boolean> {
  const updated = await db
    .update(members)
    .set({ allowanceOverride: allowance })
    .where(eq(members.id, userId))
    .returning({ id: members.id });
  return updated.length > 0;
}

export interface MemberUsage {
  userId: string;
  email: string;
  used: number;
  override: number | null;
  allowance: number;
}

/** Every member who has opened the app, with this month's usage. Admins only. */
export async function listMemberUsage(): Promise<{
  month: string;
  defaultAllowance: number;
  members: MemberUsage[];
}> {
  const month = currentMonth();
  const defaultAllowance = await getDefaultAllowance();
  const rows = await db
    .select({
      userId: members.id,
      email: members.email,
      override: members.allowanceOverride,
      used: sql<number>`coalesce(${usage.chars}, 0)`,
    })
    .from(members)
    .leftJoin(usage, and(eq(usage.userId, members.id), eq(usage.month, month)))
    .orderBy(members.email);
  return {
    month,
    defaultAllowance,
    members: rows.map((row) => ({
      ...row,
      used: Number(row.used),
      allowance: row.override ?? defaultAllowance,
    })),
  };
}
