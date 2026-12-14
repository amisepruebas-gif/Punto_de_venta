import { useEffect, useMemo, useState } from "react";
import { BadgePercent, Search } from "lucide-react";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "@/firebase/config";
import { trackSnapshot } from "@/lib/firestoreStats";
import { Input } from "@/components/ui/input";
import { useNegocio } from "@/hooks/useNegocio";
import { useSucursales } from "@/features/sucursales/useSucursales";
import {
  MINIMO_MES_CLIENTE_ESPECIAL_CENTAVOS,
  PIEZAS_MAYOREO,
  compradoEnMes,
  estadoClienteEspecial,
  fechaCortaMX,
  normalizarTexto,
  paths,
  pesosClienteEspecial,
  textoEstadoClienteEspecial,
  type ClienteEspecial,
} from "@shared";

/** Lista en vivo de los clientes con precio especial (solo lectura). */
function useClientesEspeciales(negocioId: string | null) {
  const [clientes, setClientes] = useState<ClienteEspecial[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!negocioId) return;
    setLoading(true);
    const ruta = paths.clientesEspecialesCol(negocioId);
    return onSnapshot(
      collection(db, ruta),
      (snap) => {
        trackSnapshot(snap);
        setClientes(snap.docs.map((d) => d.data() as ClienteEspecial));
        setLoading(false);
        setError(null);
      },
      (e) => {
        console.error("useClientesEspeciales error:", e);
        setError(e.message);
        setLoading(false);
      },
    );
  }, [negocioId]);
  return { clientes, loading, error };
}

/**
 * Clientes con precio especial de las cajas de mayoreo (aparte del cashback).
 * Se registran en la caja; aquí se ven con su estado del mes.
 */
export function ClientesEspecialesPage() {
  const { negocioId } = useNegocio();
  const { sucursales } = useSucursales();
  const { clientes, loading, error } = useClientesEspeciales(negocioId);
  const [busca, setBusca] = useState("");
  // El estado depende de la fecha: se recalcula cada minuto.
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setAhora(Date.now()), 60_000);
    return () => window.clearInterval(t);
  }, []);

  const nombreSucursal = (sid: string) =>
    sucursales.find((s) => s.sucursalId === sid)?.nombre ?? sid;

  const filas = useMemo(() => {
    const q = normalizarTexto(busca.trim());
    const digitos = busca.replace(/\D/g, "");
    return clientes
      .filter((c) => {
        if (!q) return true;
        return (
          normalizarTexto(c.nombre ?? "").includes(q) ||
          (digitos.length >= 3 && (c.telefono.includes(digitos) || (c.tarjeta ?? "").includes(digitos)))
        );
      })
      .map((c) => ({ c, e: estadoClienteEspecial(c, ahora) }))
      .sort((a, b) => (a.c.nombre ?? "").localeCompare(b.c.nombre ?? "", "es"));
  }, [clientes, busca, ahora]);

  const activos = filas.filter((f) => f.e.activo).length;

  return (
    <div className="container max-w-5xl space-y-4 py-6">
      <div className="flex items-start gap-3">
        <BadgePercent className="mt-1 h-5 w-5 text-muted-foreground" />
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Clientes especiales</h1>
          <p className="text-sm text-muted-foreground">
            Se registran en la caja de mayoreo. Tienen precio especial (desde{" "}
            {PIEZAS_MAYOREO} piezas de un mismo artículo) el primer mes; después, si el mes anterior
            compraron {pesosClienteEspecial(MINIMO_MES_CLIENTE_ESPECIAL_CENTAVOS)} o
            más. Sus meses se cuentan desde el día en que se registraron.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por nombre, teléfono o tarjeta"
            className="pl-8"
            aria-label="Buscar cliente"
          />
        </div>
        {!loading && (
          <p className="text-sm text-muted-foreground" data-resumen>
            {clientes.length} {clientes.length === 1 ? "cliente" : "clientes"} · {activos} con
            precio especial hoy
          </p>
        )}
      </div>

      {error ? (
        <p className="text-sm text-destructive">No se pudo leer la lista: {error}</p>
      ) : loading ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Cargando…</p>
      ) : filas.length === 0 ? (
        <p className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
          {clientes.length === 0
            ? "Aún no hay clientes especiales. Se registran en la caja de mayoreo, en «Cliente especial»."
            : "Ningún cliente coincide con la búsqueda."}
        </p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {filas.map(({ c, e }) => (
            <li key={c.telefono} className="rounded-lg border bg-card p-4" data-cliente={c.telefono}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{c.nombre}</p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {c.telefono}
                    {c.tarjeta ? ` · tarjeta ••${c.tarjeta.slice(-4)}` : " · sin tarjeta"}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
                    e.activo ? "bg-emerald-100 text-emerald-800" : "bg-muted text-muted-foreground"
                  }`}
                  data-estado={e.activo ? "activo" : "inactivo"}
                >
                  {e.activo ? "Con precio especial" : "Sin precio especial"}
                </span>
              </div>
              <p className="mt-2 text-sm" data-texto>
                {textoEstadoClienteEspecial(e)}
              </p>
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-md bg-muted/50 p-2">
                  <p className="text-muted-foreground">
                    Este mes ({fechaCortaMX(e.inicioMs)} – {fechaCortaMX(e.finMs - 1)})
                  </p>
                  <p className="font-semibold tabular-nums" data-este-mes>
                    {pesosClienteEspecial(e.compradoCentavos)}
                  </p>
                </div>
                <div className="rounded-md bg-muted/50 p-2">
                  <p className="text-muted-foreground">Mes anterior</p>
                  <p className="font-semibold tabular-nums" data-mes-anterior>
                    {e.mes === 0 ? "— (primer mes)" : pesosClienteEspecial(compradoEnMes(c, e.mes - 1))}
                  </p>
                </div>
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground">
                Alta {fechaCortaMX(Date.parse(c.altaISO))} en {nombreSucursal(c.sucursalAlta)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
