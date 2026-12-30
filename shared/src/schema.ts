// ============================================================
// Esquemas TypeScript — docs Firestore
// ============================================================

import type { CashbackMayoreoVenta } from "./cashbackMayoreo";

// ---------- Negocio ----------
export type Negocio = {
  negocioId: string;
  nombre: string;
  email?: string;
  telefono?: string;
  plan: string;
  estado: "activo" | "suspendido" | "cancelado";
  fechaCreacion: string;
  limiteSucursales: number;
  limiteDispositivos: number;
  /**
   * Bandera de rollout para el esquema v2 de subvariaciones de artículos.
   * Default `false` (modo legacy: el padre es vendible y los codigos
   *   `v-NN-XXX` se ignoran en POS).
   * Cuando `true`: el POS rechaza el escaneo del padre cuando tiene
   *   variaciones, resuelve `v-NN-XXX` a la subvariación correspondiente,
   *   y persiste `subvariacionCodigo`/`subvariacionNombre` en cada venta.
   *
   * Se enciende per-negocio en la Fase 5 del plan de migración. Bajarla
   * a `false` revierte el comportamiento del POS al modo legacy sin
   * restart ni pérdida de datos.
   */
  usaSubvariacionesV2?: boolean;
  /** Id de la sucursal cuyo stock vive en `Articulo.cantidad` (legacy
   *  default). Las demás usan `Articulo.cantidadPorSucursal[sucId]`. Si
   *  está unset, el primer sucursalId alfabéticamente se trata como
   *  default — comportamiento de fallback. Se setea explícitamente cuando
   *  el admin agrega una segunda sucursal. */
  sucursalDefaultId?: string;
  /** Cuentas para cobrar con transferencia en todas las tiendas. Se
   *  capturan en admin → Sucursales. */
  cuentasTransferencia?: CuentasTransferencia;
};

// ---------- Categoría / Subcategoría (universales por negocio) ----------
/**
 * Catálogo universal de categorías. Slug determinístico (`categoriaId`)
 * derivado del nombre normalizado para impedir duplicados.
 */
export type Categoria = {
  categoriaId: string;          // slug derivado de `nombre`
  nombre: string;               // único por negocio (case-insensitive)
  fechaCreacion: string;
};

/**
 * Subcategoría anidada bajo una categoría. Universales por negocio: una
 * subcategoría tiene un único nombre normalizado en todo el negocio.
 */
export type Subcategoria = {
  subcategoriaId: string;       // slug derivado de `nombre`
  nombre: string;               // único por negocio (case-insensitive)
  categoriaId: string;          // FK a la categoría padre
  fechaCreacion: string;
};

/**
 * Género = temática del artículo (Anime, K-pop, Películas…). Catálogo
 * universal por negocio e independiente de la categoría: un peluche y un
 * llavero pueden tener el mismo género. Slug determinístico como en
 * `Categoria`.
 */
export type Genero = {
  generoId: string;             // slug derivado de `nombre`
  nombre: string;               // único por negocio (case-insensitive)
  fechaCreacion: string;
};

// ---------- Sucursal ----------
export type DatosTransferencia = {
  banco: string;
  cuenta: string; // CLABE / número de tarjeta receptora
  titular: string;
  referencia?: string;
  motivo?: string;
};

/** Cuentas del negocio para cobrar con transferencia: las mismas en todas
 *  las tiendas. La caja muestra la primaria; si falla, el cajero cambia a la
 *  secundaria con «Segunda cuenta». Ver shared/src/transferencia.ts. */
export type CuentasTransferencia = {
  primaria?: DatosTransferencia;
  secundaria?: DatosTransferencia;
};

/** A qué cuenta del negocio se pagó una venta con transferencia: la que
 *  mostraba la caja al cobrar, copiada tal como estaba. */
export type CuentaTransferenciaVenta = {
  cual: "primaria" | "secundaria";
  banco: string;
  /** CLABE o número de la cuenta. */
  cuenta: string;
};

/**
 * Estilos disponibles para una línea del ticket. Mapean tanto a tags
 * ESC/POS de la lib DantSu como a fontSize/bold en pdfmake.
 */
export type TicketLineaEstilo = "normal" | "bold" | "big" | "small";
export type TicketLineaAlineacion = "left" | "center" | "right";

/**
 * Línea editable del ticket (encabezado o pie). El `id` es estable y
 * sirve como key en React + para reordenamiento.
 */
export type TicketLinea = {
  id: string;
  texto: string;
  estilo?: TicketLineaEstilo;
  alineacion?: TicketLineaAlineacion;
};

/**
 * Bloque opcional de código QR al final del ticket. `contenido` suele ser
 * una URL (Google Maps, redes sociales, encuesta de satisfacción, link de
 * pago) pero acepta cualquier texto. `leyenda` es un texto pequeño que
 * se imprime debajo del QR. Si `contenido` está vacío después del trim,
 * el QR se omite completamente.
 */
export type TicketQr = {
  contenido: string;
  leyenda?: string;
};

/**
 * Toggles para los metadatos automáticos del ticket (número, fecha,
 * vendedor). Cada flag es opcional: `undefined` o `true` → se imprime;
 * `false` → se omite. Default = todos visibles (preserva el comportamiento
 * pre-ticketConfig).
 */
export type TicketMostrar = {
  numeroTicket?: boolean;
  fecha?: boolean;
  vendedor?: boolean;
};

/**
 * Configuración del ticket por sucursal. Equivale al `datosTicket` del
 * Android nodo_1, pero flexible: el admin define cuántas líneas y con
 * qué estilo aparecen arriba (encabezado) y abajo (pie) de los items,
 * y opcionalmente un QR al cierre.
 *
 * Comportamiento de fallback en nodo-web:
 *   - `encabezado` ausente o vacío → se imprime el header automático
 *     con `nombre / direccion / telefono` de la sucursal.
 *   - `pie` ausente o vacío → se imprime el footer "¡Gracias por tu compra!".
 *   - `qr` ausente → no se imprime QR.
 *   - `mostrar.X !== false` → se imprime el dato automático correspondiente.
 */
export type TicketConfig = {
  encabezado?: TicketLinea[];
  pie?: TicketLinea[];
  qr?: TicketQr;
  mostrar?: TicketMostrar;
};

/** Helper para consultar los toggles con default = true. */
export function mostrarMetaTicket(
  cfg: TicketConfig | null | undefined,
  campo: keyof TicketMostrar,
): boolean {
  return cfg?.mostrar?.[campo] !== false;
}

export type Sucursal = {
  sucursalId: string;
  nombre: string;
  direccion: string;
  telefono?: string;
  fechaCreacion: string;
  createdBy: string; // nodoId o uid del creador
  activa: boolean;
  /** Cobrar comisión sobre pagos con tarjeta. Equivalente al toggle
   *  `cobrar_comision` del Android nodo_1. */
  cobrarComision?: boolean;
  /** Porcentaje (decimal). Android usa 0.04 hardcoded; aquí lo dejamos editable. */
  comisionTarjetaPct?: number;
  /** Cuenta para transferencia que tenía cada sucursal. Ya no se edita: las
   *  cuentas son las del negocio (`Negocio.cuentasTransferencia`) y esta solo
   *  se muestra mientras el negocio no las tenga. Equivale al
   *  `transferencia_datos` SharedPreferences Android. */
  datosTransferencia?: DatosTransferencia;
  /** Configuración del ticket que entrega esta sucursal. Editable desde
   *  admin-web (`/sucursales/:sid/ticket`). Si está ausente, nodo-web
   *  imprime el ticket con el header/footer por defecto. */
  ticketConfig?: TicketConfig;
  /** Sucursal de mayoreo. `true` → sus nodos SOLO ven y venden artículos
   *  `soloMayoreo`; ausente/`false` → esos artículos no aparecen en sus
   *  nodos. Editable desde admin-web (`SucursalesPage`). Regla única:
   *  `articuloVisibleEnSucursal` en `@shared`. */
  modoMayoreo?: boolean;
};

// ---------- Nodo (tablet) ----------
export type Nodo = {
  nodoId: string;
  sucursalId: string;
  nombre: string;
  registradoPor: string;
  fechaRegistro: string;
  userAgent: string;
  ultimoAcceso: string;
  estado: "activo" | "revocado";
  authUid?: string;
  historial?: Array<{
    tipo: "registro" | "rebind" | "revocado";
    fecha: string;
    userAgent: string;
    detalle?: string;
  }>;
  fcmToken?: string;
  /** Número de serie de la terminal Clip de esta caja (admin → Nodos). Sin
   *  serie, la caja cobra con tarjeta a mano, como antes. */
  clipSerial?: string;
};

