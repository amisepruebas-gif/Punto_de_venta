import { useEffect } from "react";
import { create } from "zustand";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "@/firebase/config";
import { useNodoSession } from "@/hooks/useNodoSession";
import { trackSnapshot } from "@/lib/firestoreStats";
import { paths, type ClienteEspecial } from "@shared";

/**
 * Clientes con precio especial en la caja de mayoreo. La lista completa se
 * escucha en vivo y Firestore la guarda en la tablet: sin internet se sigue
 * reconociendo al cliente por su tarjeta o su teléfono. El cliente de la
 * venta en curso vive solo en memoria (como el carrito).
 */
type Estado = {
  /** Lista de clientes; null mientras no se ha leído nunca. */
  lista: ClienteEspecial[] | null;
  /** Teléfono del cliente de la venta en curso. */
  telefono: string | null;
  /** Sus datos por si aún no llega a la lista (recién registrado). */
  copia: ClienteEspecial | null;
  modalAbierto: boolean;
  /** Tarjeta o teléfono con que se abrió el modal (p. ej. desde el buscador). */
  codigoInicial: string | null;
  setLista: (lista: ClienteEspecial[]) => void;
  poner: (cliente: ClienteEspecial) => void;
  quitar: () => void;
  abrir: (codigo?: string) => void;
  cerrar: () => void;
};

export const useClienteEspecial = create<Estado>()((set) => ({
  lista: null,
  telefono: null,
  copia: null,
  modalAbierto: false,
  codigoInicial: null,
  setLista: (lista) => set({ lista }),
  poner: (cliente) =>
    set({ telefono: cliente.telefono, copia: cliente, modalAbierto: false, codigoInicial: null }),
  quitar: () => set({ telefono: null, copia: null }),
  abrir: (codigo) => set({ modalAbierto: true, codigoInicial: codigo ?? null }),
  cerrar: () => set({ modalAbierto: false, codigoInicial: null }),
}));

/** El cliente de la venta con sus datos más nuevos (lo que compró, su
 *  tarjeta), o null. */
export function useClienteDeLaVenta(): ClienteEspecial | null {
  return useClienteEspecial((s) =>
    s.telefono ? (s.lista?.find((c) => c.telefono === s.telefono) ?? s.copia) : null,
  );
}

/** Escucha la lista de clientes (solo en cajas de mayoreo). */
export function useEscucharClientesEspeciales(activo: boolean) {
  const { negocioId } = useNodoSession();
  useEffect(() => {
    if (!negocioId || !activo) return;
    const ruta = paths.clientesEspecialesCol(negocioId);
    return onSnapshot(
      collection(db, ruta),
      (snap) => {
        trackSnapshot(snap, ruta);
        useClienteEspecial
          .getState()
          .setLista(snap.docs.map((d) => d.data() as ClienteEspecial));
      },
      (err) => console.warn("clientes especiales:", err),
    );
  }, [negocioId, activo]);
}
