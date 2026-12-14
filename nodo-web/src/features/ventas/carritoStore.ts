import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  aplicarPreciosCarrito,
  grupoMayoreo,
  lineaCobroEspecial,
  llaveCobroEspecial,
  resolverEscalones,
  resolverPrecioEfectivo,
  resolverPrecioMenudeo,
  resolverPrecioEspecial,
  subtotalLinea,
  type Articulo,
  type CobroEspecial,
  type EscalonMayoreo,
  type VentaArticulo,
} from "@shared";

/**
 * Item del carrito. Replica el shape del Android nodo_1, soportando:
 * - id "00000000" + flag no_registrado para items manuales.
 * - aply_3x2 para promo (cuando el artículo tiene flag "3x2").
 * - talla, seña.
 * - id "00000000" + `cobroEspecialId` para los cobros especiales de mayoreo.
 */
type CarritoItem = VentaArticulo & {
  /** identificador único en el carrito (permite duplicados con talla, subvariación distinta) */
  key: string;
  /** Si el artículo tiene flag "3x2" en catálogo, este permite activar la promo. */
  flag3x2?: boolean;
  /** Cuando 3x2 activo, almacena cuántas veces aplica (cantidad/3 entera). */
  aply_3x2?: string;
  /** true si el item es manual (no del catálogo). id="00000000". */
  no_registrado?: boolean;
  /** URL de imagen mostrada en el carrito. NO se persiste en la Venta — es
   *  cosmética del POS. PagoFooter la strip-ea antes de enviar a crearVenta. */
  imagenUrl?: string;
  /** Si está en `true`, el item se mantiene visible pero NO suma al total
   *  ni se incluye al cobrar. Sirve como "pausa" mientras el cajero
   *  confirma con el cliente. Mientras haya algún desmarcado, COBRAR
   *  queda bloqueado. */
  desmarcado?: boolean;
  /** Mayoreo: grupo con el que se suman piezas (zona o artículo) y
   *  escalones del artículo al agregarlo. El precio del escalón lo pone
   *  `aplicarPreciosCarrito` (vía `aplicarEscalones`) en `descuento` + `mayoreoAply`. Internos del POS:
   *  `aVentaArticulo` los quita antes de guardar la venta. */
  mayoreoGrupo?: string;
  mayoreoEscalones?: EscalonMayoreo[];
  /** Descuento previo de la línea mientras el mayoreo está aplicado. */
  descuentoBase?: string;
  /** Menudeo (artículos «Solo mayoreo»): precio por pieza cuando se llevan
   *  menos de `PIEZAS_MAYOREO` piezas de su artículo. Lo aplica
   *  `aplicarPreciosCarrito` en `precio` + `menudeoAply`, guardando el
   *  precio y la promo normales en `menudeoBase`. Internos del POS salvo
   *  `menudeoAply`. */
  precioMenudeo?: number;
  menudeoBase?: { precio: string; descuento?: string };
  /** Cobro especial: piezas de esa opción desde las que deja el menudeo (las
   *  que dice su opción). Interno del POS; la marca que viaja a la venta es
   *  `cobroEspecialId`. */
  menudeoMinPz?: number;
  /** Precio para clientes especiales (artículo «Solo mayoreo» o cobro
   *  especial): lo aplica `aplicarPreciosCarrito` en `precio` +
   *  `especialAply` con cliente especial activo y desde las piezas del
   *  mayoreo, guardando el precio y la promo normales en `especialBase`.
   *  Internos del POS salvo `especialAply`. */
  precioEspecial?: number;
  especialBase?: { precio: string; descuento?: string };
};

/** Opciones al agregar un artículo al carrito (Fase 5: incluye subvariación). */
type AgregarOpts = {
  talla?: string;
  cantidad?: number;
  subvariacionCodigo?: string;
  subvariacionNombre?: string;
  /** Override de imagenUrl (cuando hay subvariación con imagen propia, ésta
   *  gana sobre la del padre). Si se omite, se usa `articulo.imagenUrl`. */
  imagenUrl?: string;
  /** Descripción libre capturada por el modal cuando el artículo tiene
   *  flag `seña` (replica del popVariacion_venta del nodo_1 Android).
   *  Cada reservación con seña genera su propia línea — nunca se fusiona
   *  con un item existente. */
  seña?: string;
  /** True cuando el item entró por "Otro" en VariacionPickerModal — sale
   *  como variación libre (no documentada en catálogo). El texto que
   *  escribió el cajero va en `subvariacionNombre` (puede ser vacío); no
   *  hay `subvariacionCodigo`. Cada item Otro es único — no se fusiona
   *  con otro item del mismo padre aunque coincidan el nombre. */
  variacionLibre?: boolean;
};