// ---------- Cobro con la terminal Clip (API de PinPad) ----------
export type EstadoCobroClip =
  | "enviando"
  | "pendiente"
  | "incierto"
  | "aprobado"
  | "fallido"
  | "cancelado"
  | "revisar"
  /** El cajero confirmó en la terminal un envío incierto (sin verificar). */
  | "manual";

/** Datos no sensibles de la tarjeta con que se pagó en la terminal. */
export type TarjetaClip = {
  marca?: string;
  tipo?: string;
  ultimos4?: string;
  banco?: string;
  transaccionId?: string;
  aprobadoEn?: string;
};

/** Lo que la caja ve de un cobro en la terminal (CF cobrarConClip y cía). */
export type CobroClip = {
  cobroId: string;
  estado: EstadoCobroClip;
  intento: number;
  monto: string;
  montoCentavos: number;
  pinpadRequestId: string | null;
  tarjeta: TarjetaClip | null;
  pagadoCentavos: number;
  /** pago-de-mas, varias-aprobaciones, pago-de-menos…: revisar a mano en Clip. */
  alerta: string | null;
  error: { code: string; mensaje: string } | null;
  actualizadoEn: number | null;
  /** Mensaje para el cajero (solo en respuestas de las callables). */
  aviso?: string;
};

/** Cobro con la terminal guardado en la venta. */
export type PagoClip = TarjetaClip & {
  cobroId: string;
  pinpadRequestId?: string;
  /** false: el cajero confirmó a mano un cobro que no se pudo verificar con
   *  Clip (se perdió la respuesta al mandarlo). */
  verificado: boolean;
  alerta?: string;
};

// ---------- Usuario (super admin / admin) ----------
export type Usuario = {
  uid: string;
  email: string;
  nombre: string;
  negocioId: string | null;
  role: "superadmin" | "admin" | "vendedor" | "nodo";
  estado: "activo" | "inactivo";
  createdAt: string;
};

// ---------- Artículo ----------
/**
 * Subvariación embebida dentro del artículo padre.
 *
 * El `codigo` `v-NN-XXX` es el identificador escaneable. Vive en el array
 * `subvariaciones` del padre y se genera al guardar (admin-web) o durante
 * la migración legacy (`migrarSubvariacionesLegacy`). El `codigo` es
 * opcional sólo en estados intermedios — al persistir en Firestore siempre
 * debe estar presente.
 *
 * El precio NO vive aquí: es único en el padre (`Articulo.precioVenta`)
 * y aplica a todas las variaciones.
 */
export type ArticuloSubvariacion = {
  /** Código escaneable propio. Forma: `v-{núcleo}-{rand3}`. */
  codigo?: string;
  nombre: string;
  /** Texto libre adicional (color, modelo, lote). */
  referencia?: string;
  imagenUrl?: string;
  /** Existencia individual en piso de tienda. Históricamente representa
   *  el stock total; convive con `cantidadBodega` cuando se separa el
   *  inventario en dos ubicaciones (tienda vs almacén). */
  cantidad?: string;
  /** Existencia individual en bodega/almacén. Opcional — si no aplica el
   *  sistema dual, vive todo en `cantidad`. */
  cantidadBodega?: string;
  /** Stock de esta subvariación por sucursal (sólo para sucursales NO
   *  default). El stock de la sucursal default vive en `cantidad`. Cuando
   *  se reciben resurtidos en una sucursal con id `sid`, suma a
   *  `cantidadPorSucursal[sid]` salvo que `sid` sea el `sucursalDefaultId`
   *  del negocio, en cuyo caso suma a `cantidad`. */
  cantidadPorSucursal?: { [sucursalId: string]: string };
  /** Existencia de esta subvariación en la BODEGA DE UNA TIENDA (la
   *  trastienda de esa sucursal), por sucursal. No es `cantidadBodega`, que
   *  es la bodega general del negocio (el Taller). Solo se mueve con
   *  `planearMovimientoStock` (ubicación `bodegaSucursal`) y con la function
   *  `moverExistencias`. */
  cantidadBodegaSucursal?: { [sucursalId: string]: string };
  /** Código de 8 dígitos para la etiqueta y el lector. Solo en artículos
   *  «Solo mayoreo»: cada variación es un artículo final con su propio
   *  código. Único en el negocio (sale del mismo consecutivo que los ids de
   *  artículo, ver `siguienteArticuloId`). El `codigo` `v-NN-XXX` sigue
   *  siendo la identidad interna. */
  codigoBarras?: string;
  /** Precio con descuento de esta subvariación. Si está presente y > 0
   *  reemplaza al `Articulo.precioVenta` del padre para esta sub al
   *  cobrarse en el POS. `precioVenta` sigue siendo único en el padre —
   *  esta variación no puede tener un base distinto, solo un descuento
   *  propio. Resolución completa de precio: `resolverPrecioEfectivo` en
   *  `@shared`. */
  precioDescuento?: string;
  /** Historial de procesos sobre la imagen de esta subvariación
   *  (ej. "Quitar fondo" con Gemini). El último entry corresponde a la
   *  imagen actual; los anteriores son historial cuando se reemplaza. */
  imagenProcesos?: RegistroImagenProcesada[];
};

/**
 * Registro de un proceso aplicado a la imagen de un artículo o
 * subvariación. Usado para el tracking de costos del módulo
 * `/gastos-firebase/api-nanobanana`.
 */
export type RegistroImagenProcesada = {
  /** ISO 8601 con timezone (ej. "2026-04-27T14:32:05.123-06:00"). */
  fecha: string;
  /** Tipo de operación que generó el costo. */
  proceso: "nanobanana";
  /** Costo aproximado en USD según pricing oficial al momento del registro. */
  costoUsd: number;
  /** Costo aproximado en MXN al tipo de cambio aplicado. */
  costoMxn: number;
  /** Tipo de cambio USD→MXN aplicado para calcular `costoMxn`. */
  tipoCambio: number;
  /** URL final de la imagen resultante (después de subir a Storage). */
  imagenUrl?: string;
  /** UID de quien disparó el proceso (Firebase Auth). */
  uidUsuario?: string;
  /** Email/nombre legible (snapshot al momento — sobrevive si el usuario es
   *  borrado después). */
  emailUsuario?: string;
};

