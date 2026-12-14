import { useEffect, useRef, useState } from "react";
import { BadgePercent, Camera, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BarcodeScanner } from "@/features/ventas/BarcodeScanner";
import { hayRed } from "@/lib/sinInternet";
import {
  fnLigarTarjetaClienteEspecial,
  fnRegistrarClienteEspecial,
} from "@/firebase/callable";
import {
  MINIMO_MES_CLIENTE_ESPECIAL_CENTAVOS,
  PIEZAS_MAYOREO,
  buscarClienteEspecial,
  ean13Ok,
  enmascararTelefono,
  estadoClienteEspecial,
  pesosClienteEspecial,
  textoEstadoClienteEspecial,
  validarRegistroClienteEspecial,
  type ClienteEspecial,
} from "@shared";
import { useClienteEspecial } from "./clienteEspecialStore";

type Pantalla =
  | { tipo: "buscar" }
  | { tipo: "cliente"; cliente: ClienteEspecial }
  | { tipo: "registrar" };

function mensajeDe(e: unknown): string {
  const m = (e as { message?: string })?.message || "";
  if (!hayRed() || /internal|network|failed to fetch|unavailable|deadline/i.test(m)) {
    return "Sin internet: registrar o ligar una tarjeta necesita conexión. Los clientes ya registrados sí se reconocen sin internet.";
  }
  return m || "No se pudo completar";
}

/**
 * Cliente con precio especial (cajas de mayoreo; aparte del cashback). Se
 * busca por teléfono o tarjeta en la lista guardada en la tablet (funciona
 * sin internet). Si no está, se registra (con internet). Con cliente activo
 * y desde las piezas del mayoreo, las líneas con precio especial se cobran a
 * ese precio.
 */
