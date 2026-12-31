import {
  Fragment,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal, flushSync } from "react-dom";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, ChevronDown, Layers, Search, X } from "lucide-react";
import type { Articulo, ArticuloSubvariacion } from "@shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTandas } from "@/hooks/useTandas";
import { cn } from "@/lib/utils";
import {
  articuloConCodigo,
  buscarArticulos,
  rutaArticulo,
  type ArticuloIndexado,
  type ResultadoBusqueda,
} from "./buscarArticulos";
import { FotoArticulo } from "./FotoArticulo";
import { resolverTrios, StockTrio, trioDeArticulo } from "./stockHelpers";
import { DESDE_BUSQUEDA } from "./useSalirDeFicha";

/** Dónde iba la búsqueda al abrir un artículo, para seguir ahí al regresar. */
export type RecuerdoBusqueda = {
  texto: string;
  cuantos: number;
  volteados: string[];
  arriba: number;
};

const LS_VARIACIONES = "amise.articulos.verVariaciones";
function leerVerTodas(): boolean {
  try {
    return localStorage.getItem(LS_VARIACIONES) === "1";
  } catch {
    return false;
  }
}

const conRaton = () => window.matchMedia("(pointer: fine)").matches;
const TOCABLE =
  "touch-manipulation [-webkit-tap-highlight-color:transparent] active:bg-accent [@media(hover:hover)]:hover:bg-accent/60";

type Props = {
  indice: readonly ArticuloIndexado[];
  cargando: boolean;
  /** Sucursal de la existencia que se muestra ("" = todas). */
  filtroSucursal: string;
  defaultSucursalId: string | undefined;
  /** Con qué texto abre. */
  inicial: string;
  recuerdo?: RecuerdoBusqueda;
  onTexto: (texto: string) => void;
  /** Justo antes de irse a un artículo. */
  onSalir: (recuerdo: RecuerdoBusqueda) => void;
  onCerrar: () => void;
};

/**
 * Ventana de búsqueda de artículos: salen TODOS los que coinciden, con su foto.
 * En el teléfono ocupa toda la pantalla. Las variaciones van guardadas bajo su
 * artículo y se abren una por una o todas a la vez; si lo buscado solo está en
 * algunas («stitch» en un llavero de 280), se ven esas de una vez.
 */
