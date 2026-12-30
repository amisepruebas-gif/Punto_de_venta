import { useEffect, useMemo, useState } from "react";
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "@/firebase/config";
import { trackSnapshot } from "@/lib/firestoreStats";
import { useNegocio } from "@/hooks/useNegocio";
import { ordenarPedidos, paths, type EstadoPedidoCatalogo, type PedidoCatalogo } from "@shared";

/** Cuántos pedidos del catálogo faltan de entregar (para el menú). */
export function usePedidosPendientes(): number {
  const { negocioId } = useNegocio();
  const [cuantos, setCuantos] = useState(0);
  useEffect(() => {
    if (!negocioId) return;
    return onSnapshot(
      query(collection(db, paths.pedidosCatalogoCol(negocioId)), where("estado", "==", "pendiente")),
      (snap) => {
        trackSnapshot(snap);
        setCuantos(snap.size);
      },
      (e) => console.error("usePedidosPendientes error:", e),
    );
  }, [negocioId]);
  return cuantos;
}

/** Los de un cliente (`telefono`), los `ultimos` de todos o, sin ninguno de
 *  los dos, los pendientes. */
export function usePedidosCatalogo({
  telefono,
  ultimos,
}: {
  telefono: string | null;
  ultimos: number | null;
}): { pedidos: PedidoCatalogo[]; loading: boolean; error: string | null } {
  const { negocioId } = useNegocio();
  const [estado, setEstado] = useState<{ pedidos: PedidoCatalogo[] | null; error: string | null }>({
    pedidos: null,
    error: null,
  });

  useEffect(() => {
    if (!negocioId) return;
    setEstado({ pedidos: null, error: null });
    return onSnapshot(
      query(
        collection(db, paths.pedidosCatalogoCol(negocioId)),
        ...(telefono
          ? [where("telefono", "==", telefono)]
          : ultimos
            ? [orderBy("creadoISO", "desc"), limit(ultimos)]
            : [where("estado", "==", "pendiente")]),
      ),
      (snap) => {
        trackSnapshot(snap);
        setEstado({ pedidos: snap.docs.map((d) => d.data() as PedidoCatalogo), error: null });
      },
      (e) => {
        console.error("usePedidosCatalogo error:", e);
        setEstado({ pedidos: [], error: e.message });
      },
    );
  }, [negocioId, telefono, ultimos]);

  return useMemo(
    () => ({
      pedidos: ordenarPedidos(estado.pedidos ?? []),
      loading: estado.pedidos === null,
      error: estado.error,
    }),
    [estado],
  );
}

export function cambiarEstadoPedido(
  negocioId: string,
  id: string,
  estado: EstadoPedidoCatalogo,
): Promise<void> {
  return updateDoc(doc(db, paths.pedidosCatalogoCol(negocioId), id), {
    estado,
    estadoISO: new Date().toISOString(),
  });
}
