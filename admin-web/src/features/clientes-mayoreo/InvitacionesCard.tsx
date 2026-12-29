import { useState } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { fechaHoraMX } from "@/features/ventas-admin/CorreccionesDeVenta";
import {
  ETIQUETA_INVITACION,
  MINIMO_INVITACION_PESOS,
  pesosClienteEspecial,
  type RespuestaInvitacion,
  type Sucursal,
} from "@shared";
import { DIAS_INVITACIONES, useInvitaciones } from "./clientesService";

const RESPUESTAS = Object.keys(ETIQUETA_INVITACION) as RespuestaInvitacion[];

/**
 * Las veces que la caja de mayoreo pidió invitar a alguien al grupo de
 * WhatsApp, quién estaba en turno y qué se contestó.
 */
export function InvitacionesCard({ tiendas, max }: { tiendas: Sucursal[]; max: number }) {
  const { ventas, error } = useInvitaciones(tiendas.map((t) => t.sucursalId));
  const [todas, setTodas] = useState(false);

  return (
    <Card data-invitaciones>
      <CardHeader>
        <CardTitle className="text-base">Invitaciones a WhatsApp</CardTitle>
        <CardDescription>
          Ventas de más de {pesosClienteEspecial(MINIMO_INVITACION_PESOS * 100)} sin cliente,
          últimos {DIAS_INVITACIONES} días.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {error ? (
          <p className="text-sm text-destructive" role="alert">
            No se pudieron leer: {error}
          </p>
        ) : ventas === null ? (
          <p className="text-sm text-muted-foreground">Cargando…</p>
        ) : ventas.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no hay.</p>
        ) : (
          <>
            <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {RESPUESTAS.map((r) => (
                <li key={r} data-cuantas={r}>
                  {ETIQUETA_INVITACION[r]}:{" "}
                  <span className="font-semibold tabular-nums text-foreground">
                    {ventas.filter((v) => v.invitacionGrupo === r).length}
                  </span>
                </li>
              ))}
            </ul>
            <ul className="divide-y">
              {(todas ? ventas : ventas.slice(0, max)).map((v) => (
                <li
                  key={v.ventaId}
                  data-invitacion={v.ventaId}
                  className="flex items-start justify-between gap-3 py-2 text-sm"
                >
                  <div className="min-w-0">
                    <p className="break-words font-medium">{v.enTurno || "—"}</p>
                    <p className="text-xs text-muted-foreground">
                      {fechaHoraMX(v.fechaISO)} ·{" "}
                      {tiendas.find((t) => t.sucursalId === v.sucursalId)?.nombre ?? "Tienda"}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p>{ETIQUETA_INVITACION[v.invitacionGrupo ?? "sinContestar"]}</p>
                    <p className="text-xs tabular-nums text-muted-foreground">
                      {pesosClienteEspecial(Number(v.montoCobro) * 100)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
            {!todas && ventas.length > max && (
              <button
                type="button"
                className="mt-2 text-xs text-primary underline-offset-2 hover:underline"
                onClick={() => setTodas(true)}
              >
                Ver las {ventas.length}
              </button>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
