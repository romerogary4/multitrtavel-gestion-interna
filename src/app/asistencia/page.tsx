export const dynamic = "force-dynamic";
export const revalidate = 0;

import { requireAuth } from "@/lib/auth-helpers";
import { MiAsistencia } from "./cliente";

export default async function Page() {
  const s = await requireAuth();
  return <MiAsistencia nombre={s.user.name} userId={s.user.id} />;
}
