import {
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
  type DragEvent,
  type HTMLAttributes,
  type MouseEvent,
} from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ChevronRight,
  Eye,
  EyeOff,
  FolderInput,
  FolderPlus,
  FolderUp,
  ImageUp,
  Pencil,
  Search,
  Tag,
  Tags,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useNegocio } from "@/hooks/useNegocio";
import {
  AccionesDialog,
  textoCuantos,
  type AccionCatalogo,
} from "@/features/catalogo-clientes/AccionesDialog";
import { ArbolCarpetas } from "@/features/catalogo-clientes/ArbolCarpetas";
import { ArticuloDialog } from "@/features/catalogo-clientes/ArticuloDialog";
import { CarpetaDialog } from "@/features/catalogo-clientes/CarpetaDialog";
import { CarpetaVidrio } from "@/features/catalogo-clientes/CarpetaVidrio";
import { SubirDialog } from "@/features/catalogo-clientes/SubirDialog";
import { textoRuta } from "@/features/catalogo-clientes/campos";
import {
  fotoCatalogo,
  guardarCambios,
  moverEnCatalogo,
  textoError,
  useCatalogo,
} from "@/features/catalogo-clientes/catalogoService";
import { deInput, deSoltado, type ArchivoSubir } from "@/features/catalogo-clientes/fotos";
import {
  conMayuscula,
  crearBuscador,
  nombreArticuloCatalogo,
  porQueNoSeVe,
  rutaCarpeta,
  soloCategoria,
  vistaCarpeta,
  type ArticuloCatalogo,
  type CarpetaCatalogo,
} from "@shared";

/** Filtro: los modelos que no les salen a los clientes. */
const NO_SE_VEN = "no-se-ven";
/** Modelos que se pintan de una vez; los demás, con «Ver más». */
const POR_PAGINA = 120;
/** Lo que se arrastra dentro de la página (no un archivo). */
const TIPO_ARRASTRE = "application/x-catalogo";

type Dialogo =
  | { tipo: "nueva" }
  | { tipo: "carpeta"; id: string }
  /** `lista`: los que se recorren, en el orden en que estaban al abrir. */
  | { tipo: "articulo"; id: string; lista: string[] }
  | { tipo: "subir"; archivos: ArchivoSubir[]; destinoId: string | null }
  | { tipo: AccionCatalogo; ids: string[] };

/**
 * Catálogo en línea de los clientes de mayoreo, como carpetas de Windows: se
 * entra con un clic, se arrastra para mover y se sueltan fotos o carpetas de
 * la computadora para subirlas.
 */
