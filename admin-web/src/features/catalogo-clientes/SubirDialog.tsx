import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { etiquetasUsadas, planCarpetas } from "@shared";
import { EtiquetasCatalogo, useEtiquetas } from "./EtiquetasCatalogo";
import { ErrorModal, Modal } from "./Modal";
import { SelectCategoria, textoRuta, useVistaArchivo } from "./campos";
import { textoError, type CatalogoAdmin } from "./catalogoService";
import type { ArchivoSubir } from "./fotos";
import { separarRepetidos, subirArchivos, type ErrorSubida } from "./subida";

const FOTOS_VISTA = 6;
const cuantas = (n: number, una: string, varias: string) =>
  `${n.toLocaleString("es-MX")} ${n === 1 ? una : varias}`;

function Miniatura({ archivo }: { archivo: File }) {
  const url = useVistaArchivo(archivo);
  return (
    <span className="aspect-square overflow-hidden rounded-md bg-muted">
      {url && <img src={url} alt="" className="h-full w-full object-cover" />}
    </span>
  );
}

/** Sube fotos sueltas o una carpeta completa, con una categoría para todas. */
export function SubirDialog({
  negocioId,
  catalogo,
  archivos,
  destinoId,
  onCerrar,
}: {
  negocioId: string;
  catalogo: CatalogoAdmin;
  archivos: readonly ArchivoSubir[];
  destinoId: string | null;
  onCerrar: () => void;
}) {
  const [categoriaId, setCategoriaId] = useState("");
  const etiquetas = useEtiquetas();
  // Lo que falta: al reintentar solo van las que fallaron.
  const [faltan, setFaltan] = useState(archivos);
  const [avance, setAvance] = useState<number | null>(null);
  const [fin, setFin] = useState<{ subidos: number; errores: ErrorSubida[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const detener = useRef(false);
  const subiendo = avance !== null;

  // Las que se van a subir se calculan antes de empezar, no mientras suben.
  const { nuevos, repetidos, carpetas } = useMemo(() => {
    const r = separarRepetidos(faltan, catalogo.arbol, destinoId);
    return {
      ...r,
      carpetas: planCarpetas(r.nuevos.map((a) => a.ruta), catalogo.arbol, destinoId).nuevas,
    };
  }, [faltan, catalogo.arbol, destinoId]);
  const total = useRef(0);
  const sugerencias = useMemo(
    () => etiquetasUsadas([...catalogo.carpetas, ...catalogo.articulos]),
    [catalogo.carpetas, catalogo.articulos],
  );

  useEffect(() => {
    if (!subiendo) return;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [subiendo]);

  async function subir() {
    if (!categoriaId) {
      setError("Elige la categoría: de ahí sale el precio.");
      return;
    }
    setError(null);
    detener.current = false;
    total.current = nuevos.length;
    setAvance(0);
    try {
      const r = await subirArchivos({
        negocioId,
        arbol: catalogo.arbol,
        destinoId,
        archivos: nuevos,
        categoriaId,
        etiquetas: etiquetas.todas,
        alAvanzar: setAvance,
        detenido: () => detener.current,
      });
      if (r.errores.length === 0 && r.sinSubir.length === 0) {
        onCerrar();
        return;
      }
      setFin((f) => ({ subidos: (f?.subidos ?? 0) + r.subidos, errores: r.errores }));
      setFaltan([...r.errores, ...r.sinSubir]);
    } catch (e) {
      setError(textoError(e));
    }
    setAvance(null);
  }

  return (
    <Modal
      titulo={
        faltan.length === 0
          ? "No hay fotos para subir"
          : `Subir ${cuantas(faltan.length, "foto", "fotos")}`
      }
      detalle={
        <>
          A «{textoRuta(catalogo.arbol, destinoId)}»
          {!subiendo &&
            carpetas.length > 0 &&
            `. Se ${carpetas.length === 1 ? "crea" : "crean"} ${cuantas(carpetas.length, "carpeta", "carpetas")}: ${carpetas
              .slice(0, 4)
              .map((c) => c.nombre)
              .join(", ")}${carpetas.length > 4 ? "…" : ""}`}
        </>
      }
      onCerrar={onCerrar}
      ocupado={subiendo}
    >
      {faltan.length > 0 && (
        <div className="grid grid-cols-6 gap-1.5">
          {faltan.slice(0, FOTOS_VISTA).map((a) => (
            <Miniatura key={a.ruta} archivo={a.archivo} />
          ))}
        </div>
      )}

      {fin && !subiendo && (
        <div className="space-y-1 rounded-md bg-amber-500/10 px-3 py-2 text-sm text-amber-950">
          <p className="font-medium">
            {fin.subidos > 0 && `Ya ${fin.subidos === 1 ? "subió" : "subieron"} ${fin.subidos}. `}
            {fin.errores.length > 0
              ? `No se ${fin.errores.length === 1 ? "pudo" : "pudieron"} ${cuantas(fin.errores.length, "foto", "fotos")}:`
              : `Faltan ${faltan.length}.`}
          </p>
          <ul className="max-h-32 space-y-0.5 overflow-y-auto text-xs">
            {fin.errores.map((e) => (
              <li key={e.ruta}>
                <b>{e.archivo.name}</b>: {e.motivo}
              </li>
            ))}
          </ul>
        </div>
      )}

      {subiendo ? (
        <div className="space-y-2" role="status">
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-sky-600 transition-[width]"
              style={{ width: `${(avance / Math.max(1, total.current)) * 100}%` }}
            />
          </div>
          <p className="text-sm">
            Subiendo {avance} de {total.current}. No cierres esta ventana.
          </p>
        </div>
      ) : (
        faltan.length > 0 && (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="subir-categoria">Categoría de todas</Label>
              <SelectCategoria
                id="subir-categoria"
                valor={categoriaId}
                onChange={setCategoriaId}
                cobros={catalogo.cobros}
              />
              <p className="text-xs text-muted-foreground">
                {catalogo.cobros.length === 0
                  ? "Aún no tienes: créalas en «Cobros especiales»."
                  : "Son tus cobros especiales. Luego puedes cambiarla en cada una."}
              </p>
            </div>
            <div className="space-y-1.5">
              <Label>Etiquetas para todas (opcional)</Label>
              <EtiquetasCatalogo
                estado={etiquetas}
                sugerencias={sugerencias}
                placeholder="Ej. mascota, tierno"
              />
            </div>
            {repetidos > 0 && (
              <p className="text-sm text-muted-foreground">
                {repetidos === 1
                  ? "1 ya estaba en su carpeta: no se repite."
                  : `${repetidos} ya estaban en su carpeta: no se repiten.`}
              </p>
            )}
          </>
        )
      )}

      <ErrorModal>{error}</ErrorModal>
      <div className="flex justify-end gap-2">
        {subiendo ? (
          <Button type="button" variant="outline" onClick={() => (detener.current = true)}>
            Detener
          </Button>
        ) : (
          <>
            <Button type="button" variant="outline" onClick={onCerrar}>
              {fin ? "Cerrar" : "Cancelar"}
            </Button>
            {faltan.length > 0 && (
              <Button type="button" onClick={() => void subir()} disabled={nuevos.length === 0}>
                {fin ? "Reintentar" : "Subir"} {nuevos.length.toLocaleString("es-MX")}
              </Button>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
