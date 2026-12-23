import { PrismaClient, Prisma } from "@prisma/client";

const prisma = new PrismaClient(process.env.DIRECT_URL
  ? { datasources: { db: { url: process.env.DIRECT_URL } } }
  : undefined);

const categories = [
  {
    name: "Abarrotes",
    subcategories: ["Arroz y Granos", "Pastas y Fideos", "Aceites", "Condimentos", "Enlatados"],
  },
  {
    name: "Bebidas",
    subcategories: ["Aguas", "Gaseosas", "Jugos", "Cafes y Tes"],
  },
  {
    name: "Lacteos y Refrigerados",
    subcategories: ["Leche", "Yogur", "Quesos", "Mantequilla"],
  },
  {
    name: "Panaderia y Dulces",
    subcategories: ["Pan", "Galletas", "Dulces", "Cereales"],
  },
  {
    name: "Limpieza",
    subcategories: ["Detergentes", "Desinfectantes", "Utensilios de Limpieza"],
  },
  {
    name: "Cuidado Personal",
    subcategories: ["Aseo Personal", "Cuidado Capilar", "Cuidado Corporal"],
  },
  {
    name: "Libreria",
    subcategories: ["Cuadernos", "Escritura", "Arte y Dibujo", "Papeleria"],
  },
];

const brands = [
  "Pil", "Gloria", "Fino", "Adria", "Coca-Cola", "Pepsi",
  "Delicia", "Sofia", "La Victoria", "Aceite Verdi", "Dove",
  "Rexona", "Norma", "Pelikan", "Bic", "Artesco", "Generica",
];

const units = [
  ["Unidad", "un"],
  ["Paquete", "paq"],
  ["Caja", "cja"],
  ["Litro", "l"],
  ["Mililitro", "ml"],
  ["Kilogramo", "kg"],
  ["Gramo", "g"],
];

