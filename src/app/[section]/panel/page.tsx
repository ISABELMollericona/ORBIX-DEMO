import { notFound } from "next/navigation";
import { ModuleOverviewPage } from "@/components/module-overview-page";

const panelSections = ["compras", "ventas", "inventario", "finanzas"] as const;

export default async function SectionPanelPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  const selectedSection = panelSections.find((item) => item === section);
  if (!selectedSection) notFound();
  return <ModuleOverviewPage section={selectedSection} />;
}
