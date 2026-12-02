import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import mysql from "mysql2/promise";
import { PrismaClient, Prisma } from "@prisma/client";

const legacyRoot = path.resolve("../sistemfacturation");
const legacyEnvPath = path.join(legacyRoot, ".env");
const mode = process.argv.includes("--live") ? "live" : "dry-run";
const migrationMapKey = "legacy-migration-id-map";
const mapEntities = [
  "sucursales",
  "roles",
  "usuarios",
  "categorias",
  "subcategorias",
  "marcas",
  "unidades",
  "clientes",
  "proveedores",
  "productos",
  "stock",
  "lotes",
  "compras",
  "detalleCompras",
  "facturas",
  "detalleFacturas",
];
const modelByEntity = {
  sucursales: "sucursal",
  roles: "rol",
  usuarios: "usuario",
  categorias: "categoria",
  subcategorias: "subcategoria",
  marcas: "marca",
  unidades: "unidadMedida",
  clientes: "cliente",
  proveedores: "proveedor",
  productos: "producto",
  stock: "stock",
  lotes: "lote",
  compras: "compra",
  detalleCompras: "detalleCompra",
  facturas: "factura",
  detalleFacturas: "detalleFactura",
};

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
const collisionTargets = [
  ["sucursales", "sucursal"],
  ["roles", "rol"],
  ["usuarios", "usuario"],
  ["categoria", "categoria"],
  ["subcategoria", "subcategoria"],
  ["marca", "marca"],
  ["unidad_medida", "unidadMedida"],
  ["clientes", "cliente"],
  ["proveedores", "proveedor"],
  ["productos", "producto"],
  ["stock", "stock"],
  ["lotes_medicamentos", "lote"],
  ["compras", "compra"],
  ["detalle_compras", "detalleCompra"],
  ["facturas", "factura"],
  ["detalle_factura", "detalleFactura"],
];

async function all(table) {
  const [rows] = await legacy.query(`SELECT * FROM \`${table}\``);
  return rows;
}

