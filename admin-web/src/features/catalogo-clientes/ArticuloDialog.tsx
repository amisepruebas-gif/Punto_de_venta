import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, ImagePlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ImageLightbox } from "@/components/ImageLightbox";
import { MAX_NOMBRE_CATALOGO, etiquetasUsadas, type ArticuloCatalogo } from "@shared";
import { EtiquetasCatalogo, useEtiquetas } from "./EtiquetasCatalogo";
import { ErrorModal, Modal } from "./Modal";
import { SelectCarpeta, SelectCategoria, useVistaArchivo } from "./campos";
import {
  borrarFotoGrande,
  fotoCatalogo,
  guardarCambios,
  textoError,
  type CatalogoAdmin,
} from "./catalogoService";
import { subirFotoCatalogo } from "./fotos";

/**
 * Edita un modelo. Con `anterior` y `siguiente` se recorren los de la lista
 * sin cerrar: Enter guarda y pasa al que sigue, para nombrar muchos seguidos.
 */
export function ArticuloDialog({
  negocioId,
  catalogo,
  articulo,
  posicion,
  anterior,
  siguiente,
  onIr,
  onBorrar,
  onCerrar,
}: {
  negocioId: string;
  catalogo: CatalogoAdmin;
  articulo: ArticuloCatalogo;
  /** «3 de 38». */
  posicion: string;
  anterior: string | null;
  siguiente: string | null;
  onIr: (id: string) => void;
  onBorrar: () => void;
  onCerrar: () => void;
}) {
  const [nombre, setNombre] = useState(articulo.nombre);
  const [categoriaId, setCategoriaId] = useState(articulo.categoriaId);
  const [carpetaId, setCarpetaId] = useState(articulo.carpetaId);
  const etiquetas = useEtiquetas(articulo.etiquetas);
  const [oculto, setOculto] = useState(articulo.oculto ?? false);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [ampliada, setAmpliada] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const vistaArchivo = useVistaArchivo(archivo);
  const foto = vistaArchivo ?? fotoCatalogo(negocioId, articulo.foto, "grande");
  const sugerencias = useMemo(
    () => etiquetasUsadas([...catalogo.carpetas, ...catalogo.articulos]),
    [catalogo.carpetas, catalogo.articulos],
  );

  /** Guarda (si algo cambió) y sigue: al modelo `ir` o, sin él, cierra. */
  async function guardar(ir: string | null) {
    const seguir = () => (ir ? onIr(ir) : onCerrar());
    const limpio = nombre.replace(/\s+/g, " ").trim();
    if (!catalogo.categorias.has(categoriaId)) {
      setError("Elige la categoría: de ahí sale el precio.");
      return;
    }
    const igual =
      !archivo &&
      limpio === articulo.nombre &&
      categoriaId === articulo.categoriaId &&
      carpetaId === articulo.carpetaId &&
      oculto === (articulo.oculto ?? false) &&
      etiquetas.todas.join("\n") === (articulo.etiquetas ?? []).join("\n");
    if (igual) {
      seguir();
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      const nueva = archivo ? await subirFotoCatalogo(negocioId, archivo) : null;
      await guardarCambios(negocioId, [
        {
          articulo: articulo.id,
          cambios: {
            nombre: limpio,
            categoriaId,
            carpetaId,
            etiquetas: etiquetas.todas,
            oculto,
            ...(nueva && { foto: nueva }),
          },
        },
      ]);
      if (nueva) await borrarFotoGrande(negocioId, articulo.foto);
      seguir();
    } catch (e) {
      setError(textoError(e));
      setGuardando(false);
    }
  }

  const flecha = (id: string | null, texto: string, Icono: typeof ChevronLeft) => (
    <Button
      type="button"
      variant="outline"
      size="icon"
      disabled={!id || guardando}
      onClick={() => id && void guardar(id)}
      aria-label={texto}
      className="h-8 w-8"
    >
      <Icono className="h-4 w-4" />
    </Button>
  );

  return (
    <Modal
      titulo="Editar modelo"
      onCerrar={() => {
        if (!ampliada) onCerrar();
      }}
      ocupado={guardando}
      ancho="sm:max-w-3xl"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void guardar(siguiente);
        }}
        className="space-y-4"
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setAmpliada(true)}
              aria-label="Ampliar la foto"
              className="mx-auto block aspect-square w-full max-w-[16rem] overflow-hidden rounded-lg bg-muted sm:max-w-none"
            >
              <img src={foto} alt="" className="h-full w-full object-contain" />
            </button>
            <div className="flex items-center justify-between gap-2">
              <Button type="button" variant="outline" size="sm" asChild>
                <label className="cursor-pointer">
                  <ImagePlus className="mr-2 h-4 w-4" />
                  Cambiar foto
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) setArchivo(f);
                      e.target.value = "";
                    }}
                  />
                </label>
              </Button>
              <div className="flex items-center gap-2">
                {flecha(anterior, "Guardar e ir al anterior", ChevronLeft)}
                <span className="text-sm tabular-nums text-muted-foreground">{posicion}</span>
                {flecha(siguiente, "Guardar e ir al siguiente", ChevronRight)}
              </div>
            </div>
          </div>

          <div className="min-w-0 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="articulo-nombre">Nombre (opcional)</Label>
              <Input
                id="articulo-nombre"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                maxLength={MAX_NOMBRE_CATALOGO}
                placeholder="Ej. Gato naranja"
                // En el teléfono abriría el teclado encima de la foto.
                autoFocus={window.matchMedia("(hover: hover)").matches}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="articulo-categoria">Categoría</Label>
              <SelectCategoria
                id="articulo-categoria"
                valor={categoriaId}
                onChange={setCategoriaId}
                cobros={catalogo.cobros}
              />
              <p className="text-xs text-muted-foreground">
                Es el precio de siempre. Quien tiene su propio precio ve el suyo.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label>Etiquetas</Label>
              <EtiquetasCatalogo
                estado={etiquetas}
                sugerencias={sugerencias}
                placeholder="Ej. michi, naranja"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="articulo-carpeta">Carpeta</Label>
              <SelectCarpeta
                id="articulo-carpeta"
                valor={carpetaId}
                onChange={setCarpetaId}
                arbol={catalogo.arbol}
              />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={oculto} onChange={(e) => setOculto(e.target.checked)} />
              Ocultar a los clientes
            </label>
          </div>
        </div>

        <ErrorModal>{error}</ErrorModal>
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={onBorrar}
            disabled={guardando}
            className="mr-auto text-destructive hover:text-destructive"
          >
            <Trash2 className="mr-2 h-4 w-4" />
            Borrar
          </Button>
          {siguiente && (
            <Button
              type="button"
              variant="outline"
              onClick={() => void guardar(null)}
              disabled={guardando}
            >
              Guardar y cerrar
            </Button>
          )}
          <Button type="submit" disabled={guardando}>
            {guardando ? "Guardando…" : siguiente ? "Guardar y siguiente" : "Guardar"}
          </Button>
        </div>
      </form>
      <ImageLightbox src={ampliada ? foto : null} onClose={() => setAmpliada(false)} />
    </Modal>
  );
}
