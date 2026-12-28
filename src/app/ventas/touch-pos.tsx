"use client";

import { useState, type FormEvent, type MouseEvent, type ReactNode, type RefObject } from "react";
import { Banknote, Barcode, Minus, MoreVertical, Plus, Search, ShoppingCart, Trash2, X } from "lucide-react";
import { QuantityInput } from "@/components/quantity-input";

// Presentación táctil del POS (celular y tablet). No tiene lógica de venta propia:
// todo el estado y las validaciones siguen en page.tsx, igual que en la computadora.

type DiscountMode = "PORCENTAJE" | "MONTO";
type TouchProduct = {
  id: number;
  codigo: string | null;
  nombre: string;
  marca: string | null;
  presentacion: string | null;
  precioVenta: number;
  precioCompra: number;
  granel: boolean;
  controlInventario: boolean;
  disponible: number;
};
type TouchLine<P> = { product: P; quantity: number; discountMode: DiscountMode; discountValue: number };

const money = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });

function DiscountToggle({ mode, onChange }: { mode: DiscountMode; onChange: (mode: DiscountMode) => void }) {
  return (
    <span className="touch-pos-toggle">
      <button type="button" aria-label="Descuento en porcentaje" aria-pressed={mode === "PORCENTAJE"} onClick={() => onChange("PORCENTAJE")}>%</button>
      <button type="button" aria-label="Descuento en bolivianos" aria-pressed={mode === "MONTO"} onClick={() => onChange("MONTO")}>Bs</button>
    </span>
  );
}

