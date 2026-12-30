import { useState } from "react";
import { X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { agregarEtiquetas, normalizarEtiqueta } from "@shared";

/** Las etiquetas puestas y la que se está escribiendo. Al guardar se usa
 *  `todas`: lo que se quedó a medio escribir también cuenta. */
export function useEtiquetas(inicial: readonly string[] = []) {
  const [puestas, setPuestas] = useState<readonly string[]>(inicial);
  const [borrador, setBorrador] = useState("");
  return { puestas, setPuestas, borrador, setBorrador, todas: agregarEtiquetas(puestas, borrador) };
}

/**
 * Etiquetas de una carpeta o de un modelo. Se agregan con Enter, con coma o
 * tocando una de las que ya se usan.
 */
export function EtiquetasCatalogo({
  estado: { puestas, setPuestas, borrador, setBorrador },
  sugerencias,
  placeholder,
}: {
  estado: ReturnType<typeof useEtiquetas>;
  /** Todas las que ya se usan en el catálogo. */
  sugerencias: readonly string[];
  placeholder?: string;
}) {
  const buscada = normalizarEtiqueta(borrador);
  const claves = new Set(puestas.map(normalizarEtiqueta));
  const parecidas = buscada
    ? sugerencias
        .filter((s) => {
          const k = normalizarEtiqueta(s);
          return k.includes(buscada) && k !== buscada && !claves.has(k);
        })
        .slice(0, 6)
    : [];

  function agregar(texto: string) {
    setBorrador("");
    setPuestas(agregarEtiquetas(puestas, texto));
  }

  return (
    <div className="space-y-2">
      {puestas.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {puestas.map((t) => (
            <li
              key={t}
              data-etiqueta={t}
              className="inline-flex max-w-full items-center gap-1 rounded-full bg-sky-100 py-0.5 pl-2.5 pr-1 text-sm font-medium text-sky-900"
            >
              <span className="truncate">{t}</span>
              <button
                type="button"
                onClick={() => setPuestas(puestas.filter((x) => x !== t))}
                aria-label={`Quitar la etiqueta ${t}`}
                className="rounded-full p-0.5 hover:bg-sky-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="relative">
        <Input
          value={borrador}
          onChange={(e) => {
            const v = e.target.value;
            if (/[,;]/.test(v)) agregar(v);
            else setBorrador(v);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && borrador.trim()) {
              e.preventDefault();
              agregar(borrador);
            }
          }}
          placeholder={placeholder}
          aria-label="Agregar etiqueta"
          className="pr-20"
        />
        {buscada && (
          <button
            type="button"
            onClick={() => agregar(borrador)}
            className="absolute inset-y-1 right-1 rounded px-2.5 text-sm font-medium text-sky-700 hover:bg-accent"
          >
            Agregar
          </button>
        )}
      </div>
      {parecidas.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {parecidas.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => agregar(s)}
              className="rounded-full border border-dashed px-2.5 py-0.5 text-sm text-muted-foreground hover:bg-accent"
            >
              + {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
