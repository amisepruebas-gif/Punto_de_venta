import { useEffect, useRef, useState } from "react";
import { Camera, UserRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BarcodeScanner } from "@/features/ventas/BarcodeScanner";
import { useNodoSession } from "@/hooks/useNodoSession";
import { useBackHandler } from "@/lib/back-handler";
import { conLimite, esFallaDeRed, hayRed } from "@/lib/sinInternet";
import {
  fnLigarTarjetaClienteEspecial,
  fnRegistrarClienteEspecial,
} from "@/firebase/callable";
import {
  buscarClienteEspecial,
  celularCliente,
  ean13Ok,
  enmascararTelefono,
  telefonoLegible,
  validarRegistroClienteEspecial,
  type ClienteEspecial,
} from "@shared";
import { useClienteDeLaVenta, useClienteEspecial } from "./clienteEspecialStore";

type Pantalla =
  | { tipo: "buscar" }
  | { tipo: "cliente"; cliente: ClienteEspecial }
  | { tipo: "registrar" };

const SIN_INTERNET_TARJETA =
  "Sin internet no se puede ligar la tarjeta: regístralo sin ella y lígala después.";

/** No contestó el servidor (y no, por ejemplo, una tarjeta repetida). */
function noContesto(e: unknown): boolean {
  return (
    !hayRed() ||
    esFallaDeRed(e) ||
    /internal|network|failed to fetch|unavailable|deadline/i.test(
      (e as { message?: string })?.message || "",
    )
  );
}

/** Registrar y ligar son raros y el servidor puede tardar en despertar. */
const LIMITE = { limiteMs: 15_000 };

/**
 * Cliente de la venta (cajas de mayoreo; aparte del cashback). Se busca por
 * celular o tarjeta en la lista guardada en la tablet (funciona sin
 * internet). Si no está, se registra ahí mismo. Con cliente en la venta, los
 * cobros especiales van a su precio desde 1 pieza y la compra se suma a su
 * historial, que admin ve en su panel.
 */
export function ClienteEspecialModal() {
  const abierto = useClienteEspecial((s) => s.modalAbierto);
  return abierto ? <Ventana /> : null;
}

