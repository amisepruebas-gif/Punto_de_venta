import { useEffect, useState } from "react";
import { RefreshCw, ScrollText } from "lucide-react";
import { useSucursales } from "@/features/sucursales/useSucursales";
import { useCortesDia } from "@/features/cortes-admin/useCortesAdmin";
import { CorreccionesDeVenta } from "@/features/ventas-admin/CorreccionesDeVenta";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  resumenDeCorte,
  ymdPaddedMX,
  type Corte,
  type TotalesCorte,
  type Venta,
} from "@shared";

const horaCorta = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

export function CortesPage() {
  const { sucursales } = useSucursales();
  const [sucursalId, setSucursalId] = useState<string | null>(null);

  // FIX H4: sucursales cargan async; sync con la primera cuando aparezcan.
  useEffect(() => {
    if (!sucursalId && sucursales.length > 0) {
      setSucursalId(sucursales[0].sucursalId);
    }
  }, [sucursales, sucursalId]);
  // El día de HOY en México: con la fecha UTC, después de las 6 pm la página
  // abría en el día siguiente y decía «Sin cortes».
  const [fecha, setFecha] = useState(() => ymdPaddedMX());

  // Mediodía de México de ese día, para que caiga en el mismo día aunque
  // quien mira esté en otra zona horaria.
  const fechaDate = new Date(fecha + "T12:00:00-06:00");
  const { cortes, alMomento, corregidas, leido, loading, recargar } = useCortesDia(
    sucursalId,
    fechaDate,
  );
  const hayAbiertos = cortes.some((c) => c.estado !== "corte_finalizado");

  return (
    <div className="container max-w-4xl space-y-4 py-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Cortes de caja</h1>
          <p className="text-sm text-muted-foreground">
            Historial por sucursal y día
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={recargar}
          disabled={loading || !sucursalId}
        >
          <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Actualizar
        </Button>
      </div>

      <div className="grid gap-3 rounded-lg border bg-card p-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Sucursal</Label>
          <select
            value={sucursalId ?? ""}
            onChange={(e) => setSucursalId(e.target.value || null)}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          >
            {sucursales.map((s) => (
              <option key={s.sucursalId} value={s.sucursalId}>
                {s.nombre}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label>Fecha</Label>
          <Input
            type="date"
            value={fecha}
            // Al borrar la fecha el campo queda vacío: se conserva la anterior.
            onChange={(e) => e.target.value && setFecha(e.target.value)}
          />
        </div>
      </div>

      {loading && cortes.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">
          Cargando…
        </p>
      ) : cortes.length === 0 ? (
        <div className="rounded-lg border border-dashed p-12 text-center">
          <ScrollText className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="mt-2 text-sm text-muted-foreground">
            Sin cortes en esta fecha
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {hayAbiertos && leido && (
            <p className="text-xs text-muted-foreground" data-leido>
              Los cortes en curso muestran lo vendido hasta las{" "}
              {horaCorta.format(leido)} (toca «Actualizar» para verlo al momento).
            </p>
          )}
          {cortes.map((c) => (
            <CorteCard
              key={c.corteId}
              corte={c}
              alMomento={alMomento?.[c.corteId]}
              corregidas={corregidas[c.corteId] ?? []}
              sinVentas={alMomento === null}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function CorteCard({
  corte,
  alMomento,
  corregidas,
  sinVentas,
}: {
  corte: Corte;
  /** Lo que llevan sus ventas, si el corte sigue abierto. */
  alMomento?: TotalesCorte;
  /** Sus ventas que admin corrigió. Los totales ya traen la corrección. */
  corregidas: Venta[];
  /** No se pudieron leer las ventas del día. */
  sinVentas: boolean;
}) {
  const cerrado = corte.estado === "corte_finalizado";
  const r = resumenDeCorte(corte, alMomento);
  // Abierto y sin ventas leídas: lo guardado son ceros que no dicen nada.
  const sinDato = !cerrado && sinVentas;
  const pesos = (n: number) => (sinDato ? "—" : `$${n.toFixed(0)}`);
  return (
    <div className="rounded-lg border bg-card p-4" data-corte={corte.corteId}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">{corte.nombre_corte}</h3>
          <p className="text-xs text-muted-foreground">
            Inicio {corte.fecha_inicio}
            {corte.fecha_fin && ` · Fin ${corte.fecha_fin}`}
          </p>
          <p className="text-xs text-muted-foreground">
            Por {corte.usuarioCreador} · Nodo {corte.nodoId.slice(0, 10)}…
          </p>
        </div>
        <span
          className={
            cerrado
              ? "rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary"
              : "rounded-full bg-amber-500/10 px-2 py-0.5 text-xs text-amber-700"
          }
        >
          {cerrado ? "Cerrado" : "En curso"}
        </span>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-1 text-sm sm:grid-cols-3">
        <Kpi nombre="fondo" label="Fondo inicial" value={`$${r.fondo.toFixed(0)}`} />
        <Kpi nombre="efectivo" label="Efectivo (ventas)" value={pesos(r.efectivo)} />
        <Kpi
          nombre="transferencia"
          label="Transferencia"
          value={pesos(r.transferencia)}
          nota={
            !sinDato && r.transferenciaSecundaria > 0
              ? `Primaria ${pesos(r.transferencia - r.transferenciaSecundaria)} · 2ª cuenta ${pesos(r.transferenciaSecundaria)}`
              : undefined
          }
        />
        <Kpi nombre="tarjeta" label="Tarjeta" value={pesos(r.tarjeta)} />
        <Kpi nombre="total" label="Total ventas" value={pesos(r.total)} strong />
        <Kpi nombre="esperado" label="Esperado en caja" value={pesos(r.esperado)} strong />
      </div>
      {!cerrado && (
        <p className="mt-2 text-xs text-muted-foreground" data-nota>
          {sinDato
            ? "No se pudieron leer las ventas de este corte. Toca «Actualizar»."
            : alMomento
              ? `Al momento: ${alMomento.ventas} ${alMomento.ventas === 1 ? "venta" : "ventas"}. Los totales quedan guardados al cerrar el corte.`
              : "Los totales quedan guardados al cerrar el corte."}
        </p>
      )}
      {(corregidas.length > 0 || corte.alCerrar) && (
        <div
          className="mt-2 space-y-2 rounded-md bg-sky-50 p-2 text-xs text-sky-950"
          data-corregidas
        >
          <p>
            <span className="font-bold">
              Ventas corregidas{corregidas.length > 0 && `: ${corregidas.length}`}.
            </span>{" "}
            {corregidas.length > 0
              ? "Los totales de arriba ya las toman en cuenta."
              : "Toca «Actualizar» para ver cuáles."}
          </p>
          {corte.alCerrar && (
            <p className="tabular-nums" data-al-cerrar>
              Al cerrar decía: efectivo ${corte.alCerrar.totalEfectivo} · transferencia $
              {corte.alCerrar.totalTransferencia} · tarjeta ${corte.alCerrar.totalTarjeta} · total $
              {corte.alCerrar.totalGeneral}
            </p>
          )}
          {corregidas.map((v) => (
            <div key={v.ventaId}>
              <p className="font-semibold">
                Venta {v.numeroDeVenta} · {(v.fecha.split(" ")[1] ?? "").slice(0, 5)}
              </p>
              <CorreccionesDeVenta venta={v} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Kpi({
  nombre,
  label,
  value,
  strong,
  nota,
}: {
  nombre: string;
  label: string;
  value: string;
  strong?: boolean;
  /** Renglón chico debajo del valor. */
  nota?: string;
}) {
  return (
    <div
      className={`rounded-md ${strong ? "bg-primary/10" : "bg-muted/50"} p-2`}
      data-kpi={nombre}
    >
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`text-base ${strong ? "font-bold" : "font-semibold"}`}>
        {value}
      </p>
      {nota && (
        <p className="text-[11px] text-muted-foreground" data-kpi-nota>
          {nota}
        </p>
      )}
    </div>
  );
}
