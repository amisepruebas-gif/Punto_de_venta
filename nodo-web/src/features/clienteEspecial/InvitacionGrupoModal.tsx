import { useState, type FormEvent } from "react";
import { MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  celularCliente,
  pesosClienteEspecial,
  validarRegistroClienteEspecial,
  type ClienteEspecialVenta,
  type Venta,
} from "@shared";
import { useClienteEspecial } from "./clienteEspecialStore";

/**
 * Al terminar una venta grande sin cliente: el vendedor lo invita al grupo de
 * WhatsApp y anota su celular y su nombre. La compra se suma a su historial y
 * admin lo ve en «Clientes nuevos». Se monta con cada venta: empieza limpio.
 */
export function InvitacionGrupoModal({
  venta,
  onGuardar,
  onCerrar,
}: {
  venta: Venta;
  onGuardar: (cliente: ClienteEspecialVenta) => Promise<void>;
  /** El cliente no quiso. */
  onCerrar: () => void;
}) {
  const lista = useClienteEspecial((s) => s.lista);
  const [telefono, setTelefono] = useState("");
  const [nombre, setNombre] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const celular = celularCliente(telefono);
  // Ya era cliente y no lo dijo al pagar: solo se le suma la compra.
  const yaEsta = celular ? (lista?.find((c) => c.telefono === celular) ?? null) : null;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (guardando) return;
    const quien = yaEsta?.nombre ?? nombre;
    const problema = !celular
      ? "Escribe su celular (10 números)"
      : validarRegistroClienteEspecial({ nombre: quien, telefono });
    if (problema || !celular) {
      setError(problema);
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      await onGuardar({ telefono: celular, nombre: quien.trim() });
    } catch (err) {
      console.error("Invitación al grupo:", err);
      setError("No se pudo guardar. Vuelve a intentar.");
      setGuardando(false);
    }
  }

  return (
    // Arriba de la pantalla: el teclado de la tablet no tapa los campos.
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-3 sm:p-4"
      role="dialog"
      aria-modal
      aria-label="Invitación al grupo de WhatsApp"
    >
      <form
        onSubmit={onSubmit}
        noValidate
        className="w-full max-w-md space-y-3 rounded-xl bg-card p-4 shadow-lg sm:p-5"
      >
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <MessageCircle className="h-5 w-5 shrink-0 text-cobro-texto" aria-hidden />
            Invítalo al grupo de WhatsApp
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Compró {pesosClienteEspecial(Number(venta.montoCobro) * 100)}. Invítalo al
            grupo de WhatsApp de la tienda y, si acepta, anota sus datos.
          </p>
        </div>
        <Input
          value={telefono}
          onChange={(e) => setTelefono(e.target.value)}
          placeholder="Celular (10 números)"
          aria-label="Celular del cliente"
          inputMode="tel"
          autoComplete="off"
          autoFocus
          className="h-12 text-lg"
        />
        {yaEsta ? (
          <p className="rounded-lg bg-cobro-suave px-3 py-2 text-sm" data-ya-registrado>
            Ya está registrado: <span className="font-semibold">{yaEsta.nombre}</span>. Esta
            compra se suma a su historial.
          </p>
        ) : (
          <Input
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder="Nombre"
            aria-label="Nombre del cliente"
            autoComplete="off"
            className="h-12 text-lg"
          />
        )}
        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            className="h-12 flex-1"
            onClick={onCerrar}
            disabled={guardando}
          >
            No quiso
          </Button>
          <Button type="submit" className="h-12 flex-[2]" disabled={guardando}>
            {guardando ? "Guardando…" : "Guardar"}
          </Button>
        </div>
      </form>
    </div>
  );
}
