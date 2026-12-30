import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Check, Copy, KeyRound, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fnAccesoCatalogo, type AccesoCatalogoOutput } from "@/firebase/callables";
import { cambiarCatalogoCliente } from "@/features/clientes-mayoreo/clientesService";
import {
  MAX_NOMBRE_CLIENTE_ESPECIAL,
  celularCliente,
  fechaCortaMX,
  mensajeAccesoCatalogo,
  telefonoLegible,
  validarNombreClienteEspecial,
  type ClienteEspecial,
} from "@shared";
import { textoError } from "./catalogoService";
import { ErrorModal, Modal } from "./Modal";

/**
 * Da su contraseña a un cliente y la enseña una sola vez. Con `cliente` es
 * para él; sin él se escribe un celular: si ya está registrado se usa ese y,
 * si no, se registra.
 */
export function AccesoDialog({
  negocioId,
  cliente: fijo,
  clientes = [],
  onCerrar,
}: {
  negocioId: string;
  cliente?: ClienteEspecial;
  clientes?: readonly ClienteEspecial[];
  onCerrar: () => void;
}) {
  const [celular, setCelular] = useState("");
  const [nombre, setNombre] = useState("");
  const [verPrecios, setVerPrecios] = useState<boolean | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState<AccesoCatalogoOutput | null>(null);

  const telefono = fijo?.telefono ?? celularCliente(celular);
  const cliente = fijo ?? clientes.find((c) => c.telefono === telefono);
  const yaTiene = !!cliente?.catalogo;
  const conPrecios = verPrecios ?? cliente?.catalogo?.verPrecios !== false;

  async function dar(e: FormEvent) {
    e.preventDefault();
    const problema = !telefono
      ? "El celular debe tener 10 números"
      : cliente
        ? null
        : validarNombreClienteEspecial(nombre);
    if (problema) {
      setError(problema);
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      const r = await fnAccesoCatalogo({
        negocioId,
        telefono: telefono!,
        verPrecios: conPrecios,
        ...(cliente ? {} : { nombre: nombre.trim() }),
      });
      setListo(r.data);
    } catch (err) {
      setError(textoError(err));
    }
    setGuardando(false);
  }

  if (listo) return <ClaveLista acceso={listo} onCerrar={onCerrar} />;

  return (
    <Modal
      titulo={yaTiene && fijo ? "Nueva contraseña" : "Dar catálogo"}
      detalle={fijo && `${fijo.nombre} · ${telefonoLegible(fijo.telefono)}`}
      onCerrar={onCerrar}
      ocupado={guardando}
    >
      <form onSubmit={dar} noValidate className="space-y-4">
        {!fijo && (
          <div className="space-y-1.5">
            <Label htmlFor="acceso-celular">Celular del cliente</Label>
            <Input
              id="acceso-celular"
              type="tel"
              inputMode="numeric"
              value={celular}
              onChange={(e) => {
                setCelular(e.target.value);
                setError(null);
              }}
              placeholder="55 1234 5678"
              autoComplete="off"
              autoFocus
            />
            {cliente && (
              <p className="flex items-center gap-1.5 text-sm" data-ya-registrado>
                <Check className="h-4 w-4 text-emerald-600" />
                Ya está registrado: <b>{cliente.nombre}</b>
              </p>
            )}
          </div>
        )}
        {telefono && !cliente && (
          <div className="space-y-1.5">
            <Label htmlFor="acceso-nombre">Nombre</Label>
            <Input
              id="acceso-nombre"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              maxLength={MAX_NOMBRE_CLIENTE_ESPECIAL}
              placeholder="Ej. Juan Pérez"
              autoComplete="off"
            />
            <p className="text-xs text-muted-foreground">
              Es nuevo: queda registrado en Clientes mayoreo.
            </p>
          </div>
        )}
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={conPrecios} onChange={(e) => setVerPrecios(e.target.checked)} />
          Que vea sus precios
        </label>
        {yaTiene && (
          <p className="rounded-md bg-amber-500/10 px-3 py-2 text-sm text-amber-950">
            Ya tenía contraseña: la anterior deja de servir. Sus pedidos se conservan.
            {!cliente?.catalogo?.activo && " Lo tenía apagado: se vuelve a prender."}
          </p>
        )}
        <ErrorModal>{error}</ErrorModal>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onCerrar} disabled={guardando}>
            Cancelar
          </Button>
          <Button type="submit" disabled={guardando}>
            {guardando ? "Un momento…" : "Crear contraseña"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function ClaveLista({
  acceso,
  onCerrar,
}: {
  acceso: AccesoCatalogoOutput;
  onCerrar: () => void;
}) {
  const [copiado, setCopiado] = useState(false);
  const mensaje = mensajeAccesoCatalogo(acceso);

  return (
    <Modal
      titulo={`Listo: ${acceso.nombre} ya puede entrar`}
      detalle="Mándasela ahora: por seguridad, después ya no se puede ver, solo poner otra."
      onCerrar={onCerrar}
      fija
    >
      <dl className="space-y-2 rounded-lg bg-muted p-4 text-center">
        <div>
          <dt className="text-xs text-muted-foreground">Celular</dt>
          <dd className="font-medium tabular-nums">{telefonoLegible(acceso.telefono)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Contraseña</dt>
          <dd className="font-mono text-2xl font-semibold tracking-wider" data-clave>
            {acceso.clave}
          </dd>
        </div>
      </dl>
      <div className="grid gap-2 sm:grid-cols-2">
        <Button asChild>
          <a
            href={`https://wa.me/52${acceso.telefono}?text=${encodeURIComponent(mensaje)}`}
            target="_blank"
            rel="noreferrer"
          >
            <MessageCircle className="mr-2 h-4 w-4" />
            Mandar por WhatsApp
          </a>
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            void navigator.clipboard.writeText(mensaje).then(() => setCopiado(true))
          }
        >
          {copiado ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
          {copiado ? "Copiado" : "Copiar mensaje"}
        </Button>
      </div>
    </Modal>
  );
}

/** En la página de un cliente: si entra a su catálogo, si ve sus precios y su
 *  contraseña. */
export function CatalogoDelCliente({
  negocioId,
  cliente,
}: {
  negocioId: string;
  cliente: ClienteEspecial;
}) {
  const [dandoAcceso, setDandoAcceso] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { catalogo } = cliente;

  async function cambiar(campo: "activo" | "verPrecios", valor: boolean) {
    setError(null);
    try {
      await cambiarCatalogoCliente(negocioId, cliente.telefono, campo, valor);
    } catch (e) {
      setError(textoError(e));
    }
  }

  return (
    <Card data-catalogo={catalogo ? (catalogo.activo ? "activo" : "apagado") : "sin"}>
      <CardHeader>
        <CardTitle className="text-base">Su catálogo en línea</CardTitle>
        <CardDescription>
          {catalogo
            ? `Lo tiene desde el ${fechaCortaMX(Date.parse(catalogo.desdeISO))}. ${
                catalogo.verPrecios !== false ? "Ve los precios de abajo." : "No ve ningún precio."
              }`
            : "Todavía no lo tiene. Al dárselo se crea su contraseña para que se la mandes."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {catalogo && (
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <label className="flex items-center gap-2">
              <Checkbox
                checked={catalogo.activo}
                onChange={(e) => void cambiar("activo", e.target.checked)}
              />
              Puede entrar
            </label>
            <label className="flex items-center gap-2">
              <Checkbox
                checked={catalogo.verPrecios !== false}
                onChange={(e) => void cambiar("verPrecios", e.target.checked)}
              />
              Ve sus precios
            </label>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant={catalogo ? "outline" : "default"}
            onClick={() => setDandoAcceso(true)}
          >
            <KeyRound className="mr-2 h-4 w-4" />
            {catalogo ? "Nueva contraseña" : "Dar catálogo"}
          </Button>
          {catalogo && (
            <Button asChild size="sm" variant="outline">
              <Link to={`/catalogo/pedidos?cliente=${cliente.telefono}`}>Ver sus pedidos</Link>
            </Button>
          )}
        </div>
        <ErrorModal>{error}</ErrorModal>
      </CardContent>
      {dandoAcceso && (
        <AccesoDialog
          negocioId={negocioId}
          cliente={cliente}
          onCerrar={() => setDandoAcceso(false)}
        />
      )}
    </Card>
  );
}
