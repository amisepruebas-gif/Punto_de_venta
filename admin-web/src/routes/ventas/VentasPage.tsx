import { Fragment, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeftRight,
  Banknote,
  ChevronDown,
  CreditCard,
  Lock,
  Package,
  Pencil,
  ShoppingBag,
  X,
  Zap,
} from "lucide-react";
import { useVentasAdmin } from "@/features/ventas-admin/useVentasAdmin";
import { useSucursales } from "@/features/sucursales/useSucursales";
import { usePinVentas } from "@/features/ventas-admin/usePinVentas";
import { CorregirVentaModal } from "@/features/ventas-admin/CorregirVentaModal";
import { CorreccionesDeVenta } from "@/features/ventas-admin/CorreccionesDeVenta";
import {
  diaDe,
  queSeVendio,
  rangoFechas,
  totalesPorDia,
  type RangoPreset,
} from "@/features/ventas-admin/listaVentas";
import { useCapa } from "@/hooks/useCapa";
import { useHoy } from "@/hooks/useHoy";
import { useNegocio } from "@/hooks/useNegocio";
import { horaDe, nombreDeDia } from "@/lib/dias";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  ETIQUETA_INVITACION,
  cuentasParaCobrar,
  llevaTransferencia,
  pagadaASecundaria,
  precioCobradoLinea,
  subtotalLinea,
  textoCuentaDeVenta,
  textoPagoDividido,
  type MovimientoPago,
  type Venta,
  type VentaArticulo,
} from "@shared";

/** Tope de ventas que se piden de una vez (30 días son unas 600). */
const LIMITE = 3000;
/** Cuántas se enseñan; las demás salen con «Ver más». */
const POR_PAGINA = 100;

function fmtFull(n: number): string {
  return `$${n.toLocaleString("es-MX")}`;
}

function fmtVentas(n: number): string {
  return `${n.toLocaleString("es-MX")} venta${n === 1 ? "" : "s"}`;
}

/** Se cobró sin internet y el servidor todavía no le pone su número. */
function sinNumero(v: Venta): boolean {
  return String(v.numeroDeVenta).startsWith("OFFLINE-");
}

function horaCorta(fecha: string): string {
  const t = fecha.split(" ")[1] ?? "";
  return t.slice(0, 5);
}

function metodoLabel(m: MovimientoPago): string {
  if (m === "pagoEfectivo") return "Efectivo";
  if (m === "pagoTarjeta") return "Tarjeta";
  if (m === "pagoTransferencia") return "Transferencia";
  return "Dividido";
}

function metodoIcon(m: MovimientoPago) {
  if (m === "pagoTarjeta") return CreditCard;
  if (m === "pagoTransferencia") return ArrowLeftRight;
  return Banknote;
}

function metodoColor(m: MovimientoPago): string {
  if (m === "pagoTarjeta")
    return "text-orange-700 bg-orange-50 border-orange-200";
  if (m === "pagoTransferencia")
    return "text-blue-700 bg-blue-50 border-blue-200";
  if (m === "pagoDividido")
    return "text-violet-700 bg-violet-50 border-violet-200";
  return "text-emerald-700 bg-emerald-50 border-emerald-200";
}

