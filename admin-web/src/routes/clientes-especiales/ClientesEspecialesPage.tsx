import { useMemo, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { BookOpen, Search, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useNegocio } from "@/hooks/useNegocio";
import {
  guardarMinimoValor,
  useClientesMayoreo,
} from "@/features/clientes-mayoreo/clientesService";
import {
  EtiquetaValor,
  Semaforo,
  textoPromedio,
} from "@/features/clientes-mayoreo/EstadoClienteUI";
import { AccesoDialog } from "@/features/catalogo-clientes/AccesoCatalogo";
import {
  avisosDeClientes,
  clientesNuevos,
  normalizarTexto,
  pesosClienteEspecial,
  telefonoLegible,
  type EstadoCliente,
} from "@shared";

type Filtro = "todos" | "avisos" | "verde" | "amarillo" | "naranja" | "rojo" | "valor" | "nuevos";

const FILTROS: ReadonlyArray<{ id: Filtro; etiqueta: string }> = [
  { id: "todos", etiqueta: "Todos" },
  { id: "avisos", etiqueta: "Avisos" },
  { id: "verde", etiqueta: "Al día" },
  { id: "amarillo", etiqueta: "10 días" },
  { id: "naranja", etiqueta: "15 días" },
  { id: "rojo", etiqueta: "25 días" },
  { id: "valor", etiqueta: "De valor" },
  { id: "nuevos", etiqueta: "Nuevos" },
];

function filtrar(estados: EstadoCliente[], filtro: Filtro): EstadoCliente[] {
  if (filtro === "avisos") return avisosDeClientes(estados);
  if (filtro === "nuevos") {
    const porTel = new Map(estados.map((e) => [e.cliente.telefono, e]));
    return clientesNuevos(estados.map((e) => e.cliente)).map((c) => porTel.get(c.telefono)!);
  }
  return estados
    .filter((e) =>
      filtro === "todos"
        ? true
        : filtro === "valor"
          ? e.valor.deValor
          : e.semaforo.color === filtro,
    )
    .sort(
      (a, b) =>
        b.valor.promedioCentavos - a.valor.promedioCentavos ||
        a.cliente.nombre.localeCompare(b.cliente.nombre, "es"),
    );
}

/**
 * Clientes de la caja de mayoreo: su semáforo de días sin comprar, cuánto
 * compran y quién falta en el grupo de WhatsApp. Se registran en la caja.
 */
export function ClientesEspecialesPage() {
  const { estados, minimoPesos, loading, error } = useClientesMayoreo();
  const { negocioId } = useNegocio();
  const [params, setParams] = useSearchParams();
  const [busca, setBusca] = useState("");
  const [dandoAcceso, setDandoAcceso] = useState(false);
  const filtro = FILTROS.find((f) => f.id === params.get("ver"))?.id ?? "todos";

  const filas = useMemo(() => {
    const q = normalizarTexto(busca.trim());
    const digitos = busca.replace(/\D/g, "");
    return filtrar(estados, filtro).filter(({ cliente: c }) => {
      if (!q) return true;
      return (
        normalizarTexto(c.nombre ?? "").includes(q) ||
        (digitos.length >= 3 &&
          (c.telefono.includes(digitos) || (c.tarjeta ?? "").includes(digitos)))
      );
    });
  }, [estados, filtro, busca]);

  return (
    <div className="container max-w-5xl space-y-4 py-6">
      <div className="flex flex-wrap items-start gap-3 sm:flex-nowrap">
        <UserRound className="mt-1 h-5 w-5 text-muted-foreground" />
        <div className="min-w-0 flex-1 space-y-2">
          <h1 className="text-2xl font-bold tracking-tight">Clientes mayoreo</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Se registran en la caja de mayoreo con su celular, o aquí al darles su catálogo. Toca
            uno para ver su historial y ponerle sus precios.
          </p>
          <MinimoValor actual={minimoPesos} />
        </div>
        <Button
          className="w-full shrink-0 sm:w-auto"
          onClick={() => setDandoAcceso(true)}
          disabled={loading}
        >
          <BookOpen className="mr-2 h-4 w-4" />
          Dar catálogo
        </Button>
      </div>
      {dandoAcceso && negocioId && (
        <AccesoDialog
          negocioId={negocioId}
          clientes={estados.map((e) => e.cliente)}
          onCerrar={() => setDandoAcceso(false)}
        />
      )}

      <div className="flex flex-wrap gap-2" role="group" aria-label="Ver">
        {FILTROS.map((f) => (
          <Button
            key={f.id}
            size="sm"
            variant={filtro === f.id ? "default" : "outline"}
            aria-pressed={filtro === f.id}
            data-filtro={f.id}
            onClick={() => setParams(f.id === "todos" ? {} : { ver: f.id }, { replace: true })}
          >
            {f.etiqueta}
            <span className="ml-1.5 tabular-nums opacity-70">{filtrar(estados, f.id).length}</span>
          </Button>
        ))}
      </div>

      <div className="relative w-full max-w-sm">
        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar por nombre, celular o tarjeta"
          className="pl-8"
          aria-label="Buscar cliente"
        />
      </div>

      {error ? (
        <p className="text-sm text-destructive">No se pudo leer la lista: {error}</p>
      ) : loading ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Cargando…</p>
      ) : filas.length === 0 ? (
        <p className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
          {estados.length === 0
            ? "Aún no hay clientes. Se registran en la caja de mayoreo, en «Cliente», o al invitarlos al grupo de WhatsApp."
            : "Ninguno en esta lista."}
        </p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {filas.map((e) => (
            <li key={e.cliente.telefono}>
              <Link
                to={`/clientes-especiales/${e.cliente.telefono}`}
                data-cliente={e.cliente.telefono}
                className="block rounded-lg border bg-card p-4 transition-colors hover:bg-accent/50"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{e.cliente.nombre}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {telefonoLegible(e.cliente.telefono)}
                      {e.cliente.tarjeta ? ` · tarjeta ••${e.cliente.tarjeta.slice(-4)}` : ""}
                      {e.cliente.grupoISO ? "" : " · falta en el grupo"}
                      {e.cliente.catalogo?.activo ? " · con catálogo" : ""}
                    </p>
                  </div>
                  <EtiquetaValor e={e} />
                </div>
                <p className="mt-2 text-sm">
                  <Semaforo s={e.semaforo} />
                </p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {textoPromedio(e)} · total {pesosClienteEspecial(e.cliente.totalCentavos ?? 0)}{" "}
                  en {e.cliente.numCompras ?? 0}{" "}
                  {e.cliente.numCompras === 1 ? "compra" : "compras"}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** «De valor: más de $3,000 cada 25 días», con la cifra editable. */
function MinimoValor({ actual }: { actual: number }) {
  const { negocioId } = useNegocio();
  const [texto, setTexto] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (!negocioId || texto === null) return;
    const n = Number(texto);
    if (!texto.trim() || !Number.isFinite(n) || n <= 0) {
      setError("Escribe una cantidad mayor que 0");
      return;
    }
    setError(null);
    try {
      await guardarMinimoValor(negocioId, n);
      setTexto(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  if (texto === null) {
    return (
      <p className="text-sm" data-minimo-valor>
        De valor: compra más de{" "}
        <span className="font-semibold">{pesosClienteEspecial(actual * 100)}</span> cada 25 días
        en promedio.{" "}
        <button
          type="button"
          className="text-primary underline-offset-2 hover:underline"
          onClick={() => setTexto(String(actual))}
        >
          Cambiar
        </button>
      </p>
    );
  }
  return (
    <form onSubmit={guardar} noValidate className="flex flex-wrap items-center gap-2 text-sm">
      <label htmlFor="minimo-valor">De valor: más de $</label>
      <Input
        id="minimo-valor"
        type="number"
        inputMode="decimal"
        min="1"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        className="h-9 w-28"
        autoFocus
      />
      cada 25 días
      <Button type="submit" size="sm">
        Guardar
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        onClick={() => {
          setTexto(null);
          setError(null);
        }}
      >
        Cancelar
      </Button>
      {error && (
        <span className="text-destructive" role="alert">
          {error}
        </span>
      )}
    </form>
  );
}
