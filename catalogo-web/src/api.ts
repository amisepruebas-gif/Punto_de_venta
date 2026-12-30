import { initializeApp } from "firebase/app";
import {
  connectFunctionsEmulator,
  getFunctions,
  httpsCallable,
  type FunctionsError,
} from "firebase/functions";
import type { CatalogoCliente, PedidoVista } from "@shared";

const EMU = import.meta.env.VITE_EMULADORES === "1";
const app = initializeApp(
  EMU
    ? { apiKey: "demo", projectId: "demo-caja", appId: "demo" }
    : {
        apiKey: "AIzaSyD3pRnsJrWA0jek25ygtUnt48z-BCWwkTs",
        authDomain: "amisetienda-c7eab.firebaseapp.com",
        projectId: "amisetienda-c7eab",
        appId: "1:201997907687:web:8cd1664bb9a917cf959442",
      },
);
const functions = getFunctions(app, "us-central1");
if (EMU) connectFunctionsEmulator(functions, "127.0.0.1", 5111);
const NEGOCIO_ID = import.meta.env.VITE_NEGOCIO_ID || "amise";

const catalogoCliente = httpsCallable<object, unknown>(functions, "catalogoCliente", {
  timeout: 40_000,
});
async function llamar<O>(accion: string, datos: object): Promise<O> {
  return (await catalogoCliente({ ...datos, accion, negocioId: NEGOCIO_ID })).data as O;
}

export const entrar = (telefono: string, clave: string) =>
  llamar<{ sesion: string; catalogo: CatalogoCliente }>("entrar", { telefono, clave });

/** Sin `contenido` si ya se tiene esa `version`. */
export const ver = (sesion: string, version?: string) =>
  llamar<CatalogoCliente>("ver", { sesion, version });

export const pedir = (
  sesion: string,
  pedido: {
    /** El mismo si se reintenta: así no se manda dos veces. */
    id: string;
    alias: string;
    nota: string;
    renglones: Array<{ articuloId: string; cantidad: number }>;
  },
) => llamar<{ pedido: PedidoVista }>("pedir", { sesion, ...pedido });

export const leerPedidos = (sesion: string) =>
  llamar<{ pedidos: PedidoVista[] }>("pedidos", { sesion });

/** Las demás sesiones se cierran; esta sigue con la que devuelve. */
export const cambiarClave = (sesion: string, actual: string, nueva: string) =>
  llamar<{ sesion: string }>("cambiarClave", { sesion, actual, nueva });

export const salir = (sesion: string) => llamar<{ ok: true }>("salir", { sesion });

// ---------- Errores ----------

/** `fuera`: hay que volver a entrar. `apagado`: admin le quitó el catálogo.
 *  `faltan`: modelos del pedido que ya no están. */
export type Falla = {
  mensaje: string;
  fuera?: boolean;
  apagado?: boolean;
  sinRed?: boolean;
  faltan?: string[];
};

export function leerFalla(e: unknown): Falla {
  const { code = "", message, details } = e as Partial<FunctionsError>;
  if (code === "functions/unauthenticated") {
    return { mensaje: "Tu sesión terminó. Vuelve a entrar.", fuera: true };
  }
  if (!navigator.onLine || /^functions\/(internal|unavailable|deadline-exceeded|unknown)$/.test(code)) {
    return { mensaje: "No hay conexión. Revisa tu internet e intenta otra vez.", sinRed: true };
  }
  const d = details as { apagado?: boolean; faltan?: string[] } | null | undefined;
  return {
    mensaje: message || "Algo salió mal. Intenta otra vez.",
    apagado: d?.apagado,
    faltan: d?.faltan,
  };
}

// ---------- Lo que se queda en el teléfono ----------

const SESION = "catalogo-sesion";
const COPIA = "catalogo-copia";

function leer<T>(clave: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(clave) ?? "null") as T | null;
  } catch {
    return null;
  }
}
/** Sin lugar o en modo privado no se guarda: la página funciona igual. */
export function guardar(clave: string, valor: unknown): void {
  try {
    if (valor === null) localStorage.removeItem(clave);
    else localStorage.setItem(clave, JSON.stringify(valor));
  } catch {
    /* nada */
  }
}

export const leerSesion = () => leer<string>(SESION);
export const guardarSesion = (s: string | null) => guardar(SESION, s);
/** La última vez que se abrió: sale al instante mientras llega lo nuevo. Si
 *  `CatalogoCliente` cambia de forma, cámbiale el nombre a `COPIA`. */
export const leerCopia = () => leer<CatalogoCliente>(COPIA);
export const guardarCopia = (c: CatalogoCliente | null) => guardar(COPIA, c);
export { leer as leerGuardado };
