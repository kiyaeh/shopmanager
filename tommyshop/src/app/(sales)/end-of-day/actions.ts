'use server';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { requireRole } from '@/lib/auth';
import { submitDayEnd } from '@/lib/services/closing';

export async function submitDayEndAction(formData: FormData): Promise<void> {
  const salesUser = await requireRole('SALES');
  const dateStr = formData.get('date') as string;
  const countedCash = formData.get('countedCash') as string;
  const businessDate = new Date(dateStr);
  businessDate.setUTCHours(0, 0, 0, 0);

  await prisma.$transaction((tx) =>
    submitDayEnd(tx, salesUser.id, businessDate, countedCash)
  );
  revalidatePath('/end-of-day');
  revalidatePath('/today');
}
