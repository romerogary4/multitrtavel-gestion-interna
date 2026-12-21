import { ruta } from "@/lib/asistencia/servidor";
import { escucharChat } from "@/lib/chat/eventos";
import { esSupervisor } from "@/lib/chat/servidor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// GET — flujo de eventos (SSE). No toca la base de datos: solo reenvía lo que emite el servidor.
export const GET = ruta({}, async ({ req, session }) => {
  const uid = session.user.id;
  const supervisor = esSupervisor(session.user.email);
  const enc = new TextEncoder();
  let cerrar = () => {};
  const stream = new ReadableStream({
    start(ctrl) {
      const enviar = (ev: string, data: unknown) => { try { ctrl.enqueue(enc.encode(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`)); } catch { cerrar(); } };
      enviar("hola", {});
      const off = escucharChat((e) => { if (supervisor || !e.para || e.para.includes(uid)) enviar("chat", { convId: e.convId, tipo: e.tipo }); });
      const latido = setInterval(() => enviar("ping", {}), 25_000);
      cerrar = () => { clearInterval(latido); off(); try { ctrl.close(); } catch { /* ya cerrado */ } };
      req.signal.addEventListener("abort", cerrar);
    },
    cancel() { cerrar(); },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "Connection": "keep-alive", "X-Accel-Buffering": "no" },
  }) as any;
});
