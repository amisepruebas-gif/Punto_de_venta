import { useState } from "react";
import { ArrowLeftRight, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { guardarCuentasTransferencia } from "./sucursalService";
import {
  aCapturada,
  armarCuentasTransferencia,
  errorCuentasCapturadas,
  tieneCuenta,
  type CuentaCapturada,
  type DatosTransferencia,
  type Negocio,
  type Sucursal,
} from "@shared";

type Props = {
  negocioId: string;
  negocio: Negocio | null;
  sucursales: Sucursal[];
};

/**
 * Las dos cuentas para cobrar con transferencia, las mismas en todas las
 * tiendas. La caja muestra la primaria; si falla, el cajero toca «Segunda
 * cuenta».
 */
export function CuentasTransferenciaCard({ negocioId, negocio, sucursales }: Props) {
  const guardadas = negocio?.cuentasTransferencia;
  const [editando, setEditando] = useState(false);

  // Antes cada sucursal tenía su cuenta. Mientras el negocio no tenga las
  // suyas, cada caja sigue mostrando la de su sucursal; al capturar se
  // propone la de la sucursal principal (o la primera que tenga).
  const propuesta = (): DatosTransferencia | null => {
    const conCuenta = sucursales.filter((s) => tieneCuenta(s.datosTransferencia));
    const principal =
      conCuenta.find((s) => s.sucursalId === negocio?.sucursalDefaultId) ?? conCuenta[0];
    return principal?.datosTransferencia ?? null;
  };

  return (
    <section className="rounded-lg border bg-card p-4" data-cuentas-transferencia>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <ArrowLeftRight className="mt-0.5 h-4 w-4 text-muted-foreground" />
          <div>
            <h2 className="font-semibold">Cuentas para transferencia</h2>
            <p className="text-xs text-muted-foreground">
              Las mismas en todas las tiendas. La caja muestra la primaria; si
              falla, el cajero toca «Segunda cuenta».
            </p>
          </div>
        </div>
        {!editando && (
          <Button variant="outline" size="sm" onClick={() => setEditando(true)}>
            <Pencil className="mr-1 h-3 w-3" /> {guardadas ? "Editar" : "Capturar"}
          </Button>
        )}
      </div>

      {editando ? (
        <FormularioCuentas
          negocioId={negocioId}
          inicial={{
            primaria: aCapturada(guardadas ? guardadas.primaria : propuesta()),
            secundaria: aCapturada(guardadas?.secundaria),
          }}
          propuestaDeSucursal={!guardadas && !!propuesta()}
          onListo={() => setEditando(false)}
        />
      ) : (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {guardadas ? (
            <>
              <VerCuenta titulo="Cuenta primaria" d={guardadas.primaria} />
              <VerCuenta titulo="Segunda cuenta" d={guardadas.secundaria} />
            </>
          ) : (
            <div className="space-y-1 rounded-md bg-amber-50 p-3 text-xs text-amber-900 sm:col-span-2">
              <p className="font-medium">Aún no se capturan.</p>
              <p>Mientras tanto, cada tienda muestra la cuenta que tenía:</p>
              <ul className="list-disc pl-4">
                {sucursales.map((s) => (
                  <li key={s.sucursalId}>
                    {s.nombre}:{" "}
                    {tieneCuenta(s.datosTransferencia)
                      ? `${s.datosTransferencia.banco || "Banco"} ${s.datosTransferencia.cuenta}`
                      : "ninguna"}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function VerCuenta({ titulo, d }: { titulo: string; d?: DatosTransferencia }) {
  const hay = tieneCuenta(d);
  return (
    <div className="rounded-md bg-muted/50 p-3 text-sm" data-ver-cuenta={titulo}>
      <p className="text-xs font-semibold text-muted-foreground">{titulo}</p>
      {hay ? (
        <>
          <p className="font-semibold">{d.banco || "Banco"}</p>
          {d.titular && <p className="text-xs">{d.titular}</p>}
          <p className="font-mono tabular-nums">{d.cuenta}</p>
          {d.referencia && (
            <p className="text-xs text-muted-foreground">Referencia: {d.referencia}</p>
          )}
        </>
      ) : (
        <p className="text-muted-foreground">Sin capturar</p>
      )}
    </div>
  );
}

function FormularioCuentas({
  negocioId,
  inicial,
  propuestaDeSucursal,
  onListo,
}: {
  negocioId: string;
  inicial: { primaria: CuentaCapturada; secundaria: CuentaCapturada };
  /** La primaria viene de la cuenta que tenía una sucursal. */
  propuestaDeSucursal: boolean;
  onListo: () => void;
}) {
  const [primaria, setPrimaria] = useState(inicial.primaria);
  const [secundaria, setSecundaria] = useState(inicial.secundaria);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    const problema = errorCuentasCapturadas(primaria, secundaria);
    if (problema) {
      setError(problema);
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      await guardarCuentasTransferencia(
        negocioId,
        armarCuentasTransferencia(primaria, secundaria),
      );
      onListo();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <form onSubmit={guardar} className="mt-3 space-y-3">
      {propuestaDeSucursal && (
        <p className="rounded-md bg-muted p-2 text-xs text-muted-foreground">
          La primaria trae la cuenta que ya tenía la sucursal. Revísala, agrega
          la segunda y guarda.
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <CamposCuenta
          id="primaria"
          titulo="Cuenta primaria"
          valor={primaria}
          onCambio={setPrimaria}
        />
        <CamposCuenta
          id="secundaria"
          titulo="Segunda cuenta"
          valor={secundaria}
          onCambio={setSecundaria}
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onListo} disabled={guardando}>
          Cancelar
        </Button>
        <Button type="submit" disabled={guardando}>
          {guardando ? "Guardando…" : "Guardar cuentas"}
        </Button>
      </div>
    </form>
  );
}

function CamposCuenta({
  id,
  titulo,
  valor,
  onCambio,
}: {
  id: string;
  titulo: string;
  valor: CuentaCapturada;
  onCambio: (c: CuentaCapturada) => void;
}) {
  const campo = (k: keyof CuentaCapturada, etiqueta: string, ph?: string) => (
    <div className="space-y-1">
      <Label htmlFor={`cta-${id}-${k}`} className="text-xs">
        {etiqueta}
      </Label>
      <Input
        id={`cta-${id}-${k}`}
        value={valor[k]}
        onChange={(e) => onCambio({ ...valor, [k]: e.target.value })}
        placeholder={ph}
        inputMode={k === "cuenta" ? "numeric" : undefined}
        autoComplete="off"
      />
    </div>
  );
  return (
    <fieldset className="space-y-2 rounded-md border bg-muted/20 p-3">
      <legend className="px-1 text-sm font-semibold">{titulo}</legend>
      {campo("banco", "Banco", "STP / Mercadopago")}
      {campo("cuenta", "CLABE o número", "18 números")}
      {campo("titular", "Titular")}
      {campo("referencia", "Referencia (opcional)")}
    </fieldset>
  );
}
