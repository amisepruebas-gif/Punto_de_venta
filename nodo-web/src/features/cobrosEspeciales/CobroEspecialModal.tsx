import { useRef, useState, type FormEvent } from "react";
import { Check, Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCarrito } from "@/features/ventas/carritoStore";
import {
  cotizarCobroEspecial,
  especialDeCobro,
  llaveCobroEspecial,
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

type Cotizacion = ReturnType<typeof cotizarCobroEspecial>;

/**
 * Cobro especial de mayoreo: el cajero toca una opción que admin dejó hecha
 * (alias + precio menudeo + precio de mayoreo), pone la cantidad y la línea
 * entra al carrito con su total. No es un artículo: no mueve existencias, y
 * el responsable es quien está en turno.
 *
 * Cada opción es UNA línea del carrito y cuenta SOLO sus piezas para el
 * mayoreo. Si ya está, lo que se pone aquí se SUMA a lo que lleva. Para bajar
 * o quitar, en el carrito con − o deslizando.
 *
 * La ventana va arriba de la pantalla y, ya elegida la opción, solo enseña
 * la cantidad y los precios: así el teclado del teléfono o la tablet no tapa
 * el número que se escribe.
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
  const inputRef = useRef<HTMLInputElement>(null);
  // Tocar fuera mientras se escribe solo cierra el teclado, no la ventana.
  const escribiendo = useRef(false);

  const piezasEnCarrito = (id: string) =>
    Number(items.find((i) => i.key === llaveCobroEspecial(id))?.cantidad) || 0;

  // Con una sola opción no hay nada que elegir. Si la que el cajero tocó
  // desaparece (admin la apagó con la ventana abierta) NO se cambia sola por
  // otra: regresa a la lista.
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

  // Se cotiza la línea completa (solo cuentan sus piezas): sumar piezas
  // puede bajar el precio de las que ya llevaba, de menudeo a mayoreo.
  const cotizacion =
    elegido && cantidadOk ? cotizarCobroEspecial(elegido, quedan, { precioEspecial }) : null;
  // La opción tiene precio especial y hay cliente especial en la venta.
  const conEspecial = !!elegido && precioEspecial && especialDeCobro(elegido) !== undefined;

  function elegir(o: CobroEspecial) {
    setElegidoId(o.id);
    setCantidad(null);
  }

  function cambiar() {
    setElegidoId(null);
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
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-3 sm:p-4"
      onPointerDown={() => {
        escribiendo.current =
          !!inputRef.current && document.activeElement === inputRef.current;
      }}
      onClick={() => {
        // Si el campo sigue con el foco (algunos Android no lo sueltan), se
        // le quita para que baje el teclado.
        if (escribiendo.current) inputRef.current?.blur();
        else onClose();
      }}
      role="dialog"
      aria-modal
      aria-label="Cobro especial"
    >
      <form
        onSubmit={onSubmit}
        noValidate
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-md flex-col gap-3 rounded-xl bg-card p-4 shadow-lg sm:max-h-[calc(100dvh-2rem)] sm:p-5"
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
        ) : !elegido ? (
          <ul
            aria-label="Opciones"
            className="-mx-1 min-h-0 flex-1 list-none space-y-2 overflow-y-auto px-1"
          >
            {cobros.map((o) => {
              const lleva = piezasEnCarrito(o.id);
              const especial = precioEspecial ? especialDeCobro(o) : undefined;
              return (
                <li key={o.id}>
                  <button
                    type="button"
                    onClick={() => elegir(o)}
                    data-opcion={o.nombre}
                    className="flex min-h-[3.5rem] w-full items-center justify-between gap-3 rounded-xl border bg-card px-3.5 py-2 text-left transition-colors hover:bg-muted active:bg-muted"
                  >
                    <span className="min-w-0">
                      <span className="block break-words text-[15px] font-semibold leading-tight">
                        {o.nombre}
                      </span>
                      <span className="mt-1 flex flex-wrap gap-1 text-[12px] font-semibold tabular-nums">
                        <span className="rounded bg-aviso-suave px-1.5 py-0.5 text-aviso">
                          Menudeo {pesos(o.menudeo)}
                        </span>
                        <span className="rounded bg-cobro-suave px-1.5 py-0.5 text-cobro-texto">
                          Mayoreo {pesos(o.precio)} desde {o.minPz} pz
                        </span>
                        {especial !== undefined && (
                          <span className="rounded bg-cobro-suave px-1.5 py-0.5 text-cobro-texto">
                            Especial {pesos(especial)}
                          </span>
                        )}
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
        ) : (
          <div className="-mx-1 min-h-0 flex-1 space-y-3 overflow-y-auto px-1">
            <div
              className="flex items-center justify-between gap-3 rounded-xl border border-marca bg-marca-suave px-3.5 py-2"
              data-elegido
            >
              <div className="min-w-0">
                <p className="break-words text-[15px] font-semibold leading-tight">
                  {elegido.nombre}
                </p>
                <p className="text-[13px] text-muted-foreground">
                  {yaLleva > 0
                    ? `Ya lleva ${piezasTxt(yaLleva)} en la venta`
                    : "Todavía no está en la venta"}
                </p>
              </div>
              {cobros.length > 1 && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={cambiar}
                  className="h-10 shrink-0 bg-card"
                >
                  Cambiar
                </Button>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="ce-cantidad" className="text-sm font-medium">
                {yaLleva > 0 ? `Piezas que se suman (ya lleva ${yaLleva})` : "Piezas"}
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
                  ref={inputRef}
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
            </div>

            {/* El total y el aviso, pegados al campo: con el teclado abierto
                siguen a la vista. */}
            {cotizacion ? (
              <Resumen
                opcion={elegido}
                cotizacion={cotizacion}
                yaLleva={yaLleva}
                n={n}
                quedan={quedan}
                conEspecial={conEspecial}
              />
            ) : (
              <p className="text-sm text-destructive" role="alert">
                {enteroOk
                  ? `Máximo ${MAX_PIEZAS} piezas en la línea.`
                  : "Escribe cuántas piezas (número entero, 1 o más)."}
              </p>
            )}

            <Niveles opcion={elegido} cotizacion={cotizacion} conEspecial={conEspecial} />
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