export type Articulo = {
  id: string; // secuencial desde 12300001
  nombre: string;
  sigla: string;
  referencia: string;
  codigo: string; // = id
  /** Existencia en piso de tienda. En artículos con subvariaciones es un
   *  snapshot informativo (suma de subvariaciones tienda). */
  cantidad: string;
  /** Existencia en bodega/almacén. Opcional. En artículos con
   *  subvariaciones es snapshot (suma de subvariaciones bodega). */
  cantidadBodega?: string;
  /** Stock por sucursal (sólo para sucursales NO default). Mismo criterio
   *  que `ArticuloSubvariacion.cantidadPorSucursal`. */
  cantidadPorSucursal?: { [sucursalId: string]: string };
  /** Existencia en la bodega de cada tienda (por sucursal). Mismo criterio
   *  que `ArticuloSubvariacion.cantidadBodegaSucursal`. Con subvariaciones
   *  el padre NO guarda la suma (igual que `cantidadPorSucursal`). */
  cantidadBodegaSucursal?: { [sucursalId: string]: string };
  preciCompra: string; // typo histórico preservado
  precioVenta: string;
  utilidad: string;
  utilidadTotal: string;
  fecha: string; // "YYYY-MM-DD HH:mm:ss"
  imagenUrl?: string;

  // Catálogo universal (Fase 3 los puebla)
  /** FK a `Categoria.categoriaId`. Opcional. */
  categoriaId?: string;
  /** FK a `Subcategoria.subcategoriaId`. Requiere `categoriaId`. */
  subcategoriaId?: string;
  /** FK a `Genero.generoId` (temática). Independiente de la categoría.
   *  NO se llama `genero`: ese campo legacy lo borra `limpiarLegacyArticulos`
   *  y lo convierte en categoría `migrarArticulosLegacy`. */
  generoId?: string;
  /** Tags libres por artículo (no universales). */
  etiquetas?: string[];

  // flags / promociones
  tallas?: string; // referencia al grupo en datos.tallas
  seña?: string; // presencia = true
  "3x2"?: string;
  /** LEGACY (un solo escalón, Android nodo_1): precio unitario de mayoreo
   *  que aplica al llegar a `cantMayoreo` piezas. Se sigue leyendo como
   *  fallback cuando el artículo no tiene `escalonesMayoreo` (ver
   *  `resolverEscalones`). Las apps nuevas escriben `escalonesMayoreo` y
   *  dejan estos dos vacíos. */
  mayoreo?: string;
  cantMayoreo?: string;
  /** Escalones de mayoreo (0–3, ver `validarEscalones`). Si el campo
   *  existe —aunque sea `[]`— manda sobre el legacy `mayoreo`. Cuando el
   *  artículo tiene `zonaPrecioId` es copia de la zona y lo mantiene la
   *  function `sincronizarZonaPrecio`. */
  escalonesMayoreo?: EscalonMayoreo[];
  /** FK a `ZonaPrecio.zonaId`. Con zona, `precioVenta` y
   *  `escalonesMayoreo` son copia viva de la zona (no se editan aquí). */
  zonaPrecioId?: string;
  /** Solo visible y vendible en sucursales con `modoMayoreo`. */
  soloMayoreo?: boolean;
  /** Precio por pieza cuando se llevan menos de `PIEZAS_MAYOREO` piezas de
   *  este artículo (sumando sus variaciones). Obligatorio con `soloMayoreo` y
   *  mayor que `precioVenta` (ver `validarPrecioMenudeo`). Es de cada
   *  artículo: la zona de precios no lo toca. */
  precioMenudeo?: string;
  /** Solo con `soloMayoreo`. `true` → `precioVenta` y `precioMenudeo` son
   *  copia viva del precio de su subcategoría o de su categoría
   *  (`PreciosMayoreo`, ver `resolverPrecioMayoreo`); las mantienen las
   *  functions `sincronizarPreciosMayoreo` y `asegurarPrecioZona`. Ausente →
   *  el precio es DEL ARTÍCULO: el que marcó «precio diferente» y también
   *  todo artículo de antes de la escalera, que así nunca pierde su precio
   *  porque alguien le ponga uno a su categoría. Con `zonaPrecioId` manda la
   *  zona. */
  heredaPrecio?: boolean;
  /** Dado de alta desde Fabricación (mercancía propia). Su stock solo se
   *  mueve con lotes de producción, ajustes con motivo, embarques y
   *  ventas — los editores generales lo muestran de solo lectura. */
  fabricado?: boolean;
  /** Precio con descuento del artículo (aplica cuando no hay
   *  subvariaciones, o como descuento global del padre cuando una sub no
   *  define el suyo propio). Si está presente y > 0, reemplaza a
   *  `precioVenta` al cobrarse. Resolución completa de precio:
   *  `resolverPrecioEfectivo` en `@shared`. */
  precioDescuento?: string;
  /** LEGACY (pre-`precioDescuento`). Semántica histórica AMBIGUA:
   *  subtractivo en Android (`precio - descuento`), pero etiquetado
   *  "Descuento %" en mercancia-web vieja. Por seguridad
   *  `resolverPrecioEfectivo` NO lee este campo — datos legacy quedan
   *  inertes hasta que un admin los re-capture explícitamente en
   *  `precioDescuento` desde la UI (el form pre-llena el valor del
   *  legacy al cargar como ayuda visual). `articuloService` lo borra
   *  del doc en cada update. No introducir nuevas escrituras. */
  descuento?: string;
  promoBandera?: string;

  /**
   * Cuando `subvariaciones?.length > 0`, el `id` 8-dig del padre queda
   * inhabilitado al escaneo en POS (regla activa cuando
   * `Negocio.usaSubvariacionesV2 === true`). Las ventas se hacen con los
   * `codigo` `v-NN-XXX` de cada subvariación.
   */
  subvariaciones?: ArticuloSubvariacion[];

  /** Historial de procesos sobre la imagen principal del padre (ej.
   *  "Quitar fondo" con Gemini). El último entry corresponde a la imagen
   *  actual; los anteriores son historial cuando se reemplaza. */
  imagenProcesos?: RegistroImagenProcesada[];
};

// ---------- Venta ----------
export type VentaArticulo = {
  /** Siempre el id del padre (8 dígitos `123XXXXX`), aún cuando la venta
   *  llevó subvariación. Esto preserva la agrupación por artículo en
   *  reportes legacy. */
  id: string;
  cantidad: string;
  precio: string;
  nombrePublico: string;
  descripcion: string;
  talla?: string;
  seña?: string;
  descuento?: string;
  /** Código `v-NN-XXX` cuando la venta llevó subvariación. */
  subvariacionCodigo?: string;
  /** Nombre legible de la subvariación al momento de la venta (snapshot). */
  subvariacionNombre?: string;
  /** True cuando el cajero usó el botón "Otro" del VariacionPickerModal —
   *  es decir, vendió el padre con una variación que NO está documentada
   *  en el catálogo. El texto que escribió queda en `subvariacionNombre`
   *  (puede ser vacío) y NO hay `subvariacionCodigo`. Marca interna para
   *  reportes admin: permite distinguir variaciones libres de las que sí
   *  tienen código `v-NN-XXX` en el catálogo. */
  variacionLibre?: boolean;
  /** Snapshot de la URL de imagen (subvariación o padre) en el momento de la
   *  venta. Permite mostrar miniatura en el historial sin hacer lookups
   *  contra `articulos_n`. */
  imagenUrl?: string;
  /** Feature 5 · Fase 2 — línea de VENTA de una tarjeta de regalo (la
   *  denominación cargada como crédito prepago). Cuenta como INGRESO pero NO
   *  mueve inventario (usa id "00000000"). El marcador permite al POS emitir la
   *  gift card DESPUÉS de crear la venta (guard "emitida ⟺ cobrada"). */
  giftCard?: boolean;
  /** "1" cuando la línea se cobró a precio de mayoreo (escalón). El precio
   *  cobrado va en `descuento`. Mismo campo que el Android nodo_1. */
  mayoreoAply?: string;
  /** Piezas mínimas del escalón aplicado (informativo para ticket y
   *  reportes). Solo presente junto con `mayoreoAply`. */
  escalonMinPz?: number;
  /** "1" cuando la línea se cobró a precio menudeo (menos de
   *  `PIEZAS_MAYOREO` piezas de su artículo en una caja de mayoreo). El
   *  precio cobrado va en `precio`. */
  menudeoAply?: string;
  /** "1" cuando la línea se cobró al precio del cliente (`Venta.
   *  clienteEspecial`), más barato que el de cualquiera con esas piezas. El
   *  precio cobrado va en `precio`. */
  especialAply?: string;
  /** Id del cobro especial (`CobroEspecial.id`) cuando la línea salió de una
   *  opción rápida de la caja de mayoreo: no es un artículo (usa id
   *  "00000000", no mueve existencias) y `nombrePublico` lleva su alias. El
   *  responsable es quien estaba en turno (`Venta.enTurno`). */
  cobroEspecialId?: string;
};

export type MovimientoPago =
  | "pagoEfectivo"
  | "pagoTransferencia"
  | "pagoTarjeta"
  | "pagoDividido";