export function ClienteEspecialModal() {
  const { modalAbierto, codigoInicial, lista, telefono, cerrar, poner, quitar } =
    useClienteEspecial();
  const [pantalla, setPantalla] = useState<Pantalla>({ tipo: "buscar" });
  const [entrada, setEntrada] = useState("");
  const [nombre, setNombre] = useState("");
  const [tel, setTel] = useState("");
  const [tarjeta, setTarjeta] = useState("");
  const [tarjetaNueva, setTarjetaNueva] = useState("");
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [camara, setCamara] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  function buscar(texto: string) {
    setError(null);
    setAviso(null);
    const t = texto.trim();
    if (!t) return;
    if (!lista) {
      setError("Aún no se carga la lista de clientes: la primera vez necesita internet.");
      return;
    }
    const c = buscarClienteEspecial(lista, t);
    if (c) {
      setPantalla({ tipo: "cliente", cliente: c });
      return;
    }
    const d = t.replace(/\D/g, "");
    if (d.length === 13) {
      if (!ean13Ok(d)) {
        setError("Esa tarjeta no es válida (13 números).");
        return;
      }
      setTarjeta(d);
      setTel("");
    } else if (d.length >= 10 && d.length <= 12) {
      setTel(d.slice(-10));
      setTarjeta("");
    } else {
      setError("Escribe su teléfono (10 números) o escanea su tarjeta.");
      return;
    }
    setNombre("");
    setPantalla({ tipo: "registrar" });
  }

  useEffect(() => {
    if (!modalAbierto) return;
    setEntrada("");
    setError(null);
    setAviso(null);
    setTarjetaNueva("");
    const actual = telefono ? lista?.find((c) => c.telefono === telefono) : undefined;
    if (codigoInicial) {
      setPantalla({ tipo: "buscar" });
      buscar(codigoInicial);
    } else if (actual) {
      setPantalla({ tipo: "cliente", cliente: actual });
    } else {
      setPantalla({ tipo: "buscar" });
      setTimeout(() => inputRef.current?.focus(), 50);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modalAbierto, codigoInicial]);

  async function registrar() {
    const problema = validarRegistroClienteEspecial({ nombre, telefono: tel, tarjeta });
    if (problema) {
      setError(problema);
      return;
    }
    if (!hayRed()) {
      setError(mensajeDe(null));
      return;
    }
    setTrabajando(true);
    setError(null);
    try {
      const r = (
        await fnRegistrarClienteEspecial({
          nombre: nombre.trim(),
          telefono: tel,
          ...(tarjeta.trim() ? { tarjeta: tarjeta.trim() } : {}),
        })
      ).data;
      poner(r.cliente);
    } catch (e) {
      setError(mensajeDe(e));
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
      await fnLigarTarjetaClienteEspecial({ telefono: cliente.telefono, tarjeta: t });
      setAviso(`Tarjeta ••${t.slice(-4)} ligada.`);
      setTarjetaNueva("");
      setPantalla({ tipo: "cliente", cliente: { ...cliente, tarjeta: t } });
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setTrabajando(false);
    }
  }

  if (!modalAbierto) return null;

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
            Escanea su tarjeta o escribe su teléfono. Si no está registrado, lo
            registras aquí.
          </p>
          <div className="flex gap-2">
            <Input
              ref={inputRef}
              value={entrada}
              onChange={(e) => setEntrada(e.target.value)}
              placeholder="Tarjeta o teléfono"
              aria-label="Tarjeta o teléfono del cliente especial"
              inputMode="numeric"
              autoComplete="off"
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => setCamara(true)}
              aria-label="Escanear con la cámara"
            >
              <Camera className="h-4 w-4" />
            </Button>
          </div>
          <Button type="submit" className="w-full" disabled={!entrada.trim()}>
            Buscar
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
      const estado = estadoClienteEspecial(cliente, Date.now());
      const yaEnLaVenta = telefono === cliente.telefono;
      return (
        <div className="space-y-3" data-cliente-especial={cliente.telefono}>
          <div
            className={`rounded-lg p-3 ${estado.activo ? "bg-cobro-suave" : "bg-muted"}`}
            data-estado={estado.activo ? "activo" : "inactivo"}
          >
            <p className="font-semibold">
              {cliente.nombre} · {enmascararTelefono(cliente.telefono)}
            </p>
            <p className="text-sm font-semibold">
              {estado.activo ? "Con precio especial" : "Sin precio especial"}
            </p>
            <p className="text-xs text-muted-foreground" data-texto>
              {textoEstadoClienteEspecial(estado)}
              {cliente.tarjeta ? ` · tarjeta ••${cliente.tarjeta.slice(-4)}` : " · sin tarjeta"}
            </p>
          </div>
          <div className="grid gap-2">
            {yaEnLaVenta ? (
              <>
                <Button onClick={cerrar}>Listo</Button>
                <Button variant="outline" onClick={() => { quitar(); cerrar(); }}>
                  Quitar al cliente de esta venta
                </Button>
              </>
            ) : (
              <Button onClick={() => poner(cliente)}>Usar en esta venta</Button>
            )}
            <Button
              variant="ghost"
              onClick={() => {
                setEntrada("");
                setError(null);
                setPantalla({ tipo: "buscar" });
              }}
            >
              Buscar otro
            </Button>
          </div>
          <details className="rounded-md border p-2 text-sm">
            <summary className="cursor-pointer font-medium">
              {cliente.tarjeta ? "Cambiar tarjeta" : "Ligar tarjeta"}
            </summary>
            <div className="mt-2 flex gap-2">
              <Input
                value={tarjetaNueva}
                onChange={(e) => setTarjetaNueva(e.target.value)}
                placeholder="Escanea la tarjeta"
                inputMode="numeric"
                aria-label="Tarjeta nueva del cliente especial"
              />
              <Button
                variant="outline"
                disabled={trabajando || !tarjetaNueva}
                onClick={() => void ligarTarjeta(cliente)}
              >
                Ligar
              </Button>
            </div>
          </details>
        </div>
      );
    }
    // Registrar
    return (
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void registrar();
        }}
      >
        <p className="text-sm">
          No está registrado. El primer mes tiene precio especial (desde{" "}
          {PIEZAS_MAYOREO} piezas de un mismo artículo); para conservarlo debe comprar{" "}
          {pesosClienteEspecial(MINIMO_MES_CLIENTE_ESPECIAL_CENTAVOS)} cada mes.
        </p>
        <Input
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          placeholder="Nombre *"
          aria-label="Nombre del cliente especial"
          autoFocus
        />
        <Input
          value={tel}
          onChange={(e) => setTel(e.target.value)}
          placeholder="Teléfono (10 números) *"
          aria-label="Teléfono del cliente especial"
          inputMode="tel"
        />
        <Input
          value={tarjeta}
          onChange={(e) => setTarjeta(e.target.value)}
          placeholder="Tarjeta (opcional, escanéala)"
          aria-label="Tarjeta del cliente especial"
          inputMode="numeric"
        />
        <Button type="submit" className="w-full" disabled={trabajando}>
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
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal
      aria-label="Cliente especial"
      onClick={cerrar}
    >
      <div
        className="max-h-[92dvh] w-full max-w-md space-y-3 overflow-y-auto rounded-t-xl bg-card p-5 shadow-lg sm:rounded-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <BadgePercent className="h-5 w-5 text-cobro-texto" /> Cliente especial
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
