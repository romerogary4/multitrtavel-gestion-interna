export const dynamic = "force-dynamic";
export const revalidate = 0;

import { requireAdmin } from "@/lib/auth-helpers";
import { Reportes } from "./cliente";

export default async function Page() {
  await requireAdmin();
  return <Reportes />;
}