/** Se monta al abrirse: cada vez empieza limpia. */
function Ventana() {
  const { lista, telefono, cerrar, poner, quitar } = useClienteEspecial();
  const { sucursalId } = useNodoSession();
  const deLaVenta = useClienteDeLaVenta();
  const [pantalla, setPantalla] = useState<Pantalla>(() =>
    deLaVenta ? { tipo: "cliente", cliente: deLaVenta } : { tipo: "buscar" },
  );
  const [entrada, setEntrada] = useState("");
  const [nombre, setNombre] = useState("");
  const [tel, setTel] = useState("");
  const [tarjeta, setTarjeta] = useState("");
  const [tarjetaNueva, setTarjetaNueva] = useState("");
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [camara, setCamara] = useState(false);
  /** Lo que se buscó antes de que llegara la lista (recién abierta la caja). */
  const [enEspera, setEnEspera] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useBackHandler(() => {
    if (camara) setCamara(false);
    else cerrar();
    return true;
  }, [camara, cerrar]);

  function buscar(texto: string) {
    setError(null);
    setAviso(null);
    const t = texto.trim();
    if (!t) return;
    if (!lista) {
      setEnEspera(t);
      return;
    }
    const c = buscarClienteEspecial(lista, t);
    if (c) {
      setPantalla({ tipo: "cliente", cliente: c });
      return;
    }
    const d = t.replace(/\D/g, "");
    const celular = celularCliente(t);
    if (d.length === 13) {
      if (!ean13Ok(d)) {
        setError("Esa tarjeta no es válida (13 números).");
        return;
      }
      setTarjeta(d);
      setTel("");
    } else if (celular) {
      setTel(celular);
      setTarjeta("");
    } else {
      setError("Escribe su celular (10 números) o escanea su tarjeta.");
      return;
    }
    setNombre("");
    setPantalla({ tipo: "registrar" });
  }

  useEffect(() => {
    const reloj = setTimeout(() => inputRef.current?.focus(), 50);
    return () => clearTimeout(reloj);
  }, []);

  // Busca sola en cuanto llega la lista; si no llega, dice por qué.
  useEffect(() => {
    if (enEspera === null) return;
    if (lista) {
      setEnEspera(null);
      buscar(enEspera);
      return;
    }
    const reloj = setTimeout(() => {
      setEnEspera(null);
      setError("Aún no se carga la lista de clientes: la primera vez necesita internet.");
    }, 8_000);
    return () => clearTimeout(reloj);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enEspera, lista]);

  async function registrar() {
    const problema = validarRegistroClienteEspecial({ nombre, telefono: tel, tarjeta });
    const celular = celularCliente(tel);
    if (problema || !celular) {
      setError(problema);
      return;
    }
    const conTarjeta = !!tarjeta.trim();
    const yaEstaba = lista?.find((c) => c.telefono === celular);
    if (yaEstaba) {
      setError(null);
      setAviso(
        conTarjeta
          ? "Ese celular ya estaba registrado. Si la tarjeta es suya, lígala aquí."
          : "Ese celular ya estaba registrado.",
      );
      setTarjetaNueva(tarjeta.trim());
      setPantalla({ tipo: "cliente", cliente: yaEstaba });
      return;
    }
    // Sin internet se queda en la venta y el servidor lo registra al subirla.
    const alSubirLaVenta = () =>
      conTarjeta
        ? setError(SIN_INTERNET_TARJETA)
        : poner({
            telefono: celular,
            nombre: nombre.trim(),
            altaISO: new Date().toISOString(),
            sucursalAlta: sucursalId ?? "",
          });
    if (!hayRed()) {
      alSubirLaVenta();
      return;
    }
    setTrabajando(true);
    setError(null);
    try {
      const r = await conLimite(
        () =>
          fnRegistrarClienteEspecial({
            nombre: nombre.trim(),
            telefono: celular,
            ...(conTarjeta ? { tarjeta: tarjeta.trim() } : {}),
          }),
        LIMITE,
      );
      poner(r.data.cliente);
    } catch (e) {
      if (noContesto(e)) alSubirLaVenta();
      else setError((e as Error).message || "No se pudo registrar");
    } finally {
      setTrabajando(false);
    }
  }

  async function ligarTarjeta(cliente: ClienteEspecial) {
    const t = tarjetaNueva.replace(/\D/g, "");
    if (!(t.length === 13 && ean13Ok(t))) {
      setError("Esa tarjeta no es válida (13 números).");
      return;
    }
    setTrabajando(true);
    setError(null);
    try {
      await conLimite(
        () => fnLigarTarjetaClienteEspecial({ telefono: cliente.telefono, tarjeta: t }),
        LIMITE,
      );
      setAviso(`Tarjeta ••${t.slice(-4)} ligada.`);
      setTarjetaNueva("");
      setPantalla({ tipo: "cliente", cliente: { ...cliente, tarjeta: t } });
    } catch (e) {
      setError(
        noContesto(e)
          ? "Sin internet: ligar una tarjeta necesita conexión."
          : (e as Error).message || "No se pudo ligar la tarjeta",
      );
    } finally {
      setTrabajando(false);
    }
  }

  const contenido = (() => {
    if (pantalla.tipo === "buscar") {
      return (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            buscar(entrada);
          }}
        >
          <p className="text-sm text-muted-foreground">
            Escribe su celular o escanea su tarjeta. Si no está registrado, lo
            registras aquí.
          </p>
          <div className="flex gap-2">
            <Input
              ref={inputRef}
              value={entrada}
              onChange={(e) => setEntrada(e.target.value)}
              placeholder="Celular o tarjeta"
              aria-label="Celular o tarjeta del cliente"
              inputMode="numeric"
              autoComplete="off"
              className="h-12 text-lg"
            />
            <Button
              type="button"
              variant="outline"
              className="h-12"
              onClick={() => setCamara(true)}
              aria-label="Escanear con la cámara"
            >
              <Camera className="h-5 w-5" />
            </Button>
          </div>
          <Button
            type="submit"
            className="h-12 w-full"
            disabled={!entrada.trim() || enEspera !== null}
          >
            {enEspera === null ? "Buscar" : "Buscando…"}
          </Button>
          {telefono && (
            <Button type="button" variant="ghost" className="w-full" onClick={quitar}>
              Quitar al cliente de esta venta
            </Button>
          )}
        </form>
      );
    }
    if (pantalla.tipo === "cliente") {
      const { cliente } = pantalla;
      const yaEnLaVenta = telefono === cliente.telefono;
      const registrado = !!lista?.some((c) => c.telefono === cliente.telefono);
      return (
        <div className="space-y-3" data-cliente={cliente.telefono}>
          <div className="rounded-lg bg-cobro-suave p-3">
            <p className="text-lg font-semibold leading-tight">{cliente.nombre}</p>
            <p className="text-sm">
              {enmascararTelefono(cliente.telefono)}
              {cliente.tarjeta ? ` · tarjeta ••${cliente.tarjeta.slice(-4)}` : " · sin tarjeta"}
            </p>
            <p className="mt-1 text-[13px] text-cobro-texto">
              Paga su precio desde 1 pieza en los cobros especiales.
            </p>
          </div>
          <div className="grid gap-2">
            {yaEnLaVenta ? (
              <>
                <Button className="h-12" onClick={cerrar}>
                  Listo
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    quitar();
                    cerrar();
                  }}
                >
                  Quitar al cliente de esta venta
                </Button>
              </>
            ) : (
              <Button className="h-12" onClick={() => poner(cliente)}>
                Usar en esta venta
              </Button>
            )}
            <Button
              variant="ghost"
              onClick={() => {
                setEntrada("");
                setError(null);
                setAviso(null);
                setPantalla({ tipo: "buscar" });
              }}
            >
              Buscar otro
            </Button>
          </div>
          {registrado && (
            <details
              className="rounded-md border p-2 text-sm"
              open={!!tarjetaNueva || undefined}
            >
              <summary className="cursor-pointer font-medium">
                {cliente.tarjeta ? "Cambiar tarjeta" : "Ligar tarjeta (opcional)"}
              </summary>
              <form
                className="mt-2 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void ligarTarjeta(cliente);
                }}
              >
                <Input
                  value={tarjetaNueva}
                  onChange={(e) => setTarjetaNueva(e.target.value)}
                  placeholder="Escanea la tarjeta"
                  inputMode="numeric"
                  aria-label="Tarjeta nueva del cliente"
                />
                <Button type="submit" variant="outline" disabled={trabajando || !tarjetaNueva}>
                  Ligar
                </Button>
              </form>
            </details>
          )}
        </div>
      );
    }
    // Registrar
    return (
      <form
        className="space-y-3"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void registrar();
        }}
      >
        <p className="text-sm">
          {celularCliente(tel)
            ? `${telefonoLegible(tel)} no está registrado.`
            : "Esa tarjeta no es de ningún cliente."}{" "}
          Con su nombre y celular queda registrado.
        </p>
        <Input
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          placeholder="Nombre *"
          aria-label="Nombre del cliente"
          autoFocus
          autoComplete="off"
          className="h-12"
        />
        <Input
          value={tel}
          onChange={(e) => setTel(e.target.value)}
          placeholder="Celular (10 números) *"
          aria-label="Celular del cliente"
          inputMode="tel"
          autoComplete="off"
          className="h-12"
        />
        <Input
          value={tarjeta}
          onChange={(e) => setTarjeta(e.target.value)}
          placeholder="Tarjeta (opcional, escanéala)"
          aria-label="Tarjeta del cliente"
          inputMode="numeric"
          autoComplete="off"
          className="h-12"
        />
        <Button type="submit" className="h-12 w-full" disabled={trabajando}>
          {trabajando ? "Registrando…" : "Registrar y usar en esta venta"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="w-full"
          onClick={() => {
            setError(null);
            setPantalla({ tipo: "buscar" });
          }}
        >
          Buscar otro
        </Button>
      </form>
    );
  })();

  return (
    // Arriba de la pantalla: el teclado de la tablet no tapa los campos.
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-3 sm:p-4"
      role="dialog"
      aria-modal
      aria-label="Cliente"
      onClick={cerrar}
    >
      <div
        className="w-full max-w-md space-y-3 rounded-xl bg-card p-4 shadow-lg sm:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <UserRound className="h-5 w-5 text-cobro-texto" /> Cliente
          </h2>
          <Button variant="ghost" size="sm" onClick={cerrar} aria-label="Cerrar">
            <X className="h-4 w-4" />
          </Button>
        </div>
        {contenido}
        {aviso && <p className="text-sm text-cobro-texto">{aviso}</p>}
        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
      </div>
      <BarcodeScanner
        open={camara}
        onClose={() => setCamara(false)}
        onDetected={(t) => {
          setCamara(false);
          setEntrada(t);
          buscar(t);
        }}
      />
    </div>
  );
}
