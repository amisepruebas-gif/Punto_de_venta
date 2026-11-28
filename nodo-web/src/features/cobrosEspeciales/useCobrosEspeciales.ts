import { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "@/firebase/config";
import { trackSnapshot } from "@/lib/firestoreStats";
import { useNodoSession } from "@/hooks/useNodoSession";
import {
  cobrosEspecialesActivos,
  paths,
  type CobroEspecial,
  type CobrosEspeciales,
} from "@shared";

type State = {
  cobros: CobroEspecial[];
  loading: boolean;
};

/**
 * Cobros especiales que admin dejó prendidos (`datos/_cobrosEspeciales`), en
 * vivo. Solo se piden en las cajas de mayoreo (`activo`). Sin internet sale
 * lo último que la caja alcanzó a leer.
 */
export function useCobrosEspeciales(activo: boolean): State {
  const { negocioId } = useNodoSession();
  const [state, setState] = useState<State>({ cobros: [], loading: true });

  useEffect(() => {
    if (!negocioId || !activo) {
      setState({ cobros: [], loading: false });
      return;
    }
    const ruta = paths.cobrosEspeciales(negocioId);
    return onSnapshot(
      doc(db, ruta),
      (snap) => {
        trackSnapshot(snap, ruta);
        setState({
          cobros: cobrosEspecialesActivos(
            snap.exists() ? (snap.data() as CobrosEspeciales) : null,
          ),
          loading: false,
        });
      },
      (err) => {
        console.error("useCobrosEspeciales error:", err);
        setState((s) => ({ ...s, loading: false }));
      },
    );
  }, [negocioId, activo]);

  return state;
}
