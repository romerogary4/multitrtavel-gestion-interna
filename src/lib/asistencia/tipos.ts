import type { DB } from "@/db";

/** Transacción de Drizzle (lo que recibe el callback de db.transaction). */
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
/** Cualquier cosa sobre la que se pueden lanzar consultas: la base o una transacción. */
export type Ejecutor = DB | Tx;

export type TipoEvento = "entrada" | "salida" | "pausa_inicio" | "pausa_fin";
export type TipoAusencia =
  | "vacaciones" | "baja_medica" | "permiso_retribuido" | "falta_justificada" | "falta_injustificada";
export type EstadoSolicitud = "pendiente" | "aprobada" | "rechazada" | "cancelada";

export type CodigoError =
  | "transicion_invalida"
  | "pausa_sin_tipo"
  | "token_invalido"
  | "dispositivo_invalido"
  | "verificacion_fallida"
  | "kiosko_invalido"
  | "datos_invalidos";

/** Error esperado del módulo: la API lo traduce a una respuesta 4xx sin filtrar detalles internos. */
export class ErrorAsistencia extends Error {
  constructor(public codigo: CodigoError, mensaje: string) {
    super(mensaje);
    this.name = "ErrorAsistencia";
  }
}
