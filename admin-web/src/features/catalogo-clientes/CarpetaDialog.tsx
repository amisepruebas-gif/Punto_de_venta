import { useMemo, useState } from "react";
import { ImagePlus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  MAX_NOMBRE_CATALOGO,
  contenidoCarpeta,
  etiquetasUsadas,
  normalizarTexto,
  validarNombreCarpeta,
  vistaCarpeta,
  type CarpetaCatalogo,
} from "@shared";
import { CarpetaVidrio } from "./CarpetaVidrio";
import { EtiquetasCatalogo, useEtiquetas } from "./EtiquetasCatalogo";
import { ErrorModal, Modal } from "./Modal";
import { SelectCarpeta, useVistaArchivo } from "./campos";
import {
  crearCarpetas,
  fotoCatalogo,
  guardarCambios,
  nuevoIdCatalogo,
  textoError,
  type CatalogoAdmin,
} from "./catalogoService";
import { subirFotoCatalogo } from "./fotos";

/** Fotos de adentro que se ofrecen como imagen de la carpeta. */
const MAX_FOTOS_DENTRO = 30;

/** Crea una carpeta en `padreId` o edita `carpeta`. */
export function CarpetaDialog({
  negocioId,
  catalogo,
  carpeta,
  padreId: padreInicial,
  onBorrar,
  onCerrar,
}: {
  negocioId: string;
  catalogo: CatalogoAdmin;
  carpeta?: CarpetaCatalogo;
  padreId: string | null;
  onBorrar?: () => void;
  onCerrar: () => void;
}) {
  const { arbol } = catalogo;
  const [nombre, setNombre] = useState(carpeta?.nombre ?? "");
  const [padreId, setPadreId] = useState(padreInicial);
  const etiquetas = useEtiquetas(carpeta?.etiquetas);
  const [oculta, setOculta] = useState(carpeta?.oculta ?? false);
  const [imagen, setImagen] = useState(carpeta?.imagen ?? null);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const vistaArchivo = useVistaArchivo(archivo);
  const mueve = useMemo(() => (carpeta ? [carpeta.id] : []), [carpeta]);
  const sugerencias = useMemo(
    () => etiquetasUsadas([...catalogo.carpetas, ...catalogo.articulos]),
    [catalogo.carpetas, catalogo.articulos],
  );
  const dentro = useMemo(
    () => (carpeta ? contenidoCarpeta(arbol, carpeta.id).articulos.slice(0, MAX_FOTOS_DENTRO) : []),
    [arbol, carpeta],
  );
  const modelos = carpeta ? (arbol.modelos.get(carpeta.id) ?? 0) : 0;
  const imagenVista = vistaArchivo ?? (imagen && fotoCatalogo(negocioId, imagen));

  async function guardar() {
    const limpio = nombre.replace(/\s+/g, " ").trim();
    const problema =
      validarNombreCarpeta(limpio) ??
      ((arbol.subcarpetas.get(padreId) ?? []).some(
        (c) => c.id !== carpeta?.id && normalizarTexto(c.nombre) === normalizarTexto(limpio),
      )
        ? "Ya hay una carpeta con ese nombre ahí"
        : null);
    if (problema) {
      setError(problema);
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      const foto = archivo ? await subirFotoCatalogo(negocioId, archivo, ["mini"]) : imagen;
      const campos = {
        nombre: limpio,
        padreId,
        etiquetas: etiquetas.todas,
        imagen: foto,
        oculta,
      };
      if (carpeta) await guardarCambios(negocioId, [{ carpeta: carpeta.id, cambios: campos }]);
      else await crearCarpetas(negocioId, [{ id: nuevoIdCatalogo(negocioId), ...campos }]);
      onCerrar();
    } catch (e) {
      setError(textoError(e));
      setGuardando(false);
    }
  }

  return (
    <Modal
      titulo={carpeta ? "Editar carpeta" : "Nueva carpeta"}
      onCerrar={onCerrar}
      ocupado={guardando}
      ancho="sm:max-w-2xl"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void guardar();
        }}
        className="space-y-4"
      >
        <div className="grid gap-5 sm:grid-cols-[13rem_1fr]">
          <div className="space-y-2">
            <div className="mx-auto w-44 sm:w-full">
              <CarpetaVidrio
                nombre={nombre.trim() || "Sin nombre"}
                detalle={modelos ? `${modelos} ${modelos === 1 ? "modelo" : "modelos"}` : "Vacía"}
                imagen={imagenVista}
                fotos={
                  carpeta
                    ? vistaCarpeta(arbol, carpeta.id).map((a) => fotoCatalogo(negocioId, a.foto))
                    : []
                }
              />
            </div>
            <p className="text-center text-xs text-muted-foreground">Así la ve el cliente</p>
          </div>

          <div className="min-w-0 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="carpeta-nombre">Nombre</Label>
              <Input
                id="carpeta-nombre"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                maxLength={MAX_NOMBRE_CATALOGO}
                placeholder="Ej. Animales"
                autoFocus={!carpeta}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="carpeta-padre">Está en</Label>
              <SelectCarpeta
                id="carpeta-padre"
                valor={padreId}
                onChange={setPadreId}
                arbol={arbol}
                mueve={mueve}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Etiquetas</Label>
              <EtiquetasCatalogo
                estado={etiquetas}
                sugerencias={sugerencias}
                placeholder="Ej. gatito, michi, mascota"
              />
              <p className="text-xs text-muted-foreground">
                Si el cliente busca una, le sale esta carpeta y lo que tiene dentro.
              </p>
            </div>
            <div className="space-y-2">
              <Label>Imagen de la carpeta (opcional)</Label>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" asChild>
                  <label className="cursor-pointer">
                    <ImagePlus className="mr-2 h-4 w-4" />
                    {imagenVista ? "Cambiar imagen" : "Poner imagen"}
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
                {imagenVista && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setArchivo(null);
                      setImagen(null);
                    }}
                  >
                    <X className="mr-1 h-4 w-4" />
                    Quitar imagen
                  </Button>
                )}
              </div>
              {dentro.length > 0 && (
                <>
                  <p className="text-xs text-muted-foreground">O usa una de adentro:</p>
                  <div className="flex gap-1.5 overflow-x-auto p-1">
                    {dentro.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => {
                          setArchivo(null);
                          setImagen(a.foto);
                        }}
                        aria-label={`Usar la foto de ${a.nombre || "este modelo"}`}
                        aria-pressed={!archivo && imagen === a.foto}
                        className={cn(
                          "h-12 w-12 shrink-0 overflow-hidden rounded-md ring-sky-500",
                          !archivo && imagen === a.foto && "ring-2",
                        )}
                      >
                        <img
                          src={fotoCatalogo(negocioId, a.foto)}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                </>
              )}
              {!imagenVista && (
                <p className="text-xs text-muted-foreground">
                  Sin imagen se asoman 3 fotos de lo que tiene dentro.
                </p>
              )}
            </div>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={oculta} onChange={(e) => setOculta(e.target.checked)} />
              Ocultar a los clientes, con todo lo que tiene dentro
            </label>
          </div>
        </div>

        <ErrorModal>{error}</ErrorModal>
        <div className="flex flex-wrap justify-end gap-2">
          {onBorrar && (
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
          )}
          <Button type="button" variant="outline" onClick={onCerrar} disabled={guardando}>
            Cancelar
          </Button>
          <Button type="submit" disabled={guardando}>
            {guardando ? "Guardando…" : carpeta ? "Guardar" : "Crear carpeta"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
