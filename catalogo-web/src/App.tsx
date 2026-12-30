import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Folder, History, ShoppingBag, UserRound } from "lucide-react";
import type { CatalogoCliente } from "@shared";
import {
  guardarCopia,
  guardarSesion,
  leerCopia,
  leerFalla,
  leerSesion,
  ver,
  type Falla,
} from "./api";
import { ProveedorDatos, prepararCatalogo, useCarrito, useRenglones } from "./datos";
import { anotar, useRuta, type Navegar, type Pestana, type Ruta } from "./ruta";
import { Catalogo } from "./Catalogo";
import { Cuenta } from "./Cuenta";
import { Entrar } from "./Entrar";
import { Historial } from "./Historial";
import { Pedido } from "./Pedido";
import { Aviso, Boton } from "./ui";

/** Al volver a la página se busca lo nuevo si ya pasó este rato. */
const ACTUALIZAR_MS = 60_000;

export function App() {
  const [sesion, setSesion] = useState(leerSesion);
  const [aviso, setAviso] = useState<string | null>(null);

  const cambiarSesion = useCallback((s: string) => {
    guardarSesion(s);
    setSesion(s);
  }, []);
  const cerrar = useCallback((motivo: string | null) => {
    guardarSesion(null);
    guardarCopia(null);
    anotar("replaceState", null, "#/");
    setAviso(motivo);
    setSesion(null);
  }, []);

  if (sesion) return <Abrir sesion={sesion} onSesion={cambiarSesion} onCerrar={cerrar} />;
  return (
    <Entrar
      aviso={aviso}
      onEntrar={(s, catalogo) => {
        guardarCopia(catalogo);
        cambiarSesion(s);
      }}
    />
  );
}

/** Enseña la copia guardada al instante y trae lo nuevo. */
function Abrir({
  sesion,
  onSesion,
  onCerrar,
}: {
  sesion: string;
  onSesion: (s: string) => void;
  onCerrar: (motivo: string | null) => void;
}) {
  const [catalogo, setCatalogo] = useState(leerCopia);
  const [falla, setFalla] = useState<Falla | null>(null);
  const copia = useRef(catalogo);
  const ultima = useRef(0);

  const poner = useCallback((c: CatalogoCliente | null) => {
    copia.current = c;
    guardarCopia(c);
    setCatalogo(c);
  }, []);
  const alFallar = useCallback(
    (e: unknown): Falla => {
      const f = leerFalla(e);
      if (f.fuera) onCerrar(f.mensaje);
      // Admin se lo quitó: tampoco se queda la copia.
      if (f.apagado) {
        poner(null);
        setFalla(f);
      }
      return f;
    },
    [onCerrar, poner],
  );
  const actualizar = useCallback(async () => {
    ultima.current = Date.now();
    try {
      const nuevo = await ver(sesion, copia.current?.version);
      poner(nuevo.contenido ? nuevo : { ...nuevo, contenido: copia.current?.contenido });
      setFalla(null);
    } catch (e) {
      ultima.current = 0;
      setFalla(alFallar(e));
    }
  }, [sesion, poner, alFallar]);

  useEffect(() => {
    void actualizar();
    const alVolver = () => {
      if (document.visibilityState === "visible" && Date.now() - ultima.current > ACTUALIZAR_MS) {
        void actualizar();
      }
    };
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("online", alVolver);
    return () => {
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("online", alVolver);
    };
  }, [actualizar]);

  if (!catalogo) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-5 px-5 text-center">
        <img src="/logo.png" alt="AMISE" className="h-14" />
        {falla ? (
          <>
            <p className="text-gris">{falla.mensaje}</p>
            <Boton onClick={() => void actualizar()}>Intentar otra vez</Boton>
            <button type="button" onClick={() => onCerrar(null)} className="p-2 text-sm text-gris underline">
              Entrar con otro celular
            </button>
          </>
        ) : (
          <p className="text-gris" role="status">
            Abriendo tu catálogo…
          </p>
        )}
      </main>
    );
  }
  return (
    <Paginas
      key={catalogo.cliente.telefono}
      catalogo={catalogo}
      sinRed={!!falla?.sinRed}
      {...{ sesion, onSesion, onCerrar, alFallar, actualizar }}
    />
  );
}