export function VentasPage() {
  const { sucursales } = useSucursales();
  const { negocio, negocioId } = useNegocio();
  const hoy = useHoy();
  const [corrigiendo, setCorrigiendo] = useState<Venta | null>(null);
  const capaCorregir = useCapa("corregir");
  const [verClave, setVerClave] = useState(false);
  const [preset, setPreset] = useState<RangoPreset>("hoy");
  const [customFrom, setCustomFrom] = useState(hoy);
  const [customTo, setCustomTo] = useState(hoy);
  const [sucursalId, setSucursalId] = useState<string | null>(null);
  const [movimiento, setMovimiento] = useState<MovimientoPago | "">("");
  const [zoomImage, setZoomImage] = useState<{ src: string; alt: string } | null>(null);
  const { abierta: fotoAbierta, abrir: abrirFoto, cerrar: cerrarFoto } = useCapa("foto");

  useEffect(() => {
    if (!fotoAbierta) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") cerrarFoto();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [fotoAbierta, cerrarFoto]);

  const rango = useMemo(
    () => rangoFechas(preset, hoy, customFrom, customTo),
    [preset, hoy, customFrom, customTo],
  );

  const { ventas, loading, fromCache, incompleta } = useVentasAdmin({
    desde: rango.desde,
    hasta: rango.hasta,
    sucursalId,
    limite: LIMITE,
  });

  const filtradas = useMemo(() => {
    if (!movimiento) return ventas;
    return ventas.filter((v) => v.movimiento === movimiento);
  }, [ventas, movimiento]);

  const totales = useMemo(() => {
    const total = filtradas.reduce(
      (acc, v) => acc + (Number(v.montoCobro) || 0),
      0,
    );
    return { total, count: filtradas.length };
  }, [filtradas]);

  // Ventas que aún tienen `numeroDeVenta` con prefijo "OFFLINE-" — el
  // reconciliador no les ha asignado número real todavía. Si una lleva
  // > 1 hora pendiente algo está mal (Cloud Function detenida, error,
  // etc.) y mostramos una alerta visual.
  const pendientesOffline = useMemo(() => {
    const ahora = Date.now();
    return ventas
      .filter(sinNumero)
      .map((v) => {
        const ts = Date.parse(v.fechaISO || "");
        const edadMin = isFinite(ts) ? Math.floor((ahora - ts) / 60000) : 0;
        return { venta: v, edadMin };
      });
  }, [ventas]);

  return (
    <div className="container flex max-w-6xl flex-col gap-4 px-3 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-2 sm:px-6 md:py-6">
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
            Ventas
          </h1>
          {/* Indicador EN VIVO vs SINCRONIZANDO. Cuando `fromCache=true` el
              cliente todavía no confirmó con el servidor — los datos son del
              IndexedDB local. Cuando `fromCache=false` la conexión está
              caliente y cualquier venta nueva aparece al instante. */}
          {!loading && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                fromCache
                  ? "bg-amber-500/10 text-amber-700"
                  : "bg-emerald-500/10 text-emerald-700"
              }`}
              title={
                fromCache
                  ? "Mostrando datos locales — esperando confirmación del servidor"
                  : "Listener en vivo — ventas nuevas aparecen automáticamente"
              }
            >
              <span
                className={`inline-block h-1.5 w-1.5 rounded-full ${
                  fromCache ? "bg-amber-500" : "animate-pulse bg-emerald-500"
                }`}
              />
              {fromCache ? "Sincronizando" : "En vivo"}
            </span>
          )}
          <button
            type="button"
            onClick={() => setVerClave(!verClave)}
            aria-expanded={verClave}
            className="-mr-2 ml-auto flex h-11 touch-manipulation select-none items-center gap-1.5 rounded-md px-2 text-sm text-muted-foreground [-webkit-tap-highlight-color:transparent] active:bg-accent md:hidden"
          >
            <Lock className="h-4 w-4" />
            Contraseña
          </button>
        </div>
        <p className="hidden text-sm text-muted-foreground md:block">
          Historial del negocio
        </p>
      </div>

      <div className={cn("md:block", !verClave && "hidden")}>
        <PinCard />
      </div>

      {pendientesOffline.length > 0 && (
        <PendientesOfflineCard items={pendientesOffline} />
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:rounded-lg md:border md:bg-card md:p-4">
        <div className="col-span-2 space-y-1.5 md:order-1 md:col-span-1">
          <Label className="max-md:sr-only">Rango</Label>
          <div className="grid grid-cols-4 gap-1 md:flex md:flex-wrap">
            {(["hoy", "7d", "30d", "custom"] as RangoPreset[]).map((p) => (
              <Button
                key={p}
                size="sm"
                variant={preset === p ? "default" : "outline"}
                onClick={() => setPreset(p)}
                aria-pressed={preset === p}
                className="h-11 px-2 md:h-8 md:px-3"
              >
                {p === "hoy"
                  ? "Hoy"
                  : p === "7d"
                    ? "7 días"
                    : p === "30d"
                      ? "30 días"
                      : "Rango"}
              </Button>
            ))}
          </div>
          {preset === "custom" && (
            <div className="flex gap-2">
              <Input
                type="date"
                aria-label="Desde"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="max-md:h-11 max-md:text-base"
              />
              <Input
                type="date"
                aria-label="Hasta"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="max-md:h-11 max-md:text-base"
              />
            </div>
          )}
        </div>

        {sucursales.length > 1 && (
          <div className="min-w-0 space-y-1 md:order-2 md:space-y-1.5">
            <Label htmlFor="ventas-sucursal" className="max-md:text-xs max-md:text-muted-foreground">
              Sucursal
            </Label>
            <select
              id="ventas-sucursal"
              value={sucursalId ?? ""}
              onChange={(e) => setSucursalId(e.target.value || null)}
              className="h-11 w-full rounded-md border border-input bg-background px-3 text-base md:h-10 md:text-sm"
            >
              <option value="">Todas</option>
              {sucursales.map((s) => (
                <option key={s.sucursalId} value={s.sucursalId}>
                  {s.nombre}
                </option>
              ))}
            </select>
          </div>
        )}

        <div
          className={cn(
            "min-w-0 space-y-1 md:order-3 md:space-y-1.5",
            sucursales.length <= 1 && "max-md:col-span-2",
          )}
        >
          <Label htmlFor="ventas-pago" className="max-md:text-xs max-md:text-muted-foreground">
            Forma de pago
          </Label>
          <select
            id="ventas-pago"
            value={movimiento}
            onChange={(e) =>
              setMovimiento(e.target.value as MovimientoPago | "")
            }
            className="h-11 w-full rounded-md border border-input bg-background px-3 text-base md:h-10 md:text-sm"
          >
            <option value="">Todas</option>
            <option value="pagoEfectivo">Efectivo</option>
            <option value="pagoTransferencia">Transferencia</option>
            <option value="pagoTarjeta">Tarjeta</option>
            <option value="pagoDividido">Dividido</option>
          </select>
        </div>

        {/* En el teléfono va arriba de todo; en computadora, a la derecha. */}
        <div className="order-first col-span-2 flex flex-row-reverse items-baseline justify-between gap-3 md:order-last md:col-span-1 md:flex-col md:items-stretch md:justify-end md:space-y-1 md:rounded-md md:bg-muted/50 md:p-3">
          <p className="text-sm text-muted-foreground md:text-xs">
            {!loading && fmtVentas(totales.count)}
          </p>
          <p className="text-3xl font-bold tabular-nums md:text-2xl">
            {loading ? "…" : fmtFull(totales.total)}
          </p>
        </div>
      </div>

      {incompleta && (
        <p className="text-sm text-amber-700">
          Son muchas ventas: aquí solo se suman las últimas {LIMITE.toLocaleString("es-MX")}.
          Elige menos días para verlas completas.
        </p>
      )}

      {loading ? (
        <p className="py-8 text-center text-sm text-muted-foreground">
          Cargando…
        </p>
      ) : filtradas.length === 0 ? (
        <div className="rounded-lg border border-dashed p-12 text-center">
          <ShoppingBag className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="mt-2 text-sm text-muted-foreground">
            Sin ventas en el rango
          </p>
        </div>
      ) : (
        <ListaVentas
          // Otro filtro es otra lista: empieza desde el principio.
          key={`${preset} ${customFrom} ${customTo} ${sucursalId} ${movimiento}`}
          ventas={filtradas}
          porDia={preset !== "hoy"}
          sucursales={new Map(sucursales.map((s) => [s.sucursalId, s.nombre]))}
          onZoom={(src, alt) => {
            setZoomImage({ src, alt });
            abrirFoto();
          }}
          onCorregir={(v) => {
            setCorrigiendo(v);
            capaCorregir.abrir();
          }}
        />
      )}

      {capaCorregir.abierta && corrigiendo && negocioId && (
        <CorregirVentaModal
          negocioId={negocioId}
          venta={corrigiendo}
          cuentas={cuentasParaCobrar(
            negocio,
            sucursales.find((s) => s.sucursalId === corrigiendo.sucursalId),
          )}
          onClose={capaCorregir.cerrar}
        />
      )}

      {fotoAbierta && zoomImage && (
        <div
          onClick={cerrarFoto}
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[9999] flex cursor-zoom-out items-center justify-center bg-black/85 p-5 animate-in fade-in duration-150"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              cerrarFoto();
            }}
            aria-label="Cerrar"
            className="absolute right-5 top-[max(1.25rem,env(safe-area-inset-top))] flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={zoomImage.src}
            alt={zoomImage.alt}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85dvh] max-w-[min(92vw,720px)] cursor-default rounded-xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}

function ListaVentas({
  ventas,
  porDia,
  sucursales,
  onZoom,
  onCorregir,
}: {
  ventas: Venta[];
  /** Con el título y el total de cada día (solo en el teléfono). */
  porDia: boolean;
  /** Nombre de cada sucursal. */
  sucursales: Map<string, string>;
  onZoom: (src: string, alt: string) => void;
  onCorregir: (v: Venta) => void;
}) {
  const [cuantas, setCuantas] = useState(POR_PAGINA);
  const dias = useMemo(() => totalesPorDia(ventas), [ventas]);
  const visibles = ventas.slice(0, cuantas);

  return (
    <>
      <ul className="grid grid-cols-1 gap-2 max-md:-mx-3 max-md:gap-0 max-md:divide-y max-md:border-y max-md:bg-card max-md:sm:-mx-6">
        {visibles.map((v, i) => {
          const dia = diaDe(v);
          return (
            <Fragment key={v.ventaId}>
              {porDia && (i === 0 || diaDe(visibles[i - 1]) !== dia) && (
                <li
                  className="sticky top-0 z-10 flex items-baseline justify-between gap-3 bg-muted px-3 py-2 text-sm md:hidden"
                  data-dia={dia}
                >
                  <span className="min-w-0 truncate font-semibold">{nombreDeDia(dia)}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {fmtVentas(dias.get(dia)!.ventas)} ·{" "}
                    <span className="font-semibold text-foreground">
                      {fmtFull(dias.get(dia)!.total)}
                    </span>
                  </span>
                </li>
              )}
              <VentaCard
                venta={v}
                sucursal={sucursales.size > 1 ? sucursales.get(v.sucursalId) : undefined}
                onZoom={onZoom}
                onCorregir={() => onCorregir(v)}
              />
            </Fragment>
          );
        })}
      </ul>
      {ventas.length > cuantas && (
        <Button
          variant="outline"
          className="h-12 w-full md:h-10"
          onClick={() => setCuantas(cuantas + POR_PAGINA)}
        >
          Ver más ({ventas.length - cuantas})
        </Button>
      )}
    </>
  );
}

function PendientesOfflineCard({
  items,
}: {
  items: { venta: Venta; edadMin: number }[];
}) {
  // Si hay alguna venta pendiente con > 60 min, severidad alta.
  const algunaVieja = items.some((i) => i.edadMin > 60);
  return (
    <div
      className={`flex flex-col gap-2 rounded-lg border p-3 md:p-4 ${
        algunaVieja
          ? "border-red-300 bg-red-50"
          : "border-amber-300 bg-amber-50"
      }`}
    >
      <div className="flex items-center gap-2">
        <AlertTriangle
          className={`h-5 w-5 ${
            algunaVieja ? "text-red-600" : "text-amber-600"
          }`}
        />
        <p className="text-sm font-semibold">
          {fmtVentas(items.length)} sin número todavía
        </p>
      </div>
      <p className="text-sm text-muted-foreground md:text-xs">
        Se cobr{items.length === 1 ? "ó" : "aron"} sin internet. El número llega solo en
        unos segundos; si pasa más de 1 hora, hay que revisarlo.
      </p>
      <ul className="space-y-1">
        {items.slice(0, 10).map(({ venta, edadMin }) => (
          <li
            key={venta.ventaId}
            className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded border bg-card px-2 py-1.5 text-sm md:text-xs"
          >
            <code className="hidden font-mono text-[11px] md:inline">{venta.numeroDeVenta}</code>
            <span className="hidden text-muted-foreground md:inline">·</span>
            <span className="truncate">{venta.enTurno || "—"}</span>
            <span className="text-muted-foreground">·</span>
            <span className="font-semibold">
              ${Number(venta.montoCobro).toFixed(0)}
            </span>
            <span className="ml-auto text-muted-foreground">
              hace{" "}
              <span
                className={
                  edadMin > 60 ? "font-bold text-red-600" : ""
                }
              >
                {edadMin < 1
                  ? "<1 min"
                  : edadMin < 60
                    ? `${edadMin} min`
                    : `${Math.floor(edadMin / 60)} h`}
              </span>
            </span>
          </li>
        ))}
        {items.length > 10 && (
          <li className="text-center text-[11px] text-muted-foreground">
            … y {items.length - 10} más
          </li>
        )}
      </ul>
    </div>
  );
}

function PinCard() {
  const { pin, loading, actualizar } = usePinVentas();
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  function abrirEditor() {
    setValor(pin);
    setEditando(true);
    setError(null);
  }

  async function guardar() {
    setGuardando(true);
    setError(null);
    try {
      await actualizar(valor);
      setEditando(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-card p-4 sm:flex-row sm:items-center">
      <div className="flex items-start gap-3 sm:flex-1">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
          <Lock className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">
            Contraseña de Registros (nodo POS)
          </p>
          <p className="text-xs text-muted-foreground">
            La caja la pide para abrir «Registros de venta». Al cambiarla aquí,
            cambia en todas las cajas.
          </p>
        </div>
      </div>
      {!editando ? (
        <div className="flex items-center justify-between gap-2 sm:justify-end">
          <code className="rounded bg-muted px-3 py-1 font-mono text-base tracking-widest">
            {loading ? "…" : pin}
          </code>
          <Button size="sm" variant="outline" className="max-md:h-11" onClick={abrirEditor}>
            <Pencil className="mr-1 h-3.5 w-3.5" />
            Cambiar
          </Button>
        </div>
      ) : (
        <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={valor}
            onChange={(e) => {
              setValor(e.target.value.replace(/\D/g, "").slice(0, 8));
              setError(null);
            }}
            placeholder="2121"
            className="h-11 w-28 rounded-md border border-input bg-background px-3 text-center text-base font-mono tracking-widest md:h-9"
          />
          <Button
            size="sm"
            className="max-md:h-11"
            onClick={guardar}
            disabled={guardando || valor.length < 4}
          >
            Guardar
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="max-md:h-11"
            onClick={() => setEditando(false)}
            disabled={guardando}
          >
            Cancelar
          </Button>
          {error && (
            <p className="basis-full text-right text-xs text-destructive">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Una venta. En computadora se ve completa. En el teléfono es un renglón (qué se
 * vendió, cuánto y cómo se pagó) que al tocarlo se abre con lo demás.
 */
function VentaCard({
  venta,
  sucursal,
  onZoom,
  onCorregir,
}: {
  venta: Venta;
  /** Solo si hay más de una. */
  sucursal?: string;
  onZoom: (src: string, alt: string) => void;
  onCorregir: () => void;
}) {
  const [abierta, setAbierta] = useState(false);
  const Icono = metodoIcon(venta.movimiento);
  const color = metodoColor(venta.movimiento);
  const apartado = venta.apartado === "1";
  const corregida = !!venta.correcciones?.length;
  const totalNum = Number(venta.montoCobro) || 0;
  const pagoNum = Number(venta.montoPago) || 0;
  const cambioNum = Number(venta.cambio) || 0;
  const cuenta = llevaTransferencia(venta) ? venta.cuentaTransferencia : undefined;

  return (
    <li
      className={cn(
        "md:rounded-lg md:border md:bg-card md:shadow-sm",
        abierta && "max-md:bg-muted/40",
      )}
      data-venta={venta.ventaId}
    >
      <RenglonVenta
        venta={venta}
        corregida={corregida}
        abierta={abierta}
        onTocar={() => setAbierta(!abierta)}
      />

      <div className="hidden flex-wrap items-center gap-x-2 gap-y-1 border-b px-3 py-2 md:flex">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold">
          {sinNumero(venta) ? "…" : venta.numeroDeVenta}
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-xs font-semibold">
            {venta.enTurno || "—"}
          </p>
          <p className="text-[10px] text-muted-foreground">
            {venta.fecha} · {horaCorta(venta.fecha)}
          </p>
        </div>
        <div
          className={`flex w-fit shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${color}`}
        >
          <Icono className="h-3 w-3" />
          {metodoLabel(venta.movimiento)}
          {pagadaASecundaria(venta) && " · 2ª cuenta"}
        </div>
        <div className="shrink-0 text-right leading-tight">
          <p className="text-base font-bold tabular-nums">
            {fmtFull(totalNum)}
          </p>
          {venta.movimiento === "pagoEfectivo" && (
            <p className="text-[10px] text-muted-foreground">
              Pago {fmtFull(pagoNum)} · Cambio{" "}
              <span className="font-semibold text-emerald-700">
                {fmtFull(cambioNum)}
              </span>
            </p>
          )}
          {cuenta && (
            <p className="text-[10px] text-muted-foreground" data-cuenta-venta>
              {textoCuentaDeVenta(cuenta)}
            </p>
          )}
        </div>
      </div>

      <div className={cn("text-sm md:block md:text-[11px]", !abierta && "hidden")}>
        <div className="flex flex-wrap justify-between gap-x-3 border-b px-3 pb-2 tabular-nums text-muted-foreground md:hidden">
          <p>
            {sinNumero(venta) ? "Sin número todavía" : `Venta ${venta.numeroDeVenta}`}
            {sucursal && ` · ${sucursal}`}
          </p>
          {venta.movimiento === "pagoEfectivo" && (
            <p>
              Pagó {fmtFull(pagoNum)} · Cambio {fmtFull(cambioNum)}
            </p>
          )}
          {cuenta && <p>{textoCuentaDeVenta(cuenta)}</p>}
        </div>
        {venta.movimiento === "pagoDividido" && (
          <p className="border-b px-3 py-2 text-muted-foreground tabular-nums md:py-1" data-reparto>
            {textoPagoDividido(venta)}
          </p>
        )}
        {apartado && venta.idApartado && (
          <div className="border-b bg-amber-50 px-3 py-2 font-medium text-amber-900 md:py-1">
            Apartado · {venta.idApartado}
          </div>
        )}
        {venta.clienteEspecial && (
          <Link
            to={`/clientes-especiales/${venta.clienteEspecial.telefono}`}
            className="block border-b bg-emerald-50 px-3 py-3 font-medium text-emerald-900 underline-offset-2 hover:underline md:py-1"
            data-cliente
          >
            Cliente · {venta.clienteEspecial.nombre}
          </Link>
        )}
        {venta.invitacionGrupo && venta.invitacionGrupo !== "acepto" && (
          <p className="border-b px-3 py-2 text-muted-foreground md:py-1" data-invitacion>
            Grupo de WhatsApp · {ETIQUETA_INVITACION[venta.invitacionGrupo]}
          </p>
        )}
        {corregida && (
          <div className="border-b bg-sky-50 px-3 py-2 text-sky-950 md:py-1.5" data-corregida>
            <p className="font-bold">Corregida</p>
            <CorreccionesDeVenta venta={venta} />
          </div>
        )}

        <ul className="divide-y">
          {venta.articulos.map((a, i) => (
            <ArticuloRow
              key={`${a.id}-${a.subvariacionCodigo ?? ""}-${i}`}
              a={a}
              onZoom={onZoom}
            />
          ))}
        </ul>

        <div className="flex justify-end border-t px-3 py-2 md:px-2 md:py-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={onCorregir}
            className="max-md:h-11 max-md:w-full max-md:border max-md:border-input max-md:bg-background"
          >
            <Pencil className="mr-1 h-3.5 w-3.5" />
            Corregir total
          </Button>
        </div>
      </div>
    </li>
  );
}

/** La venta en el teléfono, sin abrir. */
function RenglonVenta({
  venta,
  corregida,
  abierta,
  onTocar,
}: {
  venta: Venta;
  corregida: boolean;
  abierta: boolean;
  onTocar: () => void;
}) {
  const IconoPago = metodoIcon(venta.movimiento);
  const articulos = queSeVendio(venta);
  const foto = venta.articulos.find((a) => a.imagenUrl)?.imagenUrl;
  const SinFoto = venta.articulos.some((a) => a.cobroEspecialId) ? Zap : Package;
  const avisos = [
    sinNumero(venta) && ["Sin número", "bg-amber-100 text-amber-900"],
    corregida && ["Corregida", "bg-sky-100 text-sky-900"],
    venta.apartado === "1" && ["Apartado", "bg-amber-100 text-amber-900"],
    pagadaASecundaria(venta) && ["2ª cuenta", "bg-blue-100 text-blue-900"],
    venta.clienteEspecial && [venta.clienteEspecial.nombre, "bg-emerald-100 text-emerald-900"],
  ].filter((x) => !!x);

  return (
    <button
      type="button"
      onClick={onTocar}
      aria-expanded={abierta}
      className="flex w-full touch-manipulation items-start gap-3 px-3 py-3 text-left [-webkit-tap-highlight-color:transparent] active:bg-accent md:hidden"
    >
      <span className="relative shrink-0">
        {foto ? (
          <img src={foto} alt="" loading="lazy" className="h-12 w-12 rounded-lg bg-muted object-cover" />
        ) : (
          <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            <SinFoto className="h-5 w-5" />
          </span>
        )}
        {articulos.length > 1 && (
          <span className="absolute -bottom-1 -right-1 rounded-full border-2 border-card bg-foreground px-1 text-[11px] font-semibold leading-4 text-background">
            +{articulos.length - 1}
          </span>
        )}
      </span>
      <span className="min-w-0 flex-1 space-y-0.5">
        <span className="flex items-start justify-between gap-2">
          <span className="line-clamp-2 min-w-0 break-words text-[15px] font-medium leading-snug">
            {articulos.join(", ") || "Sin artículos"}
          </span>
          <span className="shrink-0 text-[17px] font-bold leading-snug tabular-nums">
            {fmtFull(Number(venta.montoCobro) || 0)}
          </span>
        </span>
        <span className="flex items-center justify-between gap-2 text-[13px] text-muted-foreground">
          <span className="min-w-0 truncate">
            {horaDe(venta.fechaISO)} · {venta.enTurno || "—"}
          </span>
          <span
            className={cn(
              "flex shrink-0 items-center gap-1 rounded-full border px-2 text-xs font-medium leading-5",
              metodoColor(venta.movimiento),
            )}
          >
            <IconoPago className="h-3.5 w-3.5" />
            {metodoLabel(venta.movimiento)}
          </span>
        </span>
        {avisos.length > 0 && (
          <span className="flex flex-wrap gap-1 pt-0.5">
            {avisos.map(([texto, color]) => (
              <span
                key={texto}
                className={cn("max-w-full truncate rounded px-1.5 text-xs font-medium leading-5", color)}
              >
                {texto}
              </span>
            ))}
          </span>
        )}
      </span>
      <ChevronDown
        className={cn(
          "-mr-1 mt-0.5 h-5 w-5 shrink-0 text-muted-foreground transition-transform",
          abierta && "rotate-180",
        )}
      />
    </button>
  );
}

function ArticuloRow({
  a,
  onZoom,
}: {
  a: VentaArticulo;
  onZoom: (src: string, alt: string) => void;
}) {
  const cantidad = Number(a.cantidad) || 0;
  const precio = precioCobradoLinea(a);
  // Respeta las piezas gratis del 3x2 (antes las cobraba en el total).
  const subtotal = subtotalLinea(a);
  const tieneDescuento =
    !!a.descuento && Number(a.descuento) !== Number(a.precio);

  return (
    <li className="flex items-center gap-3 px-3 py-2 md:gap-2">
      {a.imagenUrl ? (
        <button
          type="button"
          onClick={() => onZoom(a.imagenUrl!, a.nombrePublico || "Producto")}
          className="shrink-0 cursor-zoom-in rounded transition focus:outline-none md:hover:scale-110 focus:ring-2 focus:ring-primary"
          aria-label="Ampliar imagen"
        >
          <img
            src={a.imagenUrl}
            alt=""
            className="h-12 w-12 rounded object-cover md:h-10 md:w-10"
            loading="lazy"
          />
        </button>
      ) : (
        <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded bg-muted text-center text-[9px] text-muted-foreground md:h-10 md:w-10">
          {a.cobroEspecialId ? "ESP" : a.descripcion || "—"}
        </div>
      )}
      <div className="min-w-0 flex-1 leading-tight">
        <p className="font-semibold max-md:line-clamp-2 md:truncate md:text-xs">{a.nombrePublico}</p>
        <p className="truncate text-xs text-muted-foreground md:text-[10px]">
          {a.cobroEspecialId ? (
            // Cobro especial de mayoreo: sin artículo ni existencias (su id
            // es el comodín "00000000"); responde quien estaba en turno.
            <span
              className="font-semibold text-amber-800"
              title="Sin artículo: no descuenta existencias. Responsable: quien estaba en turno."
            >
              COBRO ESPECIAL
            </span>
          ) : a.subvariacionCodigo ? (
            <span className="font-mono">{a.subvariacionCodigo}</span>
          ) : (
            <>
              {a.descripcion}
              {a.id && ` · #${a.id}`}
            </>
          )}
          {a.talla && ` · T${a.talla}`}
        </p>
      </div>
      <div className="shrink-0 text-right leading-tight">
        <p className="text-xs text-muted-foreground tabular-nums md:text-[10px]">
          {cantidad} ×{" "}
          {tieneDescuento ? (
            <>
              <span className="line-through">${a.precio}</span> ${precio}
            </>
          ) : (
            <>${precio}</>
          )}
          {a.mayoreoAply && (
            <span className="ml-1 font-semibold text-orange-700 max-md:block">MAYOREO</span>
          )}
          {a.menudeoAply && (
            <span className="ml-1 font-semibold text-amber-800 max-md:block">MENUDEO</span>
          )}
          {a.especialAply && (
            <span className="ml-1 font-semibold text-emerald-700 max-md:block">PRECIO ESPECIAL</span>
          )}
        </p>
        <p className="text-base font-bold tabular-nums md:text-sm">{fmtFull(subtotal)}</p>
      </div>
    </li>
  );
}
