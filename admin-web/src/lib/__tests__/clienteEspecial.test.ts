import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import {
  aplicarPreciosCarrito,
  avisosDeClientes,
  buscarClienteEspecial,
  clientesNuevos,
  cotizarCobroEspecial,
  diaMX,
  estadoCliente,
  fechaCortaMX,
  inicioDiaMX,
  lineaCobroEspecial,
  msDeDiaMX,
  pesosClienteEspecial,
  precioClienteDeTexto,
  precioDeCliente,
  semaforoCliente,
  telefonoLegible,
  textoSemaforo,
  tocaInvitar,
  valorCliente,
  valorMinimoCliente,
  validarPrecioCliente,
  validarRegistroClienteEspecial,
  type ClienteEspecial,
  type CobroEspecial,
  type LineaMayoreo,
} from "@shared";

// El servidor tiene copia a mano del día de México y de la validación: aquí
// se compara que las dos den lo mismo.
const servidor = createRequire(import.meta.url)("../../../../functions/lib/clienteEspecial.js");

const MX = (iso: string) => Date.parse(`${iso}-06:00`);
const iso = (local: string) => new Date(MX(local)).toISOString();
const HOY = MX("2026-12-28T13:00:00");
/** "hace n días" como llave de `porDia`. */
const hace = (n: number) => diaMX(HOY - n * 86_400_000);

const cliente = (extra: Partial<ClienteEspecial> = {}): ClienteEspecial => ({
  telefono: "5512345678",
  nombre: "Ana",
  altaISO: iso("2026-06-01T12:00:00"),
  sucursalAlta: "S1",
  ...extra,
});

describe("clientes de mayoreo — semáforo", () => {
  const color = (dias: number) =>
    semaforoCliente(cliente({ ultimaCompraISO: new Date(HOY - dias * 86_400_000).toISOString() }), HOY).color;

  it("verde, amarillo desde 10, naranja desde 15 y rojo desde 25 días", () => {
    expect([0, 9, 10, 14, 15, 24, 25, 300].map(color)).toEqual([
      "verde", "verde", "amarillo", "amarillo", "naranja", "naranja", "rojo", "rojo",
    ]);
  });

  it("cuenta días de calendario en México, no horas", () => {
    const tarde = cliente({ ultimaCompraISO: iso("2026-12-18T23:50:00") });
    expect(semaforoCliente(tarde, MX("2026-12-28T00:05:00"))).toEqual({ color: "amarillo", dias: 10, compro: true });
    expect(semaforoCliente(tarde, MX("2026-12-27T23:59:00")).dias).toBe(9);
  });

  it("sin compras cuenta desde que se registró", () => {
    const s = semaforoCliente(cliente({ altaISO: iso("2026-12-12T10:00:00") }), HOY);
    expect(s).toEqual({ color: "naranja", dias: 16, compro: false });
    expect(textoSemaforo(s)).toBe("Sin compras (16 días registrado)");
    expect(textoSemaforo({ color: "verde", dias: 0, compro: false })).toBe("Se registró hoy");
    expect(textoSemaforo({ color: "verde", dias: 0, compro: true })).toBe("Compró hoy");
    expect(textoSemaforo({ color: "verde", dias: 1, compro: true })).toBe("1 día sin venir");
    expect(textoSemaforo({ color: "rojo", dias: 31, compro: true })).toBe("31 días sin venir");
  });
});

