import { db } from "@/db";
import { ruta, json, limitar } from "@/lib/asistencia/servidor";
import { opcionesRegistro } from "@/lib/asistencia/webauthn";

// POST /api/asistencia/dispositivos/registro — empieza el alta de este móvil (huella/cara/PIN).
export const POST = ruta({}, async ({ session }) => {
  limitar(`disp-reg:${session.user.id}`, 10, 10 * 60_000);
  const { id, email, name } = session.user;
  return json(await opcionesRegistro(db, { id, email, name }));
});
