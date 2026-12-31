import { useEffect, useRef, useState } from "react";

/** El contenedor que se desplaza (en admin no es la ventana, es `<main>`). */
function contenedorConScroll(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
  }
  return null;
}

/**
 * Pinta una lista larga por partes: primero `tanda` y otras tantas cada vez que
 * se acerca el final. No recorta nada, solo no lo pinta todo de golpe (con 1,300
 * artículos el teléfono se trababa). Va `cuantos` elementos y, al final de la
 * lista, un `<div ref={centinela} />`.
 *
 * Al cambiar `clave` (otra búsqueda, otro filtro) empieza de nuevo.
 */
export function useTandas(
  total: number,
  clave: string,
  { tanda = 40, inicio = tanda }: { tanda?: number; inicio?: number } = {},
) {
  const [llevo, setLlevo] = useState({ clave, cuantos: inicio });
  const cuantos = Math.min(total, llevo.clave === clave ? llevo.cuantos : tanda);
  const faltan = cuantos < total;
  const centinela = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = centinela.current;
    if (!el || !faltan) return;
    // Se vuelve a poner en cada tanda: avisa de nuevo si el final sigue cerca.
    const io = new IntersectionObserver(
      ([e]) => e?.isIntersecting && setLlevo({ clave, cuantos: cuantos + tanda }),
      { root: contenedorConScroll(el), rootMargin: "1200px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [faltan, clave, cuantos, tanda]);

  return { cuantos, centinela };
}