describe("clientes de mayoreo — de valor", () => {
  it("promedia los últimos 75 días en periodos de 25", () => {
    // $9,300 en 75 días = $3,100 cada 25.
    const c = cliente({ porDia: { [hace(74)]: 310_000, [hace(40)]: 310_000, [hace(2)]: 310_000 } });
    expect(valorCliente(c, HOY, 3000)).toEqual({ promedioCentavos: 310_000, deValor: true, dejoDeSerlo: false });
    // Mañana la compra de hace 74 días todavía cuenta; pasado mañana ya no.
    expect(valorCliente(c, HOY + 86_400_000, 3000).promedioCentavos).toBe(206_667);
  });

  it("es MÁS del mínimo, y el mínimo se puede cambiar", () => {
    const c = cliente({ porDia: { [hace(3)]: 900_000 } });
    expect(valorCliente(c, HOY, 3000)).toMatchObject({ promedioCentavos: 300_000, deValor: false });
    expect(valorCliente(c, HOY, 2999)).toMatchObject({ deValor: true });
    expect(valorMinimoCliente(null)).toBe(3000);
    expect(valorMinimoCliente({ valorPesos: 0 })).toBe(3000);
    expect(valorMinimoCliente({ valorPesos: 5000 })).toBe(5000);
  });

  it("un cliente nuevo se mide desde su registro, con 25 días como mínimo", () => {
    const hoy = cliente({ altaISO: new Date(HOY).toISOString(), porDia: { [hace(0)]: 90_000 } });
    expect(valorCliente(hoy, HOY, 3000).promedioCentavos).toBe(90_000);
    // 50 días registrado y $7,000: $3,500 cada 25.
    const c = cliente({ altaISO: new Date(HOY - 49 * 86_400_000).toISOString(), porDia: { [hace(30)]: 700_000 } });
    expect(valorCliente(c, HOY, 3000)).toMatchObject({ promedioCentavos: 350_000, deValor: true });
  });

  it("avisa que dejó de ser de valor durante 25 días", () => {
    // $9,300 hace 75 días: ayer todavía contaba, hoy ya no.
    const c = cliente({ altaISO: iso("2025-01-01T12:00:00"), porDia: { [hace(75)]: 930_000 } });
    expect(valorCliente(c, HOY, 3000)).toEqual({ promedioCentavos: 0, deValor: false, dejoDeSerlo: true });
    expect(valorCliente(c, HOY + 24 * 86_400_000, 3000).dejoDeSerlo).toBe(true);
    expect(valorCliente(c, HOY + 25 * 86_400_000, 3000).dejoDeSerlo).toBe(false);
    // Quien nunca lo fue no avisa.
    expect(valorCliente(cliente({ porDia: { [hace(75)]: 100 } }), HOY, 3000).dejoDeSerlo).toBe(false);
    expect(valorCliente(cliente(), HOY, 3000)).toEqual({ promedioCentavos: 0, deValor: false, dejoDeSerlo: false });
  });

  it("lo que guarda el servidor alcanza para el promedio y el aviso", () => {
    expect(servidor.DIAS_GUARDADOS).toBeGreaterThanOrEqual(75 + 25);
  });
});

describe("clientes de mayoreo — avisos y nuevos", () => {
  const con = (nombre: string, dias: number, porDia: Record<string, number> = {}) =>
    cliente({ nombre, porDia, ultimaCompraISO: new Date(HOY - dias * 86_400_000).toISOString() });

  it("primero los de valor, luego los que más compran; los de siempre no salen", () => {
    const lista = [
      con("Viene seguido", 2, { [hace(2)]: 2_000_000 }),
      con("Se fue hace mucho", 200),
      con("Compra poco", 12, { [hace(12)]: 20_000 }),
      con("De valor en rojo", 26, { [hace(26)]: 1_200_000 }),
      con("Compra regular", 30, { [hace(30)]: 200_000 }),
      con("Ya no es de valor", 4, { [hace(75)]: 930_000, [hace(4)]: 5_000 }),
    ].map((c) => estadoCliente(c, HOY, 3000));
    expect(avisosDeClientes(lista).map((e) => e.cliente.nombre)).toEqual([
      "De valor en rojo", "Ya no es de valor", "Compra regular", "Compra poco", "Se fue hace mucho",
    ]);
  });

  it("los nuevos son los que no están en el grupo, el más reciente primero", () => {
    const lista = [
      cliente({ nombre: "Primero", altaISO: iso("2026-12-01T10:00:00") }),
      cliente({ nombre: "En el grupo", altaISO: iso("2026-12-20T10:00:00"), grupoISO: iso("2026-12-21T10:00:00") }),
      cliente({ nombre: "Último", altaISO: iso("2026-12-27T10:00:00") }),
    ];
    expect(clientesNuevos(lista).map((c) => c.nombre)).toEqual(["Último", "Primero"]);
  });

  it("se invita en ventas de más de $700 sin cliente", () => {
    expect(tocaInvitar({ montoCobro: "700" })).toBe(false);
    expect(tocaInvitar({ montoCobro: "700.5" })).toBe(true);
    expect(tocaInvitar({ montoCobro: "2000", clienteEspecial: { telefono: "5512345678", nombre: "Ana" } })).toBe(false);
  });
});

