import { useState, type FormEvent } from "react";
import { celularCliente, type CatalogoCliente } from "@shared";
import { entrar, leerFalla } from "./api";
import { Aviso, Boton, Campo } from "./ui";

export function Entrar({
  aviso,
  onEntrar,
}: {
  aviso: string | null;
  onEntrar: (sesion: string, catalogo: CatalogoCliente) => void;
}) {
  const [celular, setCelular] = useState("");
  const [clave, setClave] = useState("");
  const [entrando, setEntrando] = useState(false);
  const [error, setError] = useState(aviso);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const telefono = celularCliente(celular);
    if (!telefono) return setError("Escribe tu celular a 10 números");
    if (!clave.trim()) return setError("Escribe tu contraseña");
    setEntrando(true);
    setError(null);
    try {
      const r = await entrar(telefono, clave);
      onEntrar(r.sesion, r.catalogo);
    } catch (err) {
      setError(leerFalla(err).mensaje);
      setEntrando(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5 py-10">
      <img src="/logo.png" alt="AMISE" className="mx-auto h-16" />
      <h1 className="mt-4 text-center text-2xl font-bold">Catálogo de mayoreo</h1>
      <p className="mb-8 mt-1 text-center text-gris">Mira los modelos y manda tu pedido.</p>
      <form onSubmit={enviar} noValidate className="space-y-4">
        <Campo
          etiqueta="Tu celular"
          type="tel"
          name="username"
          autoComplete="username"
          value={celular}
          onChange={(e) => setCelular(e.target.value)}
          placeholder="55 1234 5678"
        />
        <Campo
          etiqueta="Contraseña"
          type="password"
          name="password"
          autoComplete="current-password"
          value={clave}
          onChange={(e) => setClave(e.target.value)}
        />
        <Aviso>{error}</Aviso>
        <Boton type="submit" disabled={entrando} className="w-full">
          {entrando ? "Entrando…" : "Entrar"}
        </Boton>
      </form>
      <p className="mt-6 text-center text-sm text-gris">
        Es la que te mandamos por WhatsApp. ¿La perdiste? Pídenos otra por ahí mismo.
      </p>
    </main>
  );
}
