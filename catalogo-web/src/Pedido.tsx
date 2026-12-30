import { useState, type FormEvent } from "react";
import { CheckCircle2, Send, ShoppingBag, Trash2 } from "lucide-react";
import { MAX_ALIAS_CATALOGO, MAX_NOTA_PEDIDO, pesosClienteEspecial } from "@shared";
import { pedir } from "./api";
import { cuantos, pesos, useDatos, useRenglones } from "./datos";
import type { Navegar } from "./ruta";
import { Aviso, Boton, Campo, Cantidad } from "./ui";

/** Lo que lleva pedido. Mandarlo solo le dice a la tienda qué quiere. */
export function Pedido({ nav }: { nav: Navegar }) {
  const datos = useDatos();
  const { carrito, cambiar, poner, vaciar, cliente, foto, nombre, precio, categorias } = datos;
  const { renglones, piezas, centavos, faltan } = useRenglones();
  const [mandando, setMandando] = useState(false);
  const [mandado, setMandado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function mandar(e: FormEvent) {
    e.preventDefault();
    if (!carrito.alias.trim()) return setError("Escribe tu alias");
    setMandando(true);
    setError(null);
    try {
      await pedir(datos.sesion, {
        id: carrito.id,
        alias: carrito.alias,
        nota: carrito.nota,
        renglones: renglones.map((r) => ({ articuloId: r.articulo.id, cantidad: r.cantidad })),
      });
      vaciar();
      setMandado(true);
      window.scrollTo(0, 0);
    } catch (err) {
      const f = datos.alFallar(err);
      setError(f.mensaje);
      if (f.faltan) {
        for (const id of f.faltan) poner(id, 0);
        void datos.actualizar();
      }
    }
    setMandando(false);
  }

  if (mandado) {
    return (
      <Centro
        icono={<CheckCircle2 className="h-16 w-16 text-[#1c8a55]" />}
        titulo="¡Listo! Recibimos tu pedido"
        texto="La tienda lo ve y lo prepara. Puedes seguirlo en tu historial."
      >
        <Boton onClick={() => nav.cambiar({ pestana: "historial" })}>Ver mis pedidos</Boton>
        <Boton suave onClick={() => nav.cambiar({ pestana: "catalogo" })}>
          Seguir viendo
        </Boton>
      </Centro>
    );
  }
  if (renglones.length === 0) {
    return (
      <Centro
        icono={<ShoppingBag className="h-14 w-14 text-gris" strokeWidth={1.4} />}
        titulo="Tu pedido está vacío"
        texto={
          faltan > 0
            ? "Lo que tenía ya no está disponible."
            : "Toca «Agregar» en los modelos que quieras."
        }
      >
        <Boton onClick={() => nav.ir({ pestana: "catalogo" })}>Ver el catálogo</Boton>
      </Centro>
    );
  }

  return (
    <main className="mx-auto max-w-2xl px-4 pt-[max(1rem,env(safe-area-inset-top))]">
      <h1 className="text-2xl font-bold">Mi pedido</h1>
      {faltan > 0 && (
        <div className="mt-3">
          <Aviso tipo="nota">
            {faltan === 1
              ? "1 modelo ya no está disponible y no va en tu pedido."
              : `${faltan} modelos ya no están disponibles y no van en tu pedido.`}
          </Aviso>
        </div>
      )}
      <ul className="mt-4 space-y-3">
        {renglones.map(({ articulo: a, cantidad }) => {
          const t = nombre(a);
          const p = precio(a);
          return (
            <li
              key={a.id}
              data-renglon={t}
              className="flex gap-3 rounded-2xl border border-borde bg-white p-3"
            >
              <button
                type="button"
                onClick={() =>
                  nav.ir({
                    pestana: "catalogo",
                    carpetaId: a.carpetaId ?? undefined,
                    articuloId: a.id,
                  })
                }
                aria-label={`Ver ${t}`}
                className="h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-azul-suave"
              >
                <img src={foto(a.foto)} alt="" loading="lazy" className="h-full w-full object-cover" />
              </button>
              <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="line-clamp-2 font-semibold leading-tight [overflow-wrap:anywhere]">
                      {t}
                    </p>
                    <p className="text-sm text-gris">
                      {[a.nombre && categorias.get(a.categoriaId)?.nombre, p !== null && `${pesos(p)} c/u`]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => poner(a.id, 0)}
                    aria-label={`Quitar ${t}`}
                    className="-mr-1 -mt-1 shrink-0 p-2 text-gris"
                  >
                    <Trash2 className="h-5 w-5" />
                  </button>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <div className="w-36">
                    <Cantidad valor={cantidad} onCambiar={(n) => poner(a.id, n)} nombre={t} />
                  </div>
                  {p !== null && (
                    <b className="tabular-nums">
                      {pesosClienteEspecial(Math.round(p * 100) * cantidad)}
                    </b>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="mt-5 flex items-baseline justify-between gap-3" data-total>
        <span className="text-gris">
          {cuantos(piezas, "pieza", "piezas")}
          {cliente.verPrecios && " · total aproximado"}
        </span>
        {cliente.verPrecios && (
          <b className="text-3xl tabular-nums">{pesosClienteEspecial(centavos)}</b>
        )}
      </div>

      <form onSubmit={mandar} noValidate className="mt-5 space-y-4">
        <Campo
          etiqueta="Tu alias"
          value={carrito.alias}
          onChange={(e) => cambiar({ alias: e.target.value })}
          maxLength={MAX_ALIAS_CATALOGO}
          autoComplete="off"
          ayuda="El nombre con el que te conoce la tienda."
        />
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Nota (opcional)</span>
          <textarea
            value={carrito.nota}
            onChange={(e) => cambiar({ nota: e.target.value })}
            maxLength={MAX_NOTA_PEDIDO}
            rows={2}
            placeholder="Ej. Paso el viernes"
            className="w-full rounded-xl border border-borde bg-white px-4 py-3 text-base outline-none focus:border-azul focus:ring-2 focus:ring-azul/20"
          />
        </label>
        <Aviso>{error}</Aviso>
        <Boton type="submit" disabled={mandando} className="w-full">
          <Send className="h-5 w-5" />
          {mandando ? "Mandando…" : "Enviar pedido"}
        </Boton>
        <p className="text-center text-sm text-gris">
          Aquí no se cobra.{" "}
          {cliente.verPrecios
            ? "La tienda ve tu pedido y lo prepara."
            : "La tienda ve tu pedido y te dice el precio."}
        </p>
      </form>
    </main>
  );
}

function Centro({
  icono,
  titulo,
  texto,
  children,
}: {
  icono: React.ReactNode;
  titulo: string;
  texto: string;
  children: React.ReactNode;
}) {
  return (
    <main className="mx-auto flex min-h-[75dvh] max-w-sm flex-col items-center justify-center gap-2 px-6 text-center">
      {icono}
      <h1 className="mt-2 text-xl font-bold">{titulo}</h1>
      <p className="text-gris">{texto}</p>
      <div className="mt-4 flex w-full flex-col gap-3">{children}</div>
    </main>
  );
}
