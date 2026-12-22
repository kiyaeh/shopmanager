'use server';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { requireRole } from '@/lib/auth';
import { submitDayEnd } from '@/lib/services/closing';

export async function submitDayEndAction(
  dateStr: string,
  countedCash: string
) {
  const salesUser = await requireRole('SALES');
  const businessDate = new Date(dateStr);
  businessDate.setUTCHours(0, 0, 0, 0);

  try {
    await prisma.$transaction((tx) =>
      submitDayEnd(tx, salesUser.id, businessDate, countedCash)
    );
    revalidatePath('/end-of-day');
    revalidatePath('/today');
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : 'Failed to submit day-end',
    };
  }
}