export type Venta = {
  ventaId: string;
  numeroDeVenta: string;
  id_registro: string; // "YYYY MM DD"
  huella: string;
  enTurno: string;
  montoCobro: string;
  montoPago: string;
  cambio: string;
  movimiento: MovimientoPago;
  articulos: VentaArticulo[];
  apartado: "0" | "1";
  idApartado?: string;
  fecha: string; // "YYYY-MM-DD HH:mm:ss"
  fechaISO: string; // ISO 8601 estricto para queries
  /** Con "pagoDividido": pesos cubiertos con cada forma (`efectivo`,
   *  `tarjeta` sin comisión, `transferencia`); suman `montoCobro`. Ver
   *  shared/src/pagoDividido.ts. */
  datosPagoDividido?: Record<string, unknown>;

  negocioId: string; // necesario para collectionGroup queries admin
  nodoId: string;
  sucursalId: string;
  vendedorIdUsuario?: string;

  // Poblado por reconciliarVentasOffline cuando reconcilia un OFFLINE-
  numeroDeVentaOffline?: string;
  reconciliadoEn?: unknown; // Firestore Timestamp
  /** true cuando la function ya descontó el stock de la venta OFFLINE (el
   *  POS no lo hizo sin red). También queda si no había nada que descontar
   *  (cierra un apartado, solo regalos). Evita descontar dos veces. */
  stockAplicado?: boolean;

  /** Comisión cobrada al cliente por pago con tarjeta. Equivale al campo
   *  `comicion` (sic) del Android nodo_1. Sin presencia o "0" = sin comisión. */
  comicion?: string;
  /** "con comision" | "sin comision" — replica el field Android. */
  statusComision?: string;
  /** Cobro con la terminal Clip de esta venta (marca y últimos 4 dígitos). */
  pagoClip?: PagoClip;
  /** Con transferencia: a qué cuenta del negocio se pagó. Las ventas de antes
   *  no lo traen (solo había una cuenta: la primaria). */
  cuentaTransferencia?: CuentaTransferenciaVenta;

  /** Contraseña temporal de puntos a imprimir en el ticket (solo al vincular un
   *  cliente registrado a esta venta). No se persiste en Firestore. */
  codigoPuntos?: string;
  /** Puntos ganados en esta venta (informativo para el ticket). */
  puntosGanados?: string;
  /** Saldo del cliente en dinero tras acreditar (informativo para el ticket). */
  puntosSaldoDinero?: string;
  /** true si la venta se cobró con stock insuficiente (sobreventa). Auditoría. */
  sobreventa?: boolean;
  /** Descuento aplicado por canje de puntos (pesos) — para el ticket/registro. */
  descuentoPuntos?: string;
  /** Feature 5 · Fase 3 — crédito de regalo USADO (pesos) como descuento. NO es
   *  ingreso (ya se contó al vender la tarjeta): reduce `montoCobro`. Auditoría. */
  descuentoRegalo?: string;
  /** Cliente de puntos vinculado a la venta (auditoría). NO se guarda la
   *  contraseña temporal — es credencial. Se escriben vía updateDoc post-venta. */
  puntosClienteEmail?: string;
  puntosClienteTelefono?: string;
  /** Cashback, tarjeta o regalo de esta venta que amise rechazó (la caja lo
   *  conserva en "Por enviar"). Se agrega vía updateDoc post-venta. */
  lealtadErrores?: { tipo: string; error: string; fecha: string }[];
  /** Cashback de mayoreo (propio, sin amise): saldo USADO en esta venta, en
   *  pesos. Reduce `montoCobro`. Ver shared/src/cashbackMayoreo.ts. */
  descuentoCashbackMayoreo?: string;
  /** Cuenta de cashback de mayoreo ligada a la venta. El disparador
   *  `acreditarCashbackMayoreo` acredita lo ganado al subir la venta. */
  cashbackMayoreo?: CashbackMayoreoVenta;
  /** Cliente de la venta (cajas de mayoreo). Los disparadores
   *  `acumularCompraClienteEspecial` (al subir la venta) y
   *  `ligarClienteDeVenta` (si la caja lo agrega después, en la invitación al
   *  grupo) suman la compra a su historial; si no estaba registrado, lo
   *  registran. Ver shared/src/clienteEspecial.ts. */
  clienteEspecial?: ClienteEspecialVenta;
  /** Cajas de mayoreo: en esta venta la caja pidió invitar al cliente al
   *  grupo de WhatsApp (`tocaInvitar`), y qué contestó. */
  invitacionGrupo?: RespuestaInvitacion;
  /** true si admin corrigió su total (function `corregirVenta`). Sirve para
   *  pedir solo las corregidas de un día. */
  corregida?: boolean;
  /** Sus correcciones, en orden. El `antes` de la primera es lo que registró
   *  la caja. Ver shared/src/correccionVenta.ts. */
  correcciones?: CorreccionVenta[];
};

/** La venta nace "sinContestar" y la caja lo cambia al tocar «Guardar» o «No
 *  quiso». Se queda así si el vendedor cerró la ventana con «atrás». */
export type RespuestaInvitacion = "sinContestar" | "noQuiso" | "acepto";

/** Cómo se cobró una venta: lo único que cambia una corrección. */
export type CobroDeVenta = Pick<Venta, "montoCobro" | "montoPago" | "cambio" | "movimiento"> &
  Partial<
    Pick<Venta, "datosPagoDividido" | "comicion" | "statusComision" | "cuentaTransferencia">
  >;

/** Lo que registró la caja y no entró ese día. */
export type DiferenciaVenta = {
  /** "anticipo": se pagó otro día. "error": no se cobró. */
  tipo: "anticipo" | "error";
  /** Pesos. */
  monto: string;
  /** Con "anticipo": cómo lo pagaron. */
  forma?: "efectivo" | "tarjeta" | "transferencia";
};

/** Una corrección del total de una venta, hecha por admin. */
export type CorreccionVenta = {
  id: string;
  fechaISO: string;
  /** Correo de quien la hizo. */
  por: string;
  motivo: string;
  antes: CobroDeVenta;
  ahora: CobroDeVenta;
  /** De lo que registró la caja, lo que no entró ese día. Sin el campo:
   *  entró todo (o más). */
  diferencia?: DiferenciaVenta;
};

// ---------- Corte de caja ----------
export type EstadoCorte = "corte_iniciar" | "corte_enCurso" | "corte_finalizado";

export type Corte = {
  corteId: string;
  estado: EstadoCorte;
  idVenta_corte: string;
  nombre_corte: string;
  fecha_inicio: string;
  fecha_fin?: string;
  totalEfectivo: string;
  totalTransferencia: string;
  /** De `totalTransferencia`, lo que se pagó a la segunda cuenta. Sin el
   *  campo (cortes de antes) = "0". */
  totalTransferenciaSecundaria?: string;
  totalTarjeta: string;
  totalGeneral: string;
  /** Fondo de caja inicial al abrir el corte. Reportado APARTE en el
   *  resumen — NO modifica totalEfectivo ni totalGeneral, que siguen
   *  siendo suma de ventas del periodo. Default "0" cuando se omite. */
  fondoInicial?: string;
  negocioId?: string; // para queries admin
  nodoId: string;
  sucursalId: string;
  usuarioCreador: string;
  /** Lo que decían sus totales al cerrar, si después se corrigió alguna de
   *  sus ventas (los totales de arriba ya traen la corrección). */
  alCerrar?: Pick<
    Corte,
    | "totalEfectivo"
    | "totalTransferencia"
    | "totalTransferenciaSecundaria"
    | "totalTarjeta"
    | "totalGeneral"
  >;
};

// ---------- Mensaje ----------
export type Mensaje = {
  texto: string;
  hora: string; // "4:20:45 p. m."
  usuario: string;
  id: string; // nodoId o uid admin
  corte?: string;
  huella: string;
  nuevoDia?: string;
  inicioDeMes?: string;
  inicioAño?: string;
  sucursalId?: string;
  /** URL pública de Firebase Storage cuando el mensaje incluye una imagen.
   *  Se sube al path `mensajes_media/{negocioId}/{huella}.webp`. */
  imagenUrl?: string;
  /** Snapshot del usuario al que se está respondiendo (gesto swipe-right en
   *  el bubble citado). Mismos nombres que en la APK Android `pop_mensajes`. */
  replyEncabezado?: string;
  /** Texto citado del mensaje al que se responde (recortado si es muy largo). */
  replyTexto?: string;
  /** URL de imagen citada — cuando se responde a un mensaje que era imagen. */
  replyImagenUrl?: string;
};

// ---------- Apartado ----------
export type AbonoEstado = "pagado" | "pendiente";
export type AbonoTipo = "seña" | "abono" | "saldo";

export type Abono = {
  fecha: string;
  monto: number;
  estado: AbonoEstado;
  tipo: AbonoTipo;
  ventaId?: string;
};

export type EstadoApartado = "pendiente" | "parcial" | "completo" | "cancelado";

export type Apartado = {
  apartadoId: string;
  cliente: string;
  telefonoCliente?: string;
  articulos: Array<{
    id: string;
    cantidad: number;
    precio: number;
    nombre: string;
    /** FASE 3B — Código de subvariación cuando aplica. Permite reservar
     *  stock al nivel correcto (subvariación) y devolverlo al cancelar. */
    subvariacionCodigo?: string;
  }>;
  seña: number;
  totalApartado: number;
  abonos: Abono[];
  estado: EstadoApartado;
  fechaCreacion: string;
  sucursalId: string;
  nodoId: string;
  huella: string;
  /** FASE 3B — `true` cuando la creación del apartado descontó stock del
   *  catálogo. Apartados creados antes de Fase 3B tienen este campo
   *  ausente (ó `false`); su cancelación NO debe re-incrementar stock. */
  stockReservado?: boolean;
};

// ---------- Equipo de trabajo ----------
export type EquipoDeTrabajoItem = {
  nombre: string;
  idUsuario: string;
  admin?: string; // presencia = true
  estado?: "activo" | "inactivo";
};

// ---------- Contador de numeración ----------
export type ContadorDia = {
  ultimoNumeroVenta: number;
  ultimoNumeroCorte?: number;
};

// ---------- Claims de auth ----------
export type AuthClaims = {
  role: "superadmin" | "admin" | "vendedor" | "nodo" | "mercancia";
  negocioId?: string;
  sucursalId?: string;
  nodoId?: string;
  /** Para usuarios `mercancia-web`: id del doc en
   *  `usuariosMercancia_web_new_version`. */
  mercanciaUid?: string;
};

