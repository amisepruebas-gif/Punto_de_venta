import { useCallback, useEffect, useMemo, useState } from "react";
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
} from "firebase/firestore";
import { db } from "@/firebase/config";
import { useNegocio } from "@/hooks/useNegocio";
import {
  paths,
  type ChatDia,
  type ChatMensaje,
  type ChatMeta,
  type ChatTipo,
} from "@shared";

export type MensajeRender = ChatMensaje & { ymd: string };

type Carga = {
  /** Del más viejo al más nuevo. */
  dias: ChatDia[];
  /** Cuántos se habían pedido. */
  pedidos: number;
  /** Es lo guardado en el aparato: el servidor todavía no contesta. */
  guardado: boolean;
};

/**
 * Un chat abierto (grupo o directo), en vivo: sus últimos días CON mensajes. Se
 * piden por orden y no por fecha: así salen aunque hoy nadie haya escrito, aunque
 * haya semanas entre un día y otro, y aunque la página siga abierta desde ayer.
 *
 * Es de un solo chat: para otro se monta de nuevo (`key`).
 */
export function useChatActivo({ chatId, tipo }: { chatId: string; tipo: ChatTipo }) {
  const { negocioId } = useNegocio();
  const [meta, setMeta] = useState<ChatMeta | null>(null);
  const [carga, setCarga] = useState<Carga | null>(null);
  const [cuantos, setCuantos] = useState(5);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!negocioId) return;
    const ruta =
      tipo === "grupo"
        ? paths.chatGrupoMeta(negocioId, chatId)
        : paths.chatDirectoMeta(negocioId, chatId);
    return onSnapshot(
      doc(db, ruta),
      (snap) => setMeta(snap.exists() ? (snap.data() as ChatMeta) : null),
      (err) => console.error("useChatActivo meta:", err),
    );
  }, [negocioId, chatId, tipo]);

  useEffect(() => {
    if (!negocioId) return;
    const ruta =
      tipo === "grupo"
        ? paths.chatGrupoDiasCol(negocioId, chatId)
        : paths.chatDirectoDiasCol(negocioId, chatId);
    return onSnapshot(
      query(collection(db, ruta), orderBy("ymd", "desc"), limit(cuantos)),
      { includeMetadataChanges: true },
      (snap) => {
        setCarga({
          dias: snap.docs.map((d) => d.data() as ChatDia).reverse(),
          pedidos: cuantos,
          guardado: snap.metadata.fromCache,
        });
        setError(false);
      },
      (err) => {
        console.error("useChatActivo dias:", err);
        setError(true);
      },
    );
  }, [negocioId, chatId, tipo, cuantos]);

  const mensajes = useMemo(
    (): MensajeRender[] =>
      (carga?.dias ?? []).flatMap((d) =>
        (d.mensajes ?? []).map((m) => ({ ...m, ymd: d.ymd })),
      ),
    [carga],
  );
  const llegaron = carga?.dias.length ?? 0;
  const esperando =
    !error &&
    (!carga || carga.pedidos !== cuantos || (carga.guardado && llegaron < cuantos));

  return {
    negocioId,
    meta,
    mensajes,
    error,
    /** Faltan días por llegar. */
    cargando: esperando,
    /** Llegaron todos los que se pidieron: puede haber más atrás. */
    hayAnteriores: !esperando && llegaron === cuantos,
    /** El doble cada vez: cada pedido vuelve a traer los que ya estaban. */
    cargarAnteriores: useCallback(() => setCuantos((n) => n * 2), []),
  };
}
