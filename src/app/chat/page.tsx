export const dynamic = "force-dynamic";
export const revalidate = 0;

import { requireAuth } from "@/lib/auth-helpers";
import { Chat } from "./cliente";

export default async function Page() {
  await requireAuth();
  return <Chat />;
}
