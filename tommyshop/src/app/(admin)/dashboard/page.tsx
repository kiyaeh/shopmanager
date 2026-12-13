import { requireRole } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { AuthError } from '@/lib/errors';
import { prisma } from '@/lib/prisma';
import { formatETB } from '@/lib/money';
import { formatEthiopian } from '@/lib/ethiopian-date';
import Decimal from 'decimal.js';
import Link from 'next/link';

export default async function DashboardPage() {
  try {
    await requireRole('ADMIN');
  } catch (err) {
    if (err instanceof AuthError) redirect('/login');
    throw err;
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Fetch data with individual error handling so one failure doesn't kill the whole page
  type SaleWithRelations = {
    id: string; number: number; total: { toString(): string }; balanceDue: { toString(): string };
    businessDate: Date;
    payments: { method: string; verifyStatus: string; amount: { toString(): string } }[];
    items: { qty: { toString(): string }; unitPrice: { toString(): string }; unitCost: { toString(): string } }[];
  };

  let todaySales: SaleWithRelations[] = [];
  let pendingTransfers = 0;
  let lowStockItems = 0;
  let openOldDays = 0;
  let overdueCustomers = 0;
  let recentSales: SaleWithRelations[] = [];
  let fetchError: string | null = null;

  try {
    todaySales = (await prisma.sale.findMany({
      where: { businessDate: today, status: 'COMPLETED' },
      include: { payments: true, items: true },
    })) as unknown as SaleWithRelations[];

    [pendingTransfers, openOldDays, overdueCustomers] = await Promise.all([
      prisma.payment.count({ where: { method: 'TRANSFER', verifyStatus: 'PENDING' } }),
      prisma.dailyClosing.count({ where: { status: 'OPEN', businessDate: { lt: today } } }),
      prisma.customer.count({
        where: { isActive: true, sales: { some: { status: 'COMPLETED', balanceDue: { gt: 0 } } } },
      }),
    ]);

    const allActiveItems = await prisma.item.findMany({
      where: { isActive: true },
      select: { stockQty: true, lowStockLevel: true },
    });
    lowStockItems = allActiveItems.filter(i =>
      new Decimal(i.stockQty.toString()).lte(new Decimal(i.lowStockLevel.toString()))
    ).length;

    const sevenDaysAgo = new Date(today);
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
    recentSales = (await prisma.sale.findMany({
      where: { businessDate: { gte: sevenDaysAgo }, status: 'COMPLETED' },
      include: { payments: true },
      orderBy: { businessDate: 'asc' },
    })) as unknown as SaleWithRelations[];
  } catch (err) {
    fetchError = err instanceof Error ? err.message : String(err);
    console.error('[Dashboard] data fetch error:', fetchError);
  }

  // Compute totals from fetched data
  let todayCash = new Decimal(0);
  let todayTransfer = new Decimal(0);
  let todayCredit = new Decimal(0);
  let todayProfit = new Decimal(0);

  for (const sale of todaySales) {
    for (const p of sale.payments) {
      if (p.method === 'CASH') todayCash = todayCash.add(p.amount.toString());
      if (p.method === 'TRANSFER' && p.verifyStatus === 'VERIFIED') todayTransfer = todayTransfer.add(p.amount.toString());
    }
    if (new Decimal(sale.balanceDue.toString()).gt(0)) todayCredit = todayCredit.add(sale.balanceDue.toString());
    for (const si of sale.items) {
      todayProfit = todayProfit.add(
        new Decimal(si.qty.toString()).mul(new Decimal(si.unitPrice.toString()).sub(si.unitCost.toString()))
      );
    }
  }
  const todayRevenue = todaySales.reduce((s, sale) => s.add(sale.total.toString()), new Decimal(0));

  const sevenDaysAgo = new Date(today);
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);

  const statCards = [
    {
      label: "Today's Revenue",
      value: `ETB ${formatETB(todayRevenue.toFixed(2))}`,
      change: todaySales.length > 0 ? `+${todaySales.length} sales` : 'No sales',
      icon: '💰',
      color: 'bg-indigo-500',
    },
    {
      label: 'Cash Received',
      value: `ETB ${formatETB(todayCash.toFixed(2))}`,
      change: todayCash.gt(0) ? 'Verified cash' : 'Pending',
      icon: '💵',
      color: 'bg-green-500',
    },
    {
      label: 'Transfer Payments',
      value: `ETB ${formatETB(todayTransfer.toFixed(2))}`,
      change: pendingTransfers > 0 ? `${pendingTransfers} pending` : 'All verified',
      icon: '🏦',
      color: 'bg-blue-500',
    },
    {
      label: 'Credit Given',
      value: `ETB ${formatETB(todayCredit.toFixed(2))}`,
      change: overdueCustomers > 0 ? `${overdueCustomers} overdue` : 'All good',
      icon: '💳',
      color: 'bg-amber-500',
    },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-zinc-900 dark:text-zinc-100 tracking-tight">Dashboard</h1>
          <p className="text-zinc-500 dark:text-zinc-400 mt-1">
            {formatEthiopian(today)} — Tommy Market Admin
          </p>
        </div>
        <div className="flex gap-3">
          <Link
            href="/admin/transfers"
            className={`px-4 py-2.5 rounded-xl text-sm font-semibold text-white shadow-lg transition-all hover:scale-105 ${pendingTransfers > 0 ? 'bg-red-600' : 'bg-indigo-600'} flex items-center gap-2`}
          >
            {pendingTransfers > 0 ? '🚨' : '💸'}
            {pendingTransfers > 0 ? `${pendingTransfers} Pending` : 'Transfers'}
          </Link>
          <Link
            href="/admin/inventory/purchases"
            className="px-4 py-2.5 rounded-xl text-sm font-semibold text-white shadow-md transition-all hover:scale-105 bg-zinc-900 dark:bg-zinc-700 flex items-center gap-2"
          >
            📦 Purchases
          </Link>
        </div>
      </div>

      {fetchError && (
        <div className="rounded-xl border border-red-200 bg-red-50 dark:bg-red-900/10 p-4">
          <p className="text-sm font-medium text-red-700">Data fetch error:</p>
          <p className="text-xs text-red-600 font-mono mt-1">{fetchError}</p>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {statCards.map((card) => (
          <div key={card.label} className="rounded-2xl p-6 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-sm hover:shadow-xl transition-all duration-300">
            <div className="flex items-center justify-between mb-4">
              <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-xl ${card.color} shadow-md`}>
                {card.icon}
              </div>
              <span className="text-xs font-semibold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">{card.change}</span>
            </div>
            <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-1">{card.label}</p>
            <p className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">{card.value}</p>
          </div>
        ))}
      </div>

      {/* Quick Actions */}
      <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 shadow-sm">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">Quick Actions</h2>
          <Link href="/admin/reports" className="text-sm text-indigo-600 hover:text-indigo-800 font-medium">
            View All Reports →
          </Link>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Record Sale', href: '/sales', icon: '🛒', color: 'bg-indigo-600' },
            { label: 'Record Purchase', href: '/admin/inventory/purchases', icon: '📦', color: 'bg-emerald-600' },
            { label: 'Verify Transfers', href: '/admin/transfers', icon: '✅', color: 'bg-blue-600' },
            { label: 'Close Day', href: '/admin/reports', icon: '📅', color: 'bg-amber-600' },
          ].map((action) => (
            <Link
              key={action.label}
              href={action.href}
              className="rounded-xl p-5 bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 hover:border-indigo-200 dark:hover:border-indigo-800 transition-all flex flex-col items-center gap-3 group"
            >
              <div className={`w-10 h-10 rounded-lg flex items-center justify-center text-lg ${action.color}`}>
                {action.icon}
              </div>
              <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300 group-hover:text-indigo-600 dark:group-hover:text-indigo-400">
                {action.label}
              </span>
            </Link>
          ))}
        </div>
      </div>

      {/* Alerts */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {pendingTransfers > 0 && (
          <div className="rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 p-5">
            <h3 className="text-sm font-bold text-amber-800 dark:text-amber-200 mb-2">⚠️ Pending Transfers</h3>
            <p className="text-xs text-amber-600 dark:text-amber-400">
              {pendingTransfers} transfer payment(s) awaiting verification.
            </p>
            <Link href="/admin/transfers" className="mt-3 inline-block text-xs font-semibold text-amber-700 dark:text-amber-300 hover:underline">
              Verify now →
            </Link>
          </div>
        )}
        {lowStockItems > 0 && (
          <div className="rounded-xl bg-orange-50 dark:bg-orange-900/20 border border-orange-200 dark:border-orange-800 p-5">
            <h3 className="text-sm font-bold text-orange-800 dark:text-orange-200 mb-2">📦 Low Stock Alert</h3>
            <p className="text-xs text-orange-600 dark:text-orange-400">
              {lowStockItems} item(s) at or below reorder level.
            </p>
            <Link href="/admin/inventory" className="mt-3 inline-block text-xs font-semibold text-orange-700 dark:text-orange-300 hover:underline">
              View inventory →
            </Link>
          </div>
        )}
        {openOldDays > 0 && (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800 p-5">
            <h3 className="text-sm font-bold text-rose-800 dark:text-rose-200 mb-2">📅 Unclosed Days</h3>
            <p className="text-xs text-rose-600 dark:text-rose-400">
              {openOldDays} previous day(s) still open.
            </p>
            <Link href="/admin/reports" className="mt-3 inline-block text-xs font-semibold text-rose-700 dark:text-rose-300 hover:underline">
              Close days →
            </Link>
          </div>
        )}
      </div>

      {/* 7-Day Trend */}
      <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 shadow-sm">
        <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100 mb-6">Last 7 Days Overview</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-zinc-50 dark:bg-zinc-800">
                <th className="text-left px-4 py-3 text-xs uppercase text-zinc-500">Date</th>
                <th className="text-right px-4 py-3 text-xs uppercase text-zinc-500">Sales</th>
                <th className="text-right px-4 py-3 text-xs uppercase text-zinc-500">Revenue</th>
                <th className="text-right px-4 py-3 text-xs uppercase text-zinc-500">Cash</th>
                <th className="text-right px-4 py-3 text-xs uppercase text-zinc-500">Profit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {Array.from({ length: 7 }, (_, i) => {
                const d = new Date(sevenDaysAgo);
                d.setDate(d.getDate() + i);
                const daySales = recentSales.filter(s =>
                  new Date(s.businessDate).toDateString() === d.toDateString()
                );
                const rev = daySales.reduce((s, sale) => s.add(sale.total.toString()), new Decimal(0));
                const cash = daySales.reduce((s, sale) => {
                  for (const p of sale.payments) {
                    if (p.method === 'CASH') s = s.add(p.amount.toString());
                  }
                  return s;
                }, new Decimal(0));
                const profit = daySales.reduce((s, sale) => {
                  let p = new Decimal(0);
                  for (const si of sale.items) {
                    p = p.add(new Decimal(si.qty.toString()).mul(new Decimal(si.unitPrice.toString()).sub(si.unitCost.toString())));
                  }
                  return s.add(p);
                }, new Decimal(0));
                return (
                  <tr key={i} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors">
                    <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400">{formatEthiopian(d, false)}</td>
                    <td className="px-4 py-3 text-right font-medium text-zinc-700 dark:text-zinc-300">{daySales.length}</td>
                    <td className="px-4 py-3 text-right font-medium">{rev.gt(0) ? formatETB(rev.toFixed(2)) : '—'}</td>
                    <td className="px-4 py-3 text-right text-green-600">{cash.gt(0) ? formatETB(cash.toFixed(2)) : '—'}</td>
                    <td className="px-4 py-3 text-right text-indigo-600">{profit.gt(0) ? formatETB(profit.toFixed(2)) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
