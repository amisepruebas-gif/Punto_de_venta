import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { Trash2, X, Layers, ScanBarcode, SlidersHorizontal } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { type SearchEntry } from "@/features/articulos/useArticulos";
import { useArticulosCaja } from "@/features/articulos/useArticulosCaja";
import { useCatalogoArticulos } from "@/features/articulos/useCatalogoArticulos";
import { useCarrito } from "./carritoStore";
import { useFiltrosCaja } from "./filtrosCajaStore";
import { avisoNoVisible, resolverCodigoExacto, useElegirArticulo } from "./elegirArticulo";
import { useTecladoFisico } from "@/hooks/useTecladoFisico";
import { useUbicacionStock } from "@/features/sucursal/useUbicacionStock";
import { useSucursal } from "@/features/sucursal/useSucursal";
import { useCashbackMayoreo } from "@/features/cashbackMayoreo/cashbackMayoreoStore";
import { useClienteEspecial } from "@/features/clienteEspecial/clienteEspecialStore";
import {
  articuloVisibleEnSucursal,
  coincidePalabras,
  ean13Ok,
  hayFiltros,
  leerQrCashback,
  leerStockTienda,
  normalizarTexto,
  palabrasDeConsulta,
  resolverEscalones,
  resolverPrecioMenudeo,
  type Articulo,
} from "@shared";

/** Handle imperativo expuesto al padre para re-enfocar el input tras
 *  cerrar modales (VariacionPicker o SenaPicker). Sin esto, el scanner
 *  pierde el foco después de cada item escaneado que abrió un modal. */
export type BuscadorArticuloHandle = {
  focus: () => void;
};

// Tope alto solo por seguridad de render (evita pintar miles de nodos si el
// usuario escribe algo como "1" que matchea todo el catálogo). El dropdown
// es scrolleable a partir de la 6ta fila, así que en la práctica el usuario
// ve las primeras 6 y desliza para el resto.
const MAX_SUGERENCIAS = 200;

type Props = {
  /** Llamado cuando el usuario elige un padre con subvariaciones (V2). El
   *  contenedor abre el picker; el buscador se limpia/cierra solo. */
  onPedirVariacion: (padre: Articulo) => void;
  /** Llamado cuando el usuario elige un padre SIN subvariaciones que tiene
   *  el flag `seña`. El contenedor abre el modal de captura; el buscador
   *  se limpia/cierra solo. Replica el flujo de `popVariacion_venta` del
   *  nodo_1 Android para artículos seña-only. */
  onPedirSena: (padre: Articulo) => void;
  /** Abre el panel de búsqueda por filtros (categoría, género, etiqueta). */
  onAbrirFiltros: () => void;
};

/**
 * Buscador con autocomplete que filtra contra el `searchIndex` derivado en
 * `useArticulos`: por palabras en cualquier orden, sin acentos, y también por
 * el nombre de la categoría, subcategoría y género. No usa los filtros del
 * panel: un filtro olvidado nunca esconde un artículo aquí. En el flujo
 * Fase 6 el index sólo contiene padres; cuando el padre elegido tiene
 * subvariaciones, el contenedor abre un picker.
 *
 * El padre puede llamar `ref.current.focus()` para devolverle el foco al
 * input — útil tras cerrar un modal que tomó el foco. Patrón crítico para
 * el scanner: cada escaneo termina con `Enter`, dispara la elección, y
 * si abre un modal el foco se pierde. Sin re-focus el siguiente escaneo
 * cae en el `body` y nunca llega al buscador.
 */
