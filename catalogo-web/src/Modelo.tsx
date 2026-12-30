import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight, Folder, X } from "lucide-react";
import { rutaCarpeta, type ArticuloVista } from "@shared";
import { pesos, useDatos } from "./datos";
import type { Navegar, Ruta } from "./ruta";
import { Cantidad } from "./ui";

/** Lo que hay que mover el dedo para pasar a otro modelo. */
const DESLIZAR_PX = 60;

/** Un modelo en grande. Se pasa a los demás de la lista con las flechas o
 *  deslizando la foto. */
export function Modelo({
  articulo: a,
  lista,
  nav,
  onCerrar,
}: {
  articulo: ArticuloVista;
  lista: readonly ArticuloVista[];
  nav: Navegar & { ruta: Ruta };
  onCerrar: () => void;
}) {
  const { arbol, foto, nombre, precio, categorias, carrito, poner } = useDatos();
  const i = lista.findIndex((x) => x.id === a.id);
  const anterior = i > 0 ? lista[i - 1] : undefined;
  const siguiente = i >= 0 ? lista[i + 1] : undefined;
  const pasar = (x?: ArticuloVista) => x && nav.cambiar({ ...nav.ruta, articuloId: x.id });
  const dedo = useRef<{ x: number; y: number } | null>(null);
  const cerrar = useRef<HTMLButtonElement>(null);
  const t = nombre(a);
  const p = precio(a);
  const carpeta = rutaCarpeta(arbol, a.carpetaId);

  useEffect(() => {
    cerrar.current?.focus({ preventScroll: true });
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === "INPUT") return;
      if (e.key === "Escape") onCerrar();
      if (e.key === "ArrowLeft") pasar(anterior);
      if (e.key === "ArrowRight") pasar(siguiente);
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  });

  const flecha =
    "absolute top-1/2 -translate-y-1/2 rounded-full bg-white/85 p-2.5 text-tinta shadow";
  return (
    <div
      role="dialog"
      aria-modal
      aria-label={t}
      className="fixed inset-0 z-30 flex justify-center overflow-y-auto overscroll-contain bg-white md:items-center md:bg-black/50 md:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCerrar();
      }}
    >
      <div className="relative w-full bg-white md:grid md:max-w-4xl md:grid-cols-2 md:overflow-hidden md:rounded-2xl">
        <button
          ref={cerrar}
          type="button"
          onClick={onCerrar}
          aria-label="Cerrar"
          className="absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] z-10 rounded-full bg-white/85 p-2.5 shadow"
        >
          <X className="h-5 w-5" />
        </button>
        <div
          className="relative bg-azul-suave"
          onTouchStart={(e) => {
            const d = e.touches[0]!;
            // Con dos dedos está acercando la foto, no pasando a otra.
            dedo.current = e.touches.length === 1 ? { x: d.clientX, y: d.clientY } : null;
          }}
          onTouchEnd={(e) => {
            const d = e.changedTouches[0]!;
            const dx = d.clientX - (dedo.current?.x ?? d.clientX);
            const dy = d.clientY - (dedo.current?.y ?? d.clientY);
            dedo.current = null;
            const acercada = (window.visualViewport?.scale ?? 1) > 1.05;
            if (acercada || Math.abs(dx) < DESLIZAR_PX || Math.abs(dx) < 2 * Math.abs(dy)) return;
            pasar(dx > 0 ? anterior : siguiente);
          }}
        >
          <img
            src={foto(a.foto, "grande")}
            alt={t}
            // Mientras llega la grande se ve la chica, que ya estaba en la lista.
            style={{ backgroundImage: `url("${foto(a.foto)}")` }}
            className="aspect-square max-h-[70dvh] w-full bg-contain bg-center bg-no-repeat object-contain md:max-h-none"
          />
          {anterior && (
            <button
              type="button"
              onClick={() => pasar(anterior)}
              aria-label="Modelo anterior"
              className={`${flecha} left-3`}
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          )}
          {siguiente && (
            <button
              type="button"
              onClick={() => pasar(siguiente)}
              aria-label="Modelo siguiente"
              className={`${flecha} right-3`}
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          )}
        </div>
        <div className="flex flex-col gap-4 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:pt-14">
          <div>
            <h2 className="text-2xl font-bold leading-tight [overflow-wrap:anywhere]">{t}</h2>
            {a.nombre && <p className="text-gris">{categorias.get(a.categoriaId)?.nombre}</p>}
            {p !== null && (
              <p className="mt-1 text-2xl font-bold text-azul">
                {pesos(p)} <span className="text-sm font-normal text-gris">por pieza</span>
              </p>
            )}
          </div>
          <Cantidad
            valor={carrito.cantidades[a.id] ?? 0}
            onCambiar={(c) => poner(a.id, c)}
            nombre={t}
          />
          {carpeta.length > 0 && (
            <button
              type="button"
              onClick={() =>
                nav.ir({ pestana: "catalogo", carpetaId: carpeta[carpeta.length - 1]!.id })
              }
              className="flex min-h-10 items-center gap-2 self-start text-left text-sm text-azul"
            >
              <Folder className="h-4 w-4 shrink-0" />
              {carpeta.map((c) => c.nombre).join(" › ")}
            </button>
          )}
          {a.etiquetas.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label="Etiquetas">
              {a.etiquetas.map((e) => (
                <li key={e}>
                  <button
                    type="button"
                    onClick={() =>
                      nav.ir({ pestana: "catalogo", carpetaId: nav.ruta.carpetaId, busqueda: e })
                    }
                    className="min-h-9 rounded-full bg-azul-suave px-3.5 text-sm font-medium text-azul-oscuro"
                  >
                    {e}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
