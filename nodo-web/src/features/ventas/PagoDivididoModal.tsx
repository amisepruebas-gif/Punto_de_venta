import { useRef, type FormEvent } from "react";
import { ArrowLeftRight, Banknote, CreditCard, X, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useBackHandler } from "@/lib/back-handler";
import {
  FORMAS_DE_PAGO,
  NOMBRE_FORMA,
  pesosExactos,
  ponerResto,
  type DivisionCapturada,
  type DivisionResuelta,
  type FormaDePago,
} from "@shared";

const ICONO: Record<FormaDePago, LucideIcon> = {
  efectivo: Banknote,
  tarjeta: CreditCard,
  transferencia: ArrowLeftRight,
};

type Props = {
  total: number;
  division: DivisionCapturada;
  resuelta: DivisionResuelta;
  /** La caja tiene terminal vinculada: sin ella no se divide con tarjeta. */
  conTarjeta: boolean;
  onCambiar: (d: DivisionCapturada) => void;
  onClose: () => void;
};

/**
 * Reparte el total entre efectivo, tarjeta y transferencia. Va pegada arriba
 * para que el teclado de la tablet no tape los campos. Solo captura: se cobra
 * con el botón Cobrar de siempre.
 */
export function PagoDivididoModal({
  total,
  division,
  resuelta: r,
  conTarjeta,
  onCambiar,
  onClose,
}: Props) {
  const formRef = useRef<HTMLFormElement>(null);
  // Tocar fuera mientras se escribe solo cierra el teclado, no la ventana.
  const escribiendo = useRef<HTMLInputElement | null>(null);

  useBackHandler(() => {
    onClose();
    return true;
  }, [onClose]);

  const repartido = r.faltan === 0 && r.sobran === 0;

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!r.error) onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-3 sm:p-4"
      onPointerDown={() => {
        const a = document.activeElement;
        escribiendo.current =
          a instanceof HTMLInputElement && formRef.current?.contains(a) ? a : null;
      }}
      onClick={() => {
        if (escribiendo.current) escribiendo.current.blur();
        else onClose();
      }}
      role="dialog"
      aria-modal
      aria-label="Pago dividido"
    >
      <form
        ref={formRef}
        onSubmit={onSubmit}
        noValidate
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-md flex-col gap-2.5 overflow-y-auto rounded-xl bg-card p-4 shadow-lg sm:max-h-[calc(100dvh-2rem)]"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">
            Pago dividido · <span className="tabular-nums">{pesosExactos(total)}</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Arriba de los campos: con el teclado abierto se sigue viendo. */}
        <p
          role="status"
          data-reparto={repartido ? "completo" : r.faltan > 0 ? "faltan" : "sobran"}
          className={`rounded-[10px] px-3 py-2 text-[15px] font-semibold tabular-nums ${
            repartido
              ? "bg-cobro-suave text-cobro-texto"
              : "border border-aviso-borde bg-aviso-suave text-aviso"
          }`}
        >
          {repartido
            ? "Total repartido"
            : r.faltan > 0
              ? `Faltan ${pesosExactos(r.faltan)} por repartir`
              : `Te pasaste por ${pesosExactos(r.sobran)}`}
        </p>

        {FORMAS_DE_PAGO.map((f) => {
          const Icono = ICONO[f];
          const apagada = f === "tarjeta" && !conTarjeta;
          return (
            <div key={f} data-forma={f}>
              <div className="flex items-center gap-2">
                <label
                  className={`flex h-[3.25rem] min-w-0 flex-1 items-center gap-2 rounded-[10px] border-[1.5px] pl-3 pr-2 transition-colors focus-within:border-marca ${
                    apagada
                      ? "border-dashed bg-muted text-muted-foreground"
                      : r[f] > 0
                        ? "border-marca/60 bg-card"
                        : "border-border bg-card"
                  }`}
                >
                  <Icono className="h-[18px] w-[18px] shrink-0" aria-hidden />
                  <span className="text-sm font-semibold">{NOMBRE_FORMA[f]}</span>
                  <Input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="any"
                    disabled={apagada}
                    aria-label={NOMBRE_FORMA[f]}
                    value={apagada ? "" : division[f]}
                    onChange={(e) => onCambiar({ ...division, [f]: e.target.value })}
                    onFocus={(e) => e.target.select()}
                    placeholder={apagada ? "" : "0"}
                    className="h-11 min-w-0 flex-1 rounded-none border-0 bg-transparent px-1 text-right text-xl font-bold tabular-nums shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
                  />
                </label>
                <button
                  type="button"
                  disabled={apagada || total <= 0}
                  onClick={() => onCambiar(ponerResto(division, f, total, { conTarjeta }))}
                  aria-label={`Poner el resto en ${NOMBRE_FORMA[f].toLowerCase()}`}
                  className="h-[3.25rem] w-[4.75rem] shrink-0 rounded-[10px] border bg-card text-sm font-semibold transition-colors hover:bg-muted disabled:opacity-40"
                >
                  El resto
                </button>
              </div>
              {apagada && (
                <p className="pt-1 text-[12.5px] text-muted-foreground">
                  Esta caja no tiene terminal vinculada. Se asigna en admin → Nodos.
                </p>
              )}
              {f === "tarjeta" && r.comision > 0 && (
                <p className="pt-1 text-[12.5px] font-medium text-aviso tabular-nums">
                  Con comisión de {pesosExactos(r.comision)} se cobran{" "}
                  {pesosExactos(r.tarjetaConComision)} a la tarjeta.
                </p>
              )}
              {f === "efectivo" && r.efectivo > 0 && (
                <div className="flex items-center gap-2 pt-1.5">
                  <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-[10px] bg-muted pl-3 pr-2">
                    <span className="text-[13px] font-semibold text-muted-foreground">
                      Recibido
                    </span>
                    <Input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      aria-label="Efectivo recibido"
                      value={division.recibido}
                      onChange={(e) => onCambiar({ ...division, recibido: e.target.value })}
                      placeholder={String(r.efectivo)}
                      className="h-10 min-w-0 flex-1 rounded-none border-0 bg-transparent px-1 text-right text-lg font-bold tabular-nums shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
                    />
                  </label>
                  <p
                    className={`w-[8.5rem] shrink-0 text-right text-sm font-semibold tabular-nums ${
                      r.recibido < r.efectivo ? "text-aviso" : "text-cobro-texto"
                    }`}
                    data-cambio-dividido
                  >
                    {r.recibido < r.efectivo
                      ? `Faltan ${pesosExactos(r.efectivo - r.recibido)}`
                      : `Cambio ${pesosExactos(r.cambio)}`}
                  </p>
                </div>
              )}
            </div>
          );
        })}

        <Button type="submit" className="h-12 shrink-0" disabled={!!r.error}>
          {repartido && r.error ? r.error : "Listo"}
        </Button>
      </form>
    </div>
  );
}