async function allOptional(table) {
  try {
    return await all(table);
  } catch (error) {
    if (error?.code === "ER_NO_SUCH_TABLE") return [];
    throw error;
  }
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
    lotes: 0,
    compras: 0,
    detalleCompras: 0,
    facturas: 0,
    detalleFacturas: 0,
    asignacionesSucursal: 0,
    reconciliation: { reused: [], remapped: [], aliasedUsers: [], placeholders: [], unlinkedLots: [] },
  };

  const [branches, roles, users, categories, subcategories, brands, units, customers, suppliers, products, stock, lots, lotStocks, purchases, purchaseDetails, invoices, invoiceDetails, branchMemberships] =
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
      allOptional("lotes_medicamentos"),
      allOptional("stock_lote"),
      allOptional("compras"),
      allOptional("detalle_compras"),
      allOptional("facturas"),
      allOptional("detalle_factura"),
      allOptional("sucursal_usuario"),
    ]);
  await neon.$connect();
    const migrationMapRow = await neon.configuracion.findUnique({
      where: { clave: migrationMapKey },
      select: { valor: true },
    });
    let savedIdMaps = Object.fromEntries(mapEntities.map((entity) => [entity, {}]));
    if (migrationMapRow) {
      let parsedMap;
      try {
        parsedMap = JSON.parse(migrationMapRow.valor);
      } catch {
        throw new Error("El mapa de IDs de la migración histórica está dañado; no se realizaron cambios.");
      }
      if (!parsedMap || typeof parsedMap !== "object" || Array.isArray(parsedMap)) {
        throw new Error("El mapa de IDs de la migración histórica no es válido; no se realizaron cambios.");
      }
      for (const entity of mapEntities) {
        const entries = parsedMap[entity] ?? {};
        if (!entries || typeof entries !== "object" || Array.isArray(entries) ||
          Object.entries(entries).some(([sourceId, targetId]) =>
            !/^\d+$/.test(sourceId) || !Number.isSafeInteger(targetId) || targetId <= 0)) {
          throw new Error(`El mapa guardado para ${entity} no es válido; no se realizaron cambios.`);
        }
        savedIdMaps[entity] = entries;
      }
    }
  const sourceRows = new Map([
    ["sucursales", branches],
    ["roles", roles],
    ["usuarios", users],
    ["categoria", categories],
    ["subcategoria", subcategories],
    ["marca", brands],
    ["unidad_medida", units],
    ["clientes", customers],
    ["proveedores", suppliers],
    ["productos", products],
    ["stock", stock],
    ["lotes_medicamentos", lots],
    ["compras", purchases],
    ["detalle_compras", purchaseDetails],
    ["facturas", invoices],
    ["detalle_factura", invoiceDetails],
  ]);
  const idCollisions = {};
  const collisionIds = {};
  for (const [table, model] of collisionTargets) {
    const ids = sourceRows.get(table).map((row) => Number(row.id)).filter(Number.isSafeInteger);
    const existing = ids.length
      ? await neon[model].findMany({ where: { id: { in: ids } }, select: { id: true } })
      : [];
    idCollisions[table] = existing.length;
    collisionIds[table] = existing.slice(0, 20).map(({ id }) => id);
  }
  const sourceLotIds = lotStocks.map((row) => Number(row.id_lote)).filter(Number.isSafeInteger);
  const existingLotStocks = sourceLotIds.length
    ? await neon.stockLote.findMany({
        where: { idLote: { in: sourceLotIds } },
        select: { id: true },
      })
    : [];
  idCollisions.stock_lote = existingLotStocks.length;
  collisionIds.stock_lote = existingLotStocks.map(({ id }) => id);
  const productCodes = [...new Set(products
    .map((row) => String(row.codigo ?? "").trim())
    .filter(Boolean))];
  const existingProductsByCode = productCodes.length
    ? await neon.producto.findMany({
        where: { codigo: { in: productCodes } },
        select: { id: true, codigo: true },
      })
    : [];
  const productCodeConflicts = products.flatMap((row) => {
    const code = String(row.codigo ?? "").trim();
    return code
      ? existingProductsByCode
        .filter((existing) =>
          existing.codigo === code &&
          existing.id !== Number(row.id) &&
          existing.id !== savedIdMaps.productos[String(row.id)],
        )
        .map((existing) => ({ sourceId: Number(row.id), targetId: existing.id }))
      : [];
  });
  const sourceCodeCounts = new Map();
  for (const row of products) {
    const code = String(row.codigo ?? "").trim();
    if (code) sourceCodeCounts.set(code, (sourceCodeCounts.get(code) ?? 0) + 1);
  }
  const duplicateSourceProductCodes = [...sourceCodeCounts]
    .filter(([, count]) => count > 1)
    .map(([code]) => products
      .filter((row) => String(row.codigo ?? "").trim() === code)
      .map((row) => Number(row.id)));
  const sourceUsers = users.map((row) => ({
    id: Number(row.id),
    username: String(field(row, "username") || field(row, "usuario") || `legacy-${row.id}`).trim(),
    email: String(field(row, "email") || field(row, "correo") || `legacy-${row.id}@orbix.local`).trim().toLowerCase(),
  }));
  const [existingUsersByUsername, existingUsersByEmail] = await Promise.all([
    sourceUsers.length
      ? neon.usuario.findMany({
          where: { username: { in: sourceUsers.map(({ username }) => username) } },
          select: { id: true, username: true },
        })
      : [],
    sourceUsers.length
      ? neon.usuario.findMany({
          where: { email: { in: sourceUsers.map(({ email }) => email) } },
          select: { id: true, email: true },
        })
      : [],
  ]);
  const userUniqueConflicts = sourceUsers.flatMap((sourceUser) => {
    if (savedIdMaps.usuarios[String(sourceUser.id)] !== undefined) return [];
    const usernameMatch = existingUsersByUsername.find((target) => target.username === sourceUser.username);
    const emailMatch = existingUsersByEmail.find((target) => target.email === sourceUser.email);
    const targets = new Set([usernameMatch?.id, emailMatch?.id].filter(Number.isSafeInteger));
    return [...targets]
      .filter((targetId) => targetId !== sourceUser.id)
      .map((targetId) => ({ sourceId: sourceUser.id, targetId }));
  });
  const sourceProductIds = new Set(products.map((row) => Number(row.id)));
  const sourceLotIdSet = new Set(lots.map((row) => Number(row.id)));
  const referencedProductIds = [
    ...stock.map((row) => field(row, "id_producto")),
    ...lots.map((row) => field(row, "id_producto")),
    ...purchaseDetails.map((row) => field(row, "id_producto")),
    ...invoiceDetails.map((row) => field(row, "id_producto")),
  ].map(Number).filter((id) => Number.isSafeInteger(id) && id > 0);
  const missingProductIds = [...new Set(referencedProductIds.filter((id) => !sourceProductIds.has(id)))];
  const orphanPurchaseLots = purchaseDetails.flatMap((row) => {
    const lotId = Number(field(row, "id_lote"));
    return lotId && !sourceLotIdSet.has(lotId)
      ? [{ detailId: Number(row.id), lotId }]
      : [];
  });
  const orphanStockLots = lotStocks.flatMap((row) => {
    const lotId = Number(field(row, "id_lote"));
    return lotId && !sourceLotIdSet.has(lotId)
      ? [{ detailId: Number(row.id), lotId }]
      : [];
  });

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
      lotes: lots.length,
      compras: purchases.length,
      detalleCompras: purchaseDetails.length,
      facturas: invoices.length,
      detalleFacturas: invoiceDetails.length,
      asignacionesSucursal: branchMemberships.length,
      idCollisions,
      collisionIds,
      alreadyMigrated: Object.fromEntries(mapEntities.map((entity) => [
        entity,
        Object.keys(savedIdMaps[entity]).length,
      ])),
      uniqueKeyConflicts: {
        productCodes: productCodeConflicts,
        duplicateSourceProductCodes,
        userAccounts: userUniqueConflicts,
      },
      orphanReferences: {
        missingProductIds,
        purchaseDetailsWithMissingLots: orphanPurchaseLots,
        stockLotsWithMissingLots: orphanStockLots,
      },
    });
    console.log(JSON.stringify(report));
  } else {
    if (productCodeConflicts.length || duplicateSourceProductCodes.length) {
      throw new Error(
        "Migración cancelada sin cambios: hay códigos de producto en conflicto. " +
        JSON.stringify({
          existingNeonConflicts: productCodeConflicts,
          duplicateSourceCodes: duplicateSourceProductCodes,
        }),
      );
    }
    await neon.$transaction(async (tx) => {
      const idMaps = {
        sucursales: new Map(),
        roles: new Map(),
        usuarios: new Map(),
        categorias: new Map(),
        subcategorias: new Map(),
        marcas: new Map(),
        unidades: new Map(),
        clientes: new Map(),
        proveedores: new Map(),
        productos: new Map(),
        stock: new Map(),
        lotes: new Map(),
        compras: new Map(),
        detalleCompras: new Map(),
        facturas: new Map(),
        detalleFacturas: new Map(),
      };
      for (const entity of mapEntities) {
        idMaps[entity] = new Map(
          Object.entries(savedIdMaps[entity]).map(([sourceId, targetId]) => [Number(sourceId), targetId]),
        );
        const targetIds = [...new Set(idMaps[entity].values())];
        if (targetIds.length) {
          const existingIds = await tx[modelByEntity[entity]].findMany({
            where: { id: { in: targetIds } },
            select: { id: true },
          });
          if (existingIds.length !== targetIds.length) {
            throw new Error(`El mapa guardado para ${entity} apunta a registros faltantes en Neon.`);
          }
        }
      }
      const normalize = (value) => String(value ?? "").trim().toLocaleLowerCase("es");
      const unlinkedLotKeys = new Set();
      for (const orphan of orphanStockLots) {
        recordUnlinkedLot("stock_lote", orphan.detailId, orphan.lotId);
      }
      function recordUnlinkedLot(entity, sourceRecordId, sourceLotId) {
        const key = `${entity}:${sourceRecordId}:${sourceLotId}`;
        if (unlinkedLotKeys.has(key)) return;
        unlinkedLotKeys.add(key);
        report.reconciliation.unlinkedLots.push({ entity, sourceRecordId, sourceLotId });
      }
      const mapOptionalLot = (sourceRecordId, value) => {
        if (value === null || value === undefined || value === "" || Number(value) === 0) return null;
        const sourceLotId = Number(value);
        if (!Number.isSafeInteger(sourceLotId)) throw new Error(`ID de lote inválido en detalle #${sourceRecordId}.`);
        if (idMaps.lotes.has(sourceLotId)) return idMaps.lotes.get(sourceLotId);
        if (sourceLotIdSet.has(sourceLotId)) {
          throw new Error(`No se encontró el mapeo requerido para lote #${sourceLotId}.`);
        }
        recordUnlinkedLot("detalle", sourceRecordId, sourceLotId);
        return null;
      };
      const mapReference = (entity, value) => {
        if (value === null || value === undefined || value === "" || Number(value) === 0) return null;
        const sourceId = Number(value);
        if (!Number.isSafeInteger(sourceId)) throw new Error(`ID de referencia inválido en ${entity}.`);
        if (!idMaps[entity].has(sourceId)) {
          throw new Error(`No se encontró el mapeo requerido para ${entity} #${sourceId}.`);
        }
        return idMaps[entity].get(sourceId);
      };
      function recordMapping(entity, sourceId, targetId, reused = false) {
        idMaps[entity].set(Number(sourceId), targetId);
        if (reused && Number(sourceId) !== targetId) {
          report.reconciliation.reused.push({ entity, sourceId: Number(sourceId), targetId });
        }
        else if (Number(sourceId) !== targetId) report.reconciliation.remapped.push({ entity, sourceId: Number(sourceId), targetId });
      }
      async function createMapped(entity, model, rawId, data, isSameIdentity = () => false) {
        const sourceId = Number(rawId);
        if (!Number.isSafeInteger(sourceId) || sourceId <= 0) {
          throw new Error(`ID de origen inválido en ${entity}.`);
        }
        if (idMaps[entity].has(sourceId)) {
          const mappedId = idMaps[entity].get(sourceId);
          recordMapping(entity, sourceId, mappedId, true);
          return { id: mappedId };
        }
        const existing = await tx[model].findUnique({ where: { id: sourceId } });
        if (existing && isSameIdentity(existing)) {
          recordMapping(entity, sourceId, existing.id, true);
          return existing;
        }
        const created = await tx[model].create({
          data: { ...(existing ? {} : { id: sourceId }), ...data },
          select: { id: true },
        });
        recordMapping(entity, sourceId, created.id);
        return created;
      }

      for (const row of branches) {
        const data = {
          nombre: String(field(row, "nombre", "Nombre") || `Sucursal ${row.id}`),
          tipo: String(field(row, "tipo") || "SUCURSAL"),
          codigoSin: field(row, "codigo_sin") ? Number(field(row, "codigo_sin")) : null,
          direccion: field(row, "direccion"),
          telefono: field(row, "telefono"),
          municipio: field(row, "municipio"),
          estado: Number(field(row, "estado") ?? 1),
        };
        const name = normalize(data.nombre);
        await createMapped("sucursales", "sucursal", row.id, data, (existing) =>
          normalize(existing.nombre) === name &&
          normalize(existing.tipo) === normalize(data.tipo) &&
          normalize(existing.municipio) === normalize(data.municipio) &&
          normalize(existing.direccion) === normalize(data.direccion),
        );
        report.sucursales++;
      }

      for (const row of roles) {
        const name = String(field(row, "nombre", "name") || `Rol ${row.id}`);
        const data = { nombre: name, descripcion: field(row, "descripcion"), esAdmin: /administrador/i.test(name), estado: Number(field(row, "estado") ?? 1) };
        await createMapped("roles", "rol", row.id, data, (existing) =>
          normalize(existing.nombre) === normalize(data.nombre) &&
          existing.esAdmin === data.esAdmin &&
          existing.estado === data.estado,
        );
        report.roles++;
      }

      for (const row of categories) {
        const data = { nombre: String(row.nombre), descripcion: row.descripcion ?? null, estado: String(row.estado || "ACTIVO") };
        await createMapped("categorias", "categoria", row.id, data, (existing) =>
          normalize(existing.nombre) === normalize(data.nombre),
        );
        report.categorias++;
      }

      for (const row of subcategories) {
        const data = {
          nombre: String(row.nombre),
          idCategoria: mapReference("categorias", row.id_categoria),
          descripcion: row.descripcion ?? null,
          estado: String(row.estado || "ACTIVO"),
        };
        await createMapped("subcategorias", "subcategoria", row.id, data, (existing) =>
          normalize(existing.nombre) === normalize(data.nombre) &&
          existing.idCategoria === data.idCategoria,
        );
        report.subcategorias++;
      }

      for (const row of brands) {
        const data = { nombre: String(row.nombre), descripcion: row.descripcion ?? null, estado: String(row.estado || "ACTIVO") };
        await createMapped("marcas", "marca", row.id, data, (existing) =>
          normalize(existing.nombre) === normalize(data.nombre),
        );
        report.marcas++;
      }

      for (const row of units) {
        const data = { nombre: String(row.nombre), abreviatura: row.abreviatura ?? null, codigoSiat: row.codigo_siat ? Number(row.codigo_siat) : null, estado: String(row.estado || "ACTIVO") };
        await createMapped("unidades", "unidadMedida", row.id, data, (existing) =>
          normalize(existing.nombre) === normalize(data.nombre) &&
          normalize(existing.abreviatura) === normalize(data.abreviatura),
        );
        report.unidades++;
      }

      for (const row of customers) {
        const data = { tipoDocumento: row.tipo_documento || "CI", nitCi: row.nit_ci ?? null, complemento: row.complemento ?? null, nombre: String(row.nombre), correo: row.correo ?? null, telefono: row.telefono ?? null, estado: String(row.estado || "ACTIVO") };
        await createMapped("clientes", "cliente", row.id, data, (existing) =>
          normalize(existing.tipoDocumento) === normalize(data.tipoDocumento) &&
          normalize(existing.nitCi) === normalize(data.nitCi) &&
          normalize(existing.complemento) === normalize(data.complemento) &&
          normalize(existing.nombre) === normalize(data.nombre),
        );
        report.clientes++;
      }

      for (const row of suppliers) {
        const data = { tipoDocumento: row.tipo_documento ?? null, numeroDocumento: row.numero_documento ?? null, nombreFiscal: String(row.nombre_fiscal), telefono: row.telefono ?? null, direccion: row.direccion ?? null, email: row.email ?? null, contacto: row.contacto ?? null, estado: String(row.estado || "ACTIVO") };
        await createMapped("proveedores", "proveedor", row.id, data, (existing) =>
          normalize(existing.tipoDocumento) === normalize(data.tipoDocumento) &&
          normalize(existing.numeroDocumento) === normalize(data.numeroDocumento) &&
          normalize(existing.nombreFiscal) === normalize(data.nombreFiscal),
        );
        report.proveedores++;
      }

      for (const row of products) {
        const data = {
          codigo: typeof row.codigo === "string" && row.codigo.trim() ? row.codigo.trim() : null,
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
          idSubcategoria: mapReference("subcategorias", row.id_subcategoria),
          idMarca: mapReference("marcas", row.id_marca),
          idUnidadMedida: mapReference("unidades", row.id_unidad_medida),
        };
        const barcode = normalize(data.codigoBarras);
        const code = normalize(data.codigo);
        await createMapped("productos", "producto", row.id, data, (existing) =>
          normalize(existing.nombre) === normalize(data.nombre) &&
          ((barcode && normalize(existing.codigoBarras) === barcode) ||
            (code && normalize(existing.codigo) === code)),
        );
        report.productos++;
      }

      for (const sourceId of missingProductIds) {
        const data = {
          codigo: null,
          nombre: `Producto histórico sin conciliar #${sourceId}`,
          estado: "INACTIVO",
          controlInventario: false,
          soloCompra: true,
          mostrarEnTienda: false,
        };
        await createMapped("productos", "producto", sourceId, data);
        report.productos++;
        report.reconciliation.placeholders.push({ sourceId, estado: "INACTIVO" });
      }

      for (const row of users) {
        const sourceId = Number(row.id);
        if (idMaps.usuarios.has(sourceId)) {
          recordMapping("usuarios", sourceId, idMaps.usuarios.get(sourceId), true);
          report.usuarios++;
          continue;
        }
        const roleId = mapReference("roles", field(row, "id_rol") || 1);
        if (!roleId || !(await tx.rol.findUnique({ where: { id: roleId }, select: { id: true } }))) {
          throw new Error(`No se puede migrar el usuario de origen #${sourceId}: su rol no está disponible.`);
        }
        const sourceEmail = String(field(row, "email") || field(row, "correo") || `legacy-${sourceId}@orbix.local`).trim().toLowerCase();
        const sourceUsername = String(field(row, "username") || field(row, "usuario") || `legacy-${sourceId}`).trim();
        const baseData = {
          nombre: String(field(row, "nombre") || "Usuario"),
          apellidos: field(row, "apellidos"),
          ci: field(row, "ci"),
          username: sourceUsername,
          email: sourceEmail,
          telefono: field(row, "telefono"),
          idRol: roleId,
          estado: String(field(row, "estado") || "ACTIVO"),
        };
        const isSameUser = (existing) =>
          normalize(existing.username) === normalize(sourceUsername) &&
          ((baseData.ci && normalize(existing.ci) === normalize(baseData.ci)) ||
            normalize(existing.email) === normalize(sourceEmail) ||
            (normalize(existing.nombre) === normalize(baseData.nombre) &&
              normalize(existing.apellidos) === normalize(baseData.apellidos)));
        const identityMatches = await tx.usuario.findMany({
          where: { OR: [{ username: sourceUsername }, { email: sourceEmail }] },
        });
        const sameUser = identityMatches.find(isSameUser);
        if (sameUser && identityMatches.every((match) => isSameUser(match) || match.id === sameUser.id)) {
          recordMapping("usuarios", sourceId, sameUser.id, true);
          report.usuarios++;
          continue;
        }

        const hasIdentityConflict = identityMatches.some((match) => !isSameUser(match));
        let username = sourceUsername;
        let email = sourceEmail;
        let password = String(field(row, "password") || "$2b$12$legacy-user-placeholder");
        let estado = baseData.estado;
        if (hasIdentityConflict) {
          const suffix = `${sourceId}-${randomBytes(3).toString("hex")}`;
          username = `legacy-${suffix}`;
          email = `legacy-${suffix}@orbix.invalid`;
          password = await bcrypt.hash(randomBytes(32).toString("hex"), 12);
          estado = "INACTIVO";
          report.reconciliation.aliasedUsers.push({ sourceId, usernameReplaced: true, emailReplaced: true, disabled: true });
        }
        await createMapped(
          "usuarios",
          "usuario",
          sourceId,
          { ...baseData, username, email, password, estado },
          isSameUser,
        );
        report.usuarios++;
      }

      for (const row of branchMemberships) {
        const sucursalId = mapReference("sucursales", field(row, "sucursal_id"));
        const usuarioId = mapReference("usuarios", field(row, "usuario_id"));
        const existing = await tx.sucursalUsuario.findUnique({
          where: { sucursalId_usuarioId: { sucursalId, usuarioId } },
          select: { sucursalId: true },
        });
        if (!existing) await tx.sucursalUsuario.create({ data: { sucursalId, usuarioId } });
        report.asignacionesSucursal++;
      }

      for (const row of stock) {
        const data = {
          idProducto: mapReference("productos", row.id_producto),
          sucursalId: mapReference("sucursales", row.sucursal_id),
          stockTotal: decimalValue(row.stock_total),
          cantidadDisponible: decimalValue(row.cantidad_disponible),
        };
        await createMapped("stock", "stock", row.id, data, (existing) =>
          existing.idProducto === data.idProducto &&
          existing.sucursalId === data.sucursalId &&
          new Prisma.Decimal(existing.stockTotal).equals(data.stockTotal) &&
          new Prisma.Decimal(existing.cantidadDisponible).equals(data.cantidadDisponible),
        );
        report.stock++;
      }

      for (const row of lots) {
        const id = Number(row.id);
        if (!id) continue;
        const data = {
          idProducto: mapReference("productos", field(row, "id_producto")),
          sucursalId: mapReference("sucursales", field(row, "sucursal_id")),
          idProveedor: mapReference("proveedores", field(row, "id_proveedor")),
          numeroLote: String(field(row, "numero_lote") || `LOTE-${id}`),
          fechaVencimiento: field(row, "fecha_vencimiento") ? dateValue(field(row, "fecha_vencimiento")) : null,
          fechaIngreso: dateValue(field(row, "fecha_ingreso")),
          cantidadInicial: decimalValue(field(row, "cantidad_recibida")),
          estado: String(field(row, "estado") || "ACTIVO"),
        };
        await createMapped("lotes", "lote", id, data, (existing) =>
          existing.idProducto === data.idProducto &&
          existing.sucursalId === data.sucursalId &&
          existing.idProveedor === data.idProveedor &&
          normalize(existing.numeroLote) === normalize(data.numeroLote) &&
          new Prisma.Decimal(existing.cantidadInicial).equals(data.cantidadInicial),
        );
        const lotStock = lotStocks.find((item) => Number(item.id_lote) === id);
        if (lotStock) {
          const quantity = decimalValue(field(lotStock, "cantidad_disponible"));
          const targetLotId = mapReference("lotes", id);
          const existing = await tx.stockLote.findFirst({ where: { idLote: targetLotId } });
          if (existing) {
            if (!new Prisma.Decimal(existing.cantidad).equals(quantity)) {
              throw new Error(`El stock del lote de origen #${id} difiere del stock ya existente en Neon.`);
            }
          } else {
            await tx.stockLote.create({ data: { idLote: targetLotId, cantidad: quantity } });
          }
        }
        report.lotes++;
      }

      for (const row of purchases) {
        const id = Number(row.id);
        if (!id) continue;
        const data = {
          idProveedor: mapReference("proveedores", field(row, "id_proveedor")),
          nitProveedor: field(row, "nit_proveedor") ?? null,
          razonSocial: field(row, "razon_social") ?? null,
          nroFactura: field(row, "nro_factura") ?? null,
          fechaFactura: field(row, "fecha_factura") ? dateValue(field(row, "fecha_factura")) : null,
          codigoAutorizacion: field(row, "codigo_autorizacion") ?? null,
          nroDuiDim: field(row, "nro_dui_dim") ?? "0",
          glosa: field(row, "glosa") ?? null,
          codigoControl: field(row, "codigo_control") ?? "0",
          importeTotal: decimalValue(field(row, "importe_total")),
          descuento: decimalValue(field(row, "descuento")),
          giftCard: decimalValue(field(row, "gift_card")),
          totalPagar: decimalValue(field(row, "total_pagar")),
          totalPagado: decimalValue(field(row, "total_pagado")),
          totalSaldo: decimalValue(field(row, "total_saldo")),
          subTotal: decimalValue(field(row, "sub_total")),
          estado: String(field(row, "estado") || "ACTIVA").toUpperCase() === "ACTIVO" ? "ACTIVA" : String(field(row, "estado") || "ACTIVA"),
          formaPago: field(row, "forma_pago") ?? null,
          fechaVencimiento: field(row, "fecha_vencimiento") ? dateValue(field(row, "fecha_vencimiento")) : null,
          observacionMora: field(row, "observacion_mora") ?? null,
          estadoEnvio: field(row, "estado_envio") ?? null,
          sucursalId: mapReference("sucursales", field(row, "sucursal_id")),
          idUsuario: mapReference("usuarios", field(row, "id_usuario")),
          createdAt: dateValue(field(row, "created_at")),
          updatedAt: dateValue(field(row, "updated_at")),
        };
        await createMapped("compras", "compra", id, data, (existing) =>
          normalize(existing.nroFactura) === normalize(data.nroFactura) &&
          existing.idProveedor === data.idProveedor &&
          new Prisma.Decimal(existing.totalPagar).equals(data.totalPagar) &&
          (existing.fechaFactura?.getTime() ?? null) === (data.fechaFactura?.getTime() ?? null),
        );
        report.compras++;
      }

      for (const row of purchaseDetails) {
        const id = Number(row.id);
        if (!id) continue;
        const quantity = Number(field(row, "cantidad") ?? 1);
        const data = {
          idCompra: mapReference("compras", field(row, "id_compra")),
          idProducto: mapReference("productos", field(row, "id_producto")),
          idLote: mapOptionalLot(id, field(row, "id_lote")),
          cantidad: Number.isSafeInteger(quantity) ? quantity : 1,
          precioUnitario: decimalValue(field(row, "precio_unitario")),
          precioTotal: decimalValue(field(row, "precio_total")),
          precioVenta: decimalValue(field(row, "precio_venta")),
        };
        await createMapped("detalleCompras", "detalleCompra", id, data, (existing) =>
          existing.idCompra === data.idCompra &&
          existing.idProducto === data.idProducto &&
          existing.idLote === data.idLote &&
          existing.cantidad === data.cantidad &&
          new Prisma.Decimal(existing.precioTotal).equals(data.precioTotal),
        );
        report.detalleCompras++;
      }

      for (const row of invoices) {
        const id = Number(row.id);
        if (!id) continue;
        const legacyUserId = mapReference("usuarios", field(row, "id_usuario"));
        const userId = legacyUserId && await tx.usuario.findUnique({ where: { id: legacyUserId }, select: { id: true } })
          ? legacyUserId
          : (await tx.usuario.findFirst({ where: { estado: "ACTIVO" }, select: { id: true } }))?.id;
        if (!userId) throw new Error(`No se puede migrar factura #${id}: no existe un usuario activo.`);
        const data = {
          idCliente: mapReference("clientes", field(row, "id_cliente")),
          numeroFactura: field(row, "numero_factura") ?? null,
          fecha: dateValue(field(row, "fecha")),
          nitCi: field(row, "nit_ci") ?? null,
          nombreCliente: field(row, "nombre_cliente") ?? field(row, "razon_social") ?? "Consumidor final",
          tipoDocumento: field(row, "tipo_documento") ?? "CI",
          total: decimalValue(field(row, "total")),
          montoTotal: decimalValue(field(row, "monto_total") ?? field(row, "total")),
          montoPago: decimalValue(field(row, "total_pagado")),
          cambio: decimalValue(field(row, "cambio")),
          metodoPago: String(field(row, "forma_pago") || "EFECTIVO").toUpperCase(),
          montoEfectivo: field(row, "monto_efectivo") ? decimalValue(field(row, "monto_efectivo")) : null,
          estado: String(field(row, "estado") || "EMITIDA").toUpperCase(),
          tipoVenta: String(field(row, "tipo_factura") || (field(row, "estado_siat") ? "FACTURA" : "NOTA_VENTA")).toUpperCase(),
          idUsuario: userId,
          sucursalId: mapReference("sucursales", field(row, "sucursal_id")),
        };
        await createMapped("facturas", "factura", id, data, (existing) =>
          normalize(existing.numeroFactura) === normalize(data.numeroFactura) &&
          existing.idCliente === data.idCliente &&
          new Prisma.Decimal(existing.montoTotal).equals(data.montoTotal) &&
          existing.fecha.getTime() === data.fecha.getTime(),
        );
        report.facturas++;
      }

      for (const row of invoiceDetails) {
        const id = Number(row.id);
        if (!id) continue;
        const data = {
          idFactura: mapReference("facturas", field(row, "id_factura")),
          idProducto: mapReference("productos", field(row, "id_producto")),
          idLote: mapOptionalLot(id, field(row, "id_lote")),
          cantidad: decimalValue(field(row, "cantidad")),
          precioUnitario: decimalValue(field(row, "precio_unitario")),
          descuentoTipo: field(row, "descuento_tipo") ?? null,
          descuentoValor: field(row, "descuento_valor") ? decimalValue(field(row, "descuento_valor")) : null,
          esBonificacion: Boolean(field(row, "es_bonificacion") ?? 0),
          subtotal: decimalValue(field(row, "subtotal")),
        };
        await createMapped("detalleFacturas", "detalleFactura", id, data, (existing) =>
          existing.idFactura === data.idFactura &&
          existing.idProducto === data.idProducto &&
          existing.idLote === data.idLote &&
          new Prisma.Decimal(existing.cantidad).equals(data.cantidad) &&
          new Prisma.Decimal(existing.subtotal).equals(data.subtotal),
        );
        report.detalleFacturas++;
      }
      const sequencedTables = [
        "sucursales",
        "roles",
        "categorias",
        "subcategorias",
        "marcas",
        "unidades_medida",
        "clientes",
        "proveedores",
        "productos",
        "stock",
        "lotes",
        "compras",
        "detalle_compras",
        "facturas",
        "detalle_factura",
        "usuarios",
      ];
      for (const table of sequencedTables) {
        await tx.$queryRawUnsafe(
          `SELECT setval(pg_get_serial_sequence('"public"."${table}"', 'id'), COALESCE(MAX(id), 1), MAX(id) IS NOT NULL) FROM "public"."${table}"`,
        );
      }
      const serializedIdMaps = Object.fromEntries(mapEntities.map((entity) => [
        entity,
        Object.fromEntries(idMaps[entity]),
      ]));
      await tx.configuracion.upsert({
        where: { clave: migrationMapKey },
        update: { valor: JSON.stringify(serializedIdMaps), grupo: "migracion", tipo: "json" },
        create: { clave: migrationMapKey, valor: JSON.stringify(serializedIdMaps), grupo: "migracion", tipo: "json" },
      });
    }, { timeout: 300_000, maxWait: 30_000 });
    console.log(JSON.stringify(report));
  }
} finally {
  await legacy.end();
  await neon.$disconnect();
}
