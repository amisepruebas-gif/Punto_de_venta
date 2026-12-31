import type { ChatMeta } from "@shared";

/** ¿El último mensaje de este chat es de alguien más y todavía no lo ve `uid`?
 *  Al abrir un chat se guarda la hora; con el chat abierto, el último leído. */
export function sinLeer(
  chat: Pick<ChatMeta, "ultimoMensaje" | "estadoPorMiembro">,
  uid: string | null,
): boolean {
  const um = chat.ultimoMensaje;
  if (!um || !uid || um.remitenteId === uid) return false;
  const mio = chat.estadoPorMiembro?.[uid];
  if (!mio) return true;
  return mio.ultimoMensajeLeido !== um.huella && !(mio.ultimaApertura >= um.fechaISO);
}
