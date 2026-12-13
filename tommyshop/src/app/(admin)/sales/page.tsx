export const dynamic = 'force-dynamic';

import { requireRole } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { AuthError } from '@/lib/errors';
import { prisma } from '@/lib/prisma';
import { formatETB } from '@/lib/money';
import { formatEthiopian } from '@/lib/ethiopian-date';
import Decimal from 'decimal.js';
import Link from 'next/link';

export default async function AdminSalesPage({
  searchParams,
}: {
  searchParams: { [key: string]: string | string[] | undefined };
}) {
  try { await requireRole('ADMIN'); }
  catch (err) { if (err instanceof AuthError) redirect('/login'); throw err; }

  const search = (searchParams.search as string) || '';
  const status = (searchParams.status as string) || '';
  const dateFrom = (searchParams.dateFrom as string) || undefined;
  const dateTo = (searchParams.dateTo as string) || undefined;
  const sort = (searchParams.sort as string) || 'createdAt_desc';

  const [sortField, sortDir] = sort.split('_') as ['number' | 'createdAt' | 'businessDate' | 'total', 'asc' | 'desc'];

  const where: {
    status?: 'COMPLETED' | 'VOIDED';
    businessDate?: { gte?: Date; lte?: Date };
    customer?: { name?: { contains: string; mode?: 'insensitive' } };
  } = {};

  if (status) where.status = status as 'COMPLETED' | 'VOIDED';
  if (dateFrom || dateTo) {
    where.businessDate = {};
    if (dateFrom) where.businessDate.gte = new Date(dateFrom);
    if (dateTo) where.businessDate.lte = new Date(dateTo);
  }
  if (search) {
    where.customer = { name: { contains: search, mode: 'insensitive' } };
  }

  const sales = await prisma.sale.findMany({
    where,
    orderBy: { [sortField]: sortDir },
    take: 100,
    include: {
      createdBy: { select: { fullName: true } },
      customer: { select: { name: true } },
      payments: { select: { method: true, verifyStatus: true, amount: true } },
      items: { select: { lineTotal: true, item: { select: { name: true } } } },
    },
  });

  function sortUrl(field: string) {
    const isSame = sortField === field && sortDir === 'asc';
    const newSort = isSame ? `${field}_desc` : `${field}_asc`;
    const params = new URLSearchParams();
    params.set('sort', newSort);
    if (search) params.set('search', search);
    if (status) params.set('status', status);
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);
    return `/admin/sales?${params.toString()}`;
  }

  function filterUrl(key: string, value: string) {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (status && key !== 'status') params.set('status', status);
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);
    params.set(key, value);
    return `/admin/sales?${params.toString()}`;
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">Sales</h1>

      <div className="rounded-lg border border-zinc-200 dark:border-zinc-700 p-4 flex flex-col md:flex-row gap-4 items-end">
        <div className="flex gap-2 flex-wrap w-full">
          <input
            type="text"
            defaultValue={search}
            placeholder="Search customer name…"
            className="flex-1 min-w-[200px] rounded border border-zinc-300 dark:border-zinc-600 px-3 py-2 text-sm bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <select
            defaultValue={status}
            className="rounded border border-zinc-300 dark:border-zinc-600 px-3 py-2 text-sm bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="">All Status</option>
            <option value="COMPLETED">Completed</option>
            <option value="VOIDED">Voided</option>
          </select>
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
            href={filterUrl('status', status || '')}
            className="rounded-lg bg-indigo-600 text-white px-4 py-2 text-sm font-medium hover:bg-indigo-700"
          >
            Apply
          </a>
          <a href="/admin/sales" className="rounded-lg border border-zinc-300 dark:border-zinc-600 px-4 py-2 text-sm text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800">Reset</a>
        </div>
      </div>

      <div className="rounded-lg border border-zinc-200 dark:border-zinc-700 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-zinc-50 dark:bg-zinc-800">
            <tr>
              <th className="text-left px-4 py-3 text-xs uppercase text-zinc-500 cursor-pointer">
                <a href={sortUrl('number')} className="text-zinc-900 dark:text-zinc-100 hover:text-indigo-600 dark:hover:text-indigo-400 flex items-center gap-1">
                  # {sortField === 'number' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                </a>
              </th>
              <th className="text-left px-4 py-3 text-xs uppercase text-zinc-500 cursor-pointer">
                <a href={sortUrl('businessDate')} className="text-zinc-900 dark:text-zinc-100 hover:text-indigo-600 dark:hover:text-indigo-400 flex items-center gap-1">
                  Date {sortField === 'businessDate' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                </a>
              </th>
              <th className="text-left px-4 py-3 text-xs uppercase text-zinc-500">Items</th>
              <th className="text-left px-4 py-3 text-xs uppercase text-zinc-500 cursor-pointer">
                <a href={sortUrl('createdAt')} className="text-zinc-900 dark:text-zinc-100 hover:text-indigo-600 dark:hover:text-indigo-400 flex items-center gap-1">
                  Customer {sortField === 'createdAt' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                </a>
              </th>
              <th className="text-right px-4 py-3 text-xs uppercase text-zinc-500 cursor-pointer">
                <a href={sortUrl('total')} className="text-zinc-900 dark:text-zinc-100 hover:text-indigo-600 dark:hover:text-indigo-400 flex items-center gap-1">
                  Total {sortField === 'total' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                </a>
              </th>
              <th className="text-right px-4 py-3 text-xs uppercase text-zinc-500">Balance Due</th>
              <th className="text-center px-4 py-3 text-xs uppercase text-zinc-500">Status</th>
              <th className="text-center px-4 py-3 text-xs uppercase text-zinc-500">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200 dark:divide-zinc-700">
            {sales.length === 0 ? (
              <tr><td colSpan={8} className="px-4 py-6 text-center text-zinc-400">No sales</td></tr>
            ) : sales.map((sale: any) => {
              const bd = new Decimal(sale.balanceDue.toString());
              return (
                <tr key={sale.id} className={`${sale.status === 'VOIDED' ? 'opacity-50' : ''} bg-white dark:bg-zinc-900`}>
                  <td className="px-4 py-3 font-mono text-zinc-500 text-xs">#{sale.number}</td>
                  <td className="px-4 py-3 text-zinc-600">{formatEthiopian(new Date(sale.businessDate))}</td>
                  <td className="px-4 py-3 text-xs text-zinc-500 max-w-[180px] truncate">
                    {sale.items.map((si: any) => si.item.name).join(', ')}
                  </td>
                  <td className="px-4 py-3 text-xs text-zinc-500">{sale.customer?.name ?? '—'}</td>
                  <td className="px-4 py-3 text-right font-medium">{formatETB(sale.total.toString())}</td>
                  <td className={`px-4 py-3 text-right font-medium ${bd.gt(0) ? 'text-red-600' : 'text-zinc-400'}`}>
                    {bd.gt(0) ? formatETB(bd.toFixed(2)) : '—'}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                      sale.status === 'VOIDED' ? 'bg-zinc-100 text-zinc-500' : 'bg-green-100 text-green-700'
                    }`}>
                      {sale.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <Link href={`/admin/sales/${sale.id}`}
                      className="text-xs text-indigo-600 hover:text-indigo-800">
                      View
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
