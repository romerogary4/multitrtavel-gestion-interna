import { ruta, json } from "@/lib/asistencia/servidor";

// GET            → { activo } (hay clave GIPHY_API_KEY en el servidor)
// GET ?q=texto   → GIFs que coinciden (o los de moda si q está vacío)
export const GET = ruta({}, async ({ req }) => {
  const key = (process.env.GIPHY_API_KEY ?? "").trim().replace(/^["']|["']$/g, "");
  const url = new URL(req.url);
  if (!key) return json({ activo: false, gifs: [], error: "Falta GIPHY_API_KEY en el servidor" });
  if (!url.searchParams.has("q")) return json({ activo: true, gifs: [] });
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 60);
  const base = q ? "https://api.giphy.com/v1/gifs/search" : "https://api.giphy.com/v1/gifs/trending";
  const u = new URL(base);
  u.searchParams.set("api_key", key); u.searchParams.set("limit", "24"); u.searchParams.set("rating", "g"); u.searchParams.set("lang", "es");
  if (q) u.searchParams.set("q", q);
  try {
    const r = await fetch(u, { cache: "no-store", signal: AbortSignal.timeout(6000) });
    if (!r.ok) return json({ activo: true, gifs: [], error: r.status === 401 || r.status === 403 ? "Giphy rechaza la clave (revisa GIPHY_API_KEY)" : r.status === 429 ? "Se alcanzó el límite de GIPHY; prueba en un rato" : `Giphy respondió con error ${r.status}` });
    const d = await r.json();
    const gifs = (d.data ?? []).map((g: any) => ({ id: g.id, url: g.images?.fixed_height?.url, titulo: g.title ?? "" }))
      .filter((g: any) => typeof g.url === "string" && /^https:\/\/media\d*\.giphy\.com\//.test(g.url));
    return json({ activo: true, gifs });
  } catch { return json({ activo: true, gifs: [], error: "No se pudo contactar con Giphy" }); }
});
