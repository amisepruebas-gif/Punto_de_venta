import { useState, type FormEvent } from "react";
import { LogOut } from "lucide-react";
import { telefonoLegible, validarClaveCatalogo } from "@shared";
import { cambiarClave, salir } from "./api";
import { useDatos } from "./datos";
import { Aviso, Boton, Campo } from "./ui";

export function Cuenta({
  onSesion,
  onCerrar,
}: {
  onSesion: (s: string) => void;
  onCerrar: (motivo: string | null) => void;
}) {
  const { cliente, sesion, alFallar } = useDatos();
  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState(false);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setListo(false);
    const problema = !actual.trim()
      ? "Escribe tu contraseña de ahora"
      : validarClaveCatalogo(nueva, cliente.telefono);
    setError(problema);
    if (problema) return;
    setGuardando(true);
    try {
      const r = await cambiarClave(sesion, actual, nueva);
      onSesion(r.sesion);
      setActual("");
      setNueva("");
      setListo(true);
    } catch (err) {
      setError(alFallar(err).mensaje);
    }
    setGuardando(false);
  }

  return (
    <main className="mx-auto max-w-2xl space-y-5 px-4 pt-[max(1rem,env(safe-area-inset-top))]">
      <h1 className="text-2xl font-bold">Mi cuenta</h1>
      <div className="rounded-2xl border border-borde bg-white p-4">
        <p className="text-lg font-semibold">{cliente.nombre}</p>
        <p className="text-gris">{telefonoLegible(cliente.telefono)}</p>
      </div>

      <form
        onSubmit={guardar}
        noValidate
        className="space-y-4 rounded-2xl border border-borde bg-white p-4"
      >
        <h2 className="font-semibold">Cambiar contraseña</h2>
        {/* Para que el teléfono sepa de quién es la contraseña que guarda. */}
        <input type="text" autoComplete="username" value={cliente.telefono} readOnly hidden />
        <Campo
          etiqueta="La de ahora"
          type="password"
          autoComplete="current-password"
          value={actual}
          onChange={(e) => setActual(e.target.value)}
        />
        <Campo
          etiqueta="La nueva"
          type="password"
          autoComplete="new-password"
          value={nueva}
          onChange={(e) => setNueva(e.target.value)}
          ayuda="Al menos 6 letras o números."
        />
        <Aviso>{error}</Aviso>
        {listo && <Aviso tipo="nota">Listo, ya cambió. Guárdala bien: es tu entrada.</Aviso>}
        <Boton type="submit" disabled={guardando} className="w-full">
          {guardando ? "Guardando…" : "Cambiar contraseña"}
        </Boton>
      </form>

      <Boton
        suave
        className="w-full"
        onClick={() => {
          // Aunque no haya internet, aquí se cierra.
          void salir(sesion).catch(() => {});
          onCerrar(null);
        }}
      >
        <LogOut className="h-5 w-5" />
        Cerrar sesión
      </Boton>
    </main>
  );
}
