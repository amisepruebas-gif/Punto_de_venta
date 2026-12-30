import { useState } from "react";
import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useNegocio } from "@/hooks/useNegocio";
import { useSucursales } from "@/features/sucursales/useSucursales";
import {
  avisosDeClientes,
  clientesNuevos,
  fechaCortaMX,
  pesosClienteEspecial,
  type ColorSemaforo,
} from "@shared";
import { InvitacionesCard } from "./InvitacionesCard";
import { marcarEnGrupo, useClientesMayoreo } from "./clientesService";
import {
  CelularWhatsApp,
  EtiquetaValor,
  PuntoSemaforo,
  Semaforo,
  textoPromedio,
} from "./EstadoClienteUI";

/** Cuántos caben en el panel; el resto, en la página de clientes. */
const MAX = 6;

const COLORES: ReadonlyArray<{ color: ColorSemaforo; dias: string }> = [
  { color: "verde", dias: "al día" },
  { color: "amarillo", dias: "10 días o más" },
  { color: "naranja", dias: "15 o más" },
  { color: "rojo", dias: "25 o más" },
];

/**
 * Lo que hay que saber hoy de los clientes de mayoreo: los nuevos que faltan
 * de meter al grupo de WhatsApp, los que dejan de venir o de comprar, y si los
 * vendedores están invitando.
 */
export function ClientesDashboard() {
  const { negocioId } = useNegocio();
  const { sucursales } = useSucursales();
  const { estados, minimoPesos } = useClientesMayoreo();
  const [error, setError] = useState<string | null>(null);

  const tiendas = sucursales.filter((s) => s.activa && s.modoMayoreo);
  if (!negocioId || (estados.length === 0 && tiendas.length === 0)) return null;

  const nuevos = clientesNuevos(estados.map((e) => e.cliente));
  const avisos = avisosDeClientes(estados);

  async function yaEnGrupo(telefono: string) {
    if (!negocioId) return;
    setError(null);
    try {
      await marcarEnGrupo(negocioId, telefono, true);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {nuevos.length > 0 && (
        <Card data-clientes-nuevos>
          <CardHeader>
            <CardTitle className="text-base">Clientes nuevos ({nuevos.length})</CardTitle>
            <CardDescription>
              Mételos al grupo de WhatsApp y márcalos: salen de esta lista.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {error && (
              <p className="mb-2 text-sm text-destructive" role="alert">
                No se pudo marcar: {error}
              </p>
            )}
            <ul className="divide-y">
              {nuevos.slice(0, MAX).map((c) => (
                <li
                  key={c.telefono}
                  data-nuevo={c.telefono}
                  className="flex items-center justify-between gap-3 py-2 text-sm"
                >
                  <div className="min-w-0">
                    <Link
                      to={`/clientes-especiales/${c.telefono}`}
                      className="break-words font-medium underline-offset-2 hover:underline"
                    >
                      {c.nombre}
                    </Link>
                    <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                      <CelularWhatsApp telefono={c.telefono} />
                      <span>
                        · {fechaCortaMX(Date.parse(c.altaISO))}
                        {" · "}
                        {sucursales.find((s) => s.sucursalId === c.sucursalAlta)?.nombre ??
                          (c.sucursalAlta ? "Tienda" : "Catálogo")}
                        {c.totalCentavos ? ` · compró ${pesosClienteEspecial(c.totalCentavos)}` : ""}
                      </span>
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-auto min-h-9 shrink-0 py-1.5"
                    onClick={() => void yaEnGrupo(c.telefono)}
                  >
                    <Check className="mr-1 h-3.5 w-3.5 shrink-0" />
                    <span className="max-w-[5.5rem] whitespace-normal text-left leading-tight sm:max-w-none">
                      Ya está en el grupo
                    </span>
                  </Button>
                </li>
              ))}
            </ul>
            {nuevos.length > MAX && (
              <VerTodos a="/clientes-especiales?ver=nuevos" n={nuevos.length} />
            )}
          </CardContent>
        </Card>
      )}

      {estados.length > 0 && (
        <Card data-avisos-clientes>
          <CardHeader>
            <CardTitle className="text-base">Avisos de clientes</CardTitle>
            <CardDescription>
              Días sin comprar. De valor: más de {pesosClienteEspecial(minimoPesos * 100)} cada
              25 días.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {COLORES.map(({ color, dias }) => (
                <li key={color}>
                  <Link
                    to={`/clientes-especiales?ver=${color}`}
                    className="inline-flex items-center gap-1.5 hover:underline"
                    data-cuenta={color}
                  >
                    <PuntoSemaforo color={color} />
                    <span className="font-semibold tabular-nums text-foreground">
                      {estados.filter((e) => e.semaforo.color === color).length}
                    </span>{" "}
                    {dias}
                  </Link>
                </li>
              ))}
            </ul>
            {avisos.length === 0 ? (
              <p className="py-2 text-sm text-muted-foreground">
                Todos tus clientes están al día.
              </p>
            ) : (
              <ul className="divide-y">
                {avisos.slice(0, MAX).map((e) => (
                  <li key={e.cliente.telefono} data-aviso={e.cliente.telefono} className="py-2 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <Link
                        to={`/clientes-especiales/${e.cliente.telefono}`}
                        className="min-w-0 truncate font-medium underline-offset-2 hover:underline"
                      >
                        {e.cliente.nombre}
                      </Link>
                      <EtiquetaValor e={e} />
                    </div>
                    <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                      <Semaforo s={e.semaforo} />
                      {e.semaforo.compro && <span>· {textoPromedio(e)}</span>}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            {avisos.length > MAX && (
              <VerTodos a="/clientes-especiales?ver=avisos" n={avisos.length} />
            )}
          </CardContent>
        </Card>
      )}

      {tiendas.length > 0 && <InvitacionesCard tiendas={tiendas} max={MAX} />}
    </div>
  );
}

function VerTodos({ a, n }: { a: string; n: number }) {
  return (
    <Link to={a} className="mt-2 inline-block text-xs text-primary underline-offset-2 hover:underline">
      Ver los {n}
    </Link>
  );
}
