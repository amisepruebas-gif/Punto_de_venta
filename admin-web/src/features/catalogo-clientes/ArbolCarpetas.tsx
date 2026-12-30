import { useEffect, useState, type HTMLAttributes } from "react";
import { ChevronRight, Folder, FolderOpen, LibraryBig } from "lucide-react";
import { cn } from "@/lib/utils";
import { rutaCarpeta, type ArbolCatalogo } from "@shared";

/** Las carpetas a la izquierda, como en Windows. */
export function ArbolCarpetas({
  arbol,
  actual,
  onIr,
  destino,
}: {
  arbol: ArbolCatalogo;
  actual: string | null;
  onIr: (id: string | null) => void;
  /** Lo que hace falta para soltarle cosas encima. */
  destino: (id: string | null) => HTMLAttributes<HTMLElement>;
}) {
  const [abiertas, setAbiertas] = useState<ReadonlySet<string>>(new Set());

  // La carpeta en la que está siempre se ve.
  useEffect(() => {
    const ruta = rutaCarpeta(arbol, actual).map((c) => c.id);
    setAbiertas((a) => (ruta.every((id) => a.has(id)) ? a : new Set([...a, ...ruta])));
  }, [arbol, actual]);

  function rama(padre: string | null, nivel: number) {
    return (arbol.subcarpetas.get(padre) ?? []).map((c) => {
      const abierta = abiertas.has(c.id);
      const conHijas = arbol.subcarpetas.has(c.id);
      const Icono = c.id === actual ? FolderOpen : Folder;
      return (
        <li key={c.id}>
          <div
            {...destino(c.id)}
            className={cn(
              "flex items-center rounded-md text-sm data-[sobre]:bg-sky-200 data-[sobre]:text-sky-950",
              c.id === actual ? "bg-sky-100 font-semibold text-sky-950" : "hover:bg-accent",
              c.oculta && "opacity-50",
            )}
            style={{ paddingLeft: nivel * 14 }}
          >
            <button
              type="button"
              onClick={() =>
                setAbiertas((a) => {
                  const n = new Set(a);
                  if (!n.delete(c.id)) n.add(c.id);
                  return n;
                })
              }
              aria-label={`${abierta ? "Plegar" : "Desplegar"} ${c.nombre}`}
              aria-expanded={abierta}
              className={cn("shrink-0 p-1.5 text-muted-foreground", !conHijas && "invisible")}
            >
              <ChevronRight className={cn("h-3.5 w-3.5", abierta && "rotate-90")} />
            </button>
            <button
              type="button"
              onClick={() => onIr(c.id)}
              title={c.nombre}
              className="flex min-w-0 flex-1 items-center gap-2 py-1.5 pr-2 text-left"
            >
              <Icono className="h-4 w-4 shrink-0 text-sky-600" />
              <span className="truncate">{c.nombre}</span>
              <span className="ml-auto text-xs font-normal text-muted-foreground">
                {arbol.modelos.get(c.id)}
              </span>
            </button>
          </div>
          {abierta && conHijas && <ul>{rama(c.id, nivel + 1)}</ul>}
        </li>
      );
    });
  }

  return (
    <nav aria-label="Carpetas" className="space-y-0.5">
      <button
        type="button"
        onClick={() => onIr(null)}
        {...destino(null)}
        className={cn(
          "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm data-[sobre]:bg-sky-200",
          actual === null ? "bg-sky-100 font-semibold text-sky-950" : "hover:bg-accent",
        )}
      >
        <LibraryBig className="h-4 w-4 shrink-0 text-sky-600" />
        Catálogo
      </button>
      <ul className="space-y-0.5">{rama(null, 0)}</ul>
    </nav>
  );
}
