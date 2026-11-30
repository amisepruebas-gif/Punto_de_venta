import { useEffect, useState } from "react";
import {
  collection,
  onSnapshot,
  query,
  where,
} from "firebase/firestore";
import { db } from "@/firebase/config";
import { trackSnapshot } from "@/lib/firestoreStats";
import { useNodoSession } from "@/hooks/useNodoSession";
import { useDiaMX } from "@/hooks/useDiaMX";
import { paths, type Corte } from "@shared";

type State = {
  corte: Corte | null;
  ymd: { y: string; m: string; d: string } | null;
  loading: boolean;
};

const SIN_LEER: State = { corte: null, ymd: null, loading: true };

/**
 * Escucha en tiempo real el corte en curso del nodo: el de hoy, o el de un día
 * anterior que se quedó abierto en esta misma sesión de la app.
 */
export function useCorteActivo(): State {
  const { negocioId, sucursalId, nodoId } = useNodoSession();
  const hoy = useDiaMX();
  // El día que se escucha. Fijo al cargar, una caja que llevaba abierta desde
  // otro día seguía escuchando los cortes de ESE día para siempre: no veía el
  // que acababa de abrir y volvía a ofrecer «Iniciar corte» (30-nov-2026:
  // tres cortes en ocho minutos en la misma caja).
  const [dia, setDia] = useState(hoy);
  const [state, setState] = useState<State>(SIN_LEER);
  const { y, m, d } = dia;

  // Al cambiar el día se pasa al de hoy, salvo que siga abierto un corte del
  // día que se escuchaba (se olvidó cerrarlo): ese se sigue mostrando para
  // poder cerrarlo, y al cerrarlo se pasa al de hoy.
  const otroDia = hoy.y !== y || hoy.m !== m || hoy.d !== d;
  useEffect(() => {
    if (otroDia && !state.loading && !state.corte) setDia(hoy);
  }, [otroDia, state.loading, state.corte, hoy]);

  useEffect(() => {
    if (!negocioId || !sucursalId || !nodoId) return;
    // Lo que había era de otro día o de otra caja: ya no es el corte activo.
    setState(SIN_LEER);
    const itemsRef = collection(
      db,
      `${paths.corteDia(negocioId, sucursalId, y, m, d)}/items`,
    );
    const q = query(
      itemsRef,
      where("nodoId", "==", nodoId),
      where("estado", "==", "corte_enCurso"),
    );
    const unsub = onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        trackSnapshot(
          snap,
          `${paths.corteDia(negocioId, sucursalId, y, m, d)}/items`,
        );
        if (snap.empty) {
          setState({ corte: null, ymd: { y, m, d }, loading: false });
          return;
        }
        setState({
          corte: snap.docs[0].data() as Corte,
          ymd: { y, m, d },
          loading: false,
        });
      },
      (err) => {
        console.error("useCorteActivo error:", err);
        setState((s) => ({ ...s, loading: false }));
      },
    );
    return unsub;
  }, [negocioId, sucursalId, nodoId, y, m, d]);

  return state;
}
