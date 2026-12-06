export const dynamic = "force-dynamic";
export const revalidate = 0;

import { requireAdmin } from "@/lib/auth-helpers";
import { Panel } from "./panel";

export default async function Page() {
  await requireAdmin();
  return <Panel />;
}