const products = [
  ["SP-001", "Arroz grano largo 1 kg", "Arroz", "Abarrotes", "Arroz y Granos", "Pil", "Unidad", "1", "5", "12.50", "18.00", false, false],
  ["SP-002", "Azucar blanca 1 kg", "Azucar", "Abarrotes", "Arroz y Granos", "Generica", "Unidad", "1", "5", "7.20", "10.50", false, false],
  ["SP-003", "Fideos tallarin 500 g", "Fideos", "Abarrotes", "Pastas y Fideos", "Adria", "Paquete", "0.5", "5", "6.80", "9.50", false, false],
  ["SP-004", "Aceite vegetal 1 l", "Aceite vegetal", "Abarrotes", "Aceites", "Aceite Verdi", "Litro", "1", "5", "11.50", "16.00", false, false],
  ["SP-005", "Sal fina 1 kg", "Sal", "Abarrotes", "Condimentos", "Pil", "Unidad", "1", "5", "4.20", "6.50", false, false],
  ["SP-006", "Atun en lata 170 g", "Atun", "Abarrotes", "Enlatados", "Generica", "Unidad", "0.17", "5", "9.80", "14.50", false, false],
  ["SP-007", "Agua mineral 600 ml", "Agua", "Bebidas", "Aguas", "Pil", "Unidad", "0.6", "8", "3.80", "6.00", false, false],
  ["SP-008", "Gaseosa cola 2 l", "Gaseosa", "Bebidas", "Gaseosas", "Coca-Cola", "Unidad", "2", "8", "10.50", "15.50", false, false],
  ["SP-009", "Jugo de naranja 1 l", "Jugo", "Bebidas", "Jugos", "Delicia", "Litro", "1", "5", "8.20", "12.00", false, false],
  ["SP-010", "Cafe instantaneo 100 g", "Cafe", "Bebidas", "Cafes y Tes", "Pil", "Unidad", "0.1", "5", "18.00", "26.00", false, false],
  ["SP-011", "Leche entera 1 l", "Leche", "Lacteos y Refrigerados", "Leche", "Pil", "Litro", "1", "8", "6.20", "8.50", true, false],
  ["SP-012", "Yogur natural 1 l", "Yogur", "Lacteos y Refrigerados", "Yogur", "Pil", "Litro", "1", "8", "9.20", "13.00", true, false],
  ["SP-013", "Queso fresco 500 g", "Queso", "Lacteos y Refrigerados", "Quesos", "Delicia", "Unidad", "0.5", "5", "24.00", "34.00", true, false],
  ["SP-014", "Mantequilla 200 g", "Mantequilla", "Lacteos y Refrigerados", "Mantequilla", "Pil", "Unidad", "0.2", "5", "10.50", "15.00", true, false],
  ["SP-015", "Pan integral 500 g", "Pan", "Panaderia y Dulces", "Pan", "Delicia", "Unidad", "0.5", "10", "7.50", "11.00", true, false],
  ["SP-016", "Galletas de chocolate 200 g", "Galletas", "Panaderia y Dulces", "Galletas", "Dove", "Paquete", "0.2", "10", "5.80", "8.50", false, false],
  ["SP-017", "Chocolate en barra 100 g", "Chocolate", "Panaderia y Dulces", "Dulces", "Sofia", "Unidad", "0.1", "10", "7.20", "10.50", false, false],
  ["SP-018", "Cereal de maiz 300 g", "Cereal", "Panaderia y Dulces", "Cereales", "Delicia", "Paquete", "0.3", "5", "16.00", "23.00", false, false],
  ["SP-019", "Detergente en polvo 1 kg", "Detergente", "Limpieza", "Detergentes", "Fino", "Kilogramo", "1", "5", "18.00", "26.00", false, false],
  ["SP-020", "Lavandina 1 l", "Lavandina", "Limpieza", "Desinfectantes", "Fino", "Litro", "1", "5", "7.20", "11.00", false, false],
  ["SP-021", "Esponja multiuso", "Esponja", "Limpieza", "Utensilios de Limpieza", "Generica", "Unidad", "0", "10", "2.50", "4.50", false, false],
  ["SP-022", "Jabon de tocador 100 g", "Jabon", "Cuidado Personal", "Aseo Personal", "Dove", "Unidad", "0.1", "10", "4.80", "7.50", false, false],
  ["SP-023", "Champu 400 ml", "Champu", "Cuidado Personal", "Cuidado Capilar", "Dove", "Mililitro", "0.4", "5", "19.00", "28.00", false, false],
  ["SP-024", "Desodorante roll-on", "Desodorante", "Cuidado Personal", "Cuidado Corporal", "Rexona", "Unidad", "0", "10", "16.00", "23.50", false, false],
  ["SP-025", "Cuaderno universitario 100 hojas", "Cuaderno", "Libreria", "Cuadernos", "Norma", "Unidad", "0", "10", "12.00", "18.00", false, false],
  ["SP-026", "Cuaderno espiral 80 hojas", "Cuaderno", "Libreria", "Cuadernos", "Pelikan", "Unidad", "0", "10", "8.50", "13.00", false, false],
  ["SP-027", "Boligrafo azul", "Lapicero", "Libreria", "Escritura", "Bic", "Unidad", "0", "20", "2.00", "3.50", false, false],
  ["SP-028", "Boligrafo negro", "Lapicero", "Libreria", "Escritura", "Bic", "Unidad", "0", "20", "2.00", "3.50", false, false],
  ["SP-029", "Lapiz grafito HB", "Lapiz", "Libreria", "Escritura", "Pelikan", "Unidad", "0", "20", "1.50", "2.50", false, false],
  ["SP-030", "Caja de colores 12 unidades", "Colores", "Libreria", "Arte y Dibujo", "Artesco", "Caja", "0", "5", "18.00", "27.00", false, false],
  ["SP-031", "Marcadores punta fina 12 unidades", "Marcadores", "Libreria", "Arte y Dibujo", "Artesco", "Caja", "0", "5", "22.00", "32.00", false, false],
  ["SP-032", "Pegamento en barra 20 g", "Pegamento", "Libreria", "Papeleria", "Pelikan", "Unidad", "0.02", "10", "5.00", "8.00", false, false],
];