/**
 * Los precios de la opción, lado a lado, con el que se cobra marcado: al
 * llegar a las piezas del mayoreo la marca pasa de «Menudeo» a «Mayoreo» (o
 * al precio especial del cliente) y el precio que ya no aplica se tacha.
 */
function Niveles({
  opcion,
  cotizacion,
  conEspecial,
}: {
  opcion: CobroEspecial;
  cotizacion: Cotizacion | null;
  conEspecial: boolean;
}) {
  const especial = especialDeCobro(opcion);
  const niveles = [
    {
      clave: "menudeo",
      titulo: "Menudeo",
      precio: opcion.menudeo,
      detalle: opcion.minPz === 2 ? "1 pieza" : `1 a ${opcion.minPz - 1} piezas`,
      activo: !!cotizacion?.menudeo,
    },
    {
      clave: "mayoreo",
      titulo: "Mayoreo",
      precio: opcion.precio,
      detalle: `Desde ${opcion.minPz} piezas`,
      activo: !!cotizacion && !cotizacion.menudeo && !cotizacion.especial,
    },
    ...(conEspecial && especial !== undefined
      ? [
          {
            clave: "especial",
            titulo: "Especial",
            precio: especial,
            detalle: `Cliente, desde ${opcion.minPz}`,
            activo: !!cotizacion?.especial,
          },
        ]
      : []),
  ];
  return (
    <div
      className={`grid gap-2 ${niveles.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}
      data-niveles
    >
      {niveles.map((nv) => {
        // Precio que ya no aplica porque se cobra uno más barato.
        const tachado = !nv.activo && !!cotizacion && nv.precio > cotizacion.precio;
        return (
          <div
            key={nv.clave}
            data-nivel={nv.clave}
            data-activo={nv.activo ? "1" : undefined}
            className={`rounded-xl border-2 px-3 py-2 transition-colors duration-300 ${
              !nv.activo
                ? "border-transparent bg-muted text-muted-foreground"
                : nv.clave === "menudeo"
                  ? "border-aviso-borde bg-aviso-suave text-aviso"
                  : "border-cobro bg-cobro-suave text-cobro-texto"
            }`}
          >
            <p className="flex items-center justify-between gap-1 text-[11px] font-bold uppercase tracking-wide">
              {nv.titulo}
              {nv.activo && <Check className="h-4 w-4 shrink-0" aria-label="Se cobra así" />}
            </p>
            <p
              className={`text-lg font-bold tabular-nums ${
                tachado ? "line-through decoration-2 opacity-60" : ""
              }`}
            >
              {pesos(nv.precio)}
              <span className="text-xs font-medium"> c/u</span>
            </p>
            <p className="text-[12px] leading-tight">{nv.detalle}</p>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Cuánto queda la línea y qué le falta: en menudeo, las piezas que faltan
 * para el mayoreo (con su barra); ya en mayoreo, cuánto se ahorra.
 */
function Resumen({
  opcion,
  cotizacion,
  yaLleva,
  n,
  quedan,
  conEspecial,
}: {
  opcion: CobroEspecial;
  cotizacion: Cotizacion;
  yaLleva: number;
  n: number;
  quedan: number;
  conEspecial: boolean;
}) {
  const precioAlLlegar = conEspecial ? (especialDeCobro(opcion) ?? opcion.precio) : opcion.precio;
  return (
    <div
      className={`space-y-1.5 rounded-lg px-3 py-2 transition-colors duration-300 ${
        cotizacion.menudeo ? "bg-aviso-suave" : "bg-cobro-suave"
      }`}
      data-cotizacion
      aria-live="polite"
    >
      <p className="flex items-baseline justify-between gap-2 tabular-nums">
        <span className="text-sm">
          {yaLleva > 0 ? `${yaLleva} + ${n} = ${quedan}` : n} × {pesos(cotizacion.precio)}
        </span>
        <span className="text-xl font-bold">{pesos(cotizacion.total)}</span>
      </p>
      {cotizacion.menudeo ? (
        <div className="space-y-1">
          <div
            className="h-2 overflow-hidden rounded-full bg-background"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={opcion.minPz}
            aria-valuenow={quedan}
            aria-label="Piezas para el mayoreo"
          >
            <div
              className="h-full rounded-full bg-amber-500 transition-[width] duration-300"
              style={{ width: `${Math.min(100, (quedan / opcion.minPz) * 100)}%` }}
            />
          </div>
          <p className="text-[13px] font-semibold text-aviso" data-faltan>
            Faltan {piezasTxt(cotizacion.faltan)} para mayoreo: bajaría a{" "}
            {pesos(precioAlLlegar)} c/u.
          </p>
        </div>
      ) : (
        <p className="flex items-center gap-1.5 text-[13px] font-semibold text-cobro-texto" data-ya-mayoreo>
          <Check className="h-4 w-4 shrink-0" aria-hidden />
          {cotizacion.especial ? "Precio especial del cliente" : "Ya es mayoreo"}: ahorra{" "}
          {pesos(cotizacion.ahorro)} contra menudeo.
        </p>
      )}
    </div>
  );
}