type CarritoState = {
  items: CarritoItem[];
  enTurno: string | null;
  vendedorIdUsuario: string | null;
  /** Hay cliente especial activo en la venta: las líneas con precio especial
   *  lo toman desde las piezas del mayoreo. Lo pone la caja de mayoreo. */
  precioEspecialActivo: boolean;
  setPrecioEspecial: (activo: boolean) => void;

  setVendedor: (nombre: string, idUsuario?: string) => void;
  agregar: (articulo: Articulo, opts?: AgregarOpts) => void;
  agregarManual: (input: { nombre: string; precio: string; cantidad?: number }) => void;
  /** Cobro especial de mayoreo: SUMA `piezas` a la línea de esa opción (la
   *  crea si no está). Una sola línea por opción; no es un artículo ni mueve
   *  existencias. Para bajar o quitar: `decrementar` / `quitar`. */
  sumarCobroEspecial: (opcion: CobroEspecial, piezas: number) => void;
  /** Feature 5 · Fase 2 — agrega la línea de VENTA de una tarjeta de regalo (la
   *  denominación como crédito). Una sola por venta (reemplaza la previa). */
  agregarGiftCard: (input: { nombre: string; monto: string }) => void;
  /** Quita la línea de gift card (si el cajero cancela la venta de la tarjeta). */
  quitarGiftCard: () => void;
  incrementar: (key: string) => void;
  decrementar: (key: string) => void;
  quitar: (key: string) => void;
  limpiar: () => void;
  setDescuento: (key: string, descuento: string) => void;
  toggleAply3x2: (key: string) => void;
  toggleDesmarcado: (key: string) => void;
};

function itemKey(artId: string, talla?: string, subvariacionCodigo?: string) {
  // El codigo de subvariación es lo más específico — si está, va al final
  // del key para que dos variaciones del mismo padre no se fusionen.
  let k = artId;
  if (talla) k += `__${talla}`;
  if (subvariacionCodigo) k += `__${subvariacionCodigo}`;
  return k;
}

/** Calcula aply_3x2 según cantidad — replica adapRegVenta de Android. */
function compute3x2(cantidad: number): string {
  return String(Math.floor(cantidad / 3));
}

