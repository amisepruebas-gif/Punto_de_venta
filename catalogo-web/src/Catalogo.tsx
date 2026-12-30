import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ChevronRight, Search, X } from "lucide-react";
import {
  crearBuscador,
  rutaCarpeta,
  soloCategoria,
  vistaCarpeta,
  type ArticuloVista,
  type CarpetaVista,
} from "@shared";
import { CarpetaVidrio } from "./CarpetaVidrio";
import { Modelo } from "./Modelo";
import { cuantos, pesos, useDatos } from "./datos";
import type { Navegar, Ruta } from "./ruta";
import { Boton, Cantidad } from "./ui";

const POR_PAGINA = 60;
const INICIO: Ruta = { pestana: "catalogo" };

/** Carpetas y modelos, el buscador y el filtro por categoría. */
export function Catalogo({
  nav,
  categoriaId: elegida,
  onCategoria,
}: {
  nav: Navegar & { ruta: Ruta; vista: string };
  categoriaId: string | null;
  onCategoria: (id: string | null) => void;
}) {
  const { ruta, vista } = nav;
  const { arbol, categorias, cliente, foto, articulo } = useDatos();
  const categoria = elegida ? categorias.get(elegida) : undefined;
  const carpetaId =
    ruta.carpetaId && arbol.carpeta.has(ruta.carpetaId) ? ruta.carpetaId : null;

  const visible = useMemo(
    () => (categoria ? soloCategoria(arbol, categoria.id) : arbol),
    [arbol, categoria],
  );
  const buscar = useMemo(
    () => crearBuscador(visible, (id) => categorias.get(id)?.nombre),
    [visible, categorias],
  );
  const consulta = ruta.busqueda ?? "";
  const { carpetas, articulos, resultados } = useMemo((): {
    carpetas: CarpetaVista[];
    articulos: ArticuloVista[];
    resultados: boolean;
  } => {
    const r = buscar(consulta);
    if (r) return { ...r, resultados: true };
    return {
      carpetas: visible.subcarpetas.get(carpetaId) ?? [],
      articulos: visible.articulos.get(carpetaId) ?? [],
      resultados: false,
    };
  }, [buscar, consulta, visible, carpetaId]);

  const camino = rutaCarpeta(arbol, carpetaId);
  const actual = camino[camino.length - 1];
  const abierto = ruta.articuloId ? articulo.get(ruta.articuloId) : undefined;
  const abrirCarpeta = (id: string | null) =>
    nav.ir({ ...INICIO, carpetaId: id ?? undefined });
  const arriba = camino[camino.length - 2];

  return (
    <>
      <header className="sticky top-0 z-10 border-b border-borde bg-white/85 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-1 px-4">
          {actual && ruta.busqueda === undefined ? (
            <>
              <button
                type="button"
                onClick={() =>
                  nav.atras(
                    { ...INICIO, carpetaId: arriba?.id },
                    // Desde «Mi pedido» no regresa allá: sube de carpeta.
                    (antes) => antes.pestana === "catalogo",
                  )
                }
                aria-label="Regresar"
                className="-ml-3 p-3"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
              <h1 className="truncate text-lg font-bold">{actual.nombre}</h1>
            </>
          ) : (
            <>
              <img src="/logo.png" alt="AMISE" className="h-9" />
              <p className="ml-auto truncate pl-4 text-gris">
                Hola, {cliente.nombre.split(" ")[0]}
              </p>
            </>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-4 px-4 pt-4">
        <Buscador nav={nav} />

        {categorias.size > 1 && (
          <div
            role="group"
            aria-label="Categorías"
            className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:flex-wrap"
          >
            {[{ id: null, nombre: "Todas" }, ...categorias.values()].map((c) => {
              const activa = (categoria?.id ?? null) === c.id;
              return (
                <button
                  key={c.id ?? "todas"}
                  type="button"
                  aria-pressed={activa}
                  onClick={() => onCategoria(c.id)}
                  className={`min-h-10 shrink-0 rounded-full border px-4 text-sm font-medium ${
                    activa ? "border-azul bg-azul text-white" : "border-borde bg-white"
                  }`}
                >
                  {c.nombre}
                </button>
              );
            })}
          </div>
        )}

        {resultados ? (
          <p className="text-sm text-gris" role="status">
            {carpetas.length + articulos.length === 0
              ? `No encontramos «${consulta.trim()}»${categoria ? ` en ${categoria.nombre}` : ""}.`
              : [
                  carpetas.length > 0 && cuantos(carpetas.length, "carpeta", "carpetas"),
                  articulos.length > 0 && cuantos(articulos.length, "modelo", "modelos"),
                ]
                  .filter(Boolean)
                  .join(" y ")}
          </p>
        ) : (
          actual && (
            <nav aria-label="Dónde estás" className="flex flex-wrap items-center text-sm">
              {[null, ...camino].map((c, i) => (
                <span key={c?.id ?? "inicio"} className="flex min-w-0 items-center">
                  {i > 0 && <ChevronRight className="mx-0.5 h-4 w-4 shrink-0 text-gris" />}
                  {i === camino.length ? (
                    <b className="truncate">{c?.nombre}</b>
                  ) : (
                    <button
                      type="button"
                      onClick={() => abrirCarpeta(c?.id ?? null)}
                      className="truncate py-1 text-gris"
                    >
                      {c?.nombre ?? "Catálogo"}
                    </button>
                  )}
                </span>
              ))}
            </nav>
          )
        )}

        {carpetas.length > 0 && (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {carpetas.map((c) => (
              <button
                key={c.id}
                type="button"
                data-carpeta={c.nombre}
                onClick={() => abrirCarpeta(c.id)}
                className="block text-left transition active:scale-[0.97]"
              >
                <CarpetaVidrio
                  nombre={c.nombre}
                  detalle={cuantos(visible.modelos.get(c.id) ?? 0, "modelo", "modelos")}
                  imagen={c.imagen && foto(c.imagen)}
                  fotos={vistaCarpeta(visible, c.id).map((a) => foto(a.foto))}
                />
              </button>
            ))}
          </div>
        )}

        <Modelos
          // Al escribir en el buscador es la misma lista: las fotos no parpadean.
          key={resultados ? "resultados" : `${vista}|${categoria?.id}`}
          clave={`${vista}|${categoria?.id}`}
          articulos={articulos}
          onAbrir={(id) => nav.ir({ ...ruta, articuloId: id })}
        />

        {!resultados && carpetas.length + articulos.length === 0 && (
          <Vacio>
            {categoria ? (
              <>
                <p>Aquí no hay modelos de {categoria.nombre}.</p>
                <Boton suave onClick={() => (actual ? abrirCarpeta(null) : onCategoria(null))}>
                  {actual ? "Verlos en todo el catálogo" : "Ver todas"}
                </Boton>
              </>
            ) : (
              <p>{actual ? "Esta carpeta está vacía." : "Todavía no hay modelos. Vuelve pronto."}</p>
            )}
          </Vacio>
        )}
      </main>

      {abierto && (
        <Modelo
          key={abierto.id}
          articulo={abierto}
          lista={articulos}
          nav={nav}
          onCerrar={() => nav.atras({ ...ruta, articuloId: undefined })}
        />
      )}
    </>
  );
}

function Vacio({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-borde px-6 py-14 text-center text-gris">
      {children}
    </div>
  );
}

/** Al empezar a escribir se pasa a los resultados; al borrar todo, se regresa a
 *  la carpeta en la que estaba. */
function Buscador({ nav }: { nav: Navegar & { ruta: Ruta } }) {
  const { busqueda: texto, carpetaId } = nav.ruta;
  const campo = useRef<HTMLInputElement>(null);

  function escribir(v: string) {
    const lista: Ruta = { ...INICIO, carpetaId };
    if (v === "") {
      // Lo de antes puede ser otra búsqueda o una foto abierta: ahí no.
      nav.atras(
        lista,
        (r) => r.pestana === "catalogo" && r.busqueda === undefined && !r.articuloId,
      );
    } else if (texto === undefined) nav.ir({ ...lista, busqueda: v });
    else nav.cambiar({ ...lista, busqueda: v });
  }

  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-gris" />
      <input
        ref={campo}
        type="search"
        enterKeyHint="search"
        value={texto ?? ""}
        onChange={(e) => escribir(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        placeholder="Busca por nombre, carpeta o etiqueta"
        aria-label="Buscar en el catálogo"
        className="h-12 w-full rounded-xl border border-borde bg-white pl-12 pr-11 text-base outline-none focus:border-azul focus:ring-2 focus:ring-azul/20 [&::-webkit-search-cancel-button]:hidden"
      />
      {texto && (
        <button
          type="button"
          onClick={() => {
            escribir("");
            campo.current?.focus();
          }}
          aria-label="Borrar lo escrito"
          className="absolute inset-y-0 right-0 px-3.5 text-gris"
        >
          <X className="h-5 w-5" />
        </button>
      )}
    </div>
  );
}

/** Cuántos iban pintados en cada lista, para regresar al mismo lugar. */
const pintados = new Map<string, number>();

function Modelos({
  clave,
  articulos,
  onAbrir,
}: {
  clave: string;
  articulos: readonly ArticuloVista[];
  onAbrir: (id: string) => void;
}) {
  const { foto, nombre, precio, categorias, carrito, poner } = useDatos();
  const [n, setN] = useState(() => pintados.get(clave) ?? POR_PAGINA);
  const final = useRef<HTMLDivElement>(null);
  const hayMas = articulos.length > n;

  useEffect(() => {
    pintados.set(clave, n);
    if (!hayMas || !final.current) return;
    const o = new IntersectionObserver(
      (e) => {
        if (e.some((x) => x.isIntersecting)) setN((x) => x + POR_PAGINA);
      },
      { rootMargin: "800px" },
    );
    o.observe(final.current);
    return () => o.disconnect();
  }, [clave, n, hayMas]);

  if (articulos.length === 0) return null;
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
      {articulos.slice(0, n).map((a) => {
        const p = precio(a);
        const t = nombre(a);
        return (
          <article
            key={a.id}
            data-articulo={t}
            className="flex flex-col overflow-hidden rounded-2xl border border-borde bg-white"
          >
            <button type="button" onClick={() => onAbrir(a.id)} className="flex-1 text-left">
              <img
                src={foto(a.foto)}
                alt=""
                loading="lazy"
                decoding="async"
                className="aspect-square w-full bg-azul-suave object-cover"
              />
              <span className="block px-3 pt-2.5">
                <span className="line-clamp-2 font-semibold leading-tight [overflow-wrap:anywhere]">
                  {t}
                </span>
                {a.nombre && (
                  <span className="block truncate text-sm text-gris">
                    {categorias.get(a.categoriaId)?.nombre}
                  </span>
                )}
                {p !== null && <span className="block font-bold text-azul">{pesos(p)}</span>}
              </span>
            </button>
            <div className="p-3 pt-2">
              <Cantidad
                valor={carrito.cantidades[a.id] ?? 0}
                onCambiar={(c) => poner(a.id, c)}
                nombre={t}
              />
            </div>
          </article>
        );
      })}
      {hayMas && <div ref={final} className="col-span-full h-10" />}
    </div>
  );
}
