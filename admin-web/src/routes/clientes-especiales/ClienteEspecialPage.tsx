import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Check, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useNegocio } from "@/hooks/useNegocio";
import { useSucursales } from "@/features/sucursales/useSucursales";
import { useCobrosEspeciales } from "@/features/mayoreo/cobrosEspecialesService";
import { CatalogoDelCliente } from "@/features/catalogo-clientes/AccesoCatalogo";
import {
  guardarNombreCliente,
  guardarPreciosCliente,
  marcarEnGrupo,
  useClientesMayoreo,
  useComprasCliente,
  useHoyMX,
} from "@/features/clientes-mayoreo/clientesService";
import {
  CelularWhatsApp,
  EtiquetaValor,
  Semaforo,
  pesosPromedio,
} from "@/features/clientes-mayoreo/EstadoClienteUI";
import { PRESETS_RANGO, rangoDePreset } from "@/features/clientes-mayoreo/rangos";
import {
  MAX_NOMBRE_CLIENTE_ESPECIAL,
  fechaCortaMX,
  pesosClienteEspecial,
  precioClienteDeTexto,
  precioDeCliente,
  validarNombreClienteEspecial,
  validarPrecioCliente,
  type ClienteEspecial,
  type CobroEspecial,
  type EstadoCliente,
} from "@shared";

const nCompras = (n: number) => `${n} ${n === 1 ? "compra" : "compras"}`;

/** Panel de un cliente de mayoreo: cómo va, sus precios y su historial. */
export function ClienteEspecialPage() {
  const { telefono = "" } = useParams();
  const { negocioId } = useNegocio();
  const { estados, minimoPesos, loading, error } = useClientesMayoreo();
  const estado = estados.find((e) => e.cliente.telefono === telefono);

  return (
    <div className="container max-w-5xl space-y-4 py-6">
      <Link
        to="/clientes-especiales"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Clientes mayoreo
      </Link>
      {error ? (
        <p className="text-sm text-destructive">No se pudo leer al cliente: {error}</p>
      ) : loading || !negocioId ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Cargando…</p>
      ) : !estado ? (
        <p className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
          No hay ningún cliente con ese celular.
        </p>
      ) : (
        <>
          <Encabezado negocioId={negocioId} cliente={estado.cliente} />
          <Resumen negocioId={negocioId} e={estado} minimoPesos={minimoPesos} />
          <CatalogoDelCliente negocioId={negocioId} cliente={estado.cliente} />
          <Precios key={telefono} negocioId={negocioId} cliente={estado.cliente} />
          <Compras key={`c-${telefono}`} telefono={telefono} />
        </>
      )}
    </div>
  );
}

function Encabezado({ negocioId, cliente }: { negocioId: string; cliente: ClienteEspecial }) {
  const { sucursales } = useSucursales();
  const [nombre, setNombre] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (nombre === null) return;
    const problema = validarNombreClienteEspecial(nombre);
    if (problema) {
      setError(problema);
      return;
    }
    setError(null);
    try {
      await guardarNombreCliente(negocioId, cliente.telefono, nombre);
      setNombre(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="space-y-1">
      {nombre === null ? (
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <span className="min-w-0 break-words" data-nombre>
            {cliente.nombre}
          </span>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0"
            onClick={() => setNombre(cliente.nombre)}
            aria-label="Cambiar nombre"
          >
            <Pencil className="h-4 w-4" />
          </Button>
        </h1>
      ) : (
        <form onSubmit={guardar} noValidate className="flex flex-wrap items-center gap-2">
          <Input
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            maxLength={MAX_NOMBRE_CLIENTE_ESPECIAL}
            aria-label="Nombre del cliente"
            className="max-w-xs"
            autoFocus
          />
          <Button type="submit" size="sm">
            Guardar
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setNombre(null);
              setError(null);
            }}
          >
            Cancelar
          </Button>
        </form>
      )}
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
        <CelularWhatsApp telefono={cliente.telefono} />
        <span>
          {cliente.tarjeta ? `· tarjeta ••${cliente.tarjeta.slice(-4)}` : "· sin tarjeta"} · se
          registró el {fechaCortaMX(Date.parse(cliente.altaISO))} en{" "}
          {sucursales.find((s) => s.sucursalId === cliente.sucursalAlta)?.nombre ??
            (cliente.sucursalAlta ? "tienda" : "el catálogo")}
        </span>
      </p>
    </div>
  );
}

