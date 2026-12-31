import { useEffect, useState } from "react";
import { collection, doc, onSnapshot } from "firebase/firestore";
import { db } from "@/firebase/config";
import { trackSnapshot } from "@/lib/firestoreStats";
import { useNegocio } from "@/hooks/useNegocio";
import { paths, type Articulo } from "@shared";

/** La última lista que llegó: al regresar a una página se ve de inmediato, con
 *  `loading` hasta que llega la de ahora. */
let ultima: { negocioId: string; articulos: Articulo[] } | null = null;

export function useArticulos() {
  const { negocioId } = useNegocio();
  const [articulos, setArticulos] = useState<Articulo[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // La sesión se está leyendo: sigue cargando (no es que no haya artículos).
    if (!negocioId) return;
    if (ultima && ultima.negocioId === negocioId) setArticulos(ultima.articulos);
    const ref = collection(
      db,
      `${paths.negocio(negocioId)}/articulos_n_web_new_version`,
    );
    const unsub = onSnapshot(
      ref,
      { includeMetadataChanges: true },
      (snap) => {
        trackSnapshot(snap);
        const arr: Articulo[] = [];
        snap.forEach((d) => arr.push(d.data() as Articulo));
        arr.sort((a, b) =>
          (a.nombre ?? "").localeCompare(b.nombre ?? "", "es"),
        );
        ultima = { negocioId, articulos: arr };
        setArticulos(arr);
        setLoading(false);
      },
      (err) => {
        console.error("useArticulos error:", err);
        setLoading(false);
      },
    );
    return unsub;
  }, [negocioId]);

  return { articulos, loading };
}

export function useArticulo(id: string | null) {
  const { negocioId } = useNegocio();
  const [articulo, setArticulo] = useState<Articulo | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!id) {
      setArticulo(null);
      setLoading(false);
      return;
    }
    if (!negocioId) return; // igual que arriba: no es que no exista
    setLoading(true);
    const unsub = onSnapshot(
      doc(db, paths.articulo(negocioId, id)),
      { includeMetadataChanges: true },
      (snap) => {
        trackSnapshot(snap);
        setArticulo(snap.exists() ? (snap.data() as Articulo) : null);
        setLoading(false);
      },
      (err) => {
        console.error("useArticulo error:", err);
        setLoading(false);
      },
    );
    return unsub;
  }, [negocioId, id]);

  return { articulo, loading };
}