// ---------- Resurtido (transferencia bodega → sucursal) ----------
/**
 * Estados del documento de resurtido. Per-resurtido, no per-línea.
 *
 *  - `creando`     — el operador está armando la lista. NO toca stock.
 *  - `en_transito` — la caja salió. Decrementa `cantidadBodega` por la
 *                    suma de `lineas[].cantidadEnviada`.
 *  - `recibido`    — la caja llegó al destino. NO toca stock todavía
 *                    (sólo registra responsable).
 *  - `cerrado`     — el operador del destino confirmó pieza por pieza.
 *                    Cada `linea.disposicion.tienda` se SUMA al stock
 *                    de la sucursal destino. `dañado` y `perdido`
 *                    quedan documentados pero no entran a ningún stock
 *                    (efecto neto: salida desde bodega sin contraparte).
 *
 * Los LOTES de envío (resurtidos con `cajas`, ver `shared/src/lotes.ts`)
 * usan sus propios estados intermedios, para que el flujo viejo —y las
 * versiones viejas de las apps— nunca los pueda avanzar:
 *
 *  - `creando` — se está armando desde un enlace. Con `listo: true` espera
 *                a que admin confirme el envío.
 *  - `enviado` — admin confirmó: bajó `cantidadBodega` (igual que
 *                `en_transito`).
 *  - `parcial` — ya se recibió algo (ese stock ya entró a la sucursal) y
 *                todavía hay piezas pendientes.
 *  - `cerrado` — no queda nada pendiente.
 */
export type ResurtidoEstado =
  | "creando"
  | "en_transito"
  | "recibido"
  | "cerrado"
  | "enviado"
  | "parcial";

/**
 * Cómo se distribuyó cada línea al cerrar el resurtido. La suma debe
 * igualar `cantidadEnviada`. Sólo se llena cuando el resurtido está en
 * estado `cerrado`.
 */
export type ResurtidoDisposicion = {
  /** Llegaron en buen estado y entran al stock de la sucursal destino. */
  tienda: number;
  /** Llegaron rotas/inservibles. No entran al stock. Reportable. */
  dañado: number;
  /** No llegaron físicamente. No entran al stock. Reportable. */
  perdido: number;
};

export type ResurtidoLinea = {
  /** Id 8-dig del padre. */
  articuloId: string;
  /** Codigo `v-NN-XXX` cuando aplica. Si está, el stock se mueve sobre la
   *  subvariación; si no, sobre el padre. */
  subvariacionCodigo?: string;
  /** Snapshot del nombre legible al momento de crear el resurtido —
   *  preserva el reporte aunque el catálogo cambie nombres después. */
  nombreSnapshot: string;
  /** Snapshot de la sigla (mejora UX en listas históricas). */
  siglaSnapshot?: string;
  /** Cantidad enviada desde bodega. Decrementada de `cantidadBodega` al
   *  pasar el resurtido a `en_transito`. */
  cantidadEnviada: number;
  /** Sólo presente cuando estado === "cerrado". */
  disposicion?: ResurtidoDisposicion;
  /** Notas libres por línea (ej. "venían 3 pero llegaron 2 — falta 1"). */
  notas?: string;
};

export type Resurtido = {
  /** Id del doc en `negocios_web_new_version/{nid}/resurtidos_web_new_version/{id}`. */
  id: string;
  estado: ResurtidoEstado;
  /** Sucursal a la que se le envía. */
  sucursalDestinoId: string;
  /** Snapshot del nombre de la sucursal destino al crear. */
  sucursalDestinoNombre: string;
  fechaCreacion: string; // ISO 8601 con timezone MX
  fechaEnTransito?: string;
  fechaRecibido?: string;
  fechaCerrado?: string;
  /** Nombre del operador que armó/empacó el resurtido (texto libre). */
  responsableEmpaco: string;
  /** Nombre del operador que físicamente trasladó la caja. Se llena al
   *  pasar a `en_transito`. */
  responsableTraslado?: string;
  /** Nombre del operador del destino que recibió la caja. Se llena al
   *  pasar a `recibido`. (Ingresa típicamente desde nodo-web.) */
  responsableRecibe?: string;
  /** Operador que cerró el resurtido confirmando la disposición pieza por
   *  pieza. */
  responsableConfirma?: string;
  lineas: ResurtidoLinea[];
  /** Notas globales del resurtido. */
  notas?: string;

  // ----- Lote de envío: solo cuando existe `cajas` (ver `lotes.ts`) -----
  /** Código legible y único del lote (`L261116-A1`). Es también el id del
   *  documento. */
  folio?: string;
  /** Enlace (acceso por URL) con el que se armó. */
  enlaceId?: string;
  /** uid de la sesión del enlace que lo creó. */
  creadoPorUid?: string;
  /** Dentro de `creando`: quien arma ya terminó y espera a admin. */
  listo?: boolean;
  fechaListo?: string;
  /** Cajas del lote. Llave = `c` + código de su etiqueta. Su presencia
   *  (aunque esté vacío) es lo que distingue un lote de un resurtido simple. */
  cajas?: Record<string, LoteCaja>;
  /** Paquetes. Llave = `p` + código de su etiqueta. */
  paquetes?: Record<string, LotePaquete>;
  /** Piezas sueltas (sin etiqueta propia). Llave = `s` + id corto. */
  sueltas?: Record<string, LoteSuelta>;
  /** Paquetería que lo transporta. */
  paqueteria?: string;
  /** Guía de cada caja, por llave de caja. Admin la puede corregir después. */
  guias?: Record<string, string>;
  /** Quien confirmó el envío en admin. */
  enviadoPor?: string;
  /** Lo recibido. Cada "Terminar" de la caja (y cada "no llegó" de admin)
   *  agrega una sesión; nunca se editan ni se borran. */
  recepcion?: { sesiones: Record<string, LoteSesion> };
};

// ---------- Lotes de envío (cajas → paquetes / piezas sueltas) ----------
/** Renglón de contenido: N piezas de un artículo o de una variación. */
export type LoteContenido = {
  articuloId: string;
  subvariacionCodigo?: string;
  /** Entero ≥ 1. */
  piezas: number;
};

export type LoteCaja = {
  /** Código de su etiqueta numerada (12 dígitos). */
  codigo: string;
  /** 1, 2, 3… para mostrar "Caja 1 de 3". */
  orden: number;
};

export type LotePaquete = {
  /** Código de su etiqueta numerada (12 dígitos). */
  codigo: string;
  /** Llave de la caja en la que va. */
  caja: string;
  /** Casi siempre un renglón; varios = paquete surtido. */
  contenido: LoteContenido[];
  orden: number;
};

export type LoteSuelta = LoteContenido & {
  /** Llave de la caja en la que van. */
  caja: string;
  orden: number;
};

/**
 * Una sesión de recepción (la caja, al "Terminar") o la declaración de
 * "no llegó" (admin). Las cuentas van por artículo, con la llave de
 * `claveArticulo` (`id` o `id|v-NN-XXX`).
 */
export type LoteSesion = {
  tipo: "recepcion" | "no_llego";
  fecha: string;
  /** Nombre de quien recibe (campo libre) o de quien declara "no llegó". */
  quien: string;
  nodoId?: string;
  /** Vendedor en turno en la caja al terminar. */
  vendedor?: string;
  /** A dónde entró lo recibido en la sucursal: su tienda (ausente = tienda,
   *  lo de siempre) o la bodega de esa tienda. */
  destino?: "tienda" | "bodega";
  /** Llaves de las cajas cuya llegada se anotó en esta sesión. */
  cajas?: string[];
  /** Llaves de los paquetes escaneados cerrados: vale su contenido declarado. */
  paquetes?: string[];
  /** Llaves de los paquetes anotados como dañados completos. */
  paquetesDanados?: string[];
  /** Piezas contadas una por una (o cantidad + código), por artículo. */
  piezas?: Record<string, number>;
  /** Piezas dañadas contadas una por una, por artículo. */
  danadas?: Record<string, number>;
  /** Lo que sí entró al inventario de la sucursal en esta sesión. */
  entro?: Record<string, number>;
  /** Contado de más, o de un artículo que no venía en la lista. */
  sobrantes?: Record<string, number>;
  /** Códigos escaneados que no se reconocieron. */
  desconocidos?: string[];
  /** Recibido que no pudo entrar al inventario (artículo borrado…). */
  sinStock?: Array<{ clave: string; piezas: number; motivo: string }>;
  /** Solo `no_llego`: piezas declaradas como no llegadas, por artículo. */
  noLlego?: Record<string, number>;
  /** Hora (HH:mm:ss) del escaneo de cada caja y paquete, por llave. */
  horas?: Record<string, string>;
  nota?: string;
};

export type EnlaceLoteTipo = "armar" | "recibir" | "imprimir" | "precio";

/**
 * Acceso por URL para un teléfono sin cuenta. `armar`: lo crea admin, sin
 * vencimiento, con apagador. `recibir`: lo crea la caja para subir fotos
 * de UN lote; hay 5 minutos para entrar y la sesión dura 30. `imprimir`:
 * lo crea admin para vincular UNA PC con el programa "AMISE Impresora"
 * (con un código para pegar, no una URL); sin vencimiento, con apagador.
 * `precio`: lo crea admin para la página aparte de etiquetas de precio
 * (código + precio, como la app "codigos"), en UN equipo; sin vencimiento,
 * con apagador. Del secreto solo se guarda su sha256.
 */
