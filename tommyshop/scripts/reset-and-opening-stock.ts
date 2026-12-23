import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import Decimal from 'decimal.js';
import * as dotenv from 'dotenv';

dotenv.config({ path: '.env.local' });

// Use DIRECT_URL for seeding (bypasses PgBouncer which blocks some operations)
const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!connectionString) throw new Error('DIRECT_URL or DATABASE_URL must be set in .env.local');

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

const ADMIN_USERNAME = 'admin';

const OPENING_STOCK = [
  { name: 'Ambaza', qty: 160, unit: 'KG' as const },
  { name: 'Chicken', qty: 3, unit: 'KG' as const },   // was "Chekin 3kg"
  { name: 'Breast', qty: 50, unit: 'KG' as const },
  { name: 'Telapia', qty: 13, unit: 'KG' as const },   // was "Telaphia"
  { name: 'Feleto', qty: 20, unit: 'KG' as const },
  { name: 'Provolene cheese', qty: 3, unit: 'KG' as const }, // was "Prop cheese"
  { name: 'Mozzarella cheese', qty: 56, unit: 'KG' as const }, // was "Cheese mozerela"
  { name: 'Whole chicken', qty: 11, unit: 'PIECE' as const }, // was "Whole chekin"
  { name: 'Butter', qty: 90, unit: 'PIECE' as const }, // kept 90pc; Butter is PIECE
] as const;
const ITEMS_TO_ENSURE = [
  { name: 'Ambaza', nameAm: 'አምባዛ', unit: 'KG' as const, category: 'Meat', sellPrice: 700, lowStockLevel: 2 },
  { name: 'Chicken', nameAm: 'ቺኪን', unit: 'KG' as const, category: 'Chicken', sellPrice: 1300, lowStockLevel: 2 },
  { name: 'Breast', nameAm: 'ብሬስት', unit: 'KG' as const, category: 'Chicken', sellPrice: 1300, lowStockLevel: 2 },
  { name: 'Telapia', nameAm: 'ቴላፒያ', unit: 'KG' as const, category: 'Fish', sellPrice: 900, lowStockLevel: 2 },
  { name: 'Feleto', nameAm: 'ፌሌቶ', unit: 'KG' as const, category: 'Meat', sellPrice: 700, lowStockLevel: 2 },
  { name: 'Provolene cheese', nameAm: 'ፕሮፕ ቺዝ', unit: 'KG' as const, category: 'Dairy', sellPrice: 1300, lowStockLevel: 1 },
  { name: 'Mozzarella cheese', nameAm: 'ሙዘረላ ቺዝ', unit: 'KG' as const, category: 'Dairy', sellPrice: 900, lowStockLevel: 1 },
  { name: 'Whole chicken', nameAm: 'ሙሉ ቺኪን', unit: 'PIECE' as const, category: 'Chicken', sellPrice: 1200, lowStockLevel: 5 },
  { name: 'Butter', nameAm: 'ቅቤ', unit: 'PIECE' as const, category: 'Dairy', sellPrice: 350, lowStockLevel: 10 },
] as const;

async function main() {
  if (!connectionString) throw new Error('DIRECT_URL or DATABASE_URL must be set in .env.local');
  console.log('▶ Production reset + opening stock load\n');
  console.log('Using DIRECT_URL:', connectionString.includes('5432') ? 'direct (5432)' : 'pooled (6543)');

  // 1. Resolve admin user id (must exist from seed)
  const admin = await prisma.profile.findFirst({ where: { username: ADMIN_USERNAME, role: 'ADMIN' } });
  if (!admin) {
    throw new Error(`Admin user "${ADMIN_USERNAME}" not found. Run prisma seed first.`);
  }
  const adminId = admin.id;
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // 2. Delete all transactional data (children before parents), keep master data
  console.log('\n▶ Wiping transactional data…');
  await prisma.$transaction([
    prisma.paymentAllocation.deleteMany(),
    prisma.payment.deleteMany(),
    prisma.saleItem.deleteMany(),
    prisma.sale.deleteMany(),
    prisma.stockMovement.deleteMany(),
    prisma.purchaseItem.deleteMany(),
    prisma.purchase.deleteMany(),
    prisma.stockCountItem.deleteMany(),
    prisma.stockCount.deleteMany(),
    prisma.dailyClosing.deleteMany(),
    prisma.expense.deleteMany(),
    prisma.auditLog.deleteMany(),
  ]);
  console.log('  ✓ Transactional data wiped');

  // 3. Reset item stock/cost caches to zero
  await prisma.item.updateMany({ data: { stockQty: new Decimal(0), avgCost: new Decimal(0) } });
  console.log('  ✓ Item stockQty/avgCost reset to 0');

  // 4. Ensure required items exist (upsert). Mozzarella cheese is added here.
  console.log('\n▶ Ensuring catalog items…');
  const itemIds: Record<string, string> = {};
  for (const item of ITEMS_TO_ENSURE) {
    const upserted = await prisma.item.upsert({
      where: { name: item.name },
      update: {
        nameAm: item.nameAm,
        unit: item.unit,
        category: item.category,
        sellPrice: new Decimal(item.sellPrice),
        lowStockLevel: new Decimal(item.lowStockLevel),
        isActive: true,
      },
      create: {
        name: item.name,
        nameAm: item.nameAm,
        unit: item.unit,
        category: item.category,
        sellPrice: new Decimal(item.sellPrice),
        avgCost: new Decimal(0),
        stockQty: new Decimal(0),
        lowStockLevel: new Decimal(item.lowStockLevel),
        isActive: true,
      },
    });
    itemIds[item.name] = upserted.id;
    console.log(`  ✓ ${item.name} (${item.unit})`);
  }

  // 5. Create opening-stock ADJUSTMENT movements
  console.log('\n▶ Creating opening-stock movements…');
  for (const line of OPENING_STOCK) {
    const itemId = itemIds[line.name];
    if (!itemId) throw new Error(`Item not found: ${line.name}`);

    await prisma.stockMovement.create({
      data: {
        itemId,
        type: 'ADJUSTMENT',
        qty: new Decimal(line.qty),
        reason: 'Opening stock — production reset',
        businessDate: today,
        createdById: adminId,
      },
    });
    console.log(`  ✓ ${line.name}: ${line.qty} ${line.unit}`);
  }

  // 6. Recompute Item.stockQty from movements (single source of truth)
  console.log('\n▶ Recomputing Item.stockQty from movements…');
  const allItemIds = Object.values(itemIds);
  for (const itemId of allItemIds) {
    const item = await prisma.item.findUniqueOrThrow({ where: { id: itemId } });
    const agg = await prisma.stockMovement.aggregate({
      where: { itemId },
      _sum: { qty: true },
    });
    const computed = new Decimal((agg._sum.qty ?? 0).toString());
    await prisma.item.update({ where: { id: itemId }, data: { stockQty: computed } });
    console.log(`  ✓ ${item.name} → stockQty = ${computed.toFixed(3)}`);
  }

  console.log('\n✓ Production reset + opening stock load complete');
  console.log('   You can now start selling. Stock is protected: sales are blocked if qty > stockQty.');
  console.log('   Run `npm run stock:reconcile` to verify integrity at any time.');

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error('\n✗ Failed:', err.message);
  process.exit(1);
});