export const BuscadorArticulo = forwardRef<BuscadorArticuloHandle, Props>(
  function BuscadorArticulo({ onPedirVariacion, onPedirSena, onAbrirFiltros }, ref) {
  const catalogo = useCatalogoArticulos();
  // Nombres de caja: la categoría antes del nombre ("Llavero vegueta").
  const { byId, bySigla, byCodigoVariacion, searchIndex, loading } = useArticulosCaja(
    catalogo.nombreCategoria,
  );
  const { items, limpiar } = useCarrito();
  const { elegir: elegirArticulo, elegirVariacion } = useElegirArticulo({
    onPedirVariacion,
    onPedirSena,
  });
  const filtrosActivos = useFiltrosCaja((s) => hayFiltros(s.filtros));
  // Stock de la sucursal del nodo (null mientras resuelve el default).
  const ubicacion = useUbicacionStock();
  // Modo mayoreo de la sucursal: decide qué artículos se pueden vender aquí.
  const { sucursal, loading: cargandoSucursal } = useSucursal();
  const modoMayoreo = !!sucursal?.modoMayoreo;
  const hayTecladoFisico = useTecladoFisico();
  const [q, setQ] = useState("");
  const [abierto, setAbierto] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const [aviso, setAviso] = useState<string | null>(null);
  const avisoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(
    () => () => {
      if (avisoTimerRef.current) clearTimeout(avisoTimerRef.current);
    },
    [],
  );

  function avisar(texto: string) {
    setAviso(texto);
    if (avisoTimerRef.current) clearTimeout(avisoTimerRef.current);
    avisoTimerRef.current = setTimeout(() => setAviso(null), 5000);
  }

  // Re-foco programático del input — usado tras `elegir` y expuesto al
  // padre via `useImperativeHandle` para que pueda restaurar el foco al
  // cerrar modales (VariacionPicker, SenaPicker).
  function reEnfocarInput() {
    // rAF para que respete el siguiente paint — sin esto, si React está
    // en medio de commit (limpieza de state tras elegir), el focus()
    // puede ejecutar sobre un DOM transitorio.
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  }

  useImperativeHandle(
    ref,
    () => ({
      focus: reEnfocarInput,
    }),
    // Sin deps — `reEnfocarInput` es estable (no captura state que cambie
    // su comportamiento), así que es seguro no re-crear el handle.
    [],
  );

  // Texto de búsqueda de cada entrada: su blob más los nombres de categoría,
  // subcategoría y género (que viven en otro catálogo), ya normalizados.
  const textos = useMemo(
    () =>
      searchIndex.map((e) => {
        const c = e.clasificacion;
        const extra = [
          c.categoriaId ? catalogo.nombreCategoria.get(c.categoriaId) : "",
          c.subcategoriaId ? catalogo.nombreSubcategoria.get(c.subcategoriaId) : "",
          c.generoId ? catalogo.nombreGenero.get(c.generoId) : "",
        ]
          .filter(Boolean)
          .join(" ");
        return extra ? `${e.blob} ${normalizarTexto(extra)}` : e.blob;
      }),
    [searchIndex, catalogo.nombreCategoria, catalogo.nombreSubcategoria, catalogo.nombreGenero],
  );

  const sugerencias = useMemo<SearchEntry[]>(() => {
    const palabras = palabrasDeConsulta(q);
    // Sin sucursal resuelta no sabemos qué se vende aquí: no sugerir nada
    // (dura lo que tarda la caché en entregar el doc de la sucursal).
    if (palabras.length === 0 || cargandoSucursal) return [];
    const out: SearchEntry[] = [];
    for (let i = 0; i < searchIndex.length && out.length < MAX_SUGERENCIAS; i++) {
      const e = searchIndex[i];
      if (articuloVisibleEnSucursal(e, modoMayoreo) && coincidePalabras(textos[i] ?? e.blob, palabras)) {
        out.push(e);
      }
    }
    return out;
  }, [q, searchIndex, textos, cargandoSucursal, modoMayoreo]);

  const entryPorId = useMemo(
    () => new Map(searchIndex.map((e) => [e.idPadre, e])),
    [searchIndex],
  );

  useEffect(() => {
    setHighlight(0);
  }, [q]);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setAbierto(false);
    }
    window.addEventListener("mousedown", onClick);
    return () => window.removeEventListener("mousedown", onClick);
  }, []);

  function elegir(idx: number) {
    const entry = sugerencias[idx];
    if (!entry) return;
    const padre = byId.get(entry.idPadre);
    if (!padre) return;
    elegirPadre(padre, entry.tieneVariaciones);
  }

  /** Enter del lector: agrega la coincidencia exacta (o avisa si ese
   *  artículo no se vende en esta sucursal). `false` si no hubo
   *  coincidencia y hay que caer a la sugerencia resaltada. */
  function intentarExacto(texto: string): boolean {
    if (cargandoSucursal) return false;
    // Caja de mayoreo: el QR de la página del cliente o su tarjeta (13
    // dígitos) abren el cashback. La tarjeta, solo si no es el código de un
    // artículo (un producto puede traer su EAN-13).
    const abrirCashback = (t: string) => {
      setQ("");
      setAbierto(false);
      useCashbackMayoreo.getState().abrir(t);
      return true;
    };
    if (modoMayoreo && leerQrCashback(texto.trim())) return abrirCashback(texto.trim());
    const r = resolverCodigoExacto(
      texto,
      byId,
      bySigla,
      (id) => !!entryPorId.get(id)?.tieneVariaciones,
      byCodigoVariacion,
    );
    if (!r) {
      const t = texto.trim();
      if (modoMayoreo && /^\d{13}$/.test(t) && ean13Ok(t)) {
        // Tarjeta de un cliente con precio especial (lista guardada en la
        // tablet: también sin internet): se pone en la venta. Si no, es del
        // cashback, como siempre.
        const especial = useClienteEspecial.getState().lista?.find((c) => c.tarjeta === t);
        if (especial) {
          setQ("");
          setAbierto(false);
          useClienteEspecial.getState().poner(especial);
          return true;
        }
        return abrirCashback(t);
      }
      return false;
    }
    setQ("");
    setAbierto(false);
    if (!articuloVisibleEnSucursal(r.padre, modoMayoreo)) {
      avisar(avisoNoVisible(r.padre, modoMayoreo));
      reEnfocarInput();
      return true;
    }
    if (r.sub) {
      // Variación escaneada: directo al carrito (o su modal, si tiene seña).
      if (elegirVariacion(r.padre, r.sub) === "agregado") reEnfocarInput();
      return true;
    }
    elegirPadre(r.padre, entryPorId.get(r.padre.id)?.tieneVariaciones ?? false);
    return true;
  }

  function elegirPadre(padre: Articulo, tieneVariaciones: boolean) {
    const r = elegirArticulo(padre, tieneVariaciones);
    setQ("");
    setAbierto(false);
    // Con modal (variación o seña), el padre re-enfoca al cerrarlo (vía
    // imperative handle): aquí NO, porque el modal nos robaría el foco.
    // Sin modal, re-enfocar inmediato para que el siguiente scan caiga en
    // el input. Aunque en teoría React preserva el foco al cambiar `value`
    // de un input controlado, navegadores móviles + IME pueden hacer blur
    // en ciertas combinaciones; un focus() explícito blinda.
    if (r === "agregado") reEnfocarInput();
  }

  const carritoVacio = items.length === 0;

  return (
    <div ref={wrapRef} className="relative">
      <div className="flex h-[3.25rem] items-center gap-2 rounded-xl border-[1.5px] border-border bg-card pl-3 pr-1 transition-colors focus-within:border-marca">
        <ScanBarcode
          className="h-[22px] w-[22px] shrink-0 text-muted-foreground"
          aria-hidden
        />
        <div className="relative min-w-0 flex-1">
          <Input
            ref={inputRef}
            aria-label="Buscar artículo"
            placeholder={
              loading
                ? "Cargando artículos…"
                : "Escanea o busca por nombre, sigla o ID"
            }
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setAbierto(true);
            }}
            onFocus={() => setAbierto(true)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                // Si el cajero no movió la selección con las flechas, gana
                // la coincidencia exacta (etiqueta escaneada) sobre la
                // primera sugerencia.
                if (highlight === 0 && intentarExacto(q)) return;
                if (sugerencias.length) elegir(highlight);
                return;
              }
              if (!sugerencias.length) return;
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setHighlight((h) => Math.min(sugerencias.length - 1, h + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setHighlight((h) => Math.max(0, h - 1));
              } else if (e.key === "Escape") {
                setAbierto(false);
              }
            }}
            autoFocus
            inputMode={hayTecladoFisico ? "none" : "search"}
            className="h-11 rounded-none border-0 bg-transparent px-1 pr-11 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
          />
          {q && (
            <button
              type="button"
              onClick={() => {
                setQ("");
                setAbierto(false);
              }}
              aria-label="Limpiar búsqueda"
              className="absolute right-0 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground"
            >
              <X className="h-5 w-5" />
            </button>
          )}

          {abierto && q.trim() && (
            <div className="absolute left-0 right-0 top-full z-30 mt-2 max-h-[21rem] overflow-y-auto overscroll-contain rounded-md border bg-card shadow-lg">
              {sugerencias.length === 0 ? (
                <p className="px-3 py-2 text-sm text-muted-foreground">
                  {loading ? "Cargando…" : "Sin resultados"}
                </p>
              ) : (
                <ul role="listbox">
                  {sugerencias.map((entry, idx) => {
                    const padre = byId.get(entry.idPadre);
                    const cantidad =
                      padre && ubicacion
                        ? leerStockTienda(
                            padre,
                            ubicacion.sucursalId,
                            ubicacion.esDefault,
                          )
                        : null;
                    const imagen = padre?.imagenUrl;
                    // Primer escalón de mayoreo, como pista para el cajero.
                    const mayoreo = padre ? resolverEscalones(padre)[0] : undefined;
                    // Precio con menos de 3 piezas («Solo mayoreo»).
                    const menudeo = padre ? resolverPrecioMenudeo(padre) : null;
                    return (
                      <li
                        key={entry.idPadre}
                        role="option"
                        aria-selected={idx === highlight}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          elegir(idx);
                        }}
                        onMouseEnter={() => setHighlight(idx)}
                        className={`flex cursor-pointer items-center gap-2 px-3 py-2 text-sm ${
                          idx === highlight ? "bg-accent" : ""
                        }`}
                      >
                        {imagen ? (
                          <img
                            src={imagen}
                            crossOrigin="anonymous"
                            alt=""
                            className="h-9 w-9 rounded object-cover"
                          />
                        ) : (
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-muted text-[10px] text-muted-foreground">
                            {padre?.sigla || "—"}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-1 truncate font-medium">
                            <span className="truncate">{entry.titulo}</span>
                            {entry.tieneVariaciones && (
                              <Layers
                                className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                                aria-label="Tiene variaciones"
                              />
                            )}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {`${padre?.sigla ? padre.sigla + " · " : ""}#${entry.idPadre}`}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-semibold">
                            ${padre?.precioVenta ?? "—"}
                          </p>
                          {mayoreo && (
                            <p className="text-[10px] font-medium text-emerald-600">
                              {mayoreo.minPz}+ pz ${mayoreo.precio}
                            </p>
                          )}
                          {menudeo !== null && (
                            <p className="text-[10px] font-medium text-amber-700">
                              Menudeo ${menudeo}
                            </p>
                          )}
                          {!entry.tieneVariaciones && cantidad !== null && (
                            <p className="text-[10px] text-muted-foreground">
                              {cantidad} pz
                            </p>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>
        <Button
          variant="ghost"
          onClick={() => {
            setAbierto(false);
            onAbrirFiltros();
          }}
          aria-label={filtrosActivos ? "Filtros (hay filtros puestos)" : "Filtros"}
          title="Buscar por categoría, género o etiqueta"
          className="relative h-11 shrink-0 gap-1.5 rounded-[9px] bg-muted px-3 text-sm font-semibold hover:bg-border"
        >
          <SlidersHorizontal className="h-[18px] w-[18px]" aria-hidden /> Filtros
          {filtrosActivos && (
            <span
              className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-marca ring-2 ring-card"
              aria-hidden
            />
          )}
        </Button>
        <Button
          variant="ghost"
          onClick={() => limpiar()}
          disabled={carritoVacio}
          className="h-11 shrink-0 gap-1.5 rounded-[9px] bg-muted px-3 text-sm font-semibold hover:bg-border"
        >
          <Trash2 className="h-[18px] w-[18px]" aria-hidden /> Vaciar
        </Button>
      </div>
      {aviso && (
        <p role="alert" className="px-1 pt-1.5 text-sm font-medium text-destructive">
          {aviso}
        </p>
      )}

    </div>
  );
});
