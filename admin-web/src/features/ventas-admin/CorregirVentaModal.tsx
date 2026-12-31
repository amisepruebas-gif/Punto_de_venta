import { useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { fnCorregirVenta, type CorregirVentaOutput } from "@/firebase/callables";
import {
  MOTIVO_MAXIMO,
  MOTIVO_MINIMO,
  NOMBRE_FORMA,
  cobroRegistrado,
  cuentaAMostrar,
  cuentaDeVenta,
  diferenciaDeVenta,
  generarID,
  partesDePago,
  pesosExactos,
  planearCorreccion,
  textoCambioEnCorte,
  textoCobro,
  textoCuentaDeVenta,
  textoDiferencia,
  type CorreccionCapturada,
  type CualCuenta,
  type CuentasParaCobrar,
  type FormaDePago,
  type Venta,
} from "@shared";
import { fechaHoraMX } from "./CorreccionesDeVenta";

/** El orden en que se piden. */
const FORMAS: readonly FormaDePago[] = ["efectivo", "transferencia", "tarjeta"];

/** Qué pasó con lo que falta. "mismoDia" no se guarda: suma el dinero arriba. */
type QuePaso = "mismoDia" | "anticipo" | "error";

const QUE_PASO: ReadonlyArray<[QuePaso, string]> = [
  ["mismoDia", "Lo pagaron ese día de otra forma"],
  ["anticipo", "Lo pagaron otro día (anticipo)"],
  ["error", "No se cobró: fue un error"],
];

/** Errores en que no se sabe si llegó: se puede reintentar lo mismo. */
const SIN_RESPUESTA = [
  "functions/internal",
  "functions/unavailable",
  "functions/deadline-exceeded",
];

const texto = (n: number) => (n > 0 ? String(Math.round(n * 100) / 100) : "");

/**
 * Corrige lo que entró por una venta. Admin escribe cuánto entró ese día por
 * cada forma de pago; si es menos de lo que registró la caja, dice qué pasó
 * con el resto. Lo guarda la function `corregirVenta`.
 */
export function CorregirVentaModal({
  negocioId,
  venta,
  cuentas,
  onClose,
}: {
  negocioId: string;
  /** Como se veía al abrir la ventana. */
  venta: Venta;
  cuentas: CuentasParaCobrar;
  onClose: () => void;
}) {
  const registrado = cobroRegistrado(venta);
  const totalRegistrado = Number(registrado.montoCobro) || 0;
  const [montos, setMontos] = useState<Record<FormaDePago, string>>(() => {
    const p = partesDePago(venta);
    return {
      efectivo: texto(p.efectivo),
      transferencia: texto(p.transferencia),
      tarjeta: texto(p.tarjeta),
    };
  });
  const previa = diferenciaDeVenta(venta);
  const [quePaso, setQuePaso] = useState<QuePaso | null>(previa?.tipo ?? null);
  const [formaAnticipo, setFormaAnticipo] = useState<FormaDePago | null>(previa?.forma ?? null);
  const guardada = venta.cuentaTransferencia ?? registrado.cuentaTransferencia;
  const [cual, setCual] = useState<CualCuenta>(guardada?.cual ?? "primaria");
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [listo, setListo] = useState<CorregirVentaOutput | null>(null);
  /** El id de cada corrección: el mismo mientras se reintente lo mismo. */
  const intento = useRef({ que: "", id: "" });

  const n = (f: FormaDePago) => Number(montos[f]) || 0;
  const total = Math.round(FORMAS.reduce((s, f) => s + n(f) * 100, 0)) / 100;
  const faltan = Math.max(0, Math.round((totalRegistrado - total) * 100) / 100);

  // La cuenta solo se manda si es otra: la que ya guardó la venta se queda
  // con el banco y el número con que se cobró, aunque hoy sean otros.
  const otraCuenta =
    n("transferencia") > 0 && guardada?.cual !== cual
      ? cuentaAMostrar(cuentas, cual === "secundaria")
      : null;
  const captura: CorreccionCapturada = {
    efectivo: n("efectivo"),
    transferencia: n("transferencia"),
    tarjeta: n("tarjeta"),
    motivo,
    ...(quePaso === "error" ? { diferencia: { tipo: "error" } } : {}),
    ...(quePaso === "anticipo"
      ? { diferencia: { tipo: "anticipo", ...(formaAnticipo ? { forma: formaAnticipo } : {}) } }
      : {}),
    ...(otraCuenta ? { cuentaTransferencia: cuentaDeVenta(otraCuenta) } : {}),
  };
  // Lo que quedaría, aunque todavía falte escribir el motivo.
  const plan = planearCorreccion(venta, {
    ...captura,
    motivo: motivo.trim().length < MOTIVO_MINIMO ? "—".repeat(MOTIVO_MINIMO) : motivo,
  });
  const cambioEnCorte = plan.error === null ? textoCambioEnCorte(venta, plan.ahora) : "";

  function ponerMonto(f: FormaDePago, valor: string) {
    setMontos((m) => ({ ...m, [f]: valor }));
    setError(null);
  }

  /** Lo que falta entró ese mismo día por `f`: se le suma arriba. */
  function sumarA(f: FormaDePago) {
    ponerMonto(f, texto(n(f) + faltan));
    setQuePaso(null);
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (faltan > 0 && quePaso === "mismoDia") {
      setError(`Elige cómo pagaron los ${pesosExactos(faltan)}`);
      return;
    }
    const revision = planearCorreccion(venta, captura);
    if (revision.error !== null) {
      setError(revision.error);
      return;
    }
    const que = JSON.stringify(captura);
    if (intento.current.que !== que) intento.current = { que, id: generarID() };
    setGuardando(true);
    setError(null);
    try {
      const r = await fnCorregirVenta({
        ...captura,
        negocioId,
        sucursalId: venta.sucursalId,
        dia: venta.id_registro,
        ventaId: venta.ventaId,
        correccionId: intento.current.id,
        montoVisto: String(venta.montoCobro),
        vistas: venta.correcciones?.length ?? 0,
      });
      setListo(r.data);
    } catch (err) {
      setError(
        SIN_RESPUESTA.includes((err as { code?: string }).code ?? "")
          ? "No se pudo guardar. Revisa tu internet e inténtalo de nuevo."
          : (err as Error).message,
      );
    } finally {
      setGuardando(false);
    }
  }

  if (listo) {
    const cerrados = listo.cortes.filter((c) => c.cerrado);
    return (
      <Ventana titulo="Venta corregida" onClose={onClose}>
        <div className="space-y-4" data-listo>
          <h2 className="text-lg font-semibold">Listo, venta corregida</h2>
          <p className="text-sm">
            {cerrados.length > 0
              ? `También se corrigió el corte que ya estaba cerrado: ${cerrados.map((c) => c.nombre).join(", ")}.`
              : listo.cortes.length > 0
                ? "El corte sigue abierto y ya la toma en cuenta."
                : listo.repetida
                  ? "Ya estaba guardada."
                  : "Esta venta no está en ningún corte."}
          </p>
          <Button className="w-full" onClick={onClose} autoFocus>
            Cerrar
          </Button>
        </div>
      </Ventana>
    );
  }

  return (
    <Ventana
      titulo={`Corregir la venta ${venta.numeroDeVenta}`}
      onClose={() => !guardando && onClose()}
    >
      <form onSubmit={guardar} noValidate className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold">Corregir venta {venta.numeroDeVenta}</h2>
          <p className="text-sm text-muted-foreground" data-registrado>
            {fechaHoraMX(venta.fechaISO)} · La caja registró {textoCobro(registrado)}.
          </p>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">¿Cuánto entró ese día?</legend>
          <div className="grid grid-cols-3 gap-2">
            {FORMAS.map((f) => (
              <div key={f} className="space-y-1">
                <Label htmlFor={`cv-${f}`} className="text-xs text-muted-foreground">
                  {NOMBRE_FORMA[f]}
                </Label>
                <Input
                  id={`cv-${f}`}
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  placeholder="0"
                  className="px-2 text-base tabular-nums"
                  value={montos[f]}
                  onChange={(e) => ponerMonto(f, e.target.value)}
                />
              </div>
            ))}
          </div>
          {n("transferencia") > 0 && cuentas.primaria && cuentas.secundaria && (
            <div className="grid gap-1 pt-1" data-cuentas>
              <p className="text-xs text-muted-foreground">¿A qué cuenta?</p>
              {(["primaria", "secundaria"] as const).map((c) => (
                <Opcion key={c} activa={cual === c} onClick={() => setCual(c)}>
                  {textoCuentaDeVenta(
                    guardada?.cual === c ? guardada : cuentaDeVenta({ cual: c, datos: cuentas[c]! }),
                  )}
                </Opcion>
              ))}
            </div>
          )}
        </fieldset>

        {faltan > 0 && (
          <fieldset className="space-y-2" data-faltan>
            <legend className="text-sm font-medium">
              Faltan {pesosExactos(faltan)}. ¿Qué pasó con ese dinero?
            </legend>
            <div className="grid gap-1">
              {QUE_PASO.map(([k, etiqueta]) => (
                <Opcion
                  key={k}
                  activa={quePaso === k}
                  onClick={() => {
                    setQuePaso(k);
                    setError(null);
                  }}
                >
                  {etiqueta}
                </Opcion>
              ))}
            </div>
            {(quePaso === "mismoDia" || quePaso === "anticipo") && (
              <div className="space-y-1" data-como>
                <p className="text-xs text-muted-foreground">¿Cómo lo pagaron?</p>
                <div className="grid grid-cols-3 gap-1">
                  {FORMAS.map((f) => (
                    <Opcion
                      key={f}
                      centrada
                      activa={quePaso === "anticipo" && formaAnticipo === f}
                      onClick={() => {
                        setError(null);
                        if (quePaso === "mismoDia") sumarA(f);
                        else setFormaAnticipo(f);
                      }}
                    >
                      {NOMBRE_FORMA[f]}
                    </Opcion>
                  ))}
                </div>
              </div>
            )}
          </fieldset>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="cv-motivo">¿Por qué la corriges?</Label>
          <Textarea
            id="cv-motivo"
            value={motivo}
            onChange={(e) => {
              setMotivo(e.target.value);
              setError(null);
            }}
            maxLength={MOTIVO_MAXIMO}
            rows={2}
            className="min-h-[60px] text-base"
            placeholder="Ej. Ya habían dado anticipo de $50"
          />
        </div>

        {plan.error === null && (
          <div className="space-y-0.5 rounded-md bg-muted px-3 py-2 text-sm tabular-nums" data-vista>
            <p>Antes: {textoCobro(venta)}</p>
            <p className="font-semibold">Queda: {textoCobro(plan.ahora)}</p>
            {plan.diferencia && <p>{textoDiferencia(plan.diferencia)}</p>}
            <p>{cambioEnCorte ? `En el corte: ${cambioEnCorte}.` : "El corte no cambia."}</p>
          </div>
        )}

        <p className="text-[11px] text-muted-foreground">
          No cambia los artículos, las existencias ni el cashback.
          {venta.pagoClip && " Tampoco devuelve dinero en la terminal: eso se hace en la terminal."}
        </p>

        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}

        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            className="flex-1"
            onClick={onClose}
            disabled={guardando}
          >
            Cancelar
          </Button>
          <Button type="submit" className="flex-[2]" disabled={guardando}>
            {guardando ? "Guardando…" : "Guardar corrección"}
          </Button>
        </div>
      </form>
    </Ventana>
  );
}

function Ventana({
  titulo,
  onClose,
  children,
}: {
  titulo: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal
      aria-label={titulo}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-xl bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-lg sm:rounded-lg"
      >
        {children}
      </div>
    </div>
  );
}

function Opcion({
  activa,
  centrada,
  onClick,
  children,
}: {
  activa: boolean;
  centrada?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={activa}
      onClick={onClick}
      className={`min-h-10 rounded-md border px-2 py-1.5 text-sm ${centrada ? "text-center" : "text-left"} ${
        activa ? "border-primary bg-primary/10 font-semibold" : "border-input bg-background"
      }`}
    >
      {children}
    </button>
  );
}
