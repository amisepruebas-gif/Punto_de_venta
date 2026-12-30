import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  MAX_ALIAS_CATALOGO,
  arbolCatalogo,
  conMayuscula,
  nombreArticuloCatalogo,
  pesosClienteEspecial,
  urlFotoCatalogo,
  type ArbolCatalogo,
  type ArticuloVista,
  type CarpetaVista,
  type CatalogoCliente,
  type CategoriaVista,
  type TamanoFotoCatalogo,
} from "@shared";
import { guardar, leerGuardado, type Falla } from "./api";

// ---------- Pedido que está armando ----------

export type Carrito = {
  /** Va con el pedido: si se reintenta igual, no se manda dos veces. */
  id: string;
  cantidades: Record<string, number>;
  alias: string;
  nota: string;
};

function nuevoId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

/** El pedido se queda en el teléfono, aparte para cada celular que entra. Se
 *  le propone `alias`, el de su último pedido o su nombre. */
export function useCarrito(telefono: string, alias: string) {
  const clave = `catalogo-pedido-${telefono}`;
  const [carrito, setCarrito] = useState<Carrito>(
    () =>
      leerGuardado<Carrito>(clave) ?? {
        id: nuevoId(),
        cantidades: {},
        alias: alias.slice(0, MAX_ALIAS_CATALOGO),
        nota: "",
      },
  );
  useEffect(() => guardar(clave, carrito), [clave, carrito]);

  // Si cambia es otro pedido: lleva otro id.
  const cambiar = useCallback(
    (cambios: Partial<Omit<Carrito, "id">>) =>
      setCarrito((c) => ({ ...c, ...cambios, id: nuevoId() })),
    [],
  );
  const poner = useCallback(
    (articuloId: string, cantidad: number) =>
      setCarrito((c) => {
        const cantidades = { ...c.cantidades };
        if (cantidad > 0) cantidades[articuloId] = cantidad;
        else delete cantidades[articuloId];
        return { ...c, cantidades, id: nuevoId() };
      }),
    [],
  );
  const vaciar = useCallback(
    () => setCarrito((c) => ({ id: nuevoId(), cantidades: {}, alias: c.alias, nota: "" })),
    [],
  );
  return useMemo(
    () => ({ carrito, cambiar, poner, vaciar }),
    [carrito, cambiar, poner, vaciar],
  );
}

// ---------- Catálogo ----------

export type Datos = ReturnType<typeof prepararCatalogo> &
  ReturnType<typeof useCarrito> & {
    sesion: string;
    /** Anota la falla (cierra la sesión si toca) y da el mensaje. */
    alFallar: (e: unknown) => Falla;
    /** Trae lo nuevo del catálogo. */
    actualizar: () => Promise<void>;
  };

/** El catálogo como lo usan las pantallas. */
export function prepararCatalogo(c: CatalogoCliente) {
  const { carpetas, articulos } = c.contenido ?? { carpetas: [], articulos: [] };
  const arbol: ArbolCatalogo<CarpetaVista, ArticuloVista> = arbolCatalogo(carpetas, articulos);
  const categorias = new Map<string, CategoriaVista>(
    c.categorias.map((k) => [k.id, { ...k, nombre: conMayuscula(k.nombre) }]),
  );
  return {
    cliente: c.cliente,
    arbol,
    categorias,
    articulo: new Map(articulos.map((a) => [a.id, a])),
    foto: (id: string, tamano: TamanoFotoCatalogo = "mini") =>
      urlFotoCatalogo(c.fotos, c.negocioId, id, tamano),
    nombre: (a: Pick<ArticuloVista, "nombre" | "categoriaId">) =>
      nombreArticuloCatalogo(a, categorias.get(a.categoriaId)?.nombre),
    /** Lo que ÉL paga por pieza; null si la tienda se lo dice aparte. */
    precio: (a: Pick<ArticuloVista, "categoriaId">) =>
      categorias.get(a.categoriaId)?.precio ?? null,
  };
}

const Contexto = createContext<Datos | null>(null);
export const ProveedorDatos = Contexto.Provider;
export function useDatos(): Datos {
  const d = useContext(Contexto);
  if (!d) throw new Error("useDatos fuera de su lugar");
  return d;
}

/** Los modelos del pedido que siguen en el catálogo, con su total. */
export function useRenglones() {
  const { carrito, articulo, precio } = useDatos();
  return useMemo(() => {
    const renglones: Array<{ articulo: ArticuloVista; cantidad: number }> = [];
    let piezas = 0;
    let centavos = 0;
    let faltan = 0;
    for (const [id, cantidad] of Object.entries(carrito.cantidades)) {
      const a = articulo.get(id);
      if (!a) {
        faltan++;
        continue;
      }
      renglones.push({ articulo: a, cantidad });
      piezas += cantidad;
      centavos += Math.round((precio(a) ?? 0) * 100) * cantidad;
    }
    return { renglones, piezas, centavos, faltan };
  }, [carrito.cantidades, articulo, precio]);
}

export const pesos = (precio: number) => pesosClienteEspecial(Math.round(precio * 100));
export const cuantos = (n: number, uno: string, varios: string) =>
  `${n.toLocaleString("es-MX")} ${n === 1 ? uno : varios}`;
