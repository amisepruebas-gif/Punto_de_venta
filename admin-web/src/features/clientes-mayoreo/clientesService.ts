import { useEffect, useMemo, useState } from "react";
import {
  collection,
  deleteField,
  doc,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "@/firebase/config";
import { trackSnapshot } from "@/lib/firestoreStats";
import { useNegocio } from "@/hooks/useNegocio";
import {
  VALOR_CLIENTE_PESOS,
  diaMX,
  estadoCliente,
  msDeDiaMX,
  paths,
  valorMinimoCliente,
  type ClienteEspecial,
  type CompraClienteEspecial,
  type ConfigClientesEspeciales,
  type EstadoCliente,
} from "@shared";
import { limitesISO, type RangoDias } from "./rangos";

/**
 * Clientes de la caja de mayoreo. La caja los registra y el servidor les suma
 * sus compras; admin solo cambia su nombre, sus precios y si ya están en el
 * grupo de WhatsApp (lo cuidan las reglas).
 */

/** El día de hoy en México; cambia solo a medianoche. */
export function useHoyMX(): string {
  const [dia, setDia] = useState(() => diaMX(Date.now()));
  useEffect(() => {
    const t = window.setInterval(() => setDia(diaMX(Date.now())), 60_000);
    return () => window.clearInterval(t);
  }, []);
  return dia;
}

/** Todos los clientes en vivo, con su semáforo y lo que valen hoy. */
export function useClientesMayoreo(): {
  estados: EstadoCliente[];
  minimoPesos: number;
  loading: boolean;
  error: string | null;
} {
  const { negocioId } = useNegocio();
  const hoy = useHoyMX();
  const [clientes, setClientes] = useState<ClienteEspecial[] | null>(null);
  const [minimoPesos, setMinimoPesos] = useState(VALOR_CLIENTE_PESOS);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!negocioId) return;
    const dejar = [
      onSnapshot(
        collection(db, paths.clientesEspecialesCol(negocioId)),
        (snap) => {
          trackSnapshot(snap);
          setClientes(snap.docs.map((d) => d.data() as ClienteEspecial));
          setError(null);
        },
        (e) => {
          console.error("useClientesMayoreo error:", e);
          setError(e.message);
        },
      ),
      onSnapshot(
        doc(db, paths.configClientesEspeciales(negocioId)),
        (snap) => {
          trackSnapshot(snap);
          setMinimoPesos(
            valorMinimoCliente(snap.data() as ConfigClientesEspeciales | undefined),
          );
        },
        (e) => console.error("useClientesMayoreo config error:", e),
      ),
    ];
    return () => dejar.forEach((d) => d());
  }, [negocioId]);

  const estados = useMemo(() => {
    const ahora = msDeDiaMX(hoy);
    return (clientes ?? []).map((c) => estadoCliente(c, ahora, minimoPesos));
  }, [clientes, hoy, minimoPesos]);

  return { estados, minimoPesos, loading: clientes === null && !error, error };
}

/** Las compras de un cliente en esas fechas, la más nueva primero. */
export function useComprasCliente(
  telefono: string,
  rango: RangoDias,
): { compras: CompraClienteEspecial[]; loading: boolean; error: string | null } {
  const { negocioId } = useNegocio();
  const { desde, hasta } = limitesISO(rango);
  const [state, setState] = useState<{
    compras: CompraClienteEspecial[];
    loading: boolean;
    error: string | null;
  }>({ compras: [], loading: true, error: null });

  useEffect(() => {
    if (!negocioId || !telefono) return;
    setState({ compras: [], loading: true, error: null });
    return onSnapshot(
      query(
        collection(db, paths.comprasClienteEspecialCol(negocioId, telefono)),
        ...(desde ? [where("fechaISO", ">=", desde)] : []),
        ...(hasta ? [where("fechaISO", "<", hasta)] : []),
        orderBy("fechaISO", "desc"),
      ),
      (snap) => {
        trackSnapshot(snap);
        setState({
          compras: snap.docs.map((d) => d.data() as CompraClienteEspecial),
          loading: false,
          error: null,
        });
      },
      (e) => {
        console.error("useComprasCliente error:", e);
        setState({ compras: [], loading: false, error: e.message });
      },
    );
  }, [negocioId, telefono, desde, hasta]);

  return state;
}

const refCliente = (negocioId: string, telefono: string) =>
  doc(db, paths.clienteEspecial(negocioId, telefono));

/** «Ya está en el grupo» de WhatsApp: sale de clientes nuevos (o regresa). */
export function marcarEnGrupo(
  negocioId: string,
  telefono: string,
  enGrupo: boolean,
): Promise<void> {
  return updateDoc(refCliente(negocioId, telefono), {
    grupoISO: enGrupo ? new Date().toISOString() : deleteField(),
  });
}

export function guardarNombreCliente(
  negocioId: string,
  telefono: string,
  nombre: string,
): Promise<void> {
  return updateDoc(refCliente(negocioId, telefono), { nombre: nombre.trim() });
}

/** Precios del cliente por id de cobro especial; null = el de mayoreo. Los que
 *  no vienen se quedan como están. */
export function guardarPreciosCliente(
  negocioId: string,
  telefono: string,
  precios: Record<string, number | null>,
): Promise<void> {
  return updateDoc(
    refCliente(negocioId, telefono),
    Object.fromEntries(
      Object.entries(precios).map(([id, precio]) => [`precios.${id}`, precio ?? deleteField()]),
    ),
  );
}

/** Desde cuánto (en pesos, cada 25 días) un cliente es de valor. */
export function guardarMinimoValor(negocioId: string, valorPesos: number): Promise<void> {
  return setDoc(
    doc(db, paths.configClientesEspeciales(negocioId)),
    { valorPesos },
    { merge: true },
  );
}
