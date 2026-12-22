import Decimal from 'decimal.js';
import type { PrismaTransaction } from '@/lib/prisma';
import { writeLog } from '@/lib/services/audit';
import { BusinessRuleError, NotFoundError } from '@/lib/errors';

const ZERO = new Decimal(0);

function startOfDay(date: Date): Date {
  const d = new Date(date);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

interface DaySnapshot {
  totalSales: Decimal;
  cashReceived: Decimal;
  transferVerified: Decimal;
  transferPending: Decimal;
  creditGiven: Decimal;
  debtCollected: Decimal;
  debtCollectedCash: Decimal;
  cashExpenses: Decimal;
  expectedCash: Decimal;
  grossProfit: Decimal;
}

async function computeDaySnapshot(
  tx: PrismaTransaction,
  businessDate: Date
): Promise<DaySnapshot> {
  const day = startOfDay(businessDate);

  const sales = await tx.sale.findMany({
    where: { businessDate: day, status: 'COMPLETED' },
    include: { items: true, payments: true },
  });

  let totalSales = ZERO;
  let cashReceived = ZERO;
  let transferVerified = ZERO;
  let transferPending = ZERO;
  let creditGiven = ZERO;
  let grossProfit = ZERO;

  for (const sale of sales) {
    totalSales = totalSales.add(sale.total.toString());

    const salePayments = sale.payments.filter((p) => p.kind === 'SALE');
    let salePaid = ZERO;
    for (const p of salePayments) {
      const amt = new Decimal(p.amount.toString());
      salePaid = salePaid.add(amt);
      if (p.method === 'CASH') cashReceived = cashReceived.add(amt);
      else if (p.method === 'TRANSFER' && p.verifyStatus === 'VERIFIED') {
        transferVerified = transferVerified.add(amt);
      } else if (p.method === 'TRANSFER' && p.verifyStatus === 'PENDING') {
        transferPending = transferPending.add(amt);
      }
    }

    const creditPortion = new Decimal(sale.total.toString()).sub(salePaid);
    if (creditPortion.gt(0)) creditGiven = creditGiven.add(creditPortion);

    for (const si of sale.items) {
      grossProfit = grossProfit.add(
        new Decimal(si.unitPrice.toString())
          .sub(new Decimal(si.unitCost.toString()))
          .mul(new Decimal(si.qty.toString()))
      );
    }
  }

  const debtPayments = await tx.payment.findMany({
    where: { kind: 'DEBT', businessDate: day },
  });
  let debtCollected = ZERO;
  let debtCollectedCash = ZERO;
  for (const p of debtPayments) {
    const amt = new Decimal(p.amount.toString());
    const counts =
      p.method === 'CASH' ||
      (p.method === 'TRANSFER' && p.verifyStatus === 'VERIFIED');
    if (counts) {
      debtCollected = debtCollected.add(amt);
      if (p.method === 'CASH') debtCollectedCash = debtCollectedCash.add(amt);
    }
  }

  const cashExpensesAgg = await tx.expense.aggregate({
    where: { method: 'CASH', businessDate: day },
    _sum: { amount: true },
  });
  const cashExpenses = new Decimal(
    (cashExpensesAgg._sum.amount ?? 0).toString()
  );

  const expectedCash = cashReceived.add(debtCollectedCash).sub(cashExpenses);

  return {
    totalSales,
    cashReceived,
    transferVerified,
    transferPending,
    creditGiven,
    debtCollected,
    debtCollectedCash,
    cashExpenses,
    expectedCash,
    grossProfit,
  };
}


export async function submitDayEnd(
  tx: PrismaTransaction,
  salesUserId: string,
  businessDate: Date,
  countedCash: string
): Promise<{ closingId: string }> {
  const day = startOfDay(businessDate);
  const amount = new Decimal(countedCash);
  if (!amount.isFinite() || amount.lt(0)) {
    throw new BusinessRuleError('Counted cash must be a non-negative number');
  }

  const existing = await tx.dailyClosing.findUnique({ where: { businessDate: day } });
  if (existing && existing.status === 'CLOSED') {
    throw new BusinessRuleError('This day is already closed and cannot be modified');
  }

  const snapshot = await computeDaySnapshot(tx, day);
  const cashDifference = amount.sub(snapshot.expectedCash);

  const before = existing
    ? {
        status: existing.status,
        countedCash: existing.countedCash?.toString() ?? null,
        cashDifference: existing.cashDifference?.toString() ?? null,
      }
    : null;

  const closing = await tx.dailyClosing.upsert({
    where: { businessDate: day },
    create: {
      businessDate: day,
      status: 'OPEN',
      totalSales: snapshot.totalSales,
      cashReceived: snapshot.cashReceived,
      transferVerified: snapshot.transferVerified,
      transferPending: snapshot.transferPending,
      creditGiven: snapshot.creditGiven,
      debtCollected: snapshot.debtCollected,
      cashExpenses: snapshot.cashExpenses,
      expectedCash: snapshot.expectedCash,
      grossProfit: snapshot.grossProfit,
      countedCash: amount,
      cashDifference,
    },
    update: {
      totalSales: snapshot.totalSales,
      cashReceived: snapshot.cashReceived,
      transferVerified: snapshot.transferVerified,
      transferPending: snapshot.transferPending,
      creditGiven: snapshot.creditGiven,
      debtCollected: snapshot.debtCollected,
      cashExpenses: snapshot.cashExpenses,
      expectedCash: snapshot.expectedCash,
      grossProfit: snapshot.grossProfit,
      countedCash: amount,
      cashDifference,
    },
  });

  await writeLog(tx, salesUserId, 'SUBMIT_DAY_END', 'DailyClosing', closing.id, before, {
    status: closing.status,
    countedCash: amount.toString(),
    expectedCash: snapshot.expectedCash.toString(),
    cashDifference: cashDifference.toString(),
  });

  return { closingId: closing.id };
}

export async function closeDay(
  tx: PrismaTransaction,
  adminId: string,
  businessDate: Date
): Promise<{ closingId: string }> {
  const day = startOfDay(businessDate);

  const existing = await tx.dailyClosing.findUnique({ where: { businessDate: day } });
  if (!existing) {
    throw new NotFoundError(`No day-end record found for ${day.toDateString()}. Submit day-end first.`);
  }
  if (existing.status === 'CLOSED') {
    throw new BusinessRuleError('This day is already closed');
  }

  const snapshot = await computeDaySnapshot(tx, day);
  const cashDifference = new Decimal(
    existing.countedCash?.toString() ?? '0'
  ).sub(snapshot.expectedCash);

  const before = {
    status: existing.status,
    countedCash: existing.countedCash?.toString() ?? null,
    cashDifference: existing.cashDifference?.toString() ?? null,
    totalSales: existing.totalSales.toString(),
  };

  const closing = await tx.dailyClosing.update({
    where: { businessDate: day },
    data: {
      totalSales: snapshot.totalSales,
      cashReceived: snapshot.cashReceived,
      transferVerified: snapshot.transferVerified,
      transferPending: snapshot.transferPending,
      creditGiven: snapshot.creditGiven,
      debtCollected: snapshot.debtCollected,
      cashExpenses: snapshot.cashExpenses,
      expectedCash: snapshot.expectedCash,
      grossProfit: snapshot.grossProfit,
      countedCash: existing.countedCash ?? null,
      cashDifference,
      status: 'CLOSED',
      closedById: adminId,
      closedAt: new Date(),
    },
  });

  await writeLog(tx, adminId, 'CLOSE_DAY', 'DailyClosing', closing.id, before, {
    status: 'CLOSED',
    closedAt: closing.closedAt?.toISOString() ?? null,
    totalSales: closing.totalSales.toString(),
    cashDifference: closing.cashDifference?.toString() ?? null,
  });

  return { closingId: closing.id };
}

export async function reopenDay(
  tx: PrismaTransaction,
  adminId: string,
  businessDate: Date,
  reason: string
): Promise<{ closingId: string }> {
  if (!reason || !reason.trim()) {
    throw new BusinessRuleError('A reason is required to reopen a day');
  }

  const day = startOfDay(businessDate);

  const existing = await tx.dailyClosing.findUnique({ where: { businessDate: day } });
  if (!existing) {
    throw new NotFoundError('No day-end record found for this date');
  }
  if (existing.status !== 'CLOSED') {
    throw new BusinessRuleError('Only a closed day can be reopened');
  }

  const before = {
    status: existing.status,
    closedById: existing.closedById ?? null,
    closedAt: existing.closedAt?.toISOString() ?? null,
  };

  const closing = await tx.dailyClosing.update({
    where: { businessDate: day },
    data: {
      status: 'OPEN',
      closedById: null,
      closedAt: null,
    },
  });

  await writeLog(tx, adminId, 'REOPEN_DAY', 'DailyClosing', closing.id, before, {
    status: 'OPEN',
    reopenReason: reason.trim(),
  });

  return { closingId: closing.id };
}

export { computeDaySnapshot };
