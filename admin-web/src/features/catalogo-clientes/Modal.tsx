import { useEffect, useId, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/** Ventana del catálogo. Mientras guarda no se cierra; con `fija`, solo con su
 *  botón (no al tocar afuera ni con Escape). */
export function Modal({
  titulo,
  detalle,
  onCerrar,
  ocupado = false,
  fija = false,
  ancho = "sm:max-w-md",
  children,
}: {
  titulo: string;
  detalle?: ReactNode;
  onCerrar: () => void;
  ocupado?: boolean;
  fija?: boolean;
  ancho?: string;
  children: ReactNode;
}) {
  const id = useId();
  const suelta = !ocupado && !fija;
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape" && suelta) onCerrar();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [suelta, onCerrar]);

  // En el body: dentro de la página, los espacios entre bloques lo recorren.
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
      // Al apretar, no al soltar: marcar un texto y salirse no la cierra.
      onPointerDown={(e) => {
        if (e.target === e.currentTarget && suelta) onCerrar();
      }}
    >
      <div
        role="dialog"
        aria-modal
        aria-labelledby={id}
        className={cn(
          "max-h-[92dvh] w-full space-y-4 overflow-y-auto rounded-t-xl bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-lg sm:rounded-lg",
          ancho,
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id={id} className="text-lg font-semibold leading-tight">
              {titulo}
            </h2>
            {detalle && <p className="mt-1 text-sm text-muted-foreground">{detalle}</p>}
          </div>
          <button
            type="button"
            onClick={onCerrar}
            disabled={ocupado}
            aria-label="Cerrar"
            className="-mr-2 -mt-2 shrink-0 rounded-md p-2 text-muted-foreground hover:bg-accent disabled:opacity-40"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function ErrorModal({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
      {children}
    </p>
  );
}
