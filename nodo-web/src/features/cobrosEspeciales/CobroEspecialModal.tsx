import { useState, type FormEvent } from "react";
import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCarrito } from "@/features/ventas/carritoStore";
import {
  cotizarCobroEspecial,
  llaveCobroEspecial,
  textoCobroEspecial,
  type CobroEspecial,
} from "@shared";

type Props = {
  open: boolean;
  onClose: () => void;
  /** Las opciones prendidas (de `useCobrosEspeciales`). */
  cobros: CobroEspecial[];
  loading: boolean;
};

const MAX_PIEZAS = 9999;

function pesos(n: number): string {
  const v = Math.round(n * 100) / 100;
  return `$${v.toLocaleString("es-MX", {
    minimumFractionDigits: Number.isInteger(v) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

const piezasTxt = (n: number) => `${n} ${n === 1 ? "pieza" : "piezas"}`;

/**
 * Cobro especial de mayoreo: el cajero toca una opción que admin dejó hecha
 * (alias + precio menudeo + precio de mayoreo), pone la cantidad y la línea
 * entra al carrito con su total. No es un artículo: no mueve existencias, y
 * el responsable es quien está en turno.
 *
 * Cada opción es UNA línea del carrito: si ya está, lo que se pone aquí se
 * SUMA a lo que lleva (no se duplica la línea). Para bajar o quitar, en el
 * carrito con − o deslizando.
 */
export function CobroEspecialModal({ open, ...resto }: Props) {
  // El contenido se monta al abrir: cada vez empieza limpio, sin la opción
  // ni la cantidad de la vez anterior.
  return open ? <Contenido {...resto} /> : null;
}

function Contenido({ onClose, cobros, loading }: Omit<Props, "open">) {
  const items = useCarrito((s) => s.items);
  const enTurno = useCarrito((s) => s.enTurno);
  const sumarCobroEspecial = useCarrito((s) => s.sumarCobroEspecial);
  // Con cliente especial activo, desde las piezas del mayoreo se cotiza su
  // precio especial (igual que lo cobra el carrito).
  const precioEspecial = useCarrito((s) => s.precioEspecialActivo);
  const [elegidoId, setElegidoId] = useState<string | null>(null);
  // Piezas que se SUMAN a la línea. `null` = todavía no la toca: se propone
  // el mínimo del mayoreo si es nueva, o 1 si ya está en el carrito.
  const [cantidad, setCantidad] = useState<string | null>(null);

  const piezasEnCarrito = (id: string) =>
    Number(items.find((i) => i.key === llaveCobroEspecial(id))?.cantidad) || 0;

  // Con una sola opción no hay nada que elegir. Si la que el cajero tocó
  // desaparece (admin la apagó con la ventana abierta) NO se cambia sola por
  // otra: hay que volver a elegir.
  const elegido =
    elegidoId !== null
      ? (cobros.find((o) => o.id === elegidoId) ?? null)
      : cobros.length === 1
        ? cobros[0]!
        : null;
  const yaLleva = elegido ? piezasEnCarrito(elegido.id) : 0;
  const texto = cantidad ?? (elegido ? String(yaLleva > 0 ? 1 : elegido.minPz) : "");
  const n = texto.trim() === "" ? NaN : Number(texto);
  // Piezas con las que queda la línea.
  const quedan = yaLleva + n;
  const enteroOk = Number.isInteger(n) && n >= 1;
  const cantidadOk = enteroOk && quedan <= MAX_PIEZAS;

  // Se cotiza la línea completa: sumar piezas puede bajar el precio de las
  // que ya llevaba (de menudeo a mayoreo).
  const cotizacion =
    elegido && cantidadOk
      ? cotizarCobroEspecial(
          elegido,
          quedan,
          items.filter((i) => i.key !== llaveCobroEspecial(elegido.id)),
          { precioEspecial },
        )
      : null;

  function elegir(o: CobroEspecial) {
    setElegidoId(o.id);
    setCantidad(null);
  }

  function sumar(delta: number) {
    const base = Number.isInteger(n) ? n : 0;
    setCantidad(String(Math.min(MAX_PIEZAS - yaLleva, Math.max(1, base + delta))));
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!elegido || !cantidadOk) return;
    sumarCobroEspecial(elegido, n);
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal
      aria-label="Cobro especial"
    >
      <form
        onSubmit={onSubmit}
        noValidate
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-md flex-col gap-4 rounded-t-xl bg-card p-5 shadow-lg sm:rounded-xl"
      >
        <div>
          <h2 className="text-lg font-semibold">Cobro especial</h2>
          <p className="text-sm text-muted-foreground">
            Sin artículo: no descuenta existencias.{" "}
            {enTurno ? (
              <>
                Responsable: <span className="font-semibold text-foreground">{enTurno}</span>{" "}
                (en turno).
              </>
            ) : (
              "El responsable es quien esté en turno."
            )}
          </p>
        </div>

        {loading ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Cargando…</p>
        ) : cobros.length === 0 ? (
          <p className="rounded-lg border border-dashed p-5 text-center text-sm text-muted-foreground">
            Aún no hay cobros especiales. Se crean en el admin, en «Cobros
            especiales».
          </p>
        ) : (
          <ul
            role="radiogroup"
            aria-label="Opciones"
            className="-mx-1 min-h-0 flex-1 list-none space-y-2 overflow-y-auto px-1"
          >
            {cobros.map((o) => {
              const sel = elegido?.id === o.id;
              const lleva = piezasEnCarrito(o.id);
              return (
                <li key={o.id}>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={sel}
                    onClick={() => elegir(o)}
                    className={`flex min-h-[3.5rem] w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2 text-left transition-colors ${
                      sel
                        ? "border-marca bg-marca-suave"
                        : "bg-card hover:bg-muted active:bg-muted"
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="block break-words text-[15px] font-semibold leading-tight">
                        {o.nombre}
                      </span>
                      <span className="block text-[13px] tabular-nums text-muted-foreground">
                        {textoCobroEspecial(o)}
                      </span>
                    </span>
                    {lleva > 0 && (
                      <span className="shrink-0 rounded-full bg-cobro-suave px-2 py-0.5 text-[11px] font-bold text-cobro-texto">
                        Lleva {lleva}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {elegido && (
          <div className="space-y-2">
            <label htmlFor="ce-cantidad" className="text-sm font-medium">
              {yaLleva > 0
                ? `Piezas que se suman a «${elegido.nombre}» (ya lleva ${yaLleva})`
                : `Piezas de «${elegido.nombre}»`}
            </label>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="icon"
                variant="outline"
                onClick={() => sumar(-1)}
                aria-label="Una pieza menos"
                className="h-12 w-12 shrink-0 rounded-[10px]"
              >
                <Minus className="h-5 w-5" />
              </Button>
              <Input
                id="ce-cantidad"
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                value={texto}
                onChange={(e) => setCantidad(e.target.value)}
                onFocus={(e) => e.target.select()}
                className="h-12 text-center text-xl font-bold tabular-nums"
              />
              <Button
                type="button"
                size="icon"
                variant="outline"
                onClick={() => sumar(1)}
                aria-label="Una pieza más"
                className="h-12 w-12 shrink-0 rounded-[10px]"
              >
                <Plus className="h-5 w-5" />
              </Button>
            </div>

            {cotizacion ? (
              <div
                className="rounded-lg bg-muted px-3 py-2"
                data-cotizacion
                aria-live="polite"
              >
                <p className="flex items-baseline justify-between gap-2 tabular-nums">
                  <span className="text-sm">
                    {yaLleva > 0 ? `${yaLleva} + ${n} = ${quedan}` : n} ×{" "}
                    {pesos(cotizacion.precio)}{" "}
                    <span
                      className={`text-[11px] font-bold uppercase ${
                        cotizacion.menudeo ? "text-aviso" : "text-cobro-texto"
                      }`}
                    >
                      {cotizacion.menudeo ? "Menudeo" : cotizacion.especial ? "Precio especial" : "Mayoreo"}
                    </span>
                  </span>
                  <span className="text-xl font-bold">{pesos(cotizacion.total)}</span>
                </p>
                {cotizacion.menudeo && (
                  <p className="text-[12px] text-muted-foreground">
                    Con {piezasTxt(elegido.minPz - cotizacion.piezasTicket)} más en el
                    ticket baja a {pesos(elegido.precio)} c/u.
                  </p>
                )}
              </div>
            ) : (
              <p className="text-sm text-destructive" role="alert">
                {enteroOk
                  ? `Máximo ${MAX_PIEZAS} piezas en la línea.`
                  : "Escribe cuántas piezas (número entero, 1 o más)."}
              </p>
            )}
          </div>
        )}

        <div className="flex gap-2">
          <Button type="button" variant="outline" className="h-12 flex-1" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" className="h-12 flex-[2]" disabled={!elegido || !cantidadOk}>
            {!elegido
              ? "Elige una opción"
              : cotizacion
                ? `Agregar · ${pesos(cotizacion.total)}`
                : "Agregar"}
          </Button>
        </div>
      </form>
    </div>
  );
}
