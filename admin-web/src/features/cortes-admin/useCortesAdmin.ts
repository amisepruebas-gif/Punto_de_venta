import { useCallback, useEffect, useRef, useState } from "react";
import {
  collection,
  collectionGroup,
  getDocs,
  query,
  where,
} from "firebase/firestore";
import { db } from "@/firebase/config";
import { useNegocio } from "@/hooks/useNegocio";
import {
  corregidasDeCorte,
  paths,
  sumarVentasDeCorte,
  ymdMX,
  type Corte,
  type TotalesCorte,
  type Venta,
} from "@shared";

type State = {
  cortes: Corte[];
  /**
   * Lo que llevan vendido los cortes que siguen abiertos, por `corteId`: la
   * caja solo guarda los totales al cerrar. `null` si no se pudieron leer
   * las ventas.
   */
  alMomento: Record<string, TotalesCorte> | null;
  /** Las ventas que admin corrigió, por `corteId`. */
  corregidas: Record<string, Venta[]>;
  /** Cuándo se leyó lo que se muestra. */
  leido: Date | null;
  loading: boolean;
};

const VACIO: State = {
  cortes: [],
  alMomento: {},
  corregidas: {},
  leido: null,
  loading: false,
};

/**
 * Lee cortes del día seleccionado para una sucursal. Para MVP admin, enfoque
 * por día + sucursal (el historial largo requeriría collectionGroup con
 * índice adicional; se añade cuando haga falta).
 *
 * Si alguno sigue abierto, lee también las ventas de ese día para dar sus
 * totales al momento; si no, solo las que se corrigieron. `recargar` vuelve a
 * leer todo.
 */
export function useCortesDia(
  sucursalId: string | null,
  date: Date,
): State & { recargar: () => void } {
  const { negocioId } = useNegocio();
  const [state, setState] = useState<State>({ ...VACIO, loading: true });
  const [vez, setVez] = useState(0);
  const recargar = useCallback(() => setVez((n) => n + 1), []);
  /** Sucursal y día de lo que hay en pantalla. */
  const vista = useRef("");

  const { y, m, d } = ymdMX(date);

  useEffect(() => {
    if (!negocioId || !sucursalId) {
      vista.current = "";
      setState(VACIO);
      return;
    }
    let cancelled = false;
    // Otra sucursal u otro día: se quita lo que había (no es de esta vista).
    // «Actualizar» sobre la misma vista lo deja mientras llega lo nuevo.
    const clave = `${negocioId}|${sucursalId}|${y}-${m}-${d}`;
    const otraVista = vista.current !== clave;
    vista.current = clave;
    setState((s) => (otraVista ? { ...VACIO, loading: true } : { ...s, loading: true }));

    (async () => {
      try {
        const ref = collection(
          db,
          `${paths.corteDia(negocioId, sucursalId, y, m, d)}/items`,
        );
        const snap = await getDocs(ref);
        const arr: Corte[] = [];
        snap.forEach((doc) => arr.push(doc.data() as Corte));
        arr.sort((a, b) =>
          (b.fecha_inicio ?? "").localeCompare(a.fecha_inicio ?? ""),
        );

        let alMomento: State["alMomento"] = {};
        const corregidas: State["corregidas"] = {};
        const abiertos = arr.filter((c) => c.estado !== "corte_finalizado");
        if (arr.length > 0) {
          try {
            const delDia = collection(
              db,
              `${paths.ventaDia(negocioId, sucursalId, y, m, d)}/items`,
            );
            const vs = await getDocs(
              abiertos.length > 0
                ? delDia
                : query(delDia, where("corregida", "==", true)),
            );
            const ventas = vs.docs.map((v) => v.data() as Venta);
            for (const c of abiertos) {
              alMomento[c.corteId] = sumarVentasDeCorte(c, ventas);
            }
            for (const c of arr) {
              corregidas[c.corteId] = corregidasDeCorte(c, ventas);
            }
          } catch (err) {
            console.error("useCortesDia: no se pudieron leer las ventas:", err);
            alMomento = null;
          }
        }
        if (!cancelled) {
          setState({ cortes: arr, alMomento, corregidas, leido: new Date(), loading: false });
        }
      } catch (err) {
        console.error("useCortesDia error:", err);
        if (!cancelled) setState(VACIO);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [negocioId, sucursalId, y, m, d, vez]);

  return { ...state, recargar };
}

/** Cortes "en curso" en vivo para el dashboard. */
export function useCortesActivos(): { cortes: Corte[]; loading: boolean } {
  const { negocioId } = useNegocio();
  const [cortes, setCortes] = useState<Corte[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!negocioId) return;
    // Uso un getDocs una vez — los cortes activos no cambian segundo-a-segundo
    // y el admin refresca viendo la página.
    let cancelled = false;
    (async () => {
      try {
        // Requiere que los cortes también tengan negocioId — lo agregamos en
        // Fase 5. Para cortes creados antes del cambio, no aparecerán aquí.
        const q = query(
          collectionGroup(db, "items"),
          where("estado", "==", "corte_enCurso"),
          where("negocioId", "==", negocioId),
        );
        const snap = await getDocs(q);
        const arr: Corte[] = [];
        snap.forEach((d) => {
          const v = d.data() as Corte;
          // Filtrar: sólo docs de cortes (no ventas). Corte tiene `estado` y no
          // tiene `articulos`.
          if (v.estado && !("articulos" in v)) arr.push(v);
        });
        if (!cancelled) {
          setCortes(arr);
          setLoading(false);
        }
      } catch (err) {
        console.error("useCortesActivos error:", err);
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [negocioId]);

  return { cortes, loading };
}
