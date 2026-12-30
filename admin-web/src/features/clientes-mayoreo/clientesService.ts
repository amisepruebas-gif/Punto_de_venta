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
  ETIQUETA_INVITACION,
  VALOR_CLIENTE_PESOS,
  diaMX,
  estadoCliente,
  msDeDiaMX,
  paths,
  valorMinimoCliente,
  ymdMX,
  type ClienteEspecial,
  type CompraClienteEspecial,
  type ConfigClientesEspeciales,
  type EstadoCliente,
  type Venta,
} from "@shared";
import { limitesISO, sumarDias, type RangoDias } from "./rangos";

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

/** Prende o apaga su catálogo en línea, o los precios en él. Al apagarlo se
 *  queda fuera al momento. El acceso lo da la function `accesoCatalogo`. */
export function cambiarCatalogoCliente(
  negocioId: string,
  telefono: string,
  campo: "activo" | "verPrecios",
  valor: boolean,
): Promise<void> {
  return updateDoc(refCliente(negocioId, telefono), { [`catalogo.${campo}`]: valor });
}

/** Cuántos días de invitaciones se ven, contando hoy. */
export const DIAS_INVITACIONES = 7;

/**
 * Las ventas de esas tiendas en que la caja pidió invitar al cliente al grupo
 * de WhatsApp, la más nueva primero; null = cargando. En vivo: cambia en
 * cuanto el vendedor contesta. Solo lee esas ventas, no todas las del día.
 */
export function useInvitaciones(sucursalIds: string[]): {
  ventas: Venta[] | null;
  error: string | null;
} {
  const { negocioId } = useNegocio();
  const hoy = useHoyMX();
  const ids = sucursalIds.join("|");
  const [porDia, setPorDia] = useState<Record<string, Venta[]>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!negocioId || !ids) return;
    setPorDia({});
    setError(null);
    const dejar = ids.split("|").flatMap((sid) =>
      Array.from({ length: DIAS_INVITACIONES }, (_, i) => {
        const { y, m, d } = ymdMX(new Date(msDeDiaMX(sumarDias(hoy, -i))));
        const dia = paths.ventaDia(negocioId, sid, y, m, d);
        return onSnapshot(
          query(
            collection(db, `${dia}/items`),
            where("invitacionGrupo", "in", Object.keys(ETIQUETA_INVITACION)),
          ),
          (snap) => {
            trackSnapshot(snap);
            setPorDia((p) => ({ ...p, [dia]: snap.docs.map((v) => v.data() as Venta) }));
          },
          (e) => {
            console.error("useInvitaciones error:", e);
            setError(e.message);
          },
        );
      }),
    );
    return () => dejar.forEach((d) => d());
  }, [negocioId, ids, hoy]);

  const ventas = useMemo(() => {
    const dias = Object.values(porDia);
    if (dias.length < sucursalIds.length * DIAS_INVITACIONES) return null;
    return dias.flat().sort((a, b) => (a.fechaISO < b.fechaISO ? 1 : -1));
  }, [porDia, sucursalIds.length]);

  return { ventas, error };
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
