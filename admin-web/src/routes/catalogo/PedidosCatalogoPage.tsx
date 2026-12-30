import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Check, ChevronDown, ClipboardList, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ImageLightbox } from "@/components/ImageLightbox";
import { cn } from "@/lib/utils";
import { useNegocio } from "@/hooks/useNegocio";
import { CelularWhatsApp } from "@/features/clientes-mayoreo/EstadoClienteUI";
import { fotoCatalogo, textoError } from "@/features/catalogo-clientes/catalogoService";
import {
  cambiarEstadoPedido,
  usePedidosCatalogo,
  usePedidosPendientes,
} from "@/features/catalogo-clientes/pedidosService";
import {
  ETIQUETA_ESTADO_PEDIDO,
  conMayuscula,
  fechaCortaMX,
  nombreArticuloCatalogo,
  pesosClienteEspecial,
  piezasPorCategoria,
  resumenPedido,
  type EstadoPedidoCatalogo,
  type PedidoCatalogo,
} from "@shared";

const POR_PAGINA = 50;
const COLOR_ESTADO: Record<EstadoPedidoCatalogo, string> = {
  pendiente: "bg-amber-100 text-amber-900",
  entregado: "bg-emerald-100 text-emerald-900",
  cancelado: "bg-muted text-muted-foreground",
};

/** Lo que piden los clientes de mayoreo en su catálogo en línea. */
export function PedidosCatalogoPage() {
  const { negocioId } = useNegocio();
  const [params, setParams] = useSearchParams();
  const cliente = params.get("cliente");
  const todos = params.get("ver") === "todos";
  const [cuantos, setCuantos] = useState(POR_PAGINA);
  const pendientes = usePedidosPendientes();
  const { pedidos, loading, error } = usePedidosCatalogo({
    telefono: cliente,
    ultimos: todos ? cuantos : null,
  });

  return (
    <div className="container max-w-4xl space-y-4 py-6">
      <div className="flex items-start gap-3">
        <ClipboardList className="mt-1 h-5 w-5 text-muted-foreground" />
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">Pedidos del catálogo</h1>
          <p className="text-sm text-muted-foreground">
            Dicen qué quiere el cliente: no cobran ni descuentan existencias.
          </p>
        </div>
      </div>

      {cliente ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>
            Solo los de{" "}
            <Link
              to={`/clientes-especiales/${cliente}`}
              className="font-medium underline underline-offset-2"
            >
              {pedidos[0]?.nombre ?? cliente}
            </Link>
          </span>
          <Button size="sm" variant="outline" onClick={() => setParams({})}>
            <X className="mr-1 h-3.5 w-3.5" />
            Quitar
          </Button>
        </div>
      ) : (
        <div className="flex gap-2" role="group" aria-label="Ver">
          <Button
            size="sm"
            variant={todos ? "outline" : "default"}
            aria-pressed={!todos}
            onClick={() => setParams({})}
          >
            Pendientes <span className="ml-1.5 tabular-nums opacity-70">{pendientes}</span>
          </Button>
          <Button
            size="sm"
            variant={todos ? "default" : "outline"}
            aria-pressed={todos}
            onClick={() => setParams({ ver: "todos" })}
          >
            Todos
          </Button>
        </div>
      )}

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          No se pudieron leer los pedidos: {error}
        </p>
      ) : loading || !negocioId ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Cargando…</p>
      ) : pedidos.length === 0 ? (
        <p className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
          {todos || cliente ? "Todavía no hay pedidos." : "No hay pedidos pendientes."}
        </p>
      ) : (
        <ul className="space-y-3">
          {pedidos.map((p) => (
            <Pedido key={p.id} negocioId={negocioId} pedido={p} />
          ))}
        </ul>
      )}
      {todos && pedidos.length === cuantos && (
        <Button
          variant="outline"
          className="mx-auto flex"
          onClick={() => setCuantos((n) => n + POR_PAGINA)}
        >
          Ver más
        </Button>
      )}
    </div>
  );
}

