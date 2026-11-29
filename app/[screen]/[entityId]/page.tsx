import { notFound } from "next/navigation";
import { isEntityTable } from "../../_workspace/navigation";
import Dashboard from "../../workspace";

export const instant = false;

export default async function EntityPage({ params }: { params: Promise<{ screen: string; entityId: string }> }) {
  const { screen, entityId } = await params;
  if (!isEntityTable(screen)) notFound();
  return <Dashboard initialScreen={screen} initialEntityId={entityId} />;
}
