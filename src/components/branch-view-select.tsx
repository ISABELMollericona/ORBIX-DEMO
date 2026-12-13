import { Store } from "lucide-react";

// Barra «Ver datos de:» de CHAVIX. El valor es el id de la sucursal o "todas".
export function BranchViewSelect({ branches, value, onChange }: {
  branches: Array<{ id: number; nombre: string }>;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex items-center gap-2 rounded border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold uppercase text-slate-600">
      <Store size={14} className="text-emerald-700" /> Ver datos de:
      <select value={value} onChange={(event) => onChange(event.target.value)} className="h-7 min-w-48 rounded border border-slate-300 bg-white px-2 text-xs font-medium normal-case">
        {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.nombre}</option>)}
        <option value="todas">Todas (sumadas)</option>
      </select>
    </label>
  );
}
