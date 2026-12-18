export const dynamic = "force-dynamic";
export const revalidate = 0;

import { requireAuth } from "@/lib/auth-helpers";
import { Chat } from "./cliente";

export default async function Page({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  await requireAuth();
  const { c } = await searchParams;
  const inicial = c && /^[0-9a-f-]{36}$/i.test(c) ? c : null;
  return <Chat inicial={inicial} />;
}
