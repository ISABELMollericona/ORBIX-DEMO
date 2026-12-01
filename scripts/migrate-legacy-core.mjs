import fs from "node:fs";
import path from "node:path";
import mysql from "mysql2/promise";
import { PrismaClient, Prisma } from "@prisma/client";

const legacyRoot = path.resolve("../sistemfacturation");
const legacyEnvPath = path.join(legacyRoot, ".env");
const mode = process.argv.includes("--live") ? "live" : "dry-run";

function envValue(content, key) {
  const match = content.match(new RegExp(`^${key}\\s*=\\s*(.*)$`, "m"));
  if (!match) return null;
  return match[1].trim().replace(/^["']|["']$/g, "");
}

function field(row, ...names) {
  for (const name of names) {
    if (Object.prototype.hasOwnProperty.call(row, name)) return row[name];
  }
  return null;
}

function dateValue(value) {
  if (!value) return new Date();
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

function decimalValue(value) {
  if (value === null || value === undefined || value === "") return new Prisma.Decimal(0);
  return new Prisma.Decimal(String(value));
}

if (!fs.existsSync(legacyEnvPath)) throw new Error("Falta sistemfacturation/.env.");
const legacyEnv = fs.readFileSync(legacyEnvPath, "utf8");
const legacy = await mysql.createConnection({
  host: envValue(legacyEnv, "DB_HOST") || "127.0.0.1",
  port: Number(envValue(legacyEnv, "DB_PORT") || 3306),
  user: envValue(legacyEnv, "DB_USERNAME"),
  password: envValue(legacyEnv, "DB_PASSWORD") || "",
  database: envValue(legacyEnv, "DB_DATABASE"),
  charset: "utf8mb4",
  connectTimeout: 5_000,
});
const neon = new PrismaClient();

async function all(table) {
  const [rows] = await legacy.query(`SELECT * FROM \`${table}\``);
  return rows;
}

try {
  const report = {
    mode,
    sucursales: 0,
    roles: 0,
    usuarios: 0,
    categorias: 0,
    subcategorias: 0,
    marcas: 0,
    unidades: 0,
    clientes: 0,
    proveedores: 0,
    productos: 0,
    stock: 0,
  };

  const [branches, roles, users, categories, subcategories, brands, units, customers, suppliers, products, stock] =
    await Promise.all([
      all("sucursales"),
      all("roles"),
      all("usuarios"),
      all("categoria"),
      all("subcategoria"),
      all("marca"),
      all("unidad_medida"),
      all("clientes"),
      all("proveedores"),
      all("productos"),
      all("stock"),
    ]);

  if (mode === "dry-run") {
    Object.assign(report, {
      sucursales: branches.length,
      roles: roles.length,
      usuarios: users.length,
      categorias: categories.length,
      subcategorias: subcategories.length,
      marcas: brands.length,
      unidades: units.length,
      clientes: customers.length,
      proveedores: suppliers.length,
      productos: products.length,
      stock: stock.length,
    });
    console.log(JSON.stringify(report));
  } else {
    await neon.$transaction(async (tx) => {
      for (const row of branches) {
        await tx.sucursal.upsert({
          where: { id: Number(row.id) },
          update: {
            nombre: String(field(row, "nombre", "Nombre") || `Sucursal ${row.id}`),
            tipo: String(field(row, "tipo") || "SUCURSAL"),
            codigoSin: field(row, "codigo_sin") ? Number(field(row, "codigo_sin")) : null,
            direccion: field(row, "direccion"),
            telefono: field(row, "telefono"),
            municipio: field(row, "municipio"),
            estado: Number(field(row, "estado") ?? 1),
          },
          create: {
            id: Number(row.id),
            nombre: String(field(row, "nombre", "Nombre") || `Sucursal ${row.id}`),
            tipo: String(field(row, "tipo") || "SUCURSAL"),
            codigoSin: field(row, "codigo_sin") ? Number(field(row, "codigo_sin")) : null,
            direccion: field(row, "direccion"),
            telefono: field(row, "telefono"),
            municipio: field(row, "municipio"),
            estado: Number(field(row, "estado") ?? 1),
          },
        });
        report.sucursales++;
      }

      for (const row of roles) {
        const name = String(field(row, "nombre", "name") || `Rol ${row.id}`);
        await tx.rol.upsert({
          where: { id: Number(row.id) },
          update: { nombre: name, descripcion: field(row, "descripcion"), esAdmin: /administrador/i.test(name), estado: Number(field(row, "estado") ?? 1) },
          create: { id: Number(row.id), nombre: name, descripcion: field(row, "descripcion"), esAdmin: /administrador/i.test(name), estado: Number(field(row, "estado") ?? 1) },
        });
        report.roles++;
      }

      for (const row of categories) {
        await tx.categoria.upsert({
          where: { id: Number(row.id) },
          update: { nombre: String(row.nombre), descripcion: row.descripcion ?? null, estado: String(row.estado || "ACTIVO") },
          create: { id: Number(row.id), nombre: String(row.nombre), descripcion: row.descripcion ?? null, estado: String(row.estado || "ACTIVO") },
        });
        report.categorias++;
      }

      for (const row of subcategories) {
        await tx.subcategoria.upsert({
          where: { id: Number(row.id) },
          update: { nombre: String(row.nombre), idCategoria: Number(row.id_categoria), descripcion: row.descripcion ?? null, estado: String(row.estado || "ACTIVO") },
          create: { id: Number(row.id), nombre: String(row.nombre), idCategoria: Number(row.id_categoria), descripcion: row.descripcion ?? null, estado: String(row.estado || "ACTIVO") },
        });
        report.subcategorias++;
      }

      for (const row of brands) {
        await tx.marca.upsert({
          where: { id: Number(row.id) },
          update: { nombre: String(row.nombre), descripcion: row.descripcion ?? null, estado: String(row.estado || "ACTIVO") },
          create: { id: Number(row.id), nombre: String(row.nombre), descripcion: row.descripcion ?? null, estado: String(row.estado || "ACTIVO") },
        });
        report.marcas++;
      }

      for (const row of units) {
        await tx.unidadMedida.upsert({
          where: { id: Number(row.id) },
          update: { nombre: String(row.nombre), abreviatura: row.abreviatura ?? null, codigoSiat: row.codigo_siat ? Number(row.codigo_siat) : null, estado: String(row.estado || "ACTIVO") },
          create: { id: Number(row.id), nombre: String(row.nombre), abreviatura: row.abreviatura ?? null, codigoSiat: row.codigo_siat ? Number(row.codigo_siat) : null, estado: String(row.estado || "ACTIVO") },
        });
        report.unidades++;
      }

      for (const row of customers) {
        await tx.cliente.upsert({
          where: { id: Number(row.id) },
          update: { tipoDocumento: row.tipo_documento || "CI", nitCi: row.nit_ci ?? null, complemento: row.complemento ?? null, nombre: String(row.nombre), correo: row.correo ?? null, telefono: row.telefono ?? null, estado: String(row.estado || "ACTIVO") },
          create: { id: Number(row.id), tipoDocumento: row.tipo_documento || "CI", nitCi: row.nit_ci ?? null, complemento: row.complemento ?? null, nombre: String(row.nombre), correo: row.correo ?? null, telefono: row.telefono ?? null, estado: String(row.estado || "ACTIVO") },
        });
        report.clientes++;
      }

      for (const row of suppliers) {
        await tx.proveedor.upsert({
          where: { id: Number(row.id) },
          update: { tipoDocumento: row.tipo_documento ?? null, numeroDocumento: row.numero_documento ?? null, nombreFiscal: String(row.nombre_fiscal), telefono: row.telefono ?? null, direccion: row.direccion ?? null, email: row.email ?? null, contacto: row.contacto ?? null, estado: String(row.estado || "ACTIVO") },
          create: { id: Number(row.id), tipoDocumento: row.tipo_documento ?? null, numeroDocumento: row.numero_documento ?? null, nombreFiscal: String(row.nombre_fiscal), telefono: row.telefono ?? null, direccion: row.direccion ?? null, email: row.email ?? null, contacto: row.contacto ?? null, estado: String(row.estado || "ACTIVO") },
        });
        report.proveedores++;
      }

      for (const row of products) {
        const data = {
          codigo: row.codigo ?? null,
          nombre: String(row.Nombre_comercial || row.nombre || row.Nombre_generico || row.nombre_generico || `Producto ${row.id}`),
          nombreGenerico: row.Nombre_generico ?? row.nombre_generico ?? null,
          presentacion: row.Presentacion ?? row.presentacion ?? null,
          registroSanitario: row.registro_sanitario ?? null,
          codigoBarras: row.Cod_barrras ?? row.codigo_barras ?? null,
          precioCompra: decimalValue(row.Precio_compra),
          precioVenta: decimalValue(row.Precio_venta),
          codigoProductoSin: row.codigo_producto_sin ? Number(row.codigo_producto_sin) : null,
          cantMinInventario: row.Cant_min_inventario ?? null,
          cantMaxInventario: row.Cant_max_inventario ?? null,
          cantMinPedido: row.Cant_minima_pedido ?? null,
          alertaCaducidadDias: row.Alerta_caducidad_dias ?? null,
          controlInventario: Boolean(row.Control_inventario ?? 1),
          granel: Boolean(row.Granel ?? 0),
          favorito: Boolean(row.favorito ?? 0),
          soloCompra: Boolean(row.Solo_compra ?? 0),
          mostrarEnTienda: Boolean(row.mostrar_en_tienda ?? 1),
          estado: String(row.estado || "ACTIVO"),
          idSubcategoria: row.id_subcategoria ? Number(row.id_subcategoria) : null,
          idMarca: row.id_marca ? Number(row.id_marca) : null,
          idUnidadMedida: row.id_unidad_medida ? Number(row.id_unidad_medida) : null,
        };
        await tx.producto.upsert({
          where: { id: Number(row.id) },
          update: data,
          create: { id: Number(row.id), ...data },
        });
        report.productos++;
      }

      for (const row of stock) {
        await tx.stock.upsert({
          where: { id: Number(row.id) },
          update: {
            idProducto: Number(row.id_producto),
            sucursalId: row.sucursal_id ? Number(row.sucursal_id) : null,
            stockTotal: decimalValue(row.stock_total),
            cantidadDisponible: decimalValue(row.cantidad_disponible),
          },
          create: {
            id: Number(row.id),
            idProducto: Number(row.id_producto),
            sucursalId: row.sucursal_id ? Number(row.sucursal_id) : null,
            stockTotal: decimalValue(row.stock_total),
            cantidadDisponible: decimalValue(row.cantidad_disponible),
          },
        });
        report.stock++;
      }

      for (const row of users) {
        const roleId = Number(field(row, "id_rol") || 1);
        if (!(await tx.rol.findUnique({ where: { id: roleId } }))) continue;
        const email = String(field(row, "email") || field(row, "correo") || `legacy-${row.id}@orbix.local`);
        const username = String(field(row, "username") || field(row, "usuario") || `legacy-${row.id}`);
        await tx.usuario.upsert({
          where: { id: Number(row.id) },
          update: {
            nombre: String(field(row, "nombre") || "Usuario"),
            apellidos: field(row, "apellidos"),
            ci: field(row, "ci"),
            username,
            email,
            password: String(field(row, "password") || "$2b$12$legacy-user-placeholder"),
            telefono: field(row, "telefono"),
            idRol: roleId,
            estado: String(field(row, "estado") || "ACTIVO"),
          },
          create: {
            id: Number(row.id),
            nombre: String(field(row, "nombre") || "Usuario"),
            apellidos: field(row, "apellidos"),
            ci: field(row, "ci"),
            username,
            email,
            password: String(field(row, "password") || "$2b$12$legacy-user-placeholder"),
            telefono: field(row, "telefono"),
            idRol: roleId,
            estado: String(field(row, "estado") || "ACTIVO"),
          },
        });
        report.usuarios++;
      }
    }, { timeout: 120_000 });
    console.log(JSON.stringify(report));
  }
} finally {
  await legacy.end();
  await neon.$disconnect();
}