export function BuscadorArticulos({
  indice,
  cargando,
  filtroSucursal,
  defaultSucursalId,
  inicial,
  recuerdo,
  onTexto,
  onSalir,
  onCerrar,
}: Props) {
  const navigate = useNavigate();
  const campo = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const [texto, setTexto] = useState(recuerdo?.texto ?? inicial);
  const consulta = useDeferredValue(texto).trim();
  const resultados = useMemo(() => buscarArticulos(indice, consulta), [indice, consulta]);
  const [verTodas, setVerTodas] = useState(leerVerTodas);
  // Artículos que se tocaron: sus variaciones están al revés de como salen.
  const [volteados, setVolteados] = useState<ReadonlySet<string>>(
    () => new Set(recuerdo?.volteados),
  );
  const vista = `${verTodas}|${consulta}`;
  const { cuantos, centinela } = useTandas(resultados.length, vista, {
    inicio: recuerdo?.cuantos,
  });

  useEffect(() => onTexto(texto), [onTexto, texto]);

  useLayoutEffect(() => {
    // Al regresar de un artículo, con el dedo no: el teclado taparía la lista.
    if (!recuerdo || conRaton()) {
      const el = campo.current!;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
    // La página de atrás no se puede tocar ni alcanzar con el teclado.
    const pagina = document.getElementById("root");
    pagina?.setAttribute("inert", "");
    return () => pagina?.removeAttribute("inert");
    // Solo al abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCerrar();
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [onCerrar]);

  // Otra vista empieza desde arriba; al regresar de un artículo, donde iba.
  const pintada = useRef(vista);
  const porBajar = useRef(recuerdo?.arriba ?? 0);
  useLayoutEffect(() => {
    if (pintada.current !== vista) {
      pintada.current = vista;
      lista.current!.scrollTop = 0;
      setVolteados((prev) => (prev.size ? new Set() : prev));
    } else if (porBajar.current && resultados.length > 0) {
      lista.current!.scrollTop = porBajar.current;
      porBajar.current = 0;
    }
  }, [vista, resultados]);

  function alSalir() {
    onSalir({
      texto,
      cuantos,
      volteados: [...volteados],
      arriba: lista.current?.scrollTop ?? 0,
    });
  }

  function alEntrar() {
    // Un lector de etiquetas escribe el código y manda Enter: directo a la ficha.
    const exacto = articuloConCodigo(indice, texto);
    if (exacto) {
      alSalir();
      navigate(rutaArticulo(exacto.articulo, exacto.variacion), { state: DESDE_BUSQUEDA });
    } else if (!conRaton()) {
      campo.current?.blur(); // se guarda el teclado y se ven los resultados
    }
  }

  function voltear(id: string) {
    flushSync(() =>
      setVolteados((prev) => {
        const next = new Set(prev);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    );
    // Que se vea lo que se abrió, aunque haya quedado abajo de la pantalla.
    document
      .getElementById(idVariaciones(id))
      ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  function alternarTodas() {
    try {
      localStorage.setItem(LS_VARIACIONES, verTodas ? "0" : "1");
    } catch {
      /* solo no se recuerda para la próxima */
    }
    setVerTodas(!verTodas);
  }

  const comunes = { filtroSucursal, defaultSucursalId, onAbrir: alSalir };
  function pintar(r: ResultadoBusqueda) {
    const { id, subvariaciones } = r.articulo;
    const volteado = volteados.has(id);
    const abiertas = r.solo !== null || verTodas !== volteado;
    const bloque = !!subvariaciones?.length && abiertas && (
      <Variaciones
        articulo={r.articulo}
        solo={volteado ? null : r.solo}
        boton={
          r.solo === null
            ? "Ocultar"
            : volteado
              ? "Ver menos"
              : `Ver las ${subvariaciones.length}`
        }
        // Sin botón si las que coinciden son todas las que hay.
        onBoton={r.solo?.length === subvariaciones.length ? undefined : () => voltear(id)}
        {...comunes}
      />
    );
    // Si ya salen abiertas, sin tarjeta: el bloque lleva los datos del artículo.
    const conTarjeta = !bloque || (r.solo === null && !verTodas);
    return (
      <Fragment key={id}>
        {conTarjeta && (
          <Tarjeta
            resultado={r}
            abierta={!!bloque}
            onVariaciones={() => voltear(id)}
            {...comunes}
          />
        )}
        {bloque}
      </Fragment>
    );
  }

  // Una rejilla por grupo: una tarjeta sin foto junto a otra con foto quedaría
  // estirada y vacía.
  const grupos: ResultadoBusqueda[][] = [];
  for (const r of resultados.slice(0, cuantos)) {
    const actual = grupos.at(-1);
    if (actual?.[0].orden === r.orden && actual[0].conFoto === r.conFoto) actual.push(r);
    else grupos.push([r]);
  }
  const otroDato = grupos.findIndex(([r]) => r.orden === 2);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Buscar artículos"
      onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}
      className="fixed inset-0 z-50 flex justify-center sm:items-center sm:bg-black/50 sm:p-4"
    >
      <div className="flex h-dvh w-full flex-col overflow-hidden bg-background sm:h-[92dvh] sm:max-w-5xl sm:rounded-xl sm:shadow-2xl">
        <header className="shrink-0 border-b pt-[env(safe-area-inset-top)]">
          <div className="flex items-center gap-1 p-2 sm:p-3">
            <Button
              variant="ghost"
              size="icon"
              onClick={onCerrar}
              aria-label="Regresar"
              className="h-11 w-11 shrink-0 sm:hidden"
            >
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                ref={campo}
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") alEntrar();
                  else if (e.key === "ArrowDown") lista.current?.querySelector("a")?.focus();
                  else return;
                  e.preventDefault();
                }}
                placeholder="Nombre, código o etiqueta"
                aria-label="Buscar artículos"
                inputMode="search"
                enterKeyHint="search"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                className="h-11 pl-9 pr-11 text-base focus-visible:ring-1 focus-visible:ring-offset-0"
              />
              {texto && (
                <button
                  type="button"
                  onClick={() => {
                    setTexto("");
                    campo.current?.focus();
                  }}
                  aria-label="Borrar lo escrito"
                  className={cn(
                    "absolute right-0 top-0 flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground",
                    TOCABLE,
                  )}
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={onCerrar}
              aria-label="Cerrar"
              className="hidden shrink-0 sm:inline-flex"
            >
              <X className="h-5 w-5" />
            </Button>
          </div>
          {resultados.length > 0 && (
            <div className="flex h-11 items-center justify-between gap-2 px-3 pb-2 sm:px-4">
              <p aria-live="polite" className="text-sm text-muted-foreground">
                <strong className="font-semibold text-foreground">
                  {resultados.length.toLocaleString("es-MX")}
                </strong>{" "}
                {resultados.length === 1 ? "artículo" : "artículos"}
              </p>
              {resultados.some((r) => !r.solo && !!r.articulo.subvariaciones?.length) && (
                <button
                  type="button"
                  onClick={alternarTodas}
                  aria-pressed={verTodas}
                  className={cn(
                    "flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-medium",
                    TOCABLE,
                  )}
                >
                  <Layers className="h-3.5 w-3.5" />
                  {verTodas ? "Ocultar variaciones" : "Ver variaciones"}
                </button>
              )}
            </div>
          )}
        </header>

        <div
          ref={lista}
          // Al recorrer la lista se guarda el teclado.
          onTouchMove={() => campo.current?.blur()}
          className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain bg-muted/30 p-2 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:space-y-3 sm:p-4"
        >
          {!consulta ? (
            <Aviso>Escribe una palabra y salen todos los artículos que la tengan.</Aviso>
          ) : resultados.length === 0 ? (
            <Aviso>{cargando ? "Cargando…" : `Ningún artículo con «${consulta}»`}</Aviso>
          ) : (
            grupos.map((grupo, i) => (
              <Fragment key={i}>
                {i > 0 && i === otroDato && (
                  <h2 className="px-1 pt-2 text-sm font-medium text-muted-foreground">
                    También coinciden por su referencia, código, etiqueta o categoría
                  </h2>
                )}
                {/* `dense`: al abrir las variaciones de uno, el hueco de su
                    renglón se llena con los que siguen. */}
                <div className="grid grid-flow-row-dense grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 md:grid-cols-4 lg:grid-cols-5">
                  {grupo.map(pintar)}
                </div>
              </Fragment>
            ))
          )}
          <div ref={centinela} />
        </div>
      </div>
    </div>,
    document.body,
  );
}

const Aviso = ({ children }: { children: ReactNode }) => (
  <p className="px-4 py-12 text-center text-sm text-muted-foreground">{children}</p>
);

const idVariaciones = (articuloId: string) => `variaciones-${articuloId}`;

type Comunes = {
  filtroSucursal: string;
  defaultSucursalId: string | undefined;
  onAbrir: () => void;
};

/** Enlace a una ficha; antes de irse se guarda dónde iba la búsqueda. */
function AFicha({
  articulo,
  variacion,
  onAbrir,
  className,
  children,
}: {
  articulo: Articulo;
  variacion?: ArticuloSubvariacion;
  onAbrir: () => void;
  className: string;
  children: ReactNode;
}) {
  return (
    <Link
      to={rutaArticulo(articulo, variacion)}
      state={DESDE_BUSQUEDA}
      onClick={(e) => {
        // Abrirla en otra pestaña no es irse.
        if (!e.ctrlKey && !e.metaKey && !e.shiftKey) onAbrir();
      }}
      className={cn(className, TOCABLE)}
    >
      {children}
    </Link>
  );
}

function Tarjeta({
  resultado,
  abierta,
  onVariaciones,
  filtroSucursal,
  defaultSucursalId,
  onAbrir,
}: Comunes & { resultado: ResultadoBusqueda; abierta: boolean; onVariaciones: () => void }) {
  const a = resultado.articulo;
  const n = a.subvariaciones?.length ?? 0;
  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-lg border bg-card">
      <AFicha articulo={a} onAbrir={onAbrir} className="flex flex-1 flex-col">
        {resultado.conFoto && <Fotos articulo={a} />}
        <div className="flex flex-1 flex-col gap-0.5 p-2">
          <p className="line-clamp-2 break-words text-sm font-medium leading-tight">{a.nombre}</p>
          {a.referencia && (
            <p className="truncate text-xs text-muted-foreground">{a.referencia}</p>
          )}
          <p className="text-[11px] text-muted-foreground">#{a.id}</p>
          <div className="mt-auto flex flex-wrap items-baseline justify-between gap-x-2 pt-1">
            <span className="text-sm font-semibold">${a.precioVenta}</span>
            <StockTrio trio={trioDeArticulo(a, filtroSucursal, defaultSucursalId)} compact />
          </div>
        </div>
      </AFicha>
      {n > 0 && (
        <button
          type="button"
          onClick={onVariaciones}
          aria-expanded={abierta}
          aria-controls={abierta ? idVariaciones(a.id) : undefined}
          className={cn(
            "flex h-10 shrink-0 items-center justify-center gap-1 border-t bg-muted/50 text-xs font-medium",
            TOCABLE,
          )}
        >
          {n} {n === 1 ? "variación" : "variaciones"}
          <ChevronDown className={cn("h-4 w-4 transition-transform", abierta && "rotate-180")} />
        </button>
      )}
    </article>
  );
}

/** La suya o, si la foto la tienen sus variaciones, cuatro de ellas. */
function Fotos({ articulo }: { articulo: Articulo }) {
  const fotos = articulo.imagenUrl
    ? [articulo.imagenUrl]
    : (articulo.subvariaciones ?? []).flatMap((v) => v.imagenUrl || []);
  if (fotos.length < 4) {
    return <FotoArticulo url={fotos[0]} alt="" className="aspect-square w-full" />;
  }
  return (
    <div className="grid grid-cols-2 gap-px bg-border">
      {fotos.slice(0, 4).map((f) => (
        <FotoArticulo key={f} url={f} alt="" className="aspect-square w-full" />
      ))}
    </div>
  );
}

/** Un artículo con sus variaciones a la vista (`solo`: nada más esas). */
function Variaciones({
  articulo,
  solo,
  boton,
  onBoton,
  filtroSucursal,
  defaultSucursalId,
  onAbrir,
}: Comunes & {
  articulo: Articulo;
  solo: ArticuloSubvariacion[] | null;
  boton: string;
  onBoton?: () => void;
}) {
  return (
    <section
      id={idVariaciones(articulo.id)}
      className="col-span-full min-w-0 rounded-lg border bg-card"
    >
      <header className="flex items-center gap-2 border-b p-2">
        <AFicha
          articulo={articulo}
          onAbrir={onAbrir}
          className="min-w-0 flex-1 rounded-md px-1 py-0.5"
        >
          <p className="truncate text-sm font-medium">{articulo.nombre}</p>
          <p className="truncate text-xs text-muted-foreground">
            ${articulo.precioVenta} · #{articulo.id}
            {articulo.referencia && ` · ${articulo.referencia}`}
          </p>
          <StockTrio trio={trioDeArticulo(articulo, filtroSucursal, defaultSucursalId)} compact />
        </AFicha>
        {onBoton && (
          <Button variant="outline" size="sm" onClick={onBoton} className="shrink-0 text-xs">
            {boton}
          </Button>
        )}
      </header>
      <div className="grid grid-cols-3 gap-2 p-2 sm:grid-cols-5 lg:grid-cols-7">
        {(solo ?? articulo.subvariaciones ?? []).map((v) => (
          <AFicha
            key={v.codigo ?? v.nombre}
            articulo={articulo}
            variacion={v}
            onAbrir={onAbrir}
            className="flex min-w-0 flex-col overflow-hidden rounded-md border"
          >
            <FotoArticulo
              url={v.imagenUrl || articulo.imagenUrl}
              alt=""
              className="aspect-square w-full"
            />
            <div className="flex flex-1 flex-col gap-0.5 p-1.5">
              <p className="line-clamp-2 break-words text-xs font-medium leading-tight">
                {v.nombre}
              </p>
              <p className="truncate font-mono text-[10px] text-muted-foreground">{v.codigo}</p>
              <div className="mt-auto">
                <StockTrio trio={resolverTrios(v, filtroSucursal, defaultSucursalId)} compact />
              </div>
            </div>
          </AFicha>
        ))}
      </div>
    </section>
  );
}