function Resumen({
  negocioId,
  e,
  minimoPesos,
}: {
  negocioId: string;
  e: EstadoCliente;
  minimoPesos: number;
}) {
  const [error, setError] = useState<string | null>(null);
  const { cliente } = e;

  async function grupo(enGrupo: boolean) {
    setError(null);
    try {
      await marcarEnGrupo(negocioId, cliente.telefono, enGrupo);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Dato titulo="Última visita">
        <p className="font-semibold" data-semaforo>
          <Semaforo s={e.semaforo} />
        </p>
        <p className="text-xs text-muted-foreground">
          {cliente.ultimaCompraISO
            ? `Compró el ${fechaCortaMX(Date.parse(cliente.ultimaCompraISO))}`
            : "Todavía no compra"}
        </p>
      </Dato>
      <Dato titulo="Compra cada 25 días">
        <p className="flex flex-wrap items-center gap-2">
          <span className="text-xl font-bold tabular-nums" data-promedio>
            {pesosPromedio(e)}
          </span>
          <EtiquetaValor e={e} />
        </p>
        <p className="text-xs text-muted-foreground">
          Promedio de sus últimos 75 días. De valor: más de{" "}
          {pesosClienteEspecial(minimoPesos * 100)}
        </p>
      </Dato>
      <Dato titulo="Total desde que se registró">
        <p className="text-xl font-bold tabular-nums" data-total>
          {pesosClienteEspecial(cliente.totalCentavos ?? 0)}
        </p>
        <p className="text-xs text-muted-foreground">{nCompras(cliente.numCompras ?? 0)}</p>
      </Dato>
      <Dato titulo="Grupo de WhatsApp">
        {cliente.grupoISO ? (
          <>
            <p className="flex items-center gap-1 font-semibold" data-grupo="si">
              <Check className="h-4 w-4 text-emerald-600" /> Ya está
            </p>
            <button
              type="button"
              className="text-xs text-muted-foreground underline-offset-2 hover:underline"
              onClick={() => void grupo(false)}
            >
              No está: regresarlo a nuevos
            </button>
          </>
        ) : (
          <Button size="sm" className="mt-1" data-grupo="no" onClick={() => void grupo(true)}>
            <Check className="mr-1 h-3.5 w-3.5" /> Ya está en el grupo
          </Button>
        )}
        {error && (
          <p className="text-xs text-destructive" role="alert">
            {error}
          </p>
        )}
      </Dato>
    </div>
  );
}

function Dato({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <p className="text-xs text-muted-foreground">{titulo}</p>
      {children}
    </div>
  );
}

/** Todos los cobros especiales con el precio que paga este cliente. */
function Precios({ negocioId, cliente }: { negocioId: string; cliente: ClienteEspecial }) {
  const { cobros, loading } = useCobrosEspeciales();
  // Solo lo que se está cambiando: lo demás se lee del cliente.
  const [cambios, setCambios] = useState<Record<string, string>>({});
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const actual = (o: CobroEspecial) => precioDeCliente(o, cliente.precios ?? {});
  const cambiados = cobros.filter(
    (o) =>
      cambios[o.id] !== undefined &&
      (validarPrecioCliente(cambios[o.id]!, o) !== null ||
        (precioClienteDeTexto(cambios[o.id]!, o) ?? o.precio) !== actual(o)),
  );

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const problema = cambiados
      .map((o) => validarPrecioCliente(cambios[o.id]!, o))
      .find((p) => p !== null);
    if (problema) {
      setError(problema);
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      await guardarPreciosCliente(
        negocioId,
        cliente.telefono,
        Object.fromEntries(
          cambiados.map((o) => [o.id, precioClienteDeTexto(cambios[o.id]!, o)]),
        ),
      );
      setCambios({});
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Su precio en cobros especiales</CardTitle>
        <CardDescription>
          Es lo que paga desde 1 pieza. Si no lo cambias, paga el de mayoreo.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <p className="text-sm text-muted-foreground">Cargando…</p>
        ) : cobros.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Aún no hay cobros especiales.{" "}
            <Link to="/cobros-especiales" className="text-primary hover:underline">
              Crea el primero
            </Link>
          </p>
        ) : (
          <form onSubmit={guardar} noValidate className="space-y-3">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-1.5 pr-2 font-medium">Cobro especial</th>
                  <th className="hidden px-2 py-1.5 text-right font-medium sm:table-cell">Menudeo</th>
                  <th className="hidden px-2 py-1.5 text-right font-medium sm:table-cell">Mayoreo</th>
                  <th className="py-1.5 pl-2 text-right font-medium">Su precio</th>
                </tr>
              </thead>
              <tbody>
                {cobros.map((o) => {
                  const propio = actual(o) < o.precio;
                  return (
                    <tr key={o.id} className="border-b last:border-0" data-precio={o.nombre}>
                      <td className="py-2 pr-2">
                        <span className="break-words font-medium">{o.nombre}</span>
                        {o.activo === false && (
                          <span className="ml-1.5 text-xs text-muted-foreground">(apagado)</span>
                        )}
                        <span className="block text-xs text-muted-foreground">
                          {/* En teléfono las dos columnas van aquí. */}
                          <span className="sm:hidden">
                            Menudeo ${o.menudeo} · mayoreo ${o.precio}
                            <br />
                          </span>
                          Mayoreo desde {o.minPz} piezas
                        </span>
                      </td>
                      <td className="hidden px-2 py-2 text-right tabular-nums sm:table-cell">
                        ${o.menudeo}
                      </td>
                      <td className="hidden px-2 py-2 text-right tabular-nums sm:table-cell">
                        ${o.precio}
                      </td>
                      <td className="py-2 pl-2">
                        <Input
                          type="number"
                          inputMode="decimal"
                          step="0.01"
                          min="0"
                          aria-label={`Su precio de ${o.nombre}`}
                          value={cambios[o.id] ?? String(actual(o))}
                          placeholder={String(o.precio)}
                          onChange={(e) => {
                            setCambios((c) => ({ ...c, [o.id]: e.target.value }));
                            setError(null);
                          }}
                          onFocus={(e) => e.target.select()}
                          className={`ml-auto h-9 w-24 text-right tabular-nums ${
                            propio ? "border-emerald-500 font-semibold" : ""
                          }`}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {error && (
              <p className="text-sm text-destructive" role="alert">
                {error}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" disabled={guardando || cambiados.length === 0}>
                {guardando ? "Guardando…" : "Guardar precios"}
              </Button>
              {cambiados.length > 0 && (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setCambios({});
                      setError(null);
                    }}
                  >
                    Descartar
                  </Button>
                  <span className="text-xs text-muted-foreground">
                    {cambiados.length} sin guardar
                  </span>
                </>
              )}
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

function Compras({ telefono }: { telefono: string }) {
  const hoy = useHoyMX();
  const { sucursales } = useSucursales();
  const [rango, setRango] = useState(() => rangoDePreset("todo", hoy));
  const { compras, loading, error } = useComprasCliente(telefono, rango);
  const total = compras.reduce((s, c) => s + c.centavos, 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Sus compras</CardTitle>
        <CardDescription>Elige las fechas para ver cuánto compró en ellas.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {PRESETS_RANGO.map((p) => {
            const r = rangoDePreset(p.id, hoy);
            const activo = r.desde === rango.desde && r.hasta === rango.hasta;
            return (
              <Button
                key={p.id}
                size="sm"
                variant={activo ? "default" : "outline"}
                aria-pressed={activo}
                onClick={() => setRango(r)}
              >
                {p.etiqueta}
              </Button>
            );
          })}
          <label className="flex items-center gap-1.5 text-sm">
            Del
            <Input
              type="date"
              value={rango.desde}
              max={rango.hasta || hoy}
              onChange={(e) => setRango((r) => ({ ...r, desde: e.target.value }))}
              className="h-9 w-auto"
            />
          </label>
          <label className="flex items-center gap-1.5 text-sm">
            al
            <Input
              type="date"
              value={rango.hasta}
              min={rango.desde || undefined}
              max={hoy}
              onChange={(e) => setRango((r) => ({ ...r, hasta: e.target.value }))}
              className="h-9 w-auto"
            />
          </label>
        </div>

        {error ? (
          <p className="text-sm text-destructive">No se pudieron leer sus compras: {error}</p>
        ) : loading ? (
          <p className="text-sm text-muted-foreground">Cargando…</p>
        ) : (
          <>
            <p className="text-sm" data-total-rango>
              <span className="text-xl font-bold tabular-nums">
                {pesosClienteEspecial(total)}
              </span>{" "}
              en {nCompras(compras.length)}
            </p>
            {compras.length > 0 && (
              <ul className="divide-y">
                {compras.map((c) => (
                  <li key={c.ventaId} className="py-2 text-sm" data-compra={c.ventaId}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-medium">
                        {fechaCortaMX(Date.parse(c.fechaISO))},{" "}
                        {new Date(c.fechaISO).toLocaleTimeString("es-MX", {
                          timeZone: "America/Mexico_City",
                          hour: "numeric",
                          minute: "2-digit",
                        })}
                        <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                          {sucursales.find((s) => s.sucursalId === c.sucursalId)?.nombre ?? ""}
                          {/^\d+$/.test(c.numeroDeVenta) ? ` · ticket #${c.numeroDeVenta}` : ""}
                        </span>
                      </span>
                      <span className="font-semibold tabular-nums">
                        {pesosClienteEspecial(c.centavos)}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {c.articulos
                        .map((a) => `${a.cantidad} × ${a.nombre} ${pesosClienteEspecial(a.centavos)}`)
                        .join(" · ")}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
