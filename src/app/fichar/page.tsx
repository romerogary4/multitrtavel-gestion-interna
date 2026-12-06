export const dynamic = "force-dynamic";

import { requireAuth } from "@/lib/auth-helpers";
import { Fichar } from "./cliente";

export default async function FicharPage() {
  const s = await requireAuth();
  return <Fichar nombre={s.user.name.split(" ")[0]} />;
}