export const useCarrito = create<CarritoState>()(
  persist(
    (set) => {
      // Todo cambio de líneas pasa por aquí y recalcula los precios del
      // carrito completo: una pieza más de un modelo puede subir de escalón
      // a otra línea de la misma zona, y la 3ª pieza de un artículo le
      // quita el menudeo a todas sus líneas (variaciones y tallas).
      const setItems = (fn: (st: CarritoState) => Partial<CarritoState>) =>
        set((st) => {
          const next = fn(st);
          return next.items
            ? {
                ...next,
                items: aplicarPreciosCarrito(next.items, {
                  precioEspecial: st.precioEspecialActivo,
                }),
              }
            : next;
        });

      return {
      items: [],
      enTurno: null,
      vendedorIdUsuario: null,
      precioEspecialActivo: false,

      setPrecioEspecial: (activo) =>
        set((st) =>
          st.precioEspecialActivo === activo
            ? {}
            : {
                precioEspecialActivo: activo,
                items: aplicarPreciosCarrito(st.items, { precioEspecial: activo }),
              },
        ),

      setVendedor: (nombre, idUsuario) =>
        set({
          enTurno: nombre || null,
          vendedorIdUsuario: idUsuario ?? null,
        }),

  agregar: (art, opts) =>
    setItems((st) => {
      const talla = opts?.talla;
      const subvariacionCodigo = opts?.subvariacionCodigo;
      const subvariacionNombre = opts?.subvariacionNombre;
      const seña = opts?.seña;
      const variacionLibre = opts?.variacionLibre;
      // Cuando hay seña o variación libre ("Otro"), cada item es único —
      // generamos un sufijo aleatorio en el key para que NUNCA se fusione
      // con otra, aunque el cajero capture el mismo texto dos veces.
      const unico = !!seña || !!variacionLibre;
      const key = unico
        ? `${itemKey(art.id, talla, subvariacionCodigo)}__u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
        : itemKey(art.id, talla, subvariacionCodigo);
      const cantidadAdd = opts?.cantidad ?? 1;
      const existente = unico
        ? undefined
        : st.items.find((i) => i.key === key);
      const tiene3x2 = art["3x2"] !== undefined;
      if (existente) {
        const nuevaCant = Number(existente.cantidad) + cantidadAdd;
        const update: Partial<CarritoItem> = { cantidad: String(nuevaCant) };
        // Si la promo ya estaba activa, recalcular
        if (existente.aply_3x2) update.aply_3x2 = compute3x2(nuevaCant);
        return {
          items: st.items.map((i) =>
            i.key === key ? { ...i, ...update } : i,
          ),
        };
      }
      // El nombre público mostrado en carrito incluye la subvariación cuando
      // aplica, p.ej. "Camisa — Rojo".
      const nombrePublico = subvariacionNombre
        ? `${art.nombre} — ${subvariacionNombre}`
        : art.nombre;
      // imagenUrl: override de opts (variación con imagen propia) > padre.
      const imagenUrl = opts?.imagenUrl ?? art.imagenUrl;
      // Snapshot del precio con descuento al momento de agregar. El cajero
      // puede sobrescribirlo después con setDescuento; cambios posteriores
      // del descuento en el catálogo NO retrocompactan este item.
      const subDoc = subvariacionCodigo
        ? art.subvariaciones?.find((s) => s.codigo === subvariacionCodigo)
        : null;
      const { descuento: descuentoSnapshot } = resolverPrecioEfectivo(
        art,
        subDoc,
      );
      // Mayoreo: snapshot de escalones y del grupo (zona o artículo). El
      // precio del escalón lo calcula `aplicarPreciosCarrito` vía setItems.
      const escalones = resolverEscalones(art);
      // Menudeo: snapshot del precio (solo artículos «Solo mayoreo» con un
      // menudeo válido). Lo aplica `aplicarPreciosCarrito` vía setItems.
      const precioMenudeo = resolverPrecioMenudeo(art);
      // Precio especial: lo aplica `aplicarPreciosCarrito` si hay cliente
      // especial activo y el artículo junta las piezas del mayoreo.
      const precioEspecial = resolverPrecioEspecial(art);
      const nuevo: CarritoItem = {
        key,
        id: art.id,
        cantidad: String(cantidadAdd),
        precio: art.precioVenta, // siempre del padre (decisión #1 del spec)
        nombrePublico,
        descripcion: art.sigla || "",
        flag3x2: tiene3x2,
        ...(talla ? { talla } : {}),
        ...(subvariacionCodigo ? { subvariacionCodigo } : {}),
        ...(subvariacionNombre ? { subvariacionNombre } : {}),
        ...(imagenUrl ? { imagenUrl } : {}),
        ...(seña ? { seña } : {}),
        ...(variacionLibre ? { variacionLibre: true } : {}),
        ...(descuentoSnapshot ? { descuento: descuentoSnapshot } : {}),
        ...(escalones.length > 0
          ? { mayoreoGrupo: grupoMayoreo(art), mayoreoEscalones: escalones }
          : {}),
        ...(precioMenudeo !== null ? { precioMenudeo } : {}),
        ...(precioEspecial !== null ? { precioEspecial } : {}),
      };
      return { items: [...st.items, nuevo] };
    }),

  agregarManual: ({ nombre, precio, cantidad = 1 }) =>
    setItems((st) => {
      // Items no registrados llevan id "00000000" — replica Android.
      // Cada manual es único (key con timestamp para no fusionarlos).
      const key = `noreg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const nuevo: CarritoItem = {
        key,
        id: "00000000",
        cantidad: String(cantidad),
        precio,
        nombrePublico: nombre,
        descripcion: "",
        no_registrado: true,
      };
      return { items: [...st.items, nuevo] };
    }),

  sumarCobroEspecial: (opcion, piezas) =>
    setItems((st) => {
      if (!Number.isInteger(piezas) || piezas <= 0) return {};
      const key = llaveCobroEspecial(opcion.id);
      const lleva = Number(st.items.find((i) => i.key === key)?.cantidad) || 0;
      // Línea con lo que ya llevaba más lo nuevo, y el nombre y los precios
      // vigentes de la opción. El menudeo o el mayoreo lo pone
      // `aplicarPreciosCarrito` (vía setItems) según las piezas de la línea.
      const nueva: CarritoItem = { key, ...lineaCobroEspecial(opcion, lleva + piezas) };
      return st.items.some((i) => i.key === key)
        ? { items: st.items.map((i) => (i.key === key ? nueva : i)) }
        : { items: [...st.items, nueva] };
    }),

  agregarGiftCard: ({ nombre, monto }) =>
    setItems((st) => {
      // Una sola gift card por venta: descarta cualquier línea gift previa.
      // id "00000000" → NO mueve inventario (agruparItems la ignora), pero SÍ
      // suma al total (ingreso). cantidad SIEMPRE "1" (una tarjeta = una
      // denominación). El marcador `giftCard` sobrevive al strip de PagoFooter
      // (no está en su lista de campos internos) y viaja a la Venta para el
      // guard "emitida ⟺ cobrada".
      const sinGift = st.items.filter((i) => !i.giftCard);
      const nuevo: CarritoItem = {
        key: `gift_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        id: "00000000",
        cantidad: "1",
        precio: monto,
        nombrePublico: nombre,
        descripcion: "",
        giftCard: true,
      };
      return { items: [...sinGift, nuevo] };
    }),

  quitarGiftCard: () =>
    setItems((st) => ({ items: st.items.filter((i) => !i.giftCard) })),

  incrementar: (key) =>
    setItems((st) => ({
      items: st.items.map((i) => {
        // La línea gift SIEMPRE es cantidad 1 (una tarjeta física = una
        // denominación): incrementarla cargaría 2× crédito en un plástico con
        // una etiqueta de $X → saldo ≠ etiqueta. No-op para gift.
        if (i.key !== key || i.giftCard) return i;
        const nuevaCant = Number(i.cantidad) + 1;
        const update: Partial<CarritoItem> = { cantidad: String(nuevaCant) };
        if (i.aply_3x2) update.aply_3x2 = compute3x2(nuevaCant);
        return { ...i, ...update };
      }),
    })),

  decrementar: (key) =>
    setItems((st) => {
      const items = st.items
        .map((i) => {
          if (i.key !== key) return i;
          const nuevaCant = Math.max(0, Number(i.cantidad) - 1);
          const update: Partial<CarritoItem> = { cantidad: String(nuevaCant) };
          if (i.aply_3x2) {
            // Si baja de 3, quitar promo
            if (nuevaCant < 3) {
              return { ...i, cantidad: String(nuevaCant), aply_3x2: undefined };
            }
            update.aply_3x2 = compute3x2(nuevaCant);
          }
          return { ...i, ...update };
        })
        .filter((i) => Number(i.cantidad) > 0);
      return { items };
    }),

  quitar: (key) =>
    setItems((st) => ({ items: st.items.filter((i) => i.key !== key) })),

  limpiar: () => set({ items: [] }),

  setDescuento: (key, descuento) =>
    setItems((st) => ({
      items: st.items.map((i) => {
        if (i.key !== key) return i;
        // Precio manual del cajero: pasa a ser el precio "normal" de la
        // línea; el mayoreo solo lo reemplaza si es más barato. Con menudeo
        // aplicado se regresa primero el precio normal (el menudeo, si
        // sigue aplicando, se vuelve a poner en setItems).
        const {
          mayoreoAply: _a,
          escalonMinPz: _e,
          descuentoBase: _b,
          menudeoAply: _m,
          menudeoBase,
          especialAply: _ea,
          especialBase,
          ...resto
        } = i;
        const base = menudeoBase ?? especialBase;
        return {
          ...resto,
          ...(base ? { precio: base.precio } : {}),
          descuento,
        };
      }),
    })),

  toggleAply3x2: (key) =>
    setItems((st) => ({
      items: st.items.map((i) => {
        if (i.key !== key || !i.flag3x2) return i;
        if (i.aply_3x2) {
          // Desactivar
          const { aply_3x2: _ignored, ...rest } = i;
          return rest;
        }
        // Activar — primero asegurar al menos 3
        const cant = Number(i.cantidad);
        const nuevaCant = cant < 3 ? 3 : cant;
        return {
          ...i,
          cantidad: String(nuevaCant),
          aply_3x2: compute3x2(nuevaCant),
        };
      }),
    })),

      toggleDesmarcado: (key) =>
        setItems((st) => ({
          items: st.items.map((i) =>
            i.key === key ? { ...i, desmarcado: !i.desmarcado } : i,
          ),
        })),
      };
    },
    {
      // Persiste sólo el vendedor en turno (sin items ni demás estado del
      // carrito) en localStorage. Sobrevive recargas hasta que el cajero
      // elija otro vendedor desde SelectorVendedor.
      name: "amise_nodo_carrito_session",
      version: 1,
      partialize: (s) => ({
        enTurno: s.enTurno,
        vendedorIdUsuario: s.vendedorIdUsuario,
      }),
    },
  ),
);

/** Calcula el subtotal de un item respetando 3x2 y descuento (o precio de
 *  mayoreo, que también viaja en `descuento`). */
export function subtotalItem(it: CarritoItem | VentaArticulo): number {
  return subtotalLinea(it);
}

/** Línea del carrito → línea de la venta (o del apartado): quita la llave,
 *  las flags de UI y los snapshots de mayoreo y menudeo. `mayoreoAply`,
 *  `escalonMinPz` y `menudeoAply` sí viajan: marcan la línea cobrada a
 *  precio de mayoreo o de menudeo. */
export function aVentaArticulo(it: CarritoItem): VentaArticulo {
  const {
    key: _k,
    flag3x2: _f,
    no_registrado: _n,
    desmarcado: _dm,
    mayoreoGrupo: _g,
    mayoreoEscalones: _e,
    descuentoBase: _b,
    precioMenudeo: _pm,
    menudeoBase: _mb,
    menudeoMinPz: _mm,
    precioEspecial: _pe,
    especialBase: _eb,
    ...rest
  } = it;
  return rest;
}