export type EnlaceLote = {
  tipo: EnlaceLoteTipo;
  /** El apagador. Las reglas lo revisan en cada lectura y escritura. */
  activo: boolean;
  nombre?: string;
  /** Solo `armar`: letra(s) del acceso dentro del código de sus lotes. */
  letra?: string;
  secretoHash: string;
  /** Sube al renovar el enlace: las sesiones de la generación anterior
   *  dejan de servir. */
  gen: number;
  creadoPor: string;
  /** Timestamp del servidor. */
  creadoEn: unknown;
  /** `recibir`: la sucursal del lote. `imprimir`: la sucursal de la
   *  impresora, si es de una (opcional). */
  sucursalId?: string;
  /** Solo `recibir`. */
  resurtidoId?: string;
  /** Lo escribe la function al canjear. */
  canjes?: number;
  ultimoUsoMs?: number;
  /** Sesiones abiertas con este enlace, por uid. */
  sesiones?: Record<
    string,
    {
      fechaMs: number;
      userAgent?: string;
      gen: number;
      /** Vencimiento de esa sesión (ms). */
      venceMs?: number;
      /** sha256 del número del equipo: el mismo equipo vuelve a entrar sin
       *  gastar otra entrada. */
      dispositivo?: string;
      /** Última vez que ese equipo volvió a entrar. */
      ultimoMs?: number;
    }
  >;
};

// ---------- Impresoras de etiquetas (programa "AMISE Impresora") ----------

/**
 * Impresora de etiquetas conectada por USB a una PC con el programa de
 * Windows. Su id es el del acceso `imprimir` con el que se vinculó esa PC.
 * Admin la crea junto con el acceso; el programa solo escribe su aviso de
 * vida, la impresora de Windows elegida, la pausa y su versión.
 */
export type Impresora = {
  nombre: string;
  /** Si es de una sucursal: ahí manda la caja sus etiquetas de precio. */
  sucursalId?: string;
  /** Último aviso de vida del programa (hora del servidor). */
  latidoEn?: unknown;
  /** Impresora de Windows elegida en el programa. */
  windows?: string;
  /** En pausa: las órdenes esperan en la cola. */
  pausada?: boolean;
  /** Versión del programa. */
  version?: string;
  creadoEn?: unknown;
};

export type TrabajoImpresionTipo = "etiquetas_lote" | "etiquetas_precio";
export type TrabajoImpresionEstado = "pendiente" | "imprimiendo" | "impreso" | "error";
export type TrabajoImpresionOrigen = "enlace" | "admin" | "nodo";

/** Renglón de etiquetas de precio (como la app "codigos"). Sin `codigo`
 *  sale "NO REGISTRADO" con el precio. */
export type RenglonEtiquetaPrecio = {
  /** Id del artículo: 8 dígitos. */
  codigo?: string;
  /** Lo que va después del `$`: `35` o `120.50`. */
  precio: string;
  piezas: number;
  /** Solo para la pantalla; no se imprime. */
  nombre?: string;
};

/** Una orden en la cola de impresión. */
export type TrabajoImpresion = {
  tipo: TrabajoImpresionTipo;
  impresoraId: string;
  estado: TrabajoImpresionEstado;
  origen: TrabajoImpresionOrigen;
  /** uid de quien la mandó. */
  creadoPor: string;
  /** Nombre visible de quien la mandó. */
  quien?: string;
  creadoEn: unknown;
  /** `etiquetas_lote`: cuántas. */
  cantidad?: number;
  /** `etiquetas_lote`: números que apartó el programa (consecutivos). */
  desde?: number;
  hasta?: number;
  /** `etiquetas_precio`. */
  renglones?: RenglonEtiquetaPrecio[];
  /** La mandó un enlace: el teléfono de armar o la página de etiquetas de
   *  precio (accesos `armar` y `precio`). */
  enlaceId?: string;
  /** La mandó una caja. */
  nodoId?: string;
  sucursalId?: string;
  /** uid de la sesión del programa que la tomó. */
  tomadoPor?: string;
  tomadoEn?: unknown;
  terminadoEn?: unknown;
  /** Veces que salió impresa ("Reimprimir" suma). */
  impresiones?: number;
  error?: string;
};

/** Foto de un lote subida desde un enlace `recibir`. */
export type LoteFoto = {
  /** Ruta en Storage (`lotes_media_web_new_version/...`). */
  ruta: string;
  subidoPor: string;
  /** Timestamp del servidor. */
  creadoEn: unknown;
  nota?: string;
};

// ---------- Mayoreo y zonas de precios ----------
/** Un escalón de mayoreo: al juntar `minPz` piezas, cada una cuesta
 *  `precio`. Reglas en `validarEscalones` (`@shared`). */
export type EscalonMayoreo = {
  /** Piezas mínimas (entero ≥ 2). */
  minPz: number;
  /** Precio unitario en MXN al alcanzar `minPz`. */
  precio: number;
};

/**
 * Zona de precios: precio normal + escalones de mayoreo compartidos por
 * varios artículos (p. ej. "Llaveros"). Es la fuente viva: al editarla, la
 * function `sincronizarZonaPrecio` copia `precioVenta` y `escalones` a
 * todos los artículos con ese `zonaPrecioId`. Las piezas de artículos
 * distintos de la misma zona se suman para alcanzar un escalón.
 * Vive en `negocios_web_new_version/{nid}/zonas_precio_web_new_version/{zonaId}`.
 */
export type ZonaPrecio = {
  /** Slug del nombre (`slugCategoria`) — impide zonas duplicadas. */
  zonaId: string;
  nombre: string;
  /** Categoría sugerida (informativo, para filtrar en la UI). */
  categoriaId?: string;
  /** Precio unitario normal (menudeo), MXN. */
  precioVenta: number;
  /** 0–3 escalones. */
  escalones: EscalonMayoreo[];
  /** Las inactivas no se ofrecen al asignar zona; sus artículos conservan
   *  el último precio. */
  activa: boolean;
  fechaCreacion: string; // ISO 8601 MX
  fechaActualizacion?: string;
};

// ---------- Fabricación e inventario ----------
/** Dónde está el stock: la bodega global (en Fabricación se muestra como
 *  "Taller", campo `cantidadBodega`), la tienda de una sucursal o la bodega
 *  de esa tienda (`cantidadBodegaSucursal[sid]`). */
export type UbicacionInventario =
  | { tipo: "bodega" }
  | { tipo: "sucursal"; sucursalId: string }
  | { tipo: "bodegaSucursal"; sucursalId: string };

// ---------- Mayoreo: precios por categoría y existencias de tienda ----------
/** Los dos precios de mayoreo de una categoría o subcategoría. */
export type PrecioMayoreoNivel = {
  /** Precio normal de la caja de mayoreo (va a `Articulo.precioVenta`). */
  precio: number;
  /** Precio con menos de `PIEZAS_MAYOREO` piezas del artículo (va a
   *  `precioMenudeo`).
   *  Mayor que `precio`. */
  menudeo: number;
};

/**
 * Precios de mayoreo en escalera: categoría → subcategoría → artículo. Vive
 * en `datos_web_new_version/_preciosMayoreo` (solo admin lo escribe). Los
 * artículos «Solo mayoreo» con `heredaPrecio` y sin zona guardan copia del
 * nivel que les toca (ver `resolverPrecioMayoreo`).
 */
export type PreciosMayoreo = {
  categorias?: { [categoriaId: string]: PrecioMayoreoNivel };
  subcategorias?: { [subcategoriaId: string]: PrecioMayoreoNivel };
};

// ---------- Mayoreo: cobros especiales de la caja ----------
/**
 * Opción rápida de cobro de la caja de mayoreo: un alias y dos precios, sin
 * estar ligada a ningún artículo (no descuenta existencias). La crea admin;
 * en la caja se elige, se pone la cantidad y sale el total.
 */
export type CobroEspecial = {
  id: string;
  /** Alias: lo que ve la caja y lo que sale en el ticket. */
  nombre: string;
  /** Precio por pieza de mayoreo: desde `minPz` piezas de esta opción. */
  precio: number;
  /** Precio por pieza con menos de `minPz` piezas. Mayor que `precio`. */
  menudeo: number;
  /** Piezas de esta opción (solo las suyas) desde las que se cobra
   *  `precio`. */
  minPz: number;
  /** Las apagadas no salen en la caja. */
  activo: boolean;
  /** Milisegundos de cuando se creó: ordena la lista. */
  creado?: number;
};

