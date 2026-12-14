import { useState } from "react";
import { Pencil, Plus, Power, Trash2, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useNegocio } from "@/hooks/useNegocio";
import {
  activarCobroEspecial,
  eliminarCobroEspecial,
  guardarCobroEspecial,
  useCobrosEspeciales,
} from "@/features/mayoreo/cobrosEspecialesService";
import {
  COBRO_ESPECIAL_VACIO,
  cobroEspecialATexto,
  cobroEspecialDeTexto,
  cotizarCobroEspecial,
  MAX_NOMBRE_COBRO_ESPECIAL,
  textoCobroEspecial,
  validarCobroEspecial,
  type CobroEspecial,
  type CobroEspecialTexto,
} from "@shared";

/**
 * Cobros especiales de la caja de mayoreo: opciones rápidas con un nombre y
 * dos precios. La caja elige una, pone la cantidad y cobra; no se liga a
 * ningún artículo ni descuenta existencias.
 */
export function CobrosEspecialesPage() {
  const { negocioId } = useNegocio();
  const { cobros, loading } = useCobrosEspeciales();
  const [modal, setModal] = useState<{ editando: CobroEspecial | null } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function alternar(o: CobroEspecial) {
    if (!negocioId) return;
    setError(null);
    try {
      await activarCobroEspecial(negocioId, o.id, o.activo === false);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function eliminar(o: CobroEspecial) {
    if (!negocioId) return;
    if (
      !confirm(
        `¿Eliminar el cobro especial «${o.nombre}»? Ya no saldrá en la caja. Las ventas que ya lo cobraron no cambian.`,
      )
    ) {
      return;
    }
    setError(null);
    try {
      await eliminarCobroEspecial(negocioId, o.id);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1 className="text-xl font-semibold">Cobros especiales</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Opciones rápidas para la caja de mayoreo: un nombre y dos precios.
            En la caja se toca la opción, se pone la cantidad y sale el total.
            No se ligan a ningún artículo ni descuentan existencias: el
            responsable es quien está en turno en la caja.
          </p>
        </div>
        <Button onClick={() => setModal({ editando: null })}>
          <Plus className="mr-2 h-4 w-4" /> Nuevo cobro especial
        </Button>
      </div>

      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}

      {loading ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Cargando…</p>
      ) : cobros.length === 0 ? (
        <div className="rounded-lg border border-dashed p-10 text-center">
          <Zap className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden />
          <p className="mt-2 text-sm text-muted-foreground">
            Aún no hay cobros especiales. Crea el primero (ej. «Llavero»:
            menudeo $30, mayoreo $24 desde 3 piezas).
          </p>
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {cobros.map((o) => {
            const apagado = o.activo === false;
            return (
              <li
                key={o.id}
                data-cobro={o.nombre}
                className={`rounded-lg border bg-card p-4 ${apagado ? "opacity-60" : ""}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="break-words font-semibold">{o.nombre}</h3>
                    <p className="text-sm tabular-nums">{textoCobroEspecial(o)}</p>
                  </div>
                  {apagado && (
                    <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                      Apagado
                    </span>
                  )}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={() => setModal({ editando: o })}>
                    <Pencil className="mr-1 h-3 w-3" /> Editar
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => alternar(o)}>
                    <Power className="mr-1 h-3 w-3" />
                    {apagado ? "Prender" : "Apagar"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-destructive hover:text-destructive"
                    onClick={() => eliminar(o)}
                  >
                    <Trash2 className="mr-1 h-3 w-3" /> Eliminar
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {modal && negocioId && (
        <CobroEspecialFormModal
          negocioId={negocioId}
          editando={modal.editando}
          existentes={cobros}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  );
}

function CobroEspecialFormModal({
  negocioId,
  editando,
  existentes,
  onClose,
}: {
  negocioId: string;
  editando: CobroEspecial | null;
  existentes: readonly CobroEspecial[];
  onClose: () => void;
}) {
  const [form, setForm] = useState<CobroEspecialTexto>(
    editando ? cobroEspecialATexto(editando) : COBRO_ESPECIAL_VACIO,
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function poner(campo: keyof CobroEspecialTexto, valor: string) {
    setForm((f) => ({ ...f, [campo]: valor }));
    setError(null);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const problema = validarCobroEspecial(form);
    if (problema) {
      setError(problema);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await guardarCobroEspecial(negocioId, form, editando, existentes);
      onClose();
    } catch (err) {
      setError((err as Error).message);
      setSubmitting(false);
    }
  }

  // Ejemplo en vivo con lo capturado: una pieza menos del mínimo y el mínimo.
  const ejemplo =
    validarCobroEspecial({ ...form, nombre: form.nombre.trim() || "x" }) === null
      ? cobroEspecialDeTexto(form)
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal
      aria-label={editando ? "Editar cobro especial" : "Nuevo cobro especial"}
    >
      <form
        onSubmit={onSubmit}
        noValidate
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-xl bg-card p-5 shadow-lg sm:rounded-lg"
      >
        <h2 className="text-lg font-semibold">
          {editando ? "Editar cobro especial" : "Nuevo cobro especial"}
        </h2>

        <div className="space-y-1.5">
          <Label htmlFor="ce-nombre">Nombre *</Label>
          <Input
            id="ce-nombre"
            value={form.nombre}
            onChange={(e) => poner("nombre", e.target.value)}
            placeholder="Ej. Llavero"
            maxLength={MAX_NOMBRE_COBRO_ESPECIAL}
            autoFocus
          />
          <p className="text-[11px] text-muted-foreground">
            Así sale en la caja y en el ticket.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="ce-menudeo">Precio menudeo *</Label>
            <Input
              id="ce-menudeo"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              value={form.menudeo}
              onChange={(e) => poner("menudeo", e.target.value)}
              placeholder="30"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ce-precio">Precio de mayoreo *</Label>
            <Input
              id="ce-precio"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              value={form.precio}
              onChange={(e) => poner("precio", e.target.value)}
              placeholder="24"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ce-minpz">Mayoreo desde (piezas) *</Label>
          <Input
            id="ce-minpz"
            type="number"
            inputMode="numeric"
            step="1"
            min="2"
            value={form.minPz}
            onChange={(e) => poner("minPz", e.target.value)}
            className="sm:max-w-[10rem]"
          />
          <p className="text-[11px] text-muted-foreground">
            Solo cuentan las piezas de este cobro especial, igual que cada
            artículo de mayoreo cuenta solo las suyas.
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ce-especial">Precio especial (opcional)</Label>
          <Input
            id="ce-especial"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            value={form.especial}
            onChange={(e) => poner("especial", e.target.value)}
            placeholder="Sin precio especial"
            className="sm:max-w-[10rem]"
          />
          <p className="text-[11px] text-muted-foreground">
            Para clientes especiales activos, desde las mismas piezas que el
            mayoreo. Menor que el de mayoreo.
          </p>
        </div>

        {ejemplo && (
          <p className="rounded-md bg-muted px-3 py-2 text-sm tabular-nums" data-ejemplo>
            {ejemplo.minPz - 1} {ejemplo.minPz - 1 === 1 ? "pieza" : "piezas"} = $
            {cotizarCobroEspecial(ejemplo, ejemplo.minPz - 1).total} · {ejemplo.minPz}{" "}
            piezas = ${cotizarCobroEspecial(ejemplo, ejemplo.minPz).total}
            {ejemplo.especial !== undefined && (
              <>
                {" "}· cliente especial: $
                {cotizarCobroEspecial(ejemplo, ejemplo.minPz, { precioEspecial: true }).total}
              </>
            )}
          </p>
        )}

        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}

        <div className="flex gap-2 pt-1">
          <Button
            type="button"
            variant="outline"
            className="flex-1"
            onClick={onClose}
            disabled={submitting}
          >
            Cancelar
          </Button>
          <Button type="submit" className="flex-[2]" disabled={submitting}>
            {submitting ? "Guardando…" : "Guardar"}
          </Button>
        </div>
      </form>
    </div>
  );
}