export function CatalogoPage() {
  const { negocioId } = useNegocio();
  const catalogo = useCatalogo();
  const { arbol, categorias } = catalogo;
  const [params, setParams] = useSearchParams();
  const pedida = params.get("c");
  const carpetaId = pedida && arbol.carpeta.has(pedida) ? pedida : null;

  const [texto, setTexto] = useState("");
  const consulta = useDeferredValue(texto);
  const [filtro, setFiltro] = useState("");
  const [cuantos, setCuantos] = useState(POR_PAGINA);
  const [seleccion, setSeleccion] = useState<ReadonlySet<string>>(new Set());
  const [ultimo, setUltimo] = useState<string | null>(null);
  const [dialogo, setDialogo] = useState<Dialogo | null>(null);
  const [sobre, setSobre] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // ---------- Qué se ve ----------

  const visible = useMemo(
    () => (filtro && filtro !== NO_SE_VEN ? soloCategoria(arbol, filtro) : arbol),
    [arbol, filtro],
  );
  const buscar = useMemo(
    () => crearBuscador(visible, (id) => categorias.get(id)?.nombre),
    [visible, categorias],
  );
  const noSeVen = useMemo(() => {
    const m = new Map<string, string>();
    for (const a of catalogo.articulos) {
      const porque = porQueNoSeVe(a, arbol, categorias);
      if (porque) m.set(a.id, porque);
    }
    return m;
  }, [catalogo.articulos, arbol, categorias]);
  const sinCategoria = [...noSeVen.values()].filter((p) => /categoría/i.test(p)).length;

  /** `resultados`: vienen de todo el catálogo, no de la carpeta abierta. */
  const { carpetas, articulos, resultados } = useMemo((): {
    carpetas: CarpetaCatalogo[];
    articulos: ArticuloCatalogo[];
    resultados: boolean;
  } => {
    const r = buscar(consulta);
    if (filtro === NO_SE_VEN) {
      const lista = r ? r.articulos : catalogo.articulos;
      return { carpetas: [], articulos: lista.filter((a) => noSeVen.has(a.id)), resultados: true };
    }
    if (r) return { ...r, resultados: true };
    return {
      carpetas: visible.subcarpetas.get(carpetaId) ?? [],
      articulos: visible.articulos.get(carpetaId) ?? [],
      resultados: false,
    };
  }, [buscar, consulta, filtro, noSeVen, catalogo.articulos, visible, carpetaId]);
  const enOrden = useMemo(
    () => [...carpetas.map((c) => c.id), ...articulos.map((a) => a.id)],
    [carpetas, articulos],
  );

  // Al cambiar de vista no queda seleccionado algo que ya no está en pantalla.
  useEffect(() => {
    setSeleccion(new Set());
    setUltimo(null);
    setCuantos(POR_PAGINA);
  }, [carpetaId, consulta, filtro]);
  const elegidos = enOrden.filter((id) => seleccion.has(id));

  function irA(id: string | null) {
    setTexto("");
    if (filtro === NO_SE_VEN) setFiltro("");
    setParams(id ? { c: id } : {});
  }

  // ---------- Seleccionar ----------

  function elegir(id: string, hasta: boolean) {
    const n = new Set(seleccion);
    if (hasta && ultimo) {
      const [a, b] = [enOrden.indexOf(ultimo), enOrden.indexOf(id)].sort((x, y) => x - y);
      for (const x of enOrden.slice(Math.max(0, a!), b! + 1)) n.add(x);
    } else if (!n.delete(id)) n.add(id);
    setSeleccion(n);
    setUltimo(id);
  }

  /** Clic abre; con Ctrl o Mayúsculas selecciona, como en Windows. */
  function alClic(e: MouseEvent, id: string, abrir: () => void) {
    if (e.ctrlKey || e.metaKey || e.shiftKey) elegir(id, e.shiftKey);
    else abrir();
  }

  // ---------- Arrastrar ----------

  async function intentar(accion: () => Promise<unknown>) {
    setError(null);
    try {
      await accion();
      setSeleccion(new Set());
    } catch (e) {
      setError(textoError(e));
    }
  }

  function alArrastrar(e: DragEvent, id: string) {
    const ids = seleccion.has(id) ? elegidos : [id];
    e.dataTransfer.setData(TIPO_ARRASTRE, JSON.stringify(ids));
    e.dataTransfer.effectAllowed = "move";
  }

  /** Para que una carpeta (o el fondo) reciba lo que se le suelta. */
  function destino(id: string | null, clave = id ?? "inicio"): HTMLAttributes<HTMLElement> {
    return {
      "data-sobre": sobre === clave ? "" : undefined,
      onDragOver: (e) => {
        const { types } = e.dataTransfer;
        const deAqui = types.includes(TIPO_ARRASTRE);
        // El fondo solo recibe archivos: lo de aquí ya está ahí.
        if (!types.includes("Files") && !(deAqui && clave !== "fondo")) return;
        e.preventDefault();
        e.stopPropagation();
        if (sobre !== clave) setSobre(clave);
      },
      onDragLeave: (e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setSobre((s) => (s === clave ? null : s));
        }
      },
      onDrop: (e) => {
        e.preventDefault();
        e.stopPropagation();
        setSobre(null);
        const ids = e.dataTransfer.getData(TIPO_ARRASTRE);
        if (ids) {
          if (negocioId && clave !== "fondo") {
            void intentar(() =>
              moverEnCatalogo(negocioId, arbol, JSON.parse(ids) as string[], id),
            );
          }
        } else {
          void deSoltado(e.dataTransfer).then(
            (a) => subir(a, id),
            (err) => setError(textoError(err)),
          );
        }
      },
    } as HTMLAttributes<HTMLElement>;
  }

  function subir(archivos: ArchivoSubir[], destinoId: string | null) {
    if (archivos.length === 0) {
      setError("Ahí no hay fotos.");
      return;
    }
    setError(null);
    const porRuta = new Intl.Collator("es", { numeric: true }).compare;
    setDialogo({
      tipo: "subir",
      archivos: [...archivos].sort((a, b) => porRuta(a.ruta, b.ruta)),
      destinoId,
    });
  }

  const botonSubir = (completa: boolean) => (
    <Button asChild variant={completa ? "outline" : "default"} className={cn(completa && "hidden sm:inline-flex")}>
      <label className="cursor-pointer">
        {completa ? <FolderUp className="mr-2 h-4 w-4" /> : <ImageUp className="mr-2 h-4 w-4" />}
        {completa ? "Subir carpeta" : "Subir fotos"}
        <input
          type="file"
          multiple
          className="sr-only"
          data-subir={completa ? "carpeta" : "fotos"}
          {...(completa ? { webkitdirectory: "" } : { accept: "image/*" })}
          onChange={(e) => {
            const archivos = deInput(e.target.files);
            e.target.value = "";
            subir(archivos, carpetaId);
          }}
        />
      </label>
    </Button>
  );

  // ---------- Pantalla ----------

  if (!negocioId || catalogo.loading) {
    return <p className="p-6 text-sm text-muted-foreground">Cargando…</p>;
  }
  if (catalogo.error) {
    return (
      <p role="alert" className="p-6 text-sm text-destructive">
        No se pudo abrir el catálogo: {catalogo.error}
      </p>
    );
  }

  const ruta = rutaCarpeta(arbol, carpetaId);
  const actual = ruta[ruta.length - 1];
  const todosOcultos = elegidos.every(
    (id) => arbol.carpeta.get(id)?.oculta ?? catalogo.articulo.get(id)?.oculto,
  );

  function alternarOcultos() {
    void intentar(() =>
      guardarCambios(
        negocioId!,
        elegidos.map((id) =>
          arbol.carpeta.has(id)
            ? { carpeta: id, cambios: { oculta: !todosOcultos } }
            : { articulo: id, cambios: { oculto: !todosOcultos } },
        ),
      ),
    );
  }

  const casilla = (id: string, nombre: string) => (
    <label
      className={cn(
        "absolute left-0 top-0 z-10 cursor-pointer p-2",
        // En la computadora sale al pasar encima; con dedo siempre está.
        elegidos.length === 0 &&
          "[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:focus-within:opacity-100 [@media(hover:hover)]:group-hover:opacity-100",
      )}
    >
      <Checkbox
        checked={seleccion.has(id)}
        onChange={(e) => elegir(id, (e.nativeEvent as globalThis.MouseEvent).shiftKey)}
        aria-label={`Seleccionar ${nombre}`}
        className="block h-5 w-5 cursor-pointer accent-sky-600 shadow"
      />
    </label>
  );
  const insignia = (t: string) => (
    <span className="rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-medium text-white">
      {t}
    </span>
  );
  const abierto = dialogo?.tipo === "articulo" ? catalogo.articulo.get(dialogo.id) : undefined;

  return (
    <div className="flex min-h-full flex-col">
      <div className="space-y-3 border-b p-4 md:p-6 md:pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="mr-auto">
            <h1 className="text-2xl font-semibold">Catálogo</h1>
            <p className="text-sm text-muted-foreground">
              Lo que ven tus clientes de mayoreo en su catálogo en línea.
            </p>
          </div>
          <Button type="button" variant="outline" onClick={() => setDialogo({ tipo: "nueva" })}>
            <FolderPlus className="mr-2 h-4 w-4" />
            Nueva carpeta
          </Button>
          {botonSubir(true)}
          {botonSubir(false)}
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-[14rem] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder="Buscar por nombre, etiqueta, carpeta o categoría"
              aria-label="Buscar en el catálogo"
              className="pl-9"
            />
          </div>
          <select
            value={filtro}
            onChange={(e) => setFiltro(e.target.value)}
            aria-label="Filtrar"
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="">Todas las categorías</option>
            {catalogo.cobros.map((c) => (
              <option key={c.id} value={c.id}>
                {conMayuscula(c.nombre)}
              </option>
            ))}
            <option value={NO_SE_VEN}>No les salen a los clientes ({noSeVen.size})</option>
          </select>
        </div>
        {catalogo.cobros.length === 0 && (
          <p className="rounded-md bg-amber-500/10 px-3 py-2 text-sm text-amber-950">
            Primero crea tus categorías con su precio en{" "}
            <Link to="/cobros-especiales" className="font-medium underline">
              Cobros especiales
            </Link>
            .
          </p>
        )}
        {sinCategoria > 0 && filtro !== NO_SE_VEN && (
          <p className="rounded-md bg-amber-500/10 px-3 py-2 text-sm text-amber-950">
            {textoCuantos(0, sinCategoria)} no {sinCategoria === 1 ? "les sale" : "les salen"} a los
            clientes: su categoría está apagada o se borró.{" "}
            <button
              type="button"
              className="font-medium underline"
              onClick={() => {
                setTexto("");
                setFiltro(NO_SE_VEN);
              }}
            >
              Verlos
            </button>
          </p>
        )}
        {error && (
          <p
            role="alert"
            className="flex items-start justify-between gap-2 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {error}
            <button type="button" onClick={() => setError(null)} aria-label="Cerrar aviso">
              <X className="h-4 w-4" />
            </button>
          </p>
        )}
      </div>

      <div className="flex flex-1">
        {arbol.carpeta.size > 0 && (
          <aside className="hidden w-60 shrink-0 border-r p-3 lg:block">
            <div className="sticky top-3 max-h-[calc(100dvh-2rem)] overflow-y-auto">
              <ArbolCarpetas arbol={visible} actual={carpetaId} onIr={irA} destino={destino} />
            </div>
          </aside>
        )}

        <section
          {...destino(carpetaId, "fondo")}
          className="flex min-w-0 flex-1 flex-col p-4 data-[sobre]:bg-sky-50 data-[sobre]:outline-dashed data-[sobre]:outline-2 data-[sobre]:-outline-offset-8 data-[sobre]:outline-sky-400 md:px-6"
        >
          <div className="mb-4 flex min-h-8 flex-wrap items-center gap-x-1 gap-y-2 text-sm">
            {resultados ? (
              <span className="font-medium">
                {textoCuantos(carpetas.length, articulos.length) || "Sin resultados"}
              </span>
            ) : (
              <nav aria-label="Ruta" className="flex flex-wrap items-center">
                {[null, ...ruta].map((c, i) => (
                  <span key={c?.id ?? "inicio"} className="flex items-center">
                    {i > 0 && <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                    <button
                      type="button"
                      onClick={() => irA(c?.id ?? null)}
                      {...destino(c?.id ?? null, `ruta-${c?.id ?? "inicio"}`)}
                      aria-current={i === ruta.length ? "page" : undefined}
                      className={cn(
                        "rounded px-1.5 py-1 hover:bg-accent data-[sobre]:bg-sky-200",
                        i === ruta.length ? "font-semibold" : "text-muted-foreground",
                      )}
                    >
                      {c?.nombre ?? "Catálogo"}
                    </button>
                  </span>
                ))}
              </nav>
            )}
            {actual && !resultados && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8"
                onClick={() => setDialogo({ tipo: "carpeta", id: actual.id })}
              >
                <Pencil className="mr-1.5 h-3.5 w-3.5" />
                Editar carpeta
              </Button>
            )}
            {actual?.oculta && !resultados && insignia("Oculta")}
            {enOrden.length > 0 && elegidos.length < enOrden.length && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="ml-auto h-8"
                onClick={() => setSeleccion(new Set(enOrden))}
              >
                Seleccionar todo
              </Button>
            )}
          </div>

          {carpetas.length > 0 && (
            <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))]">
              {carpetas.map((c) => {
                const n = visible.modelos.get(c.id) ?? 0;
                const hijas = visible.subcarpetas.get(c.id)?.length ?? 0;
                return (
                  <div
                    key={c.id}
                    data-carpeta={c.nombre}
                    draggable
                    onDragStart={(e) => alArrastrar(e, c.id)}
                    {...destino(c.id)}
                    className={cn(
                      "group relative rounded-xl p-1 data-[sobre]:bg-sky-200",
                      seleccion.has(c.id) && "bg-sky-100 ring-2 ring-sky-500",
                    )}
                  >
                    {casilla(c.id, c.nombre)}
                    <button
                      type="button"
                      onClick={(e) => alClic(e, c.id, () => irA(c.id))}
                      aria-label={`Abrir ${c.nombre}`}
                      className={cn("block w-full", c.oculta && "opacity-50")}
                    >
                      <CarpetaVidrio
                        nombre={c.nombre}
                        detalle={textoCuantos(hijas, n) || "Vacía"}
                        imagen={c.imagen && fotoCatalogo(negocioId, c.imagen)}
                        fotos={vistaCarpeta(visible, c.id).map((a) =>
                          fotoCatalogo(negocioId, a.foto),
                        )}
                      />
                    </button>
                    <div className="absolute right-1 top-0 flex items-center gap-1">
                      {c.oculta && insignia("Oculta")}
                      <button
                        type="button"
                        onClick={() => setDialogo({ tipo: "carpeta", id: c.id })}
                        aria-label={`Editar ${c.nombre}`}
                        className="rounded-full bg-card p-1.5 text-muted-foreground shadow hover:text-foreground"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="mt-1 truncate px-1 text-xs text-muted-foreground">
                      {resultados && c.padreId ? `${textoRuta(arbol, c.padreId)} ` : ""}
                      {(c.etiquetas ?? []).map((t) => `#${t}`).join(" ")}
                    </p>
                  </div>
                );
              })}
            </div>
          )}

          {articulos.length > 0 && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))]">
              {articulos.slice(0, cuantos).map((a) => {
                const categoria = categorias.get(a.categoriaId)?.nombre;
                const nombre = nombreArticuloCatalogo(a, categoria && conMayuscula(categoria));
                const porque = noSeVen.get(a.id);
                return (
                  <div
                    key={a.id}
                    data-articulo={nombre}
                    draggable
                    onDragStart={(e) => alArrastrar(e, a.id)}
                    className={cn(
                      "group relative rounded-xl p-1 [contain-intrinsic-size:auto_13rem] [content-visibility:auto]",
                      seleccion.has(a.id) && "bg-sky-100 ring-2 ring-sky-500",
                    )}
                  >
                    {casilla(a.id, nombre)}
                    <button
                      type="button"
                      onClick={(e) =>
                        alClic(e, a.id, () =>
                          setDialogo({
                            tipo: "articulo",
                            id: a.id,
                            lista: articulos.map((x) => x.id),
                          }),
                        )
                      }
                      aria-label={`Editar ${nombre}`}
                      className="block w-full text-left"
                    >
                      <img
                        src={fotoCatalogo(negocioId, a.foto)}
                        alt=""
                        loading="lazy"
                        draggable={false}
                        className={cn(
                          "aspect-square w-full rounded-lg bg-muted object-cover",
                          porque && "opacity-50",
                        )}
                      />
                      <span className="mt-1.5 block truncate text-sm font-medium">{nombre}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {a.nombre && categoria ? conMayuscula(categoria) : ""}
                        {(a.etiquetas ?? []).map((t) => ` #${t}`).join("")}
                      </span>
                      {resultados && (
                        <span className="block truncate text-xs text-muted-foreground">
                          {textoRuta(arbol, a.carpetaId)}
                        </span>
                      )}
                    </button>
                    {porque && (
                      <span className="pointer-events-none absolute right-2 top-2">
                        {insignia(porque)}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {articulos.length > cuantos && (
            <Button
              type="button"
              variant="outline"
              className="mx-auto mt-6"
              onClick={() => setCuantos((n) => n + POR_PAGINA)}
            >
              Ver más ({(articulos.length - cuantos).toLocaleString("es-MX")})
            </Button>
          )}

          {enOrden.length === 0 && (
            <div className="flex flex-1 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed py-16 text-center">
              <p className="font-medium">
                {resultados || filtro ? "Aquí no hay nada con eso" : "Esta carpeta está vacía"}
              </p>
              {!resultados && !filtro && (
                <p className="px-6 text-sm text-muted-foreground">
                  Suelta aquí tus fotos o una carpeta completa de la computadora.
                </p>
              )}
            </div>
          )}

          {elegidos.length > 0 && (
            <div className="sticky bottom-3 z-20 mt-auto pt-6">
              <div
                role="toolbar"
                aria-label="Lo seleccionado"
                className="mx-auto flex w-fit max-w-full flex-wrap items-center justify-center gap-1 rounded-xl border bg-card p-1.5 shadow-lg"
              >
                <span className="px-2 text-sm font-medium">
                  {elegidos.length.toLocaleString("es-MX")}{" "}
                  {elegidos.length === 1 ? "seleccionado" : "seleccionados"}
                </span>
                {(
                  [
                    ["mover", "Mover", FolderInput],
                    ["etiquetas", "Etiquetas", Tags],
                    ["categoria", "Categoría", Tag],
                  ] as const
                ).map(([tipo, t, Icono]) => (
                  <Button
                    key={tipo}
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setDialogo({ tipo, ids: elegidos })}
                  >
                    <Icono className="mr-1.5 h-4 w-4" />
                    {t}
                  </Button>
                ))}
                <Button type="button" variant="ghost" size="sm" onClick={alternarOcultos}>
                  {todosOcultos ? (
                    <Eye className="mr-1.5 h-4 w-4" />
                  ) : (
                    <EyeOff className="mr-1.5 h-4 w-4" />
                  )}
                  {todosOcultos ? "Mostrar" : "Ocultar"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-destructive hover:text-destructive"
                  onClick={() => setDialogo({ tipo: "borrar", ids: elegidos })}
                >
                  <Trash2 className="mr-1.5 h-4 w-4" />
                  Borrar
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9"
                  onClick={() => setSeleccion(new Set())}
                  aria-label="Quitar la selección"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </section>
      </div>

      {dialogo?.tipo === "nueva" && (
        <CarpetaDialog
          negocioId={negocioId}
          catalogo={catalogo}
          padreId={carpetaId}
          onCerrar={() => setDialogo(null)}
        />
      )}
      {dialogo?.tipo === "carpeta" && arbol.carpeta.has(dialogo.id) && (
        <CarpetaDialog
          negocioId={negocioId}
          catalogo={catalogo}
          carpeta={arbol.carpeta.get(dialogo.id)}
          padreId={arbol.padre.get(dialogo.id) ?? null}
          onBorrar={() => setDialogo({ tipo: "borrar", ids: [dialogo.id] })}
          onCerrar={() => setDialogo(null)}
        />
      )}
      {dialogo?.tipo === "articulo" &&
        abierto &&
        (() => {
          const lista = dialogo.lista.filter((id) => catalogo.articulo.has(id));
          const i = lista.indexOf(abierto.id);
          return (
            <ArticuloDialog
              key={abierto.id}
              negocioId={negocioId}
              catalogo={catalogo}
              articulo={abierto}
              posicion={`${i + 1} de ${lista.length}`}
              anterior={lista[i - 1] ?? null}
              siguiente={lista[i + 1] ?? null}
              onIr={(id) => setDialogo({ ...dialogo, id })}
              onBorrar={() => setDialogo({ tipo: "borrar", ids: [abierto.id] })}
              onCerrar={() => setDialogo(null)}
            />
          );
        })()}
      {dialogo?.tipo === "subir" && (
        <SubirDialog
          negocioId={negocioId}
          catalogo={catalogo}
          archivos={dialogo.archivos}
          destinoId={dialogo.destinoId}
          onCerrar={() => setDialogo(null)}
        />
      )}
      {dialogo && "ids" in dialogo && (
        <AccionesDialog
          accion={dialogo.tipo}
          negocioId={negocioId}
          catalogo={catalogo}
          ids={dialogo.ids}
          onListo={() => {
            setSeleccion(new Set());
            setDialogo(null);
          }}
          onCerrar={() => setDialogo(null)}
        />
      )}
    </div>
  );
}
