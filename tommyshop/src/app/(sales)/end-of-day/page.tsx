export const dynamic = 'force-dynamic';

import { requireRole } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { formatETB } from '@/lib/money';
import { formatEthiopian } from '@/lib/ethiopian-date';
import { notFound } from 'next/navigation';
import { submitDayEndAction } from './actions';
import Decimal from 'decimal.js';

export default async function EndOfDayPage({ params }: { params?: Promise<{}> }) {
  await requireRole('SALES');

  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const todayISO = today.toISOString().slice(0, 10);

  const urlDate = todayISO;
  const businessDate = new Date(urlDate);
  businessDate.setUTCHours(0, 0, 0, 0);

  const closing = await prisma.dailyClosing.findUnique({ where: { businessDate } });
  const isClosed = closing?.status === 'CLOSED';

  const sales = await prisma.sale.findMany({
    where: { businessDate, status: 'COMPLETED' },
    include: { payments: true },
  });

  let cashReceived = new Decimal(0);
  let debtCollectedCash = new Decimal(0);
  let cashExpenses = new Decimal(0);
  let totalSales = new Decimal(0);

  for (const sale of sales) {
    totalSales = totalSales.add(sale.total.toString());
    for (const p of sale.payments) {
      if (p.kind === 'SALE' && p.method === 'CASH') {
        cashReceived = cashReceived.add(new Decimal(p.amount.toString()));
      }
    }
  }

  const debtPayments = await prisma.payment.findMany({ where: { kind: 'DEBT', businessDate } });
  for (const p of debtPayments) {
    if (p.method === 'CASH') debtCollectedCash = debtCollectedCash.add(new Decimal(p.amount.toString()));
  }

  const cashExpensesAgg = await prisma.expense.aggregate({
    where: { method: 'CASH', businessDate }, _sum: { amount: true },
  });
  cashExpenses = new Decimal((cashExpensesAgg._sum.amount ?? 0).toString());

  const expectedCash = cashReceived.add(debtCollectedCash).sub(cashExpenses);
  const countedCash = closing?.countedCash ? new Decimal(closing.countedCash.toString()) : null;
  const cashDifference = countedCash ? countedCash.sub(expectedCash) : null;

  return (
    <div className="p-4 space-y-5">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">End of Day</h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
            {formatEthiopian(businessDate)} &middot; {isClosed ? 'CLOSED' : 'Today'}
          </p>
        </div>
        {!isClosed && (
          <a href="/today" className="text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 underline">← Back to Today</a>
        )}
      </div>

      {isClosed && (
        <div className="rounded-lg border border-green-200 dark:border-green-800 bg-green-50 dark:bg-green-900/20 p-4">
          <h2 className="text-sm font-semibold text-green-700 dark:text-green-300 mb-2">Day already closed</h2>
          <p className="text-sm text-green-800 dark:text-green-200">This day has been closed by an admin and can no longer be modified.</p>
        </div>
      )}

      {!isClosed && (
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-5 space-y-5">
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 uppercase tracking-wide">Cash Summary</h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="rounded-lg border border-zinc-200 dark:border-zinc-700 p-3">
                <p className="text-xs text-zinc-500">Total Sales</p>
                <p className="font-semibold text-sm">{formatETB(totalSales)}</p>
              </div>
              <div className="rounded-lg border border-zinc-200 dark:border-zinc-700 p-3">
                <p className="text-xs text-zinc-500">Cash Received</p>
                <p className="font-semibold text-sm">{formatETB(cashReceived)}</p>
              </div>
              <div className="rounded-lg border border-zinc-200 dark:border-zinc-700 p-3">
                <p className="text-xs text-zinc-500">Debt Collected (cash)</p>
                <p className="font-semibold text-sm">{formatETB(debtCollectedCash)}</p>
              </div>
              <div className="rounded-lg border border-zinc-200 dark:border-zinc-700 p-3">
                <p className="text-xs text-zinc-500">Cash Expenses</p>
                <p className="font-semibold text-sm">{formatETB(cashExpenses)}</p>
              </div>
              <div className="rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-900/20 p-3">
                <p className="text-xs text-indigo-500">Expected Cash</p>
                <p className="font-semibold text-sm text-indigo-700 dark:text-indigo-300">{formatETB(expectedCash)}</p>
              </div>
            </div>
          </div>

          <form action={submitDayEndAction} className="space-y-3">
            <input type="hidden" name="date" value={urlDate} />
            <div className="space-y-2">
              <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">Counted Cash (ETB)</label>
              <input
                name="countedCash"
                type="number"
                step="0.01"
                min="0"
                defaultValue={countedCash?.toFixed(2) ?? ''}
                required
                className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-4 py-3 text-lg font-mono text-zinc-900 dark:text-zinc-100"
              />
            </div>

            {cashDifference !== null && (
              <div className="rounded-lg border px-3 py-2 text-sm">
                <p className="text-xs text-zinc-500 mb-1">Cash Difference</p>
                <p className={`font-semibold ${cashDifference.gte(0) ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                  {cashDifference.gte(0) ? '+' : ''}{formatETB(cashDifference)}
                </p>
              </div>
            )}

            <button type="submit" className="w-full rounded-xl bg-indigo-600 text-white py-3.5 text-lg font-semibold min-h-[48px] hover:bg-indigo-700 transition-colors">
              Submit Day-End
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
