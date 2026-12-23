# ORBIX

Sistema de gestión y facturación para supermercados, construido con Next.js,
Prisma y PostgreSQL en Neon. Esta aplicación se está migrando por etapas desde
el sistema anterior; la carpeta `sistemfacturation` se conserva sin cambios.

## Requisitos

- Node.js 20.9 o posterior
- Una base PostgreSQL creada en Neon

## Desarrollo local

1. Instala dependencias con `npm install`.
2. Usa el archivo `.env` del proyecto. Si no existe, copia `.env.example` a
   `.env`; no sobrescribas un `.env` ya configurado.
3. Configura `DATABASE_URL` con la URL pooled de Neon, `DIRECT_URL` con la URL
   directa y `AUTH_SECRET` con al menos 32 caracteres aleatorios. No compartas
   ni subas credenciales al repositorio. Mantén `AUTH_SECRET` estable: también
   protege con AES-256-GCM las credenciales SIAT guardadas en Neon; si lo rotas,
   tendrás que volver a ingresar esas credenciales.
4. Genera el cliente Prisma y revisa el esquema:

   ```bash
   npm run db:generate
   npm run db:validate
   ```

5. Aplica las migraciones existentes en Neon:

   ```bash
   npm run db:deploy
   ```

Migración de datos centrales desde `sistemfacturation`:

```bash
npm run db:migrate:legacy
npm run db:migrate:legacy:live
```

El primero muestra los registros disponibles y detecta IDs que ya existen en Neon.
El segundo importa el historial y los catálogos dentro de una transacción: conserva
los registros de Neon, reutiliza coincidencias verificadas y asigna nuevos IDs a
registros distintos que colisionan. Guarda el mapa de IDs para que una repetición
no duplique registros. Si encuentra códigos únicos de producto incompatibles,
datos inconsistentes o referencias obligatorias faltantes, cancela toda la
transacción. Las líneas históricas sin producto se preservan con artículos
placeholder inactivos y claramente identificados; las referencias a lotes
inexistentes se dejan sin lote y quedan registradas en el resultado.
Las cuentas heredadas que chocan con usuarios actuales se importan desactivadas,
con alias técnico y sin reutilizar su contraseña.
El catálogo de origen procede de un sistema farmacéutico; los campos especializados
de farmacia no se convierten en equivalentes de supermercado automáticamente.

Para sustituir el catálogo actual por un catálogo inicial de supermercado y
librería, ejecuta:

```bash
npm run db:replace-supermarket
```

El reemplazo desactiva los productos y catálogos anteriores, pero conserva los
registros históricos para no romper facturas, compras, movimientos o lotes.

Para asignar una existencia inicial de 100 unidades a cada producto activo en
todas las sucursales y almacenes activos:

```bash
npm run db:add-supermarket-stock
```

6. Carga el catálogo de módulos y permisos:

   ```bash
   npm run db:seed:permissions
   ```

   El catálogo define acciones distintas por módulo y desactiva las combinaciones
   obsoletas. Revisa y vuelve a guardar los permisos existentes de cada rol en
   **Usuarios y roles** para aplicar el catálogo actualizado.

7. Inicia Next.js:

   ```bash
   npm run dev
   ```

Abre <http://localhost:3000>. Sin `DATABASE_URL`, el panel muestra una guía de
configuración y no presenta datos simulados.

En una base sin usuarios, abre `/setup` para crear el primer usuario
administrador, su rol y la sucursal inicial. Este formulario se desactiva
automáticamente después del primer registro. Los usuarios y roles posteriores
se administran desde la aplicación y se guardan en PostgreSQL.
En producción, la configuración inicial está deshabilitada por defecto:
habilita temporalmente `ORBIX_ALLOW_INITIAL_SETUP=true` en `.env` solo en un
entorno controlado y desactívalo después de crear el primer usuario.

El acceso requiere un usuario activo existente en `usuarios`, con una contraseña
en formato bcrypt. La sesión usa una cookie firmada, HTTP-only, SameSite=Lax y
con vencimiento de ocho horas. Para iniciar una venta, el usuario también debe
tener una sucursal asignada y una caja abierta.

## Estado de migración

Los paneles de Compras, Ventas, Inventario, Finanzas y Administración muestran
resúmenes y accesos rápidos. Las métricas operativas se limitan a las sucursales
asignadas al usuario.

