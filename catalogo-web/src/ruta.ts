import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

/**
 * Dónde está el cliente, en el hash de la dirección: así «atrás» del teléfono
 * cierra la foto, regresa a los resultados o sube de carpeta.
 */
export type Pestana = "catalogo" | "pedido" | "historial" | "cuenta";
export type Ruta = {
  pestana: Pestana;
  carpetaId?: string;
  /** Lo que está buscando (en todo el catálogo); sin ella se ve la carpeta. */
  busqueda?: string;
  /** Modelo abierto encima de la lista. */
  articuloId?: string;
};

const PESTANAS: readonly string[] = ["pedido", "historial", "cuenta"] satisfies Pestana[];

function leerRuta(): Ruta {
  const ruta: Ruta = { pestana: "catalogo" };
  try {
    const partes = location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
    if (PESTANAS.includes(partes[0]!)) return { pestana: partes[0] as Pestana };
    for (let i = 0; i < partes.length; i += 2) {
      const valor = partes[i + 1];
      if (partes[i] === "c") ruta.carpetaId = valor;
      if (partes[i] === "buscar") ruta.busqueda = valor;
      if (partes[i] === "m") ruta.articuloId = valor;
    }
  } catch {
    /* una dirección mal copiada: al inicio */
  }
  return ruta;
}

function escribir(r: Ruta): string {
  const partes =
    r.pestana !== "catalogo"
      ? [r.pestana]
      : [
          ...(r.carpetaId ? ["c", r.carpetaId] : []),
          ...(r.busqueda !== undefined ? ["buscar", r.busqueda] : []),
          ...(r.articuloId ? ["m", r.articuloId] : []),
        ];
  return `#/${partes.map(encodeURIComponent).join("/")}`;
}

/** Safari no deja más de 100 cambios en 30 segundos (al escribir en el
 *  buscador): se ve igual, solo no queda en la dirección. */
export function anotar(como: "pushState" | "replaceState", estado: unknown, hash: string): void {
  try {
    history[como](estado, "", hash);
  } catch {
    /* nada */
  }
}

export type Navegar = {
  /** Entra a algo; «atrás» regresa. */
  ir: (r: Ruta) => void;
  /** Cambia lo que se ve sin que «atrás» pase por aquí. */
  cambiar: (r: Ruta) => void;
  /** Como el botón del teléfono, si hay de dónde regresar y cumple `sirve`; si
   *  no, va a `sino`. */
  atras: (sino: Ruta, sirve?: (antes: Ruta) => boolean) => void;
};

export function useRuta(): Navegar & { ruta: Ruta; vista: string } {
  const [ruta, setRuta] = useState(leerRuta);
  // La lista que se ve; con un modelo abierto encima sigue siendo la misma.
  const vista = escribir({ ...ruta, articuloId: undefined });
  const actual = useRef(vista);
  const alturas = useRef(new Map<string, number>());
  const regresando = useRef(false);

  useEffect(() => {
    history.scrollRestoration = "manual";
    // La pantalla de entrar pudo quedar recorrida por el teclado.
    window.scrollTo(0, 0);
    const alRegresar = () => {
      regresando.current = true;
      setRuta(leerRuta());
    };
    const alBajar = () => alturas.current.set(actual.current, window.scrollY);
    window.addEventListener("popstate", alRegresar);
    window.addEventListener("scroll", alBajar, { passive: true });
    return () => {
      window.removeEventListener("popstate", alRegresar);
      window.removeEventListener("scroll", alBajar);
    };
  }, []);

  // Al regresar queda donde estaba; al entrar a algo, hasta arriba.
  useLayoutEffect(() => {
    if (actual.current === vista) return;
    actual.current = vista;
    window.scrollTo(0, regresando.current ? (alturas.current.get(vista) ?? 0) : 0);
  }, [vista]);
  useLayoutEffect(() => {
    regresando.current = false;
  }, [ruta]);

  const cambiar = useCallback((r: Ruta) => {
    anotar("replaceState", history.state, escribir(r));
    setRuta(r);
  }, []);
  const ir = useCallback((r: Ruta) => {
    const hash = escribir(r);
    // Ya está ahí: solo sube.
    if (hash === location.hash) return window.scrollTo(0, 0);
    anotar("pushState", { antes: leerRuta() }, hash);
    setRuta(r);
  }, []);
  const atras = useCallback(
    (sino: Ruta, sirve: (antes: Ruta) => boolean = () => true) => {
      const { antes } = (history.state ?? {}) as { antes?: Ruta };
      if (!antes || !sirve(antes)) return cambiar(sino);
      // Se ve al momento, sin esperar al navegador.
      regresando.current = true;
      setRuta(antes);
      history.back();
    },
    [cambiar],
  );
  return useMemo(() => ({ ruta, vista, ir, cambiar, atras }), [ruta, vista, ir, cambiar, atras]);
}
