import { useCallback, useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import {
  ETIQUETA_ESTADO_PEDIDO,
  conMayuscula,
  fechaCortaMX,
  nombreArticuloCatalogo,
  pesosClienteEspecial,
  resumenPedido,
  type EstadoPedidoCatalogo,
  type PedidoVista,
} from "@shared";
import { leerPedidos } from "./api";
import { cuantos, pesos, useDatos } from "./datos";
import { Aviso, Boton } from "./ui";

const COLOR: Record<EstadoPedidoCatalogo, string> = {
  pendiente: "bg-[#fff1cc] text-[#7a4d00]",
  entregado: "bg-[#dcf5e6] text-[#11633a]",
  cancelado: "bg-[#eceff2] text-gris",
};

/** Los pedidos que ha mandado, el más nuevo primero. */
export function Historial() {
  const { sesion, alFallar } = useDatos();
  const [pedidos, setPedidos] = useState<PedidoVista[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const leer = useCallback(async () => {
    setError(null);
    try {
      setPedidos((await leerPedidos(sesion)).pedidos);
    } catch (e) {
      setError(alFallar(e).mensaje);
    }
  }, [sesion, alFallar]);
  useEffect(() => void leer(), [leer]);

  return (
    <main className="mx-auto max-w-2xl px-4 pt-[max(1rem,env(safe-area-inset-top))]">
      <h1 className="text-2xl font-bold">Historial</h1>
      <div className="mt-4 space-y-3">
        {error ? (
          <>
            <Aviso>{error}</Aviso>
            <Boton suave onClick={() => void leer()} className="w-full">
              Intentar otra vez
            </Boton>
          </>
        ) : !pedidos ? (
          <p className="py-16 text-center text-gris" role="status">
            Buscando tus pedidos…
          </p>
        ) : pedidos.length === 0 ? (
          <p className="py-16 text-center text-gris">Aquí van a salir los pedidos que mandes.</p>
        ) : (
          pedidos.map((p) => <PedidoHecho key={p.id} pedido={p} />)
        )}
      </div>
    </main>
  );
}

function PedidoHecho({ pedido: p }: { pedido: PedidoVista }) {
  const { foto } = useDatos();
  const [abierto, setAbierto] = useState(false);
  return (
    <section
      data-pedido={p.id}
      className="overflow-hidden rounded-2xl border border-borde bg-white"
    >
      <button
        type="button"
        onClick={() => setAbierto(!abierto)}
        aria-expanded={abierto}
        className="flex w-full items-center gap-3 p-4 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">
            {fechaCortaMX(Date.parse(p.creadoISO))} · {cuantos(p.piezas, "pieza", "piezas")}
            {p.totalCentavos !== undefined && ` · ${pesosClienteEspecial(p.totalCentavos)}`}
          </span>
          <span className="block truncate text-sm text-gris">{resumenPedido(p)}</span>
        </span>
        <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${COLOR[p.estado]}`}>
          {ETIQUETA_ESTADO_PEDIDO[p.estado]}
        </span>
        <ChevronDown className={`h-5 w-5 shrink-0 text-gris ${abierto ? "rotate-180" : ""}`} />
      </button>
      {abierto && (
        <div className="space-y-3 border-t border-borde p-4">
          <p className="text-sm text-gris">
            Alias: {p.alias}
            {p.nota && <span className="block whitespace-pre-wrap break-words">Nota: {p.nota}</span>}
          </p>
          <ul className="space-y-2">
            {p.renglones.map((r) => (
              <li key={r.articuloId} className="flex items-center gap-3">
                <img
                  src={foto(r.foto)}
                  alt=""
                  loading="lazy"
                  className="h-14 w-14 shrink-0 rounded-lg bg-azul-suave object-cover"
                />
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-medium leading-tight">
                    {r.cantidad} × {nombreArticuloCatalogo(r, conMayuscula(r.categoria))}
                  </span>
                  <span className="text-sm text-gris">
                    {[
                      r.nombre && conMayuscula(r.categoria),
                      r.precio !== undefined && `${pesos(r.precio)} c/u`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