const PESTANAS: ReadonlyArray<{ id: Pestana; texto: string; Icono: typeof Folder }> = [
  { id: "catalogo", texto: "Catálogo", Icono: Folder },
  { id: "pedido", texto: "Mi pedido", Icono: ShoppingBag },
  { id: "historial", texto: "Historial", Icono: History },
  { id: "cuenta", texto: "Mi cuenta", Icono: UserRound },
];

function Paginas({
  catalogo,
  sinRed,
  sesion,
  onSesion,
  onCerrar,
  alFallar,
  actualizar,
}: {
  catalogo: CatalogoCliente;
  sinRed: boolean;
  sesion: string;
  onSesion: (s: string) => void;
  onCerrar: (motivo: string | null) => void;
  alFallar: (e: unknown) => Falla;
  actualizar: () => Promise<void>;
}) {
  const nav = useRuta();
  const { ruta } = nav;
  const { telefono, alias, nombre } = catalogo.cliente;
  const carrito = useCarrito(telefono, alias || nombre);
  const preparado = useMemo(() => prepararCatalogo(catalogo), [catalogo]);
  const datos = useMemo(
    () => ({ ...preparado, ...carrito, sesion, alFallar, actualizar }),
    [preparado, carrito, sesion, alFallar, actualizar],
  );
  const [categoriaId, setCategoriaId] = useState<string | null>(null);

  return (
    <ProveedorDatos value={datos}>
      <div className="min-h-dvh pb-24">
        {sinRed && (
          <div className="mx-auto max-w-6xl px-4 pt-3">
            <Aviso tipo="nota">Sin conexión: puede que falte lo más nuevo.</Aviso>
          </div>
        )}
        {ruta.pestana === "catalogo" && (
          <Catalogo nav={nav} categoriaId={categoriaId} onCategoria={setCategoriaId} />
        )}
        {ruta.pestana === "pedido" && <Pedido nav={nav} />}
        {ruta.pestana === "historial" && <Historial />}
        {ruta.pestana === "cuenta" && <Cuenta onSesion={onSesion} onCerrar={onCerrar} />}
      </div>
      <Menu nav={nav} ruta={ruta} />
    </ProveedorDatos>
  );
}

function Menu({ nav, ruta }: { nav: Navegar; ruta: Ruta }) {
  const { renglones } = useRenglones();
  // «Catálogo» regresa a donde iba; si ya está ahí, al inicio.
  const donde = useRef<Ruta>({ pestana: "catalogo" });
  useEffect(() => {
    if (ruta.pestana === "catalogo") donde.current = { ...ruta, articuloId: undefined };
  }, [ruta]);

  return (
    <nav
      aria-label="Menú"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-borde bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur"
    >
      <ul className="mx-auto flex max-w-lg">
        {PESTANAS.map(({ id, texto, Icono }) => {
          const actual = ruta.pestana === id;
          return (
            <li key={id} className="flex-1">
              <button
                type="button"
                aria-current={actual ? "page" : undefined}
                onClick={() => {
                  if (id !== "catalogo") {
                    if (!actual) nav.ir({ pestana: id });
                  } else nav.ir(actual ? { pestana: "catalogo" } : donde.current);
                }}
                className={`relative flex w-full flex-col items-center gap-0.5 py-2 text-xs ${
                  actual ? "font-semibold text-azul" : "text-gris"
                }`}
              >
                <span className="relative">
                  <Icono className="h-6 w-6" strokeWidth={actual ? 2.2 : 1.8} />
                  {id === "pedido" && renglones.length > 0 && (
                    <span
                      data-globo
                      className="absolute -right-2.5 -top-1.5 min-w-5 rounded-full bg-[#dc2b45] px-1 text-center text-[11px] font-bold leading-5 text-white"
                    >
                      {renglones.length}
                    </span>
                  )}
                </span>
                {texto}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
