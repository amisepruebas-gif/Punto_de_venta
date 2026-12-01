import { useEffect, useState } from "react";
import { deleteField, doc, onSnapshot, setDoc } from "firebase/firestore";
import { db } from "@/firebase/config";
import { trackSnapshot } from "@/lib/firestoreStats";
import { useNegocio } from "@/hooks/useNegocio";
import {
  cobroEspecialDeTexto,
  listaCobrosEspeciales,
  MAX_COBROS_ESPECIALES,
  paths,
  validarCobroEspecial,
  type CobroEspecial,
  type CobroEspecialTexto,
  type CobrosEspeciales,
} from "@shared";

/**
 * Cobros especiales de la caja de mayoreo (`datos/_cobrosEspeciales`):
 * opciones rápidas con alias y dos precios que la caja cobra sin artículo ni
 * existencias. Solo admin los escribe; la caja los lee en vivo.
 */
export function useCobrosEspeciales(): {
  cobros: CobroEspecial[];
  loading: boolean;
} {
  const { negocioId } = useNegocio();
  const [cobros, setCobros] = useState<CobroEspecial[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!negocioId) {
      setLoading(false);
      return;
    }
    return onSnapshot(
      doc(db, paths.cobrosEspeciales(negocioId)),
      (snap) => {
        trackSnapshot(snap);
        setCobros(
          listaCobrosEspeciales(
            snap.exists() ? (snap.data() as CobrosEspeciales) : null,
          ),
        );
        setLoading(false);
      },
      (err) => {
        console.error("useCobrosEspeciales error:", err);
        setLoading(false);
      },
    );
  }, [negocioId]);

  return { cobros, loading };
}

function nuevoId(): string {
  return `ce${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Crea un cobro especial o guarda los cambios de `editando`. `existentes` es
 * la lista en pantalla: evita dos con el mismo nombre (la caja los
 * distingue por el nombre) y pasar del tope.
 */
export async function guardarCobroEspecial(
  negocioId: string,
  texto: CobroEspecialTexto,
  editando: CobroEspecial | null,
  existentes: readonly CobroEspecial[],
): Promise<void> {
  const problema = validarCobroEspecial(texto);
  if (problema) throw new Error(problema);
  const campos = cobroEspecialDeTexto(texto);
  const mismoNombre = existentes.some(
    (o) =>
      o.id !== editando?.id &&
      o.nombre.trim().toLowerCase() === campos.nombre.toLowerCase(),
  );
  if (mismoNombre) throw new Error("Ya hay un cobro especial con ese nombre");
  if (!editando && existentes.length >= MAX_COBROS_ESPECIALES) {
    throw new Error(
      `Máximo ${MAX_COBROS_ESPECIALES} cobros especiales: elimina uno que ya no uses`,
    );
  }
  const id = editando?.id ?? nuevoId();
  const valor: CobroEspecial = {
    id,
    ...campos,
    activo: editando ? editando.activo !== false : true,
    creado: editando?.creado ?? Date.now(),
  };
  // Con merge, un campo que no se escribe se conserva: el precio especial se
  // borra a propósito cuando ya no viene.
  await setDoc(
    doc(db, paths.cobrosEspeciales(negocioId)),
    {
      opciones: {
        [id]: { ...valor, ...(valor.especial === undefined ? { especial: deleteField() } : {}) },
      },
    },
    { merge: true },
  );
}

/** Prende o apaga un cobro especial: apagado no sale en la caja. */
export async function activarCobroEspecial(
  negocioId: string,
  id: string,
  activo: boolean,
): Promise<void> {
  await setDoc(
    doc(db, paths.cobrosEspeciales(negocioId)),
    { opciones: { [id]: { activo } } },
    { merge: true },
  );
}

/** Lo quita de la lista. Las ventas ya cobradas conservan su renglón. */
export async function eliminarCobroEspecial(
  negocioId: string,
  id: string,
): Promise<void> {
  await setDoc(
    doc(db, paths.cobrosEspeciales(negocioId)),
    { opciones: { [id]: deleteField() } },
    { merge: true },
  );
}
