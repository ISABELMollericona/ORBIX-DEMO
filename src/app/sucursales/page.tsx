import { BranchSettingsSection } from "../configuraciones/branch-settings";

// CHAVIX tiene Sucursales como pantalla propia (menú Principal › Sucursales).
export default function BranchesPage() {
  return (
    <div className="mx-auto w-full max-w-6xl">
      <BranchSettingsSection />
    </div>
  );
}