/** `datos_web_new_version/_cobrosEspeciales` (solo admin lo escribe). */
export type CobrosEspeciales = {
  opciones?: { [id: string]: CobroEspecial };
};

// ---------- Mayoreo: clientes de la caja ----------
/**
 * `negocios/{nid}/clientes_especiales_web_new_version/{telefono10}`. Aparte
 * del cashback. Lo crea y le suma sus compras el servidor; admin solo cambia
 * `nombre`, `precios` y `grupoISO`. Lo leen admin y las cajas de mayoreo (para
 * reconocerlo sin internet). Ver shared/src/clienteEspecial.ts.
 */
export type ClienteEspecial = {
  telefono: string;
  nombre: string;
  /** Tarjeta física ligada (EAN-13), si tiene. Una tarjeta es de un solo
   *  sistema: nunca también del cashback de mayoreo. */
  tarjeta?: string;
  /** Cuándo se registró (o la compra con la que se registró). */
  altaISO: string;
  sucursalAlta: string;
  nodoAlta?: string;
  /** SU precio por pieza en cada cobro especial (llave = `CobroEspecial.id`),
   *  desde 1 pieza. Solo los que admin cambió: donde falta, paga el de
   *  mayoreo. */
  precios?: { [cobroEspecialId: string]: number };
  /** Cuándo admin marcó que ya está en el grupo de WhatsApp. Sin él sale en
   *  «Clientes nuevos». */
  grupoISO?: string;
  /** Todo lo que ha comprado desde que se registró, en centavos. */
  totalCentavos?: number;
  numCompras?: number;
  /** Lo comprado cada día ("2026-12-28", México), en centavos. Solo los días
   *  que hacen falta para el promedio; el historial completo está en
   *  `compras`. */
  porDia?: { [dia: string]: number };
  ultimaCompraISO?: string;
  /** Apodo con el que manda sus pedidos del catálogo en línea. */
  alias?: string;
  /** Su acceso al catálogo en línea; sin él, nunca se le ha dado. */
  catalogo?: AccesoCatalogo;
};

/** Una venta sumada al historial de un cliente (`compras/{ventaId}`). Solo la
 *  escribe el servidor; la lee admin. */
export type CompraClienteEspecial = {
  ventaId: string;
  fechaISO: string;
  centavos: number;
  sucursalId: string;
  numeroDeVenta: string;
  articulos: Array<{
    nombre: string;
    cantidad: number;
    centavos: number;
    cobroEspecialId?: string;
  }>;
};

/** Lo que la venta lleva del cliente. */
export type ClienteEspecialVenta = {
  telefono: string;
  nombre: string;
};

/** `datos_web_new_version/_clientesEspeciales` (solo admin lo escribe). */
export type ConfigClientesEspeciales = {
  /** «De valor»: el que compra más de esto cada 25 días en promedio. */
  valorPesos: number;
};

// ---------- Catálogo en línea para clientes de mayoreo ----------
// Página aparte (catalogo-web) donde el cliente ve los modelos y manda
// pedidos. No toca la caja ni las existencias. Ver shared/src/catalogo.ts.

/** El acceso de un cliente, en `ClienteEspecial.catalogo`. Se crea con la
 *  function `accesoCatalogo`; admin lo prende y lo apaga directo. */
export type AccesoCatalogo = {
  /** Apagado: no entra, y si estaba adentro se le cierra al momento. */
  activo: boolean;
  /** Ve sus precios. Apagado: ve el catálogo sin ningún precio. */
  verPrecios: boolean;
  desdeISO: string;
};

/** Carpeta (grupo) del catálogo: `catalogo_carpetas_web_new_version/{id}`. */
export type CarpetaCatalogo = {
  id: string;
  nombre: string;
  /** La carpeta que la contiene; null = está en el inicio. */
  padreId: string | null;
  etiquetas: string[];
  /** Imagen de fondo que le puso admin (id de foto, tamaño mini). Sin ella se
   *  ven 3 fotos de lo que tiene dentro. */
  imagen?: string | null;
  /** No la ven los clientes, ni lo que tiene dentro. */
  oculta?: boolean;
  creadoISO: string;
};

/** Modelo del catálogo: `catalogo_articulos_web_new_version/{id}`. No lleva
 *  precio: sale de su categoría. */
export type ArticuloCatalogo = {
  id: string;
  /** Opcional: sin nombre se muestra el de su categoría. */
  nombre: string;
  /** null = está en el inicio, fuera de carpetas. */
  carpetaId: string | null;
  /** Su categoría es un cobro especial (`CobroEspecial.id`). */
  categoriaId: string;
  etiquetas: string[];
  /** Id de su foto en Storage (ver `rutaFotoCatalogo`). */
  foto: string;
  oculto?: boolean;
  /** De qué archivo salió («nombre|tamaño»): si se vuelve a subir la misma
   *  carpeta, no se repite. */
  archivo?: string;
  creadoISO: string;
};

export type EstadoPedidoCatalogo = "pendiente" | "entregado" | "cancelado";

export type RenglonPedidoCatalogo = {
  articuloId: string;
  nombre: string;
  foto: string;
  categoriaId: string;
  categoria: string;
  cantidad: number;
  /** Lo que costaba por pieza para ese cliente al pedirlo. */
  precio: number;
};

/** Pedido de un cliente: `catalogo_pedidos_web_new_version/{id}`. Solo dice
 *  qué quiere: no cobra ni aparta. Lo crea el servidor; admin le cambia el
 *  estado. */
export type PedidoCatalogo = {
  id: string;
  telefono: string;
  nombre: string;
  alias: string;
  nota?: string;
  estado: EstadoPedidoCatalogo;
  creadoISO: string;
  /** Cuándo admin le cambió el estado. */
  estadoISO?: string;
  piezas: number;
  totalCentavos: number;
  renglones: RenglonPedidoCatalogo[];
};

export type DireccionMovimientoExistencias = "bodega_a_tienda" | "tienda_a_bodega";

/** Un artículo final dentro de un movimiento, con sus cantidades antes y
 *  después en la bodega y en la tienda de esa sucursal. */
export type RenglonMovimientoExistencias = {
  articuloId: string;
  subvariacionCodigo?: string;
  /** Código de 8 dígitos del artículo final. */
  codigo: string;
  nombre: string;
  piezas: number;
  bodegaAntes: number;
  bodegaDespues: number;
  tiendaAntes: number;
  tiendaDespues: number;
};

/**
 * Movimiento de piezas entre la bodega y la tienda de una sucursal. No crea
 * ni quita piezas. Inmutable; solo lo escribe la function
 * `moverExistencias`. Vive en
 * `sucursales_data_web_new_version/{sid}/movimientos_existencias_web_new_version/{id}`.
 */
export type MovimientoExistencias = {
  movimientoId: string;
  sucursalId: string;
  direccion: DireccionMovimientoExistencias;
  renglones: RenglonMovimientoExistencias[];
  /** Suma de piezas de los renglones. */
  piezas: number;
  /** Id del usuario de mercancía (el del PIN) que lo hizo. */
  usuarioId: string;
  usuarioNombre: string;
  /** ISO 8601 con la hora del servidor. */
  fecha: string;
  /** Timestamp del servidor (para ordenar). */
  creadoEn: unknown;
};

/**
 * Lote de producción de mercancía propia. Inmutable: un error se corrige
 * con un `AjusteInventario` (o con otro lote). Se crea en la misma
 * transacción que suma el stock y avanza el folio.
 * Vive en `negocios_web_new_version/{nid}/produccion_web_new_version/{loteId}`.
 */
export type LoteProduccion = {
  loteId: string;
  /** Folio legible y único: `FAB-000001` (ver `folioFabricacion`). */
  folio: string;
  articuloId: string;
  nombreSnapshot: string;
  cantidad: number;
  destino: UbicacionInventario;
  /** "Taller" o el nombre de la sucursal (snapshot). */
  destinoNombre: string;
  /** Fecha de producción `YYYY-MM-DD` (la elige el usuario). */
  fechaProduccion: string;
  /** `true` en el lote que dio de alta el artículo. */
  esAlta: boolean;
  usuario: string;
  notas?: string;
  fechaRegistro: string; // ISO 8601 MX
};

export type MotivoAjuste = "extravio" | "danado" | "otro" | "sin_motivo";

/**
 * Reducción manual de existencia con motivo. Inmutable.
 * Vive en `negocios_web_new_version/{nid}/ajustes_inventario_web_new_version/{ajusteId}`.
 */
