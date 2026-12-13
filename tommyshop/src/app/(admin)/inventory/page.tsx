import { requireRole } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { formatETB } from '@/lib/money';
import Decimal from 'decimal.js';
import Link from 'next/link';
import { WasteForm } from './WasteForm';

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: { [key: string]: string | string[] | undefined };
}) {
  await requireRole('ADMIN');

  const search = (searchParams.search as string) || '';
  const lowStock = (searchParams.lowStock as string) || '';
  const sort = (searchParams.sort as string) || 'name_asc';

  const [sortField, sortDir] = sort.split('_') as ['name' | 'stockQty' | 'sellPrice', 'asc' | 'desc'];

  const where: {
    isActive: boolean;
    name?: { contains: string; mode: 'insensitive' };
  } = { isActive: true };

  if (search) {
    where.name = { contains: search, mode: 'insensitive' };
  }

  // Low stock filter applied in memory after fetch (needs Decimal comparison)
  const items = await prisma.item.findMany({
    where,
    orderBy: { [sortField]: sortDir },
  });

  function sortUrl(field: string) {
    const isSame = sortField === field && sortDir === 'asc';
    const newSort = isSame ? `${field}_desc` : `${field}_asc`;
    const params = new URLSearchParams();
    params.set('sort', newSort);
    if (search) params.set('search', search);
    if (lowStock) params.set('lowStock', lowStock);
    return `/admin/inventory?${params.toString()}`;
  }

  function filterUrl(key: string, value: string) {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (sort) params.set('sort', sort);
    params.set(key, value);
    return `/admin/inventory?${params.toString()}`;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">Inventory</h1>
        <div className="flex gap-3">
          <Link href="/admin/inventory/stock-counts" className="rounded-lg border border-zinc-300 dark:border-zinc-600 px-4 py-2 text-sm font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800">
            Stock Count
          </Link>
          <Link href="/admin/inventory/purchases" className="rounded-lg bg-indigo-600 text-white px-4 py-2 text-sm font-medium hover:bg-indigo-700">
            + Record Purchase
          </Link>
        </div>
      </div>

      <div className="rounded-lg border border-zinc-200 dark:border-zinc-700 p-4 flex flex-col md:flex-row gap-4 items-end">
        <div className="flex gap-2 flex-wrap w-full">
          <input
            type="text"
            defaultValue={search}
            placeholder="Search item name…"
            className="flex-1 min-w-[200px] rounded border border-zinc-300 dark:border-zinc-600 px-3 py-2 text-sm bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <a
            href={filterUrl('lowStock', lowStock ? '' : '1')}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
              lowStock
                ? 'bg-amber-100 text-amber-700 border-amber-200'
                : 'border border-zinc-300 dark:border-zinc-600 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            {lowStock ? 'Show All' : 'Low Stock Only'}
          </a>
          <a href="/admin/inventory" className="rounded-lg border border-zinc-300 dark:border-zinc-600 px-4 py-2 text-sm text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800">Reset</a>
        </div>
      </div>

      <WasteForm items={items.map(i => ({ id: i.id, name: i.name, unit: i.unit }))} />

      <div className="rounded-lg border border-zinc-200 dark:border-zinc-700 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-zinc-50 dark:bg-zinc-800">
            <tr>
              <th className="text-left px-4 py-3 text-xs uppercase text-zinc-500 cursor-pointer">
                <a href={sortUrl('name')} className="text-zinc-900 dark:text-zinc-100 hover:text-indigo-600 dark:hover:text-indigo-400 flex items-center gap-1">
                  Item {sortField === 'name' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                </a>
              </th>
              <th className="text-left px-4 py-3 text-xs uppercase text-zinc-500">Unit</th>
              <th className="text-right px-4 py-3 text-xs uppercase text-zinc-500 cursor-pointer">
                <a href={sortUrl('stockQty')} className="text-zinc-900 dark:text-zinc-100 hover:text-indigo-600 dark:hover:text-indigo-400 flex items-center gap-1">
                  Stock Qty {sortField === 'stockQty' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                </a>
              </th>
              <th className="text-right px-4 py-3 text-xs uppercase text-zinc-500">Avg Cost</th>
              <th className="text-right px-4 py-3 text-xs uppercase text-zinc-500 cursor-pointer">
                <a href={sortUrl('sellPrice')} className="text-zinc-900 dark:text-zinc-100 hover:text-indigo-600 dark:hover:text-indigo-400 flex items-center gap-1">
                  Sell Price {sortField === 'sellPrice' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                </a>
              </th>
              <th className="text-center px-4 py-3 text-xs uppercase text-zinc-500">History</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200 dark:divide-zinc-700">
            {items
              .filter(item => {
                if (!lowStock) return true;
                return new Decimal(item.stockQty.toString()).lte(
                  new Decimal(item.lowStockLevel.toString())
                );
              })
              .map(item => {
                const isLow = new Decimal(item.stockQty.toString()).lte(
                  new Decimal(item.lowStockLevel.toString())
                );
              return (
                <tr key={item.id} className={isLow ? 'bg-amber-50 dark:bg-amber-900/10' : 'bg-white dark:bg-zinc-900'}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-zinc-900 dark:text-zinc-100">{item.name}</p>
                    {item.nameAm && <p className="text-xs text-zinc-500">{item.nameAm}</p>}
                    {isLow && (
                      <span className="text-xs text-amber-600 font-medium">⚠ Low stock</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-zinc-500">{item.unit}</td>
                  <td className="px-4 py-3 text-right font-medium">
                    {new Decimal(item.stockQty.toString()).toFixed(3)}
                  </td>
                  <td className="px-4 py-3 text-right text-zinc-600">
                    {formatETB(item.avgCost.toString())}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {formatETB(item.sellPrice.toString())}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <Link
                      href={`/admin/inventory/${item.id}/movements`}
                      className="text-xs text-indigo-600 hover:text-indigo-800"
                    >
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
