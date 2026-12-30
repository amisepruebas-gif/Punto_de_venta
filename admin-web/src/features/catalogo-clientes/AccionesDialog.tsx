import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  agregarEtiquetas,
  etiquetasUsadas,
  normalizarEtiqueta,
  type ArticuloCatalogo,
  type CarpetaCatalogo,
} from "@shared";
import { EtiquetasCatalogo, useEtiquetas } from "./EtiquetasCatalogo";
import { ErrorModal, Modal } from "./Modal";
import { SelectCarpeta, SelectCategoria } from "./campos";
import {
  borrarDelCatalogo,
  guardarCambios,
  moverEnCatalogo,
  textoError,
  todoDe,
  type CambioCatalogo,
  type CatalogoAdmin,
} from "./catalogoService";

export type AccionCatalogo = "mover" | "categoria" | "etiquetas" | "borrar";

const TITULO: Record<AccionCatalogo, string> = {
  mover: "Mover",
  categoria: "Cambiar categoría",
  etiquetas: "Etiquetas",
  borrar: "¿Borrar?",
};

/** «2 carpetas y 38 modelos». */
export function textoCuantos(carpetas: number, modelos: number): string {
  const partes = [
    carpetas > 0 && `${carpetas.toLocaleString("es-MX")} ${carpetas === 1 ? "carpeta" : "carpetas"}`,
    modelos > 0 && `${modelos.toLocaleString("es-MX")} ${modelos === 1 ? "modelo" : "modelos"}`,
  ].filter(Boolean);
  return partes.join(" y ");
}

/** Hace lo mismo a todo lo seleccionado. */
export function AccionesDialog({
  accion,
  negocioId,
  catalogo,
  ids,
  onListo,
  onCerrar,
}: {
  accion: AccionCatalogo;
  negocioId: string;
  catalogo: CatalogoAdmin;
  ids: readonly string[];
  onListo: () => void;
  onCerrar: () => void;
}) {
  const { arbol } = catalogo;
  const [destino, setDestino] = useState<string | null>(null);
  const [categoriaId, setCategoriaId] = useState("");
  const agregar = useEtiquetas();
  const [quitar, setQuitar] = useState<ReadonlySet<string>>(new Set());
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Lo seleccionado, y eso mismo con todo lo que tiene dentro.
  const { carpetas, articulos, todo } = useMemo(() => {
    const cs: CarpetaCatalogo[] = [];
    const as: ArticuloCatalogo[] = [];
    for (const id of ids) {
      const c = arbol.carpeta.get(id);
      const a = catalogo.articulo.get(id);
      if (c) cs.push(c);
      else if (a) as.push(a);
    }
    return { carpetas: cs, articulos: as, todo: todoDe(arbol, new Set(ids)) };
  }, [arbol, catalogo.articulo, ids]);
  const idsCarpetas = useMemo(() => carpetas.map((c) => c.id), [carpetas]);
  const sugerencias = useMemo(
    () => etiquetasUsadas([...catalogo.carpetas, ...catalogo.articulos]),
    [catalogo.carpetas, catalogo.articulos],
  );
  const puestas = useMemo(
    () => etiquetasUsadas([...carpetas, ...articulos]),
    [carpetas, articulos],
  );

  async function hacer() {
    if (accion === "mover") {
      await moverEnCatalogo(negocioId, arbol, ids, destino);
    } else if (accion === "categoria") {
      if (!categoriaId) throw new Error("Elige la categoría");
      await guardarCambios(
        negocioId,
        todo.articulos
          .filter((a) => a.categoriaId !== categoriaId)
          .map((a) => ({ articulo: a.id, cambios: { categoriaId } })),
      );
    } else if (accion === "etiquetas") {
      const conCambios = (actuales: string[]) =>
        agregarEtiquetas(
          actuales.filter((t) => !quitar.has(normalizarEtiqueta(t))),
          agregar.todas.join(","),
        );
      const cambios: CambioCatalogo[] = [
        ...carpetas.map((c) => ({
          carpeta: c.id,
          cambios: { etiquetas: conCambios(c.etiquetas ?? []) },
        })),
        ...articulos.map((a) => ({
          articulo: a.id,
          cambios: { etiquetas: conCambios(a.etiquetas ?? []) },
        })),
      ];
      await guardarCambios(negocioId, cambios);
    } else {
      await borrarDelCatalogo(negocioId, todo);
    }
  }

  async function confirmar() {
    setGuardando(true);
    setError(null);
    try {
      await hacer();
      onListo();
    } catch (e) {
      setError(textoError(e));
      setGuardando(false);
    }
  }

  const conDentro = accion === "borrar" || accion === "categoria";
  return (
    <Modal
      titulo={TITULO[accion]}
      detalle={
        conDentro
          ? textoCuantos(
              accion === "borrar" ? todo.carpetas.length : 0,
              todo.articulos.length,
            ) || "No hay modelos en lo que seleccionaste"
          : textoCuantos(carpetas.length, articulos.length)
      }
      onCerrar={onCerrar}
      ocupado={guardando}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void confirmar();
        }}
        className="space-y-4"
      >
        {accion === "mover" && (
          <div className="space-y-1.5">
            <Label htmlFor="mover-a">A esta carpeta</Label>
            <SelectCarpeta
              id="mover-a"
              valor={destino}
              onChange={setDestino}
              arbol={arbol}
              mueve={idsCarpetas}
            />
          </div>
        )}
        {accion === "categoria" && (
          <div className="space-y-1.5">
            <Label htmlFor="cambiar-categoria">Nueva categoría</Label>
            <SelectCategoria
              id="cambiar-categoria"
              valor={categoriaId}
              onChange={setCategoriaId}
              cobros={catalogo.cobros}
            />
          </div>
        )}
        {accion === "etiquetas" && (
          <>
            <div className="space-y-1.5">
              <Label>Agregar a todo lo seleccionado</Label>
              <EtiquetasCatalogo estado={agregar} sugerencias={sugerencias} />
            </div>
            {puestas.length > 0 && (
              <div className="space-y-1.5">
                <Label>Toca las que quieras quitar</Label>
                <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
                  {puestas.map((t) => {
                    const k = normalizarEtiqueta(t);
                    const fuera = quitar.has(k);
                    return (
                      <button
                        key={k}
                        type="button"
                        aria-pressed={fuera}
                        onClick={() =>
                          setQuitar((q) => {
                            const n = new Set(q);
                            if (!n.delete(k)) n.add(k);
                            return n;
                          })
                        }
                        className={cn(
                          "rounded-full px-2.5 py-0.5 text-sm",
                          fuera
                            ? "bg-destructive text-destructive-foreground line-through"
                            : "bg-sky-100 text-sky-900",
                        )}
                      >
                        {t}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
        {accion === "borrar" && (
          <p className="text-sm">
            No se puede deshacer. Los pedidos que ya te hicieron no cambian. Si solo quieres que
            los clientes no lo vean, mejor ocúltalo.
          </p>
        )}

        <ErrorModal>{error}</ErrorModal>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onCerrar} disabled={guardando}>
            Cancelar
          </Button>
          <Button
            type="submit"
            variant={accion === "borrar" ? "destructive" : "default"}
            disabled={
              guardando ||
              (accion === "categoria" && todo.articulos.length === 0) ||
              (accion === "etiquetas" && agregar.todas.length === 0 && quitar.size === 0)
            }
          >
            {guardando
              ? accion === "borrar"
                ? "Borrando…"
                : "Guardando…"
              : accion === "borrar"
                ? "Sí, borrar"
                : accion === "mover"
                  ? "Mover aquí"
                  : "Guardar"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