describe("clientes de mayoreo — registro y búsqueda", () => {
  const lista = [
    { telefono: "5512345678", tarjeta: "4006381333931" },
    { telefono: "5587654321" },
  ];
  it("por tarjeta o por celular (con espacios o lada)", () => {
    expect(buscarClienteEspecial(lista, "4006381333931")?.telefono).toBe("5512345678");
    expect(buscarClienteEspecial(lista, "55 8765 4321")?.telefono).toBe("5587654321");
    expect(buscarClienteEspecial(lista, "+52 55 8765 4321")?.telefono).toBe("5587654321");
    expect(buscarClienteEspecial(lista, "4006381333932")).toBeNull();
    expect(buscarClienteEspecial(lista, "12345")).toBeNull();
  });

  it("el servidor valida y cuenta los días igual", () => {
    for (const r of [
      { nombre: "Juan", telefono: "55 1234 5678" },
      { nombre: "", telefono: "5512345678" },
      { nombre: "x".repeat(61), telefono: "5512345678" },
      { nombre: "Juan", telefono: "123" },
      { nombre: "Juan", telefono: "0005512345678" },
      { nombre: "Juan", telefono: "5512345678", tarjeta: "4006381333931" },
      { nombre: "Juan", telefono: "5512345678", tarjeta: "4006381333932" },
    ]) {
      expect(servidor.validarRegistro(r)).toBe(validarRegistroClienteEspecial(r));
    }
    for (const m of ["2026-12-28T00:00:00", "2026-12-31T23:59:59", "2027-03-01T05:00:00"]) {
      expect(servidor.diaMX(MX(m))).toBe(diaMX(MX(m)));
    }
  });

  it("fechas, pesos y celular se leen bien", () => {
    expect(inicioDiaMX(MX("2026-11-15T23:10:00"))).toBe(MX("2026-11-15T00:00:00"));
    expect(msDeDiaMX("2026-11-15")).toBe(MX("2026-11-15T00:00:00"));
    expect(msDeDiaMX("ayer")).toBeNaN();
    expect(fechaCortaMX(MX("2026-12-14T23:00:00"), HOY)).toBe("14 dic");
    expect(fechaCortaMX(MX("2025-12-14T23:00:00"), HOY)).toBe("14 dic 2025");
    expect(pesosClienteEspecial(123456700)).toBe("$1,234,567");
    expect(pesosClienteEspecial(125050)).toBe("$1,250.50");
    expect(telefonoLegible("5512345678")).toBe("55 1234 5678");
  });
});

// ---------- El precio del cliente ----------

const pines: CobroEspecial = { id: "pines", nombre: "Pines", precio: 22, menudeo: 30, minPz: 3, activo: true };
const bolsa: CobroEspecial = { id: "bolsa", nombre: "Bolsa", precio: 24, menudeo: 35, minPz: 12, activo: true };
type Linea = LineaMayoreo & { key: string };
const linea = (o: CobroEspecial, cantidad: number): Linea => ({ key: o.id, ...lineaCobroEspecial(o, cantidad) });
const cobrado = (l: Linea) => [l.precio, l.menudeoAply, l.especialAply];

