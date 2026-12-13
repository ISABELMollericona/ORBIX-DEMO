import { InventoryActivity } from "@/components/inventory-activity";

export default function InventoryAlertsPage() {
  // "contents": en computadora no cambia nada; en móvil permite ajustar el ancho desde responsive-d.css.
  return <div className="gd-alerts contents"><InventoryActivity /></div>;
}
