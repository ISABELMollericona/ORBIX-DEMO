import { PrismaClient, Prisma } from "@prisma/client";

const prisma = new PrismaClient(process.env.DIRECT_URL
  ? { datasources: { db: { url: process.env.DIRECT_URL } } }
  : undefined);

const initialStock = new Prisma.Decimal(100);

try {
  const [branches, products] = await Promise.all([
    prisma.sucursal.findMany({
      where: { estado: 1 },
      select: { id: true, nombre: true, tipo: true },
      orderBy: { id: "asc" },
    }),
    prisma.producto.findMany({
      where: { estado: "ACTIVO" },
      select: { id: true, codigo: true, nombre: true },
      orderBy: { id: "asc" },
    }),
  ]);

  if (branches.length === 0) throw new Error("No hay sucursales o almacenes activos.");
  if (products.length === 0) throw new Error("No hay productos activos.");

  let created = 0;
  let updated = 0;
  let duplicatesRemoved = 0;

  for (const product of products) {
    for (const branch of branches) {
      const stocks = await prisma.stock.findMany({
        where: { idProducto: product.id, sucursalId: branch.id },
        orderBy: { id: "asc" },
      });

      if (stocks.length === 0) {
        await prisma.stock.create({
          data: {
            idProducto: product.id,
            sucursalId: branch.id,
            stockTotal: initialStock,
            cantidadDisponible: initialStock,
          },
        });
        created++;
      } else {
        await prisma.stock.update({
          where: { id: stocks[0].id },
          data: {
            stockTotal: initialStock,
            cantidadDisponible: initialStock,
          },
        });
        updated++;

        if (stocks.length > 1) {
          const removed = await prisma.stock.updateMany({
            where: { id: { in: stocks.slice(1).map((stock) => stock.id) } },
            data: { stockTotal: 0, cantidadDisponible: 0 },
          });
          duplicatesRemoved += removed.count;
        }
      }
    }
  }

  console.log(JSON.stringify({
    ok: true,
    branches: branches.map((branch) => ({ id: branch.id, nombre: branch.nombre, tipo: branch.tipo })),
    products: products.length,
    unitsPerProductPerBranch: 100,
    created,
    updated,
    duplicatesRemoved,
  }, null, 2));
} finally {
  await prisma.$disconnect();
}