function Pedido({ negocioId, pedido: p }: { negocioId: string; pedido: PedidoCatalogo }) {
  const [abierto, setAbierto] = useState(false);
  const [foto, setFoto] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function cambiar(estado: EstadoPedidoCatalogo) {
    setError(null);
    try {
      await cambiarEstadoPedido(negocioId, p.id, estado);
    } catch (e) {
      setError(textoError(e));
    }
  }

  return (
    <li className="rounded-lg border bg-card p-4" data-pedido={p.id} data-estado={p.estado}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words text-lg font-semibold leading-tight">{p.alias}</p>
          <p className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
            <Link
              to={`/clientes-especiales/${p.telefono}`}
              className="underline-offset-2 hover:underline"
            >
              {p.nombre}
            </Link>
            <CelularWhatsApp telefono={p.telefono} />
          </p>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold",
            COLOR_ESTADO[p.estado],
          )}
        >
          {ETIQUETA_ESTADO_PEDIDO[p.estado]}
        </span>
      </div>

      <p className="mt-2 text-sm">
        <b className="tabular-nums">
          {p.piezas.toLocaleString("es-MX")} {p.piezas === 1 ? "pieza" : "piezas"} ·{" "}
          {pesosClienteEspecial(p.totalCentavos)}
        </b>{" "}
        <span className="text-muted-foreground">
          {fechaCortaMX(Date.parse(p.creadoISO))},{" "}
          {new Date(p.creadoISO).toLocaleTimeString("es-MX", {
            timeZone: "America/Mexico_City",
            hour: "numeric",
            minute: "2-digit",
          })}
        </span>
      </p>
      <p className="text-sm text-muted-foreground">{resumenPedido(p)}</p>
      {p.nota && (
        <p className="mt-2 whitespace-pre-wrap break-words rounded-md bg-muted px-3 py-2 text-sm">
          {p.nota}
        </p>
      )}

      {abierto && (
        <div className="mt-3 space-y-3 border-t pt-3">
          {piezasPorCategoria(p.renglones).map(({ categoria, piezas }) => (
            <section key={categoria}>
              <h3 className="text-sm font-semibold">
                {conMayuscula(categoria)}{" "}
                <span className="font-normal text-muted-foreground">· {piezas} pz</span>
              </h3>
              <ul className="mt-1.5 grid gap-2 sm:grid-cols-2">
                {p.renglones
                  .filter((r) => r.categoria === categoria)
                  .map((r) => (
                    <li key={r.articuloId} className="flex items-center gap-3 text-sm">
                      <button
                        type="button"
                        onClick={() => setFoto(fotoCatalogo(negocioId, r.foto))}
                        aria-label="Ampliar la foto"
                        className="h-16 w-16 shrink-0 overflow-hidden rounded-md bg-muted"
                      >
                        <img
                          src={fotoCatalogo(negocioId, r.foto)}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      </button>
                      <div className="min-w-0">
                        <p className="break-words font-medium">
                          {r.cantidad} × {nombreArticuloCatalogo(r, conMayuscula(categoria))}
                        </p>
                        <p className="text-xs tabular-nums text-muted-foreground">
                          a {pesosClienteEspecial(Math.round(r.precio * 100))} ·{" "}
                          {pesosClienteEspecial(Math.round(r.precio * 100) * r.cantidad)}
                        </p>
                      </div>
                    </li>
                  ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button size="sm" variant="ghost" onClick={() => setAbierto(!abierto)} aria-expanded={abierto}>
          <ChevronDown className={cn("mr-1.5 h-4 w-4", abierto && "rotate-180")} />
          {abierto
            ? "Cerrar"
            : `Ver ${p.renglones.length} ${p.renglones.length === 1 ? "modelo" : "modelos"}`}
        </Button>
        <div className="ml-auto flex gap-2">
          {p.estado === "pendiente" ? (
            <>
              <Button size="sm" variant="outline" onClick={() => void cambiar("cancelado")}>
                Cancelar pedido
              </Button>
              <Button size="sm" onClick={() => void cambiar("entregado")}>
                <Check className="mr-1.5 h-4 w-4" />
                Entregado
              </Button>
            </>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => void cambiar("pendiente")}>
              <RotateCcw className="mr-1.5 h-4 w-4" />
              Regresar a pendiente
            </Button>
          )}
        </div>
      </div>
      <ImageLightbox src={foto} onClose={() => setFoto(null)} />
    </li>
  );
}