- **Disponible:** inicio de sesión, productos con búsqueda, edición,
  desactivación, nombre genérico, presentación, registro sanitario, alerta de
  caducidad y ubicación de producto; categorías, subcategorías, marcas y
  unidades de medida;
  ajustes de inventario por conteo físico con motivo e historial de movimientos;
  ingresos de compra con lotes y vencimientos obligatorios, datos de factura,
  glosa, descuento general y gift card, búsqueda por factura/proveedor/fecha
  y consulta detallada del historial, edición y anulación dentro de 24 horas
  con reversión segura del stock y lotes; alertas por stock bajo
  pedidos con proveedor libre o directorio, descuento, vencimiento de línea,
  impresión e autoguardado temporal, edición/anulación pendientes y conversión a compra;
  cotizaciones con conversión al punto de venta, WhatsApp e impresión hoja/térmica;
  informes de compras filtrables por período y sucursal con exportación CSV,
  y resumen general con comparación entre el mes actual y el anterior;
  y lotes próximos a vencer en períodos de 7, 30, 60, 90 y 150 días; consumo FEFO
  de lotes vigentes en ventas y traspasos entre sucursales;
  directorios editables y con baja lógica para clientes y proveedores; clientes
  con complemento de documento, tipos CI/CEX/NIT/PAS/OD, validación por tipo y
  búsqueda filtrable por columna; proveedores con tipos de documento validados,
  persona de contacto y búsqueda por columna;
  ventas a crédito asociadas a clientes con vencimientos opcionales y registro
  de cobros parciales; cuentas por pagar y pagos a proveedores, caja, reportes
  mensuales con desglose por forma de pago y sucursal,   cotizaciones con descuentos, condiciones de pago/entrega y vista de impresión,
  traspasos,
  plan de cuentas, mapeos configurables para futuras contabilizaciones y asientos manuales
  balanceados y asientos automáticos para ventas, compras, cobros y pagos,
  además de permisos efectivos por módulo en navegación y API. Las
  devoluciones de notas no fiscales registran aprobación, reembolso y reposición
  de stock para unidades enteras, restituyendo el lote original asociado a la
  línea de venta. Los roles se configuran desde Usuarios y
  roles; el administrador conserva acceso total. El administrador también puede personalizar el color
  principal desde Apariencia; el cambio se comparte con todos los usuarios y el
  rojo del logo es el valor predeterminado.
- **Menús contextuales:** en productos y clientes, el catálogo del POS,
  sugerencias de cotización, registros de inventario/lotes/facturas y el
  producto seleccionado en devoluciones, el clic derecho ofrece acciones
  relacionadas con el registro. Los reintentos de emisión/anulación SIAT se
  mantienen deshabilitados hasta que ORBIX tenga el flujo fiscal conectado.
- **Migración histórica:** `npm run db:migrate:legacy` consulta el conteo de
  sucursales, usuarios, catálogos, stock, lotes, compras, ventas y sus detalles,
  y revisa colisiones de IDs y claves únicas contra Neon. `npm run
  db:migrate:legacy:live` preserva los datos de Neon, concilia coincidencias,
  remapea IDs relacionados de forma transaccional y registra el mapa para
  permitir reintentos idempotentes. Se importan también las asignaciones de
  sucursal; las líneas sin producto usan placeholders inactivos y los lotes
  inexistentes quedan desvinculados.
- **Permisos heredados:** las asignaciones del sistema anterior no se copian
  porque sus módulos y acciones no corresponden de forma segura al catálogo
  ORBIX. Asigna los permisos de los roles importados desde Usuarios y roles
  antes de habilitar a esas cuentas.
- **Anulaciones de compras:** solicitan un código de 6 dígitos al correo del
  usuario, válido por 10 minutos y limitado a 5 intentos. Requiere SMTP mediante
  `MAIL_HOST`, `MAIL_PORT`, `MAIL_SECURE`, `MAIL_USER`, `MAIL_PASSWORD` y
  `MAIL_FROM`, además de aplicar la migración de códigos de confirmación.
- **Pendiente:** pruebas completas de flujos
  autenticados contra Neon, integración fiscal SIAT y
  reportes fiscales avanzados. Las devoluciones a granel admiten cantidades
  decimales por milésimo tras aplicar la migración correspondiente.
- **Lotes:** la migración asigna sucursal y proveedor a lotes históricos solo
  cuando las compras asociadas permiten identificarlos sin ambigüedad. Los
  registros históricos ambiguos quedan sin sucursal y no aparecen en alertas
  hasta que se concilien. La migración debe aplicarse antes de usar este flujo.
- **SIAT:** el POS crea notas de venta no fiscales; no se deben tratar como
  facturas fiscales. Los datos de conexión y credenciales SIAT se configuran
  desde el panel SIAT; las credenciales se guardan cifradas y no se devuelven a
  la interfaz. La emisión fiscal debe implementarse y validarse antes de operar
  con SIAT.

La integración con SIAT debe conservar las reglas de facturación de Bolivia y
adaptar el catálogo y el flujo de productos al contexto de supermercados.