export type AjusteInventario = {
  ajusteId: string;
  articuloId: string;
  subvariacionCodigo?: string;
  nombreSnapshot: string;
  ubicacion: UbicacionInventario;
  /** "Taller" o el nombre de la sucursal (snapshot). */
  ubicacionNombre: string;
  /** Siempre negativo: solo reducciones. */
  delta: number;
  cantidadAnterior: number;
  cantidadNueva: number;
  motivo: MotivoAjuste;
  /** Obligatorio cuando `motivo === "otro"`. */
  motivoDetalle?: string;
  usuario: string;
  fecha: string; // ISO 8601 MX
};

// ---------- mercancia-web ----------
/**
 * Usuario con PIN de 5 dígitos para entrar a `mercancia-web`. Scope por
 * sucursal: dos sucursales pueden tener PINs idénticos sin conflicto. Vive
 * en `negocios_web_new_version/{nid}/sucursales_data_web_new_version/{sid}/usuariosMercancia_web_new_version/{uid}`.
 *
 * El PIN no se persiste en plano: solo `pinHash` (SHA-256 + salt). En
 * desarrollo el salt es global; al cerrar reglas se puede mover a una CF
 * con salt por documento. El admin puede cambiar el PIN desde el dashboard;
 * el usuario nunca ve el hash.
 */
/** Qué puede hacer un usuario de mercancía. `completo`: todo lo de la app
 *  (como siempre). `existencias`: encargado de tienda — solo ve existencias
 *  y mueve piezas entre la bodega y la tienda con `moverExistencias`; su
 *  sesión lleva el rol `encargado`, que no escribe nada en Firestore. */
export type AccesoMercancia = "completo" | "existencias";

export type UsuarioMercancia = {
  /** Auto-generado al crear; sirve como segmento del path. */
  id: string;
  nombre: string;
  /** Ausente = `completo`. */
  acceso?: AccesoMercancia;
  /** Hash del PIN. Ver `lib/pinHash` en cada cliente — algoritmo idéntico. */
  pinHash: string;
  /** `false` deshabilita el login sin borrar el registro. */
  habilitado: boolean;
  fechaCreacion: string; // ISO 8601
  /** Email/uid del admin que lo creó (snapshot). */
  creadoPor?: string;
  /** Última fecha de modificación (cambio de PIN, toggle, etc.). */
  fechaActualizacion?: string;
};

// ============================================================
// Chat — ver docs/14-chat-arquitectura.md
// ============================================================

/**
 * Tipo del remitente de un mensaje de chat. Determina cómo se resuelve el
 * `remitenteId`:
 *  - "admin": uid de Firebase Auth (cubre admin-real y admin-delegado).
 *  - "nodo": nodoId emitido por `fnRegistrarNodo`.
 *  - "colaborador": colaboradorId del doc en `colaboradores_w`.
 */
export type ChatRemitenteTipo = "admin" | "nodo" | "colaborador";

/**
 * Tipo de chat. `grupo` = grupo del nodo (admin-real + admin-delegado* +
 * nodo + colaboradores habilitados). `directo` = 1-a-1 entre cualquier
 * par de {admin-real, admin-delegado, colaborador}.
 */
export type ChatTipo = "grupo" | "directo";

/**
 * Mensaje individual dentro del array `mensajes` de un día. La unidad de
 * persistencia es el doc del día (`dias/{ymd}`); cada mensaje se agrega
 * con `arrayUnion`.
 */
export type ChatMensaje = {
  /** Id único del mensaje (timestamp + rand). Estable. */
  huella: string;
  /** Id del remitente — uid, nodoId o colaboradorId según `remitenteTipo`. */
  remitenteId: string;
  remitenteTipo: ChatRemitenteTipo;
  /** Snapshot del nombre del remitente al momento del envío. */
  remitenteNombre: string;
  /** ISO 8601 con timezone MX (estable, ordenable). */
  fechaISO: string;
  /** Texto plano (incluye emojis Unicode). Vacío si es sólo media. */
  texto: string;

  // Imagen — opcional, sólo cuando hay media
  /** URL de descarga de Firebase Storage. */
  mediaUrl?: string;
  mediaFileName?: string;
  /** Bytes. */
  mediaSize?: number;

  // Reply con cita — snapshot del mensaje citado al momento del envío
  replyHuella?: string;
  replyRemitenteNombre?: string;
  /** Texto recortado del mensaje citado (max ~120 chars). */
  replyTexto?: string;
  /** Sólo si el mensaje citado era una imagen. */
  replyImagenUrl?: string;
};

/**
 * Estado de lectura de un miembro respecto al chat. Se actualiza desde el
 * cliente del propio miembro al abrir/recibir mensajes. Las rules
 * permiten que cada miembro escriba sólo su propio entry.
 */
export type EstadoMiembroChat = {
  /** Huella del último mensaje cuya página de día se ha cargado en el
   *  cliente del miembro (≈ "delivered"). */
  ultimoMensajeEntregado?: string;
  /** Huella del último mensaje leído (al abrir el chat con foco). */
  ultimoMensajeLeido?: string;
  /** ISO 8601 — última vez que el miembro abrió este chat. Es el campo de
   *  telemetría que los admins consultan. */
  ultimaApertura: string;
};

/**
 * Doc `meta` de un chat (grupo o directo). Vive en
 *   chat_grupos_w/{nodoId}/meta              o
 *   chat_directos_w/{pairId}/meta
 */
export type ChatMeta = {
  chatId: string;
  tipo: ChatTipo;

  /** Lista mutable de IDs de miembros (uids/admin, nodoId, colaboradorIds). */
  miembros: string[];

  /** Sólo para tipo="grupo": id del nodo dueño del grupo. */
  nodoId?: string;
  /** Sólo para tipo="grupo": colaboradoresIds habilitados a participar. */
  colaboradoresHabilitados?: string[];

  /** Sólo para tipo="directo": tupla ordenada alfabéticamente. */
  pairIds?: [string, string];

  /** Estado por miembro. Map { memberId: EstadoMiembroChat }. */
  estadoPorMiembro: { [memberId: string]: EstadoMiembroChat };

  /** Snapshot del último mensaje para listar chats con preview sin leer
   *  el día completo. */
  ultimoMensaje?: {
    huella: string;
    /** Texto recortado para preview (max ~120 chars). */
    textoPreview: string;
    fechaISO: string;
    remitenteId: string;
    remitenteNombre: string;
    /** Si fue media, true para mostrar "📷 Imagen" en lugar de texto. */
    esMedia?: boolean;
  };

  fechaCreacion: string;
  /** Última actividad — actualizada en cada mensaje nuevo. */
  fechaActividad: string;
};

/**
 * Doc del día con el array de mensajes. Path:
 *   chat_grupos_w/{nodoId}/dias/{ymd}      ymd = "YYYYMMDD"
 *   chat_directos_w/{pairId}/dias/{ymd}
 */
export type ChatDia = {
  /** "YYYYMMDD" del día (zona horaria MX). */
  ymd: string;
  mensajes: ChatMensaje[];
};

/**
 * Indicador de escritura. Doc en
 *   chat_typing_w/{chatId}
 * con map { memberId: epochMs }. Cliente debounce: escribe cada >3s,
 * ignora entries con timestamp >6s.
 */
export type ChatTyping = {
  [memberId: string]: number;
};

// ---------- Whitelist de admin-delegados ----------
/**
 * Entry en `chat_whitelist_admin_w/{emailKey}`. `emailKey` = email
 * normalizado (lowercase, `.` → `_`, `@` → `_at_`) para que sea válido
 * como id de doc Firestore. Al hacer login con Google, una CF (o las
 * rules) verifica que el email del usuario tenga doc en esta colección
 * antes de elevar el rol a `admin`.
 */
export type AdminWhitelistEntry = {
  /** Email original normalizado a lowercase. */
  email: string;
  fechaAgregado: string;
  /** Uid o email del admin que lo agregó (snapshot). */
  agregadoPor: string;
  /** Se llena cuando el delegado hace su primer login con Google. */
  uid?: string;
  ultimoLogin?: string;
  /** `false` deshabilita sin borrar el registro. */
  habilitado: boolean;
};

// ---------- Colaborador (id-colaborador) ----------
/**
 * Usuario de chat sin permisos admin. Auth via username + password
 * generados por el admin. El password no se persiste en plano: sólo
 * `passwordHash` (SHA-256 + salt). Al login una CF valida el hash y emite
 * un Firebase Custom Token con `role: "colaborador"`.
 *
 * Vive en `negocios_w/{nid}/colaboradores_w/{colaboradorId}`.
 */
export type Colaborador = {
  colaboradorId: string;
  /** Único por negocio (case-insensitive). */
  username: string;
  /** Display name visible en el chat. Puede coincidir con `username`. */
  nombre: string;
  passwordHash: string;
  habilitado: boolean;
  fechaCreacion: string;
  /** Uid del admin que lo creó (snapshot). */
  creadoPor: string;
  ultimoLogin?: string;
  fechaActualizacion?: string;
};
