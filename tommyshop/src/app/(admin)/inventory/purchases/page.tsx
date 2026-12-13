import { requireRole } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { formatETB } from '@/lib/money';
import { formatEthiopian } from '@/lib/ethiopian-date';
import Link from 'next/link';
import { PurchaseForm } from './PurchaseForm';

export default async function PurchasesPage({
  searchParams,
}: {
  searchParams: { [key: string]: string | string[] | undefined };
}) {
  await requireRole('ADMIN');

  const search = (searchParams.search as string) || '';
  const dateFrom = (searchParams.dateFrom as string) || undefined;
  const dateTo = (searchParams.dateTo as string) || undefined;
  const sort = (searchParams.sort as string) || 'purchaseDate_desc';

  const [sortField, sortDir] = sort.split('_') as ['purchaseDate' | 'totalCost', 'asc' | 'desc'];

  const where: {
    supplier?: { name?: { contains: string; mode: 'insensitive' } };
    purchaseDate?: { gte?: Date; lte?: Date };
  } = {};

  if (search) {
    where.supplier = { name: { contains: search, mode: 'insensitive' } };
  }
  if (dateFrom || dateTo) {
    where.purchaseDate = {};
    if (dateFrom) where.purchaseDate.gte = new Date(dateFrom);
    if (dateTo) where.purchaseDate.lte = new Date(dateTo);
  }

  const purchases = await prisma.purchase.findMany({
    where,
    orderBy: { [sortField]: sortDir },
    take: 100,
    include: {
      supplier: { select: { name: true } },
      items: { include: { item: { select: { name: true } } } },
    },
  });

  const suppliers = await prisma.supplier.findMany({
    where: { isActive: true },
    orderBy: { name: 'asc' },
  });

  const items = await prisma.item.findMany({
    where: { isActive: true },
    orderBy: { name: 'asc' },
    select: { id: true, name: true, unit: true },
  });

  function sortUrl(field: string) {
    const isSame = sortField === field && sortDir === 'asc';
    const newSort = isSame ? `${field}_desc` : `${field}_asc`;
    const params = new URLSearchParams();
    params.set('sort', newSort);
    if (search) params.set('search', search);
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);
    return `/admin/inventory/purchases?${params.toString()}`;
  }

  function filterUrl(key: string, value: string) {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);
    params.set(key, value);
    return `/admin/inventory/purchases?${params.toString()}`;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">Purchases</h1>
        <Link href="/admin/inventory/suppliers" className="text-sm text-indigo-600 hover:text-indigo-800">
          Manage Suppliers →
        </Link>
      </div>

      <div className="rounded-lg border border-zinc-200 dark:border-zinc-700 p-4 flex flex-col md:flex-row gap-4 items-end">
        <div className="flex gap-2 flex-wrap w-full">
          <input
            type="text"
            defaultValue={search}
            placeholder="Search supplier name…"
            className="flex-1 min-w-[200px] rounded border border-zinc-300 dark:border-zinc-600 px-3 py-2 text-sm bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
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
            href={filterUrl('search', search)}
            className="rounded-lg bg-indigo-600 text-white px-4 py-2 text-sm font-medium hover:bg-indigo-700"
          >
            Apply
          </a>
          <a href="/admin/inventory/purchases" className="rounded-lg border border-zinc-300 dark:border-zinc-600 px-4 py-2 text-sm text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800">Reset</a>
        </div>
      </div>

      <PurchaseForm suppliers={suppliers.map(s => ({ id: s.id, name: s.name }))} items={items} />

      <div className="rounded-lg border border-zinc-200 dark:border-zinc-700 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-zinc-50 dark:bg-zinc-800">
            <tr>
              <th className="text-left px-4 py-3 text-xs uppercase text-zinc-500 cursor-pointer">
                <a href={sortUrl('purchaseDate')} className="text-zinc-900 dark:text-zinc-100 hover:text-indigo-600 dark:hover:text-indigo-400 flex items-center gap-1">
                  Date {sortField === 'purchaseDate' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                </a>
              </th>
              <th className="text-left px-4 py-3 text-xs uppercase text-zinc-500 cursor-pointer">
                <a href="#" className="text-zinc-900 dark:text-zinc-100 hover:text-indigo-600 dark:hover:text-indigo-400 flex items-center gap-1">
                  Supplier
                </a>
              </th>
              <th className="text-left px-4 py-3 text-xs uppercase text-zinc-500">Items</th>
              <th className="text-right px-4 py-3 text-xs uppercase text-zinc-500 cursor-pointer">
                <a href={sortUrl('totalCost')} className="text-zinc-900 dark:text-zinc-100 hover:text-indigo-600 dark:hover:text-indigo-400 flex items-center gap-1">
                  Total Cost {sortField === 'totalCost' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                </a>
              </th>
              <th className="text-right px-4 py-3 text-xs uppercase text-zinc-500">Paid</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200 dark:divide-zinc-700">
            {purchases.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-6 text-center text-zinc-400">No purchases yet</td></tr>
            ) : purchases.map(p => (
              <tr key={p.id} className="bg-white dark:bg-zinc-900">
                <td className="px-4 py-3 text-zinc-600">{formatEthiopian(p.purchaseDate)}</td>
                <td className="px-4 py-3">{p.supplier?.name ?? '—'}</td>
                <td className="px-4 py-3 text-xs text-zinc-500">{p.items.map(pi => pi.item.name).join(', ')}</td>
                <td className="px-4 py-3 text-right font-medium">{formatETB(p.totalCost.toString())}</td>
                <td className="px-4 py-3 text-right text-zinc-500">{formatETB(p.amountPaid.toString())}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
