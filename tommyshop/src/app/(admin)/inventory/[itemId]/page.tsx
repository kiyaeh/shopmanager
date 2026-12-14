import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { requireRole } from '@/lib/auth';
import { formatETB } from '@/lib/money';
import { formatEthiopian } from '@/lib/ethiopian-date';
import Decimal from 'decimal.js';
import { EditPriceForm } from '@/app/(admin)/items/[id]/EditPriceForm';
import { EditDetailsForm } from '@/app/(admin)/items/[id]/EditDetailsForm';
import { toggleItemActive } from '@/app/(admin)/items/actions';
import { deleteItem } from '@/app/(admin)/items/actions';

interface Props {
  params: Promise<{ itemId: string }>;
}

export default async function InventoryItemDetailPage({ params }: Props) {
  await requireRole('ADMIN');

  const { itemId } = await params;

  const item = await prisma.item.findUnique({
    where: { id: itemId },
    include: {
      prices: {
        orderBy: { effectiveFrom: 'desc' },
      },
    },
  });

  if (!item) notFound();

  const isLowStock = new Decimal(item.stockQty.toString()).lte(
    new Decimal(item.lowStockLevel.toString())
  );

  // Recent movements for this item
  const movements = await prisma.stockMovement.findMany({
    where: { itemId },
    orderBy: { createdAt: 'desc' },
    take: 20,
    include: { createdBy: { select: { fullName: true } } },
  });
  return (
    <div className="max-w-4xl mx-auto space-y-8">
      {/* Back link */}
      <div>
        <a
          href="/inventory"
          className="text-sm text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors"
        >
          ← Back to Inventory
        </a>
      </div>

      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">
            {item.name}
            {item.nameAm && (
              <span className="ml-2 text-lg font-normal text-zinc-500 dark:text-zinc-400">
                ({item.nameAm})
              </span>
            )}
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Unit: <span className="font-medium">{item.unit}</span>
            {item.category && (
              <>
                {' · '}Category:{' '}
                <span className="font-medium">{item.category}</span>
              </>
            )}
          </p>
        </div>

        <div className="flex gap-2">
          {/* Active / Inactive toggle */}
          <form action={toggleItemActive}>
            <input type="hidden" name="itemId" value={item.id} />
            <button
              type="submit"
              className={`inline-flex items-center rounded-full px-4 py-1.5 text-sm font-medium transition-colors cursor-pointer ${
                item.isActive
                  ? 'bg-green-100 text-green-700 hover:bg-green-200 dark:bg-green-900/40 dark:text-green-300 dark:hover:bg-green-900/70'
                  : 'bg-zinc-100 text-zinc-500 hover:bg-zinc-200 dark:bg-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-600'
              }`}
            >
              {item.isActive ? '✓ Active' : '✗ Inactive'}
            </button>
          </form>

          {/* Delete item */}
          <form
            action={deleteItem}
            onSubmit={() =>
              confirm(
                `Delete "${item.name}"? If it has sales history it will be deactivated instead of removed.`
              )
            }
          >
            <input type="hidden" name="itemId" value={item.id} />
            <button
              type="submit"
              className="inline-flex items-center rounded-full px-4 py-1.5 text-sm font-medium transition-colors cursor-pointer border border-red-200 dark:border-red-800 bg-white dark:bg-zinc-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20"
            >
              Delete
            </button>
          </form>
        </div>
      </div>
      {/* Stats grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-4">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 uppercase tracking-wide">
            Sell Price
          </p>
          <p className="mt-1 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            ETB {formatETB(item.sellPrice.toString())}
          </p>
        </div>
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-4">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 uppercase tracking-wide">
            Avg Cost
          </p>
          <p className="mt-1 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            ETB {formatETB(item.avgCost.toString())}
          </p>
        </div>
        <div
          className={`rounded-lg border p-4 ${
            isLowStock
              ? 'border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-900/20'
              : 'border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900'
          }`}
        >
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 uppercase tracking-wide">
            Stock Qty
          </p>
          <p className="mt-1 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {new Decimal(item.stockQty.toString()).toFixed(3)} {item.unit}
          </p>
          {isLowStock && (
            <span className="mt-1 inline-flex items-center rounded-full bg-amber-100 dark:bg-amber-900/50 px-2 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-200">
              Low stock
            </span>
          )}
        </div>
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-4">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 uppercase tracking-wide">
            Low-stock Level
          </p>
          <p className="mt-1 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {new Decimal(item.lowStockLevel.toString()).toFixed(3)} {item.unit}
          </p>
        </div>
      </div>
      {/* Edit price */}
      <section className="rounded-lg border border-zinc-200 dark:border-zinc-700 p-5 space-y-3">
        <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
          Update Sell Price
        </h2>
        <EditPriceForm itemId={item.id} currentPrice={item.sellPrice.toString()} />
      </section>

      {/* Edit details */}
      <section className="rounded-lg border border-zinc-200 dark:border-zinc-700 p-5 space-y-4">
        <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
          Edit Details
        </h2>
        <EditDetailsForm
          itemId={item.id}
          nameAm={item.nameAm}
          category={item.category}
          lowStockLevel={item.lowStockLevel.toString()}
        />
      </section>

      {/* Recent movements */}
      <section className="rounded-lg border border-zinc-200 dark:border-zinc-700 p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            Recent Movements
          </h2>
          <a
            href={`/inventory/${itemId}/movements`}
            className="text-sm text-indigo-600 hover:text-indigo-800 dark:text-indigo-400 dark:hover:text-indigo-300"
          >
            View all →
          </a>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-zinc-50 dark:bg-zinc-800">
              <tr>
                <th className="text-left px-4 py-3 text-xs uppercase text-zinc-500">
                  Date
                </th>
                <th className="text-left px-4 py-3 text-xs uppercase text-zinc-500">
                  Type
                </th>
                <th className="text-right px-4 py-3 text-xs uppercase text-zinc-500">
                  Qty
                </th>
                <th className="text-left px-4 py-3 text-xs uppercase text-zinc-500">
                  Reason
                </th>
                <th className="text-left px-4 py-3 text-xs uppercase text-zinc-500">
                  By
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-700">
              {movements.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-zinc-400">
                    No movements yet
                  </td>
                </tr>
              ) : (
                movements.map((m) => {
                  const typeColors: Record<string, string> = {
                    PURCHASE: 'text-green-600',
                    SALE: 'text-red-600',
                    SALE_VOID: 'text-blue-600',
                    WASTE: 'text-orange-600',
                    ADJUSTMENT: 'text-purple-600',
                    COUNT_ADJUSTMENT: 'text-indigo-600',
                  };
                  const qty = new Decimal(m.qty.toString());
                  return (
                    <tr key={m.id} className="bg-white dark:bg-zinc-900">
                      <td className="px-4 py-3 text-zinc-600">
                        {formatEthiopian(m.businessDate)}
                      </td>
                      <td className={`px-4 py-3 font-medium ${typeColors[m.type] ?? 'text-zinc-700'}`}>
                        {m.type}
                      </td>
                      <td className={`px-4 py-3 text-right font-mono font-semibold ${qty.gt(0) ? 'text-green-600' : 'text-red-600'}`}>
                        {qty.toFixed(3)}
                      </td>
                      <td className="px-4 py-3 text-zinc-500 text-xs">
                        {m.reason ?? '—'}
                      </td>
                      <td className="px-4 py-3 text-zinc-500 text-xs">
                        {m.createdBy.fullName}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
