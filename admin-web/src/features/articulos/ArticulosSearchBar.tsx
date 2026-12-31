import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { Search, X } from "lucide-react";
import { useArticulos } from "@/features/articulos/useArticulos";
import { useCategorias } from "@/features/categorias/useCategorias";
import { useGeneros } from "@/features/categorias/useGeneros";
import { useSucursales } from "@/features/sucursales/useSucursales";
import { useCapa } from "@/hooks/useCapa";
import { useNegocio } from "@/hooks/useNegocio";
import { Input } from "@/components/ui/input";
import { resolverSucursalDefaultId } from "@shared";
import { indexarArticulos, nombresClasificacion } from "./buscarArticulos";
import { BuscadorArticulos, type RecuerdoBusqueda } from "./BuscadorArticulos";

type PropsBuscador = ComponentProps<typeof BuscadorArticulos>;

type Props = {
  /** Cuando `true`, el contenedor usa `position: sticky` para mantenerse
   *  visible al hacer scroll dentro del `<main>` de AppShell. Útil en la
   *  página de edición para no perder el buscador al recorrer el form. */
  sticky?: boolean;
  /** Sucursal de la existencia que muestran los resultados ("" = todas). */
  filtroSucursal?: string;
  /** Modo controlado: el caller maneja `q`. En `ArticulosPage` el mismo texto
   *  filtra la lista de abajo. */
  q?: string;
  onQChange?: (q: string) => void;
  /** Los artículos, si la página ya los tiene. Si no, se piden al abrir. */
  datos?: Pick<PropsBuscador, "indice" | "cargando" | "defaultSucursalId">;
  /** Sin ventana: lo escrito solo filtra la lista (al seleccionar artículos o
   *  al editar existencias se trabaja sobre ella). */
  soloFiltrar?: boolean;
};

/**
 * Barra de búsqueda de la lista (`ArticulosPage`) y de la ficha
 * (`ArticuloEditPage`). Al tocarla se abre la ventana con todos los resultados
 * (`BuscadorArticulos`); al cerrarla, lo escrito se queda en la barra.
 */
export function ArticulosSearchBar({
  sticky,
  filtroSucursal = "",
  q: qProp,
  onQChange,
  datos,
  soloFiltrar,
}: Props) {
  const [qPropia, setQPropia] = useState("");
  const q = qProp ?? qPropia;
  const setQ = onQChange ?? setQPropia;
  const barra = useRef<HTMLInputElement>(null);
  const { abierta, abrir, cerrar, recuerdo, recordar } =
    useCapa<RecuerdoBusqueda>("buscar-articulos");
  const [inicial, setInicial] = useState("");
  const escrito = useRef("");
  const eligio = useRef(false);

  function abrirCon(texto: string) {
    setInicial(texto);
    abrir();
  }

  // Se cierre como se cierre (también con «atrás»).
  const estaba = useRef(abierta);
  useEffect(() => {
    if (estaba.current && !abierta) {
      setQ(eligio.current ? "" : escrito.current);
      // Con el dedo no: volvería a salir el teclado.
      if (!eligio.current && window.matchMedia("(pointer: fine)").matches) barra.current?.focus();
    }
    estaba.current = abierta;
    eligio.current = false;
  }, [abierta, setQ]);

  const comunes = {
    filtroSucursal,
    inicial,
    recuerdo,
    onTexto: useCallback((t: string) => {
      escrito.current = t;
    }, []),
    onSalir: (r: RecuerdoBusqueda) => {
      eligio.current = true;
      recordar(r);
    },
    onCerrar: cerrar,
  };

  // Contenedor sticky: el `<main>` de AppShell es el scroll-host. Con
  // `top-0` el buscador queda flush contra la parte superior del área de
  // contenido. En móvil hay un header propio del AppShell (md:hidden)
  // arriba — ese header no es parte del scroll, así que el sticky queda
  // debajo de él automáticamente. Padding + borde inferior dan separación
  // visual cuando se pega.
  const wrapperClass = sticky
    ? "sticky top-0 z-30 -mx-3 border-b bg-background/95 px-3 py-2 backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:-mx-6 sm:px-6"
    : "";

  return (
    <div className={wrapperClass}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          ref={barra}
          value={q}
          onClick={soloFiltrar ? undefined : () => abrirCon(q)}
          onChange={(e) => (soloFiltrar ? setQ : abrirCon)(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault(); // en la ficha, Enter guardaría el artículo
            if (!soloFiltrar) abrirCon(q);
          }}
          placeholder="Buscar artículos…"
          aria-label="Buscar artículos"
          aria-haspopup={soloFiltrar ? undefined : "dialog"}
          autoComplete="off"
          inputMode="search"
          className="pl-9 pr-10 text-base sm:text-sm"
        />
        {q && (
          <button
            type="button"
            onClick={() => setQ("")}
            aria-label="Limpiar búsqueda"
            className="absolute right-2 top-1/2 z-10 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      {abierta &&
        (datos ? (
          <BuscadorArticulos {...comunes} {...datos} />
        ) : (
          <BuscadorConDatos {...comunes} />
        ))}
    </div>
  );
}

/** Para la ficha, que no tiene la lista: los artículos se piden al abrir. */
function BuscadorConDatos(props: Omit<PropsBuscador, "indice" | "cargando" | "defaultSucursalId">) {
  const { articulos, loading } = useArticulos();
  const { categorias, subcategorias } = useCategorias();
  const { generos } = useGeneros();
  const { sucursales } = useSucursales();
  const { negocio } = useNegocio();
  const indice = useMemo(
    () => indexarArticulos(articulos, nombresClasificacion(categorias, subcategorias, generos)),
    [articulos, categorias, subcategorias, generos],
  );
  return (
    <BuscadorArticulos
      {...props}
      indice={indice}
      cargando={loading}
      defaultSucursalId={resolverSucursalDefaultId(
        negocio?.sucursalDefaultId,
        sucursales.map((s) => s.sucursalId),
      )}
    />
  );
}