describe("precio del cliente — en el carrito", () => {
  it("sin precio propio paga mayoreo desde 1 pieza", () => {
    const [p, b] = aplicarPreciosCarrito([linea(pines, 1), linea(bolsa, 2)], { preciosCliente: {} });
    expect(cobrado(p)).toEqual(["22", undefined, "1"]);
    expect(cobrado(b)).toEqual(["24", undefined, "1"]);
    // Ya con las piezas del mayoreo paga lo mismo que cualquiera: sin marca.
    expect(cobrado(aplicarPreciosCarrito([linea(pines, 3)], { preciosCliente: {} })[0])).toEqual(["22", undefined, undefined]);
  });

  it("con precio propio lo paga desde 1 pieza y también con muchas", () => {
    const preciosCliente = { pines: 18.5 };
    for (const n of [1, 2, 3, 40]) {
      const [p, b] = aplicarPreciosCarrito([linea(pines, n), linea(bolsa, 1)], { preciosCliente });
      expect(cobrado(p)).toEqual(["18.5", undefined, "1"]);
      expect(b.precio).toBe("24");
    }
  });

  it("sin cliente, o al quitarlo, vuelve al precio de todos", () => {
    const uno = aplicarPreciosCarrito([linea(pines, 1)], { preciosCliente: { pines: 18 } });
    const [sin] = aplicarPreciosCarrito(uno);
    expect(cobrado(sin)).toEqual(["30", "1", undefined]);
    expect(sin.especialBase).toBeUndefined();
    const tres = aplicarPreciosCarrito([linea(pines, 3)], { preciosCliente: { pines: 18 } });
    expect(cobrado(aplicarPreciosCarrito(tres, { preciosCliente: null })[0])).toEqual(["22", undefined, undefined]);
  });

  it("cambia bien al sumar, bajar piezas o cambiarle el precio", () => {
    let [l] = aplicarPreciosCarrito([linea(pines, 1)], { preciosCliente: {} });
    [l] = aplicarPreciosCarrito([{ ...l, cantidad: "5" }], { preciosCliente: {} });
    expect(l.precio).toBe("22");
    [l] = aplicarPreciosCarrito([{ ...l, cantidad: "2" }], { preciosCliente: {} });
    expect(cobrado(l)).toEqual(["22", undefined, "1"]);
    [l] = aplicarPreciosCarrito([l], { preciosCliente: { pines: 15 } });
    expect(l.precio).toBe("15");
    [l] = aplicarPreciosCarrito([l], { preciosCliente: { pines: 17 } });
    expect(l.precio).toBe("17");
    expect(cobrado(aplicarPreciosCarrito([l])[0])).toEqual(["30", "1", undefined]);
  });

  it("nunca paga más que un cliente normal", () => {
    // El mayoreo bajó y su precio quedó más alto: paga el de mayoreo.
    expect(aplicarPreciosCarrito([linea(pines, 1)], { preciosCliente: { pines: 28 } })[0].precio).toBe("22");
    expect(aplicarPreciosCarrito([linea(pines, 5)], { preciosCliente: { pines: 28 } })[0].precio).toBe("22");
    // Precios mal guardados no cuentan.
    for (const malo of [0, -5, NaN, "15" as unknown as number]) {
      expect(precioDeCliente(pines, { pines: malo })).toBe(22);
    }
  });

  it("los artículos y lo no registrado siguen con las reglas de todos", () => {
    const articulo: Linea = { key: "a", id: "12300001", cantidad: "1", precio: "100", precioMenudeo: 120 };
    const manual: Linea = { key: "m", id: "00000000", cantidad: "1", precio: "50", no_registrado: true };
    const [a, m] = aplicarPreciosCarrito([articulo, manual], { preciosCliente: { "12300001": 10 } });
    expect(cobrado(a)).toEqual(["120", "1", undefined]);
    expect(m).toBe(manual);
  });

  it("desmarcado no cambia; lo que no cambia es la misma instancia", () => {
    const [l] = aplicarPreciosCarrito([{ ...linea(pines, 1), desmarcado: true }], { preciosCliente: { pines: 18 } });
    expect(l.especialAply).toBeUndefined();
    const una = aplicarPreciosCarrito([linea(pines, 1), linea(bolsa, 20)], { preciosCliente: { pines: 18 } });
    const otra = aplicarPreciosCarrito(una, { preciosCliente: { pines: 18 } });
    expect(otra[0]).toBe(una[0]);
    expect(otra[1]).toBe(una[1]);
  });

  it("la cotización del modal da lo mismo que el carrito", () => {
    for (const preciosCliente of [null, {}, { pines: 18 }, { pines: 28 }]) {
      for (const n of [1, 2, 3, 10]) {
        const [l] = aplicarPreciosCarrito([linea(pines, n)], { preciosCliente });
        const c = cotizarCobroEspecial(pines, n, { preciosCliente });
        expect([String(c.precio), c.menudeo, c.cliente]).toEqual([l.precio, l.menudeoAply === "1", l.especialAply === "1"]);
      }
    }
    expect(cotizarCobroEspecial(pines, 2, { preciosCliente: { pines: 18 } })).toEqual({
      precio: 18, menudeo: false, cliente: true, total: 36, ahorro: 24, faltan: 0,
    });
    expect(cotizarCobroEspecial(pines, 2)).toMatchObject({ precio: 30, faltan: 1 });
  });
});

describe("precio del cliente — captura en admin", () => {
  it("vacío o igual al de mayoreo es sin precio propio", () => {
    expect(validarPrecioCliente("", pines)).toBeNull();
    expect(precioClienteDeTexto(" ", pines)).toBeNull();
    expect(validarPrecioCliente("22", pines)).toBeNull();
    expect(precioClienteDeTexto("22.00", pines)).toBeNull();
    expect(validarPrecioCliente("18.5", pines)).toBeNull();
    expect(precioClienteDeTexto("18.5", pines)).toBe(18.5);
    // Se guarda en centavos cerrados.
    expect(precioClienteDeTexto("18.555", pines)).toBe(18.56);
    expect(precioClienteDeTexto("21.999", pines)).toBeNull();
    expect(validarPrecioCliente("0.001", pines)).toMatch(/mayor que 0/);
  });
  it("no acepta ceros, letras ni más caro que mayoreo", () => {
    expect(validarPrecioCliente("0", pines)).toMatch(/mayor que 0/);
    expect(validarPrecioCliente("abc", pines)).toMatch(/mayor que 0/);
    expect(validarPrecioCliente("23", pines)).toMatch(/no puede ser más alto que el de mayoreo/);
  });
});