async function findOrCreate(model, where, data) {
  const existing = await model.findFirst({ where });
  return existing ? model.update({ where: { id: existing.id }, data }) : model.create({ data });
}

try {
  const oldProducts = await prisma.producto.updateMany({
    where: { estado: "ACTIVO" },
    data: { estado: "INACTIVO" },
  });
  await prisma.subcategoria.updateMany({ data: { estado: "INACTIVO", mostrarEnTienda: false } });
  await prisma.categoria.updateMany({ data: { estado: "INACTIVO", mostrarEnTienda: false } });
  await prisma.marca.updateMany({ data: { estado: "INACTIVO", mostrarEnTienda: false } });
  await prisma.unidadMedida.updateMany({ data: { estado: "INACTIVO" } });

  const categoryMap = new Map();
  const subcategoryMap = new Map();
  for (const category of categories) {
    const saved = await findOrCreate(
      prisma.categoria,
      { nombre: category.name },
      { nombre: category.name, estado: "ACTIVO", mostrarEnTienda: true },
    );
    categoryMap.set(category.name, saved);

    for (const subcategoryName of category.subcategories) {
      const savedSubcategory = await findOrCreate(
        prisma.subcategoria,
        { nombre: subcategoryName, idCategoria: saved.id },
        { nombre: subcategoryName, idCategoria: saved.id, estado: "ACTIVO", mostrarEnTienda: true },
      );
      subcategoryMap.set(`${category.name}/${subcategoryName}`, savedSubcategory);
    }
  }

  const brandMap = new Map();
  for (const brandName of brands) {
    const brand = await findOrCreate(
      prisma.marca,
      { nombre: brandName },
      { nombre: brandName, estado: "ACTIVO", mostrarEnTienda: true },
    );
    brandMap.set(brandName, brand);
  }

  const unitMap = new Map();
  for (const [unitName, abbreviation] of units) {
    const unit = await findOrCreate(
      prisma.unidadMedida,
      { nombre: unitName },
      { nombre: unitName, abreviatura: abbreviation, estado: "ACTIVO" },
    );
    unitMap.set(unitName, unit);
  }

  let createdOrUpdated = 0;
  for (const [code, name, genericName, categoryName, subcategoryName, brandName, unitName, weight, margin, purchase, sale, perecedero, granel] of products) {
    const subcategory = subcategoryMap.get(`${categoryName}/${subcategoryName}`);
    const brand = brandMap.get(brandName);
    const unit = unitMap.get(unitName);
    if (!subcategory || !brand || !unit) throw new Error(`Datos incompletos para ${name}`);

    const existing = await prisma.producto.findFirst({ where: { codigo: code } });
    const data = {
      codigo: code,
      nombre: name,
      nombreGenerico: genericName,
      presentacion: unitName,
      peso: weight === "0" ? null : new Prisma.Decimal(weight),
      precioCompra: new Prisma.Decimal(purchase),
      precioVenta: new Prisma.Decimal(sale),
      margenUtilidad: new Prisma.Decimal(margin),
      controlInventario: true,
      perecedero,
      granel,
      favorito: false,
      soloCompra: false,
      mostrarEnTienda: true,
      estado: "ACTIVO",
      idSubcategoria: subcategory.id,
      idMarca: brand.id,
      idUnidadMedida: unit.id,
    };
    if (existing) {
      await prisma.producto.update({ where: { id: existing.id }, data });
    } else {
      await prisma.producto.create({ data });
    }
    createdOrUpdated++;
  }

  console.log(JSON.stringify({
    ok: true,
    oldProductsDeactivated: oldProducts.count,
    activeProducts: createdOrUpdated,
    categories: categoryMap.size,
    subcategories: subcategoryMap.size,
    brands: brandMap.size,
    units: unitMap.size,
  }, null, 2));
} finally {
  await prisma.$disconnect();
}
