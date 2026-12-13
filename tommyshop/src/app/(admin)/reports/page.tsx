export const dynamic = 'force-dynamic';

import { requireRole } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { AuthError } from '@/lib/errors';
import { prisma } from '@/lib/prisma';
import { formatETB } from '@/lib/money';
import { formatEthiopian } from '@/lib/ethiopian-date';
import Decimal from 'decimal.js';
import { FilterBar } from '@/components/ui/FilterBar';

interface ReportPeriod {
  value: string;
  label: string;
}

const PERIODS: ReportPeriod[] = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
];

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  try { await requireRole('ADMIN'); }
  catch (err) { if (err instanceof AuthError) redirect('/login'); throw err; }

  const params = await searchParams;
  const period = (params.period as string) || 'daily';
  const dateFrom = (params.dateFrom as string) || undefined;
  const dateTo = (params.dateTo as string) || undefined;

  const saleWhere: { status?: 'COMPLETED' | 'VOIDED'; businessDate?: { gte?: Date; lte?: Date } } = { status: 'COMPLETED' };

  if (dateFrom || dateTo) {
    saleWhere.businessDate = {};
    if (dateFrom) saleWhere.businessDate.gte = new Date(dateFrom);
    if (dateTo) saleWhere.businessDate.lte = new Date(dateTo);
  }

  const closings = await prisma.dailyClosing.findMany({
    where: dateFrom || dateTo
      ? {
          businessDate: {
            ...(dateFrom ? { gte: new Date(dateFrom) } : {}),
            ...(dateTo ? { lte: new Date(dateTo) } : {}),
          },
        }
      : {},
    orderBy: { businessDate: 'desc' },
    take: 100,
  });

  // Fetch completed sales directly (always available, even without closing)
  const sales = await prisma.sale.findMany({
    where: saleWhere,
    include: {
      payments: true,
    },
    orderBy: { businessDate: 'desc' },
  });

  const grouped = new Map<string, { count: number; totalSales: Decimal; cashReceived: Decimal; grossProfit: Decimal; closedDays: number }>();

  for (const c of closings) {
    const date = new Date(c.businessDate);
    let key: string;

    if (period === 'daily') {
      key = date.toISOString().slice(0, 10);
    } else if (period === 'weekly') {
      const day = date.getDay();
      const diff = date.getDate() - day;
      const startOfWeek = new Date(date);
      startOfWeek.setDate(diff);
      key = startOfWeek.toISOString().slice(0, 10);
    } else {
      key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    }

    const existing = grouped.get(key) || { count: 0, totalSales: new Decimal(0), cashReceived: new Decimal(0), grossProfit: new Decimal(0), closedDays: 0 };
    existing.count += 1;
    existing.closedDays += 1;
    existing.totalSales = existing.totalSales.add(c.totalSales.toString());
    existing.cashReceived = existing.cashReceived.add(c.cashReceived.toString());
    existing.grossProfit = existing.grossProfit.add(c.grossProfit.toString());
    grouped.set(key, existing);
  }

  // Aggregate sales by period (for days without closing records)
  for (const s of sales) {
    const date = new Date(s.businessDate);
    let key: string;
    if (period === 'daily') {
      key = date.toISOString().slice(0, 10);
    } else if (period === 'weekly') {
      const day = date.getDay();
      const diff = date.getDate() - day;
      const startOfWeek = new Date(date);
      startOfWeek.setDate(diff);
      key = startOfWeek.toISOString().slice(0, 10);
    } else {
      key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    }

    const existing = grouped.get(key) || { count: 0, totalSales: new Decimal(0), cashReceived: new Decimal(0), grossProfit: new Decimal(0), closedDays: 0 };
    existing.count += 1;
    let cash = new Decimal(0);
    for (const p of s.payments) {
      if (p.method === 'CASH') cash = cash.add(p.amount.toString());
    }
    existing.totalSales = existing.totalSales.add(s.total.toString());
    existing.cashReceived = existing.cashReceived.add(cash);
    grouped.set(key, existing);
  }

  const entries = Array.from(grouped.entries())
    .map(([periodKey, data]) => ({
      period: periodKey,
      count: data.count,
      totalSales: data.totalSales,
      cashReceived: data.cashReceived,
      grossProfit: data.grossProfit,
      closedDays: data.closedDays,
    }))
    .sort((a, b) => b.period.localeCompare(a.period));

  const grandTotalSales = entries.reduce((s, e) => s.add(e.totalSales), new Decimal(0));
  const grandCashReceived = entries.reduce((s, e) => s.add(e.cashReceived), new Decimal(0));
  const grandGrossProfit = entries.reduce((s, e) => s.add(e.grossProfit), new Decimal(0));
  const grandClosedDays = entries.reduce((s, e) => s + e.closedDays, 0);

  function buildUrl(newPeriod: string) {
    const params = new URLSearchParams();
    params.set('period', newPeriod);
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);
    return `/reports?${params.toString()}`;
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">Reports</h1>

      <div className="rounded-lg border border-zinc-200 dark:border-zinc-700 p-4 flex flex-col md:flex-row gap-4 items-end">
        <div className="flex gap-2 flex-wrap">
          {PERIODS.map(p => (
            <a
              key={p.value}
              href={buildUrl(p.value)}
              className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                period === p.value
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-700 border border-zinc-200 dark:border-zinc-700'
              }`}
            >
              {p.label}
            </a>
          ))}
        </div>

        <div className="flex gap-2 flex-wrap w-full md:w-auto">
          <label className="text-xs font-medium text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">From</label>
          <input
            type="date"
            defaultValue={dateFrom ?? ''}
            className="rounded border border-zinc-300 dark:border-zinc-600 px-3 py-2 text-sm bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
          />
          <label className="text-xs font-medium text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">To</label>
          <input
            type="date"
            defaultValue={dateTo ?? ''}
            className="rounded border border-zinc-300 dark:border-zinc-600 px-3 py-2 text-sm bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
          />
          <a
            href={buildUrl(period)}
            className="rounded-lg bg-indigo-600 text-white px-4 py-2 text-sm font-medium hover:bg-indigo-700"
          >
            Apply
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 p-4">
          <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase">Periods</p>
          <p className="text-xl font-bold text-zinc-900 dark:text-zinc-100">{entries.length}</p>
        </div>
        <div className="rounded-xl bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 p-4">
          <p className="text-xs font-semibold text-green-600 dark:text-green-400 uppercase">Total Sales</p>
          <p className="text-xl font-bold text-green-700 dark:text-green-300">{formatETB(grandTotalSales.toString())}</p>
        </div>
        <div className="rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 p-4">
          <p className="text-xs font-semibold text-blue-600 dark:text-blue-400 uppercase">Cash Received</p>
          <p className="text-xl font-bold text-blue-700 dark:text-blue-300">{formatETB(grandCashReceived.toString())}</p>
        </div>
        <div className="rounded-xl bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-800 p-4">
          <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 uppercase">Gross Profit</p>
          <p className="text-xl font-bold text-indigo-700 dark:text-indigo-300">{formatETB(grandGrossProfit.toString())}</p>
        </div>
      </div>

      <div className="rounded-lg border border-zinc-200 dark:border-zinc-700 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-zinc-50 dark:bg-zinc-800">
            <tr>
              <th className="text-left px-4 py-3 text-xs uppercase text-zinc-500">{period.charAt(0).toUpperCase() + period.slice(1)}</th>
              <th className="text-center px-4 py-3 text-xs uppercase text-zinc-500">Days Closed</th>
              <th className="text-right px-4 py-3 text-xs uppercase text-zinc-500">Total Sales</th>
              <th className="text-right px-4 py-3 text-xs uppercase text-zinc-500">Cash</th>
              <th className="text-right px-4 py-3 text-xs uppercase text-zinc-500">Profit</th>
              <th className="text-center px-4 py-3 text-xs uppercase text-zinc-500">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200 dark:divide-zinc-700">
            {entries.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-zinc-400">
                  No sales data available
                </td>
              </tr>
            ) : entries.map(entry => (
              <tr key={entry.period} className="bg-white dark:bg-zinc-900">
                <td className="px-4 py-3 font-medium">{formatEthiopian(new Date(entry.period + 'T00:00:00'))}</td>
                <td className="px-4 py-3 text-center">{entry.closedDays}</td>
                <td className="px-4 py-3 text-right font-medium">{formatETB(entry.totalSales.toString())}</td>
                <td className="px-4 py-3 text-right text-green-600">{formatETB(entry.cashReceived.toString())}</td>
                <td className="px-4 py-3 text-right text-indigo-600">{formatETB(entry.grossProfit.toString())}</td>
                <td className="px-4 py-3 text-center">
                  {period === 'daily' && entry.closedDays > 0 && (
                    <a href={`/reports/${entry.period}`} className="text-xs text-indigo-600 hover:text-indigo-800">
                      View →
                    </a>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-zinc-50 dark:bg-zinc-800">
            <tr className="font-bold">
              <td className="px-4 py-3 text-zinc-500 uppercase text-xs">Grand Total</td>
              <td className="px-4 py-3 text-center">{grandClosedDays}</td>
              <td className="px-4 py-3 text-right">{formatETB(grandTotalSales.toString())}</td>
              <td className="px-4 py-3 text-right text-green-600">{formatETB(grandCashReceived.toString())}</td>
              <td className="px-4 py-3 text-right text-indigo-600">{formatETB(grandGrossProfit.toString())}</td>
              <td className="px-4 py-3 text-center"></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