/** Se confirma al salir del campo: borrarlo para escribir otra cifra no quita el producto. */
function QuantityControl({ name, quantity, granel, onChange }: {
  name: string;
  quantity: number;
  granel: boolean;
  onChange: (quantity: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  function commit() {
    const value = Number((draft ?? "").replace(",", "."));
    setDraft(null);
    if (draft !== null && value > 0 && value !== quantity) onChange(value);
  }

  return (
    <span className="touch-pos-quantity">
      <button type="button" aria-label={`Quitar una unidad de ${name}`} disabled={quantity <= 1} onClick={() => onChange(quantity - 1)}><Minus size={18} /></button>
      <input
        type="text"
        inputMode={granel ? "decimal" : "numeric"}
        aria-label={`Cantidad de ${name}`}
        value={draft ?? String(quantity)}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
      />
      <button type="button" aria-label={`Agregar una unidad de ${name}`} onClick={() => onChange(quantity + 1)}><Plus size={18} /></button>
    </span>
  );
}

export function TouchPos<P extends TouchProduct, L extends TouchLine<P>>({
  products, cart, loading, error, cashClosed,
  searchColumn, onSearchColumnChange, query, onQueryChange, onSearch,
  barcode, barcodeRef, onBarcodeChange, onBarcodeSubmit,
  defaultQuantity, onDefaultQuantityChange,
  onAdd, onProductActions, onQuantityChange, onLineDiscountChange, lineTotal, lineWarning,
  productDiscountEnabled, purchasePriceEnabled,
  discountMode, onDiscountModeChange, discountValue, onDiscountValueChange,
  quantityTotal, subtotal, total, onNewSale, onCheckout,
}: {
  products: P[];
  cart: L[];
  loading: boolean;
  error: string;
  cashClosed: boolean;
  searchColumn: string;
  onSearchColumnChange: (column: string) => void;
  query: string;
  onQueryChange: (query: string) => void;
  onSearch: (event: FormEvent<HTMLFormElement>) => void;
  barcode: string;
  barcodeRef: RefObject<HTMLInputElement | null>;
  onBarcodeChange: (barcode: string) => void;
  onBarcodeSubmit: () => void;
  defaultQuantity: number;
  onDefaultQuantityChange: (quantity: number) => void;
  onAdd: (product: P) => void;
  onProductActions: (event: MouseEvent<HTMLElement>, product: P) => void;
  onQuantityChange: (productId: number, quantity: number) => void;
  onLineDiscountChange: (productId: number, patch: { discountMode?: DiscountMode; discountValue?: number }) => void;
  lineTotal: (line: L) => ReactNode;
  lineWarning: (line: L) => string;
  productDiscountEnabled: boolean;
  purchasePriceEnabled: boolean;
  discountMode: DiscountMode;
  onDiscountModeChange: (mode: DiscountMode) => void;
  discountValue: string;
  onDiscountValueChange: (value: string) => void;
  quantityTotal: number;
  subtotal: number;
  total: number;
  onNewSale: () => void;
  onCheckout: () => void;
}) {
  const [cartOpen, setCartOpen] = useState(false);
  // Al vaciarse el carrito (venta cobrada o "Nuevo") se vuelve al catálogo.
  if (cartOpen && cart.length === 0) setCartOpen(false);

  return (
    <div className="touch-pos">
      <section className="touch-pos-catalog" aria-label="Catálogo de productos">
        <div className="touch-pos-search">
          <form onSubmit={onSearch} role="search">
            <input type="search" enterKeyHint="search" value={query} onChange={(event) => onQueryChange(event.target.value)} placeholder="Buscar producto..." aria-label="Buscar producto" />
            <button type="submit" aria-label="Buscar en el servidor"><Search size={20} /></button>
          </form>
          <select value={searchColumn} onChange={(event) => onSearchColumnChange(event.target.value)} aria-label="Buscar en">
            <option value="">Todos</option>
            <option value="codigo">Código</option>
            <option value="nombre_comercial">Nombre Comercial</option>
            <option value="nombre_generico">Nombre Genérico</option>
            <option value="presentacion">Presentación</option>
            <option value="marca">Marca</option>
          </select>
          <label className="touch-pos-barcode">
            <Barcode size={18} aria-hidden="true" />
            <input
              ref={barcodeRef}
              value={barcode}
              onChange={(event) => onBarcodeChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  onBarcodeSubmit();
                }
              }}
              placeholder="Código de barras"
              aria-label="Código de barras"
            />
          </label>
          <label className="touch-pos-default-quantity">
            Cant.
            <input type="number" inputMode="decimal" min="0.001" step="0.001" value={defaultQuantity} onFocus={(event) => event.currentTarget.select()} onChange={(event) => onDefaultQuantityChange(Math.max(0.001, Number(event.target.value) || 1))} />
          </label>
        </div>

        {error && <p role="alert" className="touch-pos-alert" data-tone="error">{error}</p>}
        {cashClosed && <p className="touch-pos-alert">No hay caja abierta. Abra una sesión en Caja y Arqueo antes de realizar ventas.</p>}

        <ul className="touch-pos-products">
          {products.map((product) => {
            const inCart = cart.find((line) => line.product.id === product.id)?.quantity;
            return (
              <li key={product.id} data-in-cart={inCart ? "true" : undefined}>
                <button type="button" className="touch-pos-product" onClick={() => onAdd(product)}>
                  <strong>{product.nombre}</strong>
                  <span>{[product.codigo, product.marca, product.presentacion].filter(Boolean).join(" · ")}</span>
                  <b>{money.format(product.precioVenta)}</b>
                  <span>{product.controlInventario ? `Stock: ${product.disponible}` : "Sin control de stock"}</span>
                </button>
                {inCart ? (
                  <label className="qty-badge touch-pos-product-qty">×<QuantityInput value={inCart} decimal={product.granel} live={false} label={`Cantidad de ${product.nombre}`} onCommit={(next) => onQuantityChange(product.id, next)} /></label>
                ) : null}
                <button type="button" className="touch-pos-product-more" aria-label={`Acciones de ${product.nombre}`} onClick={(event) => onProductActions(event, product)}>
                  <MoreVertical size={18} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
        {products.length === 0 && <p className="touch-pos-empty">{loading ? "Cargando productos..." : "No se encontraron productos"}</p>}
      </section>

      <button type="button" className="touch-pos-bar" disabled={cart.length === 0} onClick={() => setCartOpen(true)}>
        <ShoppingCart size={20} aria-hidden="true" />
        <span>Ver carrito ({quantityTotal})</span>
        <strong>Bs {total.toFixed(2)}</strong>
      </button>

      <section className="touch-pos-cart" data-open={cartOpen} aria-label="Detalle de venta">
        <header>
          <h2>Detalle de venta</h2>
          <button type="button" className="touch-pos-cart-close" aria-label="Volver al catálogo" onClick={() => setCartOpen(false)}><X size={22} /></button>
        </header>
        {error && <p role="alert" className="touch-pos-alert" data-tone="error">{error}</p>}

        <ul className="touch-pos-lines">
          {cart.map((line) => {
            const { product } = line;
            return (
              <li key={product.id}>
                <div className="touch-pos-line-head">
                  <strong>{product.nombre}</strong>
                  <button type="button" aria-label={`Eliminar ${product.nombre}`} onClick={() => onQuantityChange(product.id, 0)}><Trash2 size={18} /></button>
                </div>
                {lineWarning(line) && <p className="aviso-lote text-xs font-bold text-rose-600">⚠ {lineWarning(line)}</p>}
                <div className="touch-pos-line-row">
                  <QuantityControl name={product.nombre} quantity={line.quantity} granel={product.granel} onChange={(quantity) => onQuantityChange(product.id, quantity)} />
                  <span>{money.format(product.precioVenta)}</span>
                  <b>{lineTotal(line)}</b>
                </div>
                {productDiscountEnabled && (
                  <div className="touch-pos-line-row">
                    <span>Descuento</span>
                    <DiscountToggle mode={line.discountMode} onChange={(mode) => onLineDiscountChange(product.id, { discountMode: mode })} />
                    <input type="number" inputMode="decimal" min="0" step="0.01" placeholder="0" aria-label={`Valor del descuento de ${product.nombre}`} value={line.discountValue || ""} onFocus={(event) => event.currentTarget.select()} onChange={(event) => onLineDiscountChange(product.id, { discountValue: Math.max(0, Number(event.target.value) || 0) })} />
                  </div>
                )}
                {purchasePriceEnabled && <p>Precio de compra: {money.format(product.precioCompra * line.quantity)}</p>}
              </li>
            );
          })}
        </ul>
        {cart.length === 0 && <p className="touch-pos-empty">Carrito vacío. Toque un producto para agregarlo.</p>}

        <footer>
          <div className="touch-pos-line-row">
            <span>Descuento</span>
            <DiscountToggle mode={discountMode} onChange={onDiscountModeChange} />
            <input type="number" inputMode="decimal" min="0" step="0.01" placeholder="0.00" aria-label="Descuento de la venta" value={discountValue} onChange={(event) => onDiscountValueChange(event.target.value)} />
          </div>
          <p><span>Cantidad: {quantityTotal.toFixed(2)}</span><span>Importe: {money.format(subtotal)}</span></p>
          <p className="touch-pos-total"><span>Total Bs</span><strong>{total.toFixed(2)}</strong></p>
          <div className="touch-pos-actions">
            <button type="button" onClick={onNewSale}>Nuevo</button>
            <button type="button" data-primary="true" disabled={cart.length === 0} onClick={onCheckout}><Banknote size={20} aria-hidden="true" /> Cobrar</button>
          </div>
        </footer>
      </section>
    </div>
  );
}
