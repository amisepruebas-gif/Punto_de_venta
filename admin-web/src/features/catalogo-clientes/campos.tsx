import { useEffect, useMemo, useState } from "react";
import {
  conMayuscula,
  puedeMoverCarpeta,
  rutaCarpeta,
  type ArbolCatalogo,
  type CobroEspecial,
} from "@shared";

const SELECT =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm shadow-sm disabled:opacity-50";

/** «Animales › Gatos»; el inicio es «Catálogo». */
export function textoRuta(arbol: ArbolCatalogo, id: string | null): string {
  return rutaCarpeta(arbol, id).map((c) => c.nombre).join(" › ") || "Catálogo";
}

/** Las categorías son los cobros especiales; se ve lo que cuesta cada una. */
export function SelectCategoria({
  id,
  valor,
  onChange,
  cobros,
}: {
  id: string;
  valor: string;
  onChange: (id: string) => void;
  cobros: readonly CobroEspecial[];
}) {
  const existe = cobros.some((c) => c.id === valor);
  return (
    <select
      id={id}
      value={existe ? valor : ""}
      onChange={(e) => onChange(e.target.value)}
      className={SELECT}
    >
      <option value="" disabled>
        Elige la categoría
      </option>
      {cobros.map((c) => (
        <option key={c.id} value={c.id}>
          {conMayuscula(c.nombre)} · ${c.precio}
          {c.activo === false ? " (apagada)" : ""}
        </option>
      ))}
    </select>
  );
}

/** Carpeta donde va algo. Una carpeta no puede ir dentro de sí misma: las de
 *  `mueve` no salen, ni lo que tienen dentro. */
export function SelectCarpeta({
  id,
  valor,
  onChange,
  arbol,
  mueve = [],
}: {
  id: string;
  valor: string | null;
  onChange: (id: string | null) => void;
  arbol: ArbolCatalogo;
  mueve?: readonly string[];
}) {
  const opciones = useMemo(() => {
    const lista: Array<{ id: string; ruta: string }> = [];
    const recorrer = (padre: string | null, ruta: string) => {
      for (const c of arbol.subcarpetas.get(padre) ?? []) {
        if (mueve.some((m) => !puedeMoverCarpeta(arbol, m, c.id))) continue;
        lista.push({ id: c.id, ruta: ruta + c.nombre });
        recorrer(c.id, `${ruta}${c.nombre} › `);
      }
    };
    recorrer(null, "");
    return lista;
  }, [arbol, mueve]);

  return (
    <select
      id={id}
      value={valor && arbol.carpeta.has(valor) ? valor : ""}
      onChange={(e) => onChange(e.target.value || null)}
      className={SELECT}
    >
      <option value="">Catálogo (al inicio)</option>
      {opciones.map((o) => (
        <option key={o.id} value={o.id}>
          {o.ruta}
        </option>
      ))}
    </select>
  );
}

/** Para ver un archivo antes de subirlo. */
export function useVistaArchivo(archivo: File | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!archivo) {
      setUrl(null);
      return;
    }
    const nueva = URL.createObjectURL(archivo);
    setUrl(nueva);
    return () => URL.revokeObjectURL(nueva);
  }, [archivo]);
  return url;
}
