import { requireRole } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { formatETB } from '@/lib/money';
import { formatEthiopian } from '@/lib/ethiopian-date';
import { FilterBar } from '@/components/ui/FilterBar';
import { PurchaseForm } from './PurchaseForm';

export default async function PurchasesPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  await requireRole('ADMIN');

  const params = await searchParams;
  const dateFrom = (params.dateFrom as string) || undefined;
  const dateTo = (params.dateTo as string) || undefined;
  const sort = (params.sort as string) || 'purchaseDate_desc';

  const [sortField, sortDir] = sort.split('_') as ['purchaseDate', 'asc' | 'desc'];

  const where: {
    purchaseDate?: { gte?: Date; lte?: Date };
  } = {};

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
      items: { include: { item: { select: { name: true } } } },
    },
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
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);
    return `/inventory/purchases?${params.toString()}`;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">Purchases</h1>
      </div>

      <FilterBar
        pagePath="/inventory/purchases"
        initialSearch=""
        initialDateFrom={dateFrom ?? ''}
        initialDateTo={dateTo ?? ''}
      />

      <PurchaseForm items={items} />

      <div className="rounded-lg border border-zinc-200 dark:border-zinc-700 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-zinc-50 dark:bg-zinc-800">
            <tr>
              <th className="text-left px-4 py-3 text-xs uppercase text-zinc-500 cursor-pointer">
                <a href={sortUrl('purchaseDate')} className="text-zinc-900 dark:text-zinc-100 hover:text-indigo-600 dark:hover:text-indigo-400 flex items-center gap-1">
                  Date {sortField === 'purchaseDate' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                </a>
              </th>
              <th className="text-left px-4 py-3 text-xs uppercase text-zinc-500">Item</th>
              <th className="text-right px-4 py-3 text-xs uppercase text-zinc-500">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200 dark:divide-zinc-700">
            {purchases.length === 0 ? (
              <tr><td colSpan={3} className="px-4 py-6 text-center text-zinc-400">No purchases yet</td></tr>
            ) : purchases.flatMap(p => p.items.map(pi => (
              <tr key={`${p.id}-${pi.itemId}`} className="bg-white dark:bg-zinc-900">
                <td className="px-4 py-3 text-zinc-600">{formatEthiopian(p.purchaseDate)}</td>
                <td className="px-4 py-3">{pi.item.name}</td>
                <td className="px-4 py-3 text-right font-medium">{formatETB(pi.unitCost.toString())}</td>
              </tr>
            )))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
