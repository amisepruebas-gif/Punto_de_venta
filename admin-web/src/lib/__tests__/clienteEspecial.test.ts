import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import {
  aplicarPreciosCarrito,
  buscarClienteEspecial,
  camposPrecioMayoreo,
  cotizarCobroEspecial,
  especialDeCobro,
  especialDeNivel,
  estadoClienteEspecial,
  fechaCortaMX,
  inicioDiaMX,
  inicioMesCliente,
  lineaCobroEspecial,
  mesDelCliente,
  pesosClienteEspecial,
  resolverPrecioMayoreo,
  textoEstadoClienteEspecial,
  validarCobroEspecial,
  validarPrecioNivel,
  validarRegistroClienteEspecial,
  type CobroEspecial,
  type LineaMayoreo,
} from "@shared";

// La lógica del servidor es una copia a mano de la compartida: aquí se
// compara que las dos den lo mismo.
const servidor = createRequire(import.meta.url)("../../../../functions/lib/clienteEspecial.js");

const MX = (iso: string) => Date.parse(`${iso}-06:00`);
const ALTA = new Date(MX("2026-11-15T00:00:00")).toISOString();

describe("clientes especiales — meses", () => {
  it("el alta cuenta desde las 00:00 de México; meses del 15 al 14", () => {
    expect(inicioDiaMX(MX("2026-11-15T23:10:00"))).toBe(MX("2026-11-15T00:00:00"));
    const alta = MX("2026-11-15T00:00:00");
    expect(mesDelCliente(alta, MX("2026-12-14T23:59:59"))).toBe(0);
    expect(mesDelCliente(alta, MX("2026-12-15T00:00:00"))).toBe(1);
    expect(mesDelCliente(alta, MX("2027-11-15T00:00:00"))).toBe(12);
    expect(mesDelCliente(alta, MX("2026-10-01T00:00:00"))).toBe(0);
  });

  it("alta un 31: los meses cortos empiezan el último día", () => {
    const alta = MX("2027-01-31T00:00:00");
    expect(inicioMesCliente(alta, 1)).toBe(MX("2027-02-28T00:00:00"));
    expect(inicioMesCliente(alta, 2)).toBe(MX("2027-03-31T00:00:00"));
  });

  it("primer mes con precio especial; luego, si el anterior llegó a $1,000", () => {
    const c = { altaISO: ALTA, comprasPorMes: {} as Record<string, number> };
    expect(estadoClienteEspecial(c, MX("2026-11-20T10:00:00")).activo).toBe(true);
    expect(estadoClienteEspecial(c, MX("2026-12-16T10:00:00")).activo).toBe(false);
    c.comprasPorMes = { "0": 100000 };
    expect(estadoClienteEspecial(c, MX("2026-12-16T10:00:00")).activo).toBe(true);
    c.comprasPorMes = { "0": 99999, "1": 150000 };
    expect(estadoClienteEspecial(c, MX("2026-12-16T10:00:00")).activo).toBe(false);
    expect(estadoClienteEspecial(c, MX("2027-01-15T00:00:00")).activo).toBe(true);
  });

  it("los textos dicen hasta cuándo, cuánto lleva y cuándo lo recupera", () => {
    const e0 = estadoClienteEspecial({ altaISO: ALTA, comprasPorMes: { "0": 35000 } }, MX("2026-11-20T10:00:00"));
    expect(textoEstadoClienteEspecial(e0)).toBe("Precio especial hasta el 14 dic · lleva $350 de $1,000");
    const e1 = estadoClienteEspecial({ altaISO: ALTA, comprasPorMes: { "0": 125050 } }, MX("2026-11-20T10:00:00"));
    expect(textoEstadoClienteEspecial(e1)).toBe(
      "Precio especial hasta el 14 dic · ya compró $1,250.50: lo conserva el mes que sigue",
    );
    const e2 = estadoClienteEspecial({ altaISO: ALTA, comprasPorMes: { "0": 40000 } }, MX("2026-12-20T10:00:00"));
    expect(textoEstadoClienteEspecial(e2)).toBe(
      "Sin precio especial: el mes pasado compró $400 de $1,000 · si este mes llega a $1,000, lo recupera el 15 ene",
    );
    const e3 = estadoClienteEspecial({ altaISO: ALTA, comprasPorMes: { "1": 100000 } }, MX("2026-12-20T10:00:00"));
    expect(textoEstadoClienteEspecial(e3)).toBe(
      "Sin precio especial este mes · ya compró $1,000: lo recupera el 15 ene",
    );
    expect(pesosClienteEspecial(123456700)).toBe("$1,234,567");
    expect(fechaCortaMX(MX("2027-01-01T00:00:00"))).toBe("1 ene");
  });

  it("el servidor da lo mismo", () => {
    const casos = [
      { altaISO: ALTA, comprasPorMes: {} },
      { altaISO: ALTA, comprasPorMes: { "0": 100000 } },
      { altaISO: ALTA, comprasPorMes: { "0": 99999, "1": 150000 } },
      { altaISO: new Date(MX("2027-01-31T00:00:00")).toISOString(), comprasPorMes: { "0": 200000 } },
    ];
    const momentos = ["2026-11-20T10:00:00", "2026-12-16T10:00:00", "2027-01-15T00:00:00", "2027-03-30T12:00:00"];
    for (const c of casos) {
      for (const m of momentos) {
        expect(servidor.estadoCliente(c, MX(m))).toEqual(estadoClienteEspecial(c, MX(m)));
      }
    }
    for (const r of [
      { nombre: "Juan", telefono: "55 1234 5678" },
      { nombre: "", telefono: "5512345678" },
      { nombre: "Juan", telefono: "123" },
      { nombre: "Juan", telefono: "5512345678", tarjeta: "4006381333931" },
      { nombre: "Juan", telefono: "5512345678", tarjeta: "4006381333932" },
    ]) {
      expect(servidor.validarRegistro(r)).toBe(validarRegistroClienteEspecial(r));
    }
  });
});

describe("clientes especiales — búsqueda en la caja", () => {
  const lista = [
    { telefono: "5512345678", tarjeta: "4006381333931" },
    { telefono: "5587654321" },
  ];
  it("por tarjeta o por teléfono (con espacios o lada)", () => {
    expect(buscarClienteEspecial(lista, "4006381333931")?.telefono).toBe("5512345678");
    expect(buscarClienteEspecial(lista, "55 8765 4321")?.telefono).toBe("5587654321");
    expect(buscarClienteEspecial(lista, "+52 55 8765 4321")?.telefono).toBe("5587654321");
    expect(buscarClienteEspecial(lista, "4006381333932")).toBeNull();
    expect(buscarClienteEspecial(lista, "12345")).toBeNull();
  });
});

type Linea = LineaMayoreo & { key: string };
const linea = (key: string, cantidad: number, extra: Partial<Linea> = {}): Linea => ({
  key,
  cantidad: String(cantidad),
  precio: "30",
  precioMenudeo: 40,
  precioEspecial: 25,
  ...extra,
});

describe("precio especial en el carrito", () => {
  it("con cliente activo y 3+ piezas del mismo artículo, cobra el especial; con menos, menudeo", () => {
    const tres = aplicarPreciosCarrito([linea("a", 2, { id: "A" }), linea("b", 1, { id: "A" })], { precioEspecial: true });
    expect(tres.map((l) => [l.precio, l.especialAply])).toEqual([["25", "1"], ["25", "1"]]);
    // 3 piezas de artículos distintos: cada uno sigue en menudeo.
    const distintos = aplicarPreciosCarrito([linea("a", 2, { id: "A" }), linea("b", 1, { id: "B" })], { precioEspecial: true });
    expect(distintos.map((l) => [l.precio, l.menudeoAply, l.especialAply])).toEqual([
      ["40", "1", undefined],
      ["40", "1", undefined],
    ]);
    const dos = aplicarPreciosCarrito([linea("a", 2)], { precioEspecial: true });
    expect(dos[0].precio).toBe("40");
    expect(dos[0].menudeoAply).toBe("1");
    expect(dos[0].especialAply).toBeUndefined();
  });

  it("sin cliente (o al quitarlo) vuelve al precio de mayoreo", () => {
    const con = aplicarPreciosCarrito([linea("a", 3)], { precioEspecial: true });
    const sin = aplicarPreciosCarrito(con);
    expect(sin[0].precio).toBe("30");
    expect(sin[0].especialAply).toBeUndefined();
    expect(sin[0].especialBase).toBeUndefined();
  });

  it("de especial a menudeo y de regreso, sin perder el precio base", () => {
    const con = aplicarPreciosCarrito([linea("a", 3)], { precioEspecial: true });
    const menos = aplicarPreciosCarrito([{ ...con[0], cantidad: "1" }], { precioEspecial: true });
    expect(menos[0].precio).toBe("40");
    const otra = aplicarPreciosCarrito([{ ...menos[0], cantidad: "3" }], { precioEspecial: true });
    expect(otra[0].precio).toBe("25");
    expect(aplicarPreciosCarrito(otra)[0].precio).toBe("30");
  });

  it("sin precio especial en la línea, o si no sale más barato, se queda igual", () => {
    const sinEspecial = aplicarPreciosCarrito([linea("a", 3, { precioEspecial: undefined })], { precioEspecial: true });
    expect(sinEspecial[0].precio).toBe("30");
    const promo = aplicarPreciosCarrito([linea("a", 3, { descuento: "20" })], { precioEspecial: true });
    expect(promo[0].descuento).toBe("20");
    expect(promo[0].especialAply).toBeUndefined();
  });

  it("con escalones: el especial solo si sale más barato, y todas las piezas cuentan", () => {
    const escalones = [{ minPz: 12, precio: 70 }];
    const conEsc = (key: string, cantidad: number, extra: Partial<Linea> = {}) =>
      linea(key, cantidad, {
        precio: "100",
        precioMenudeo: 120,
        precioEspecial: 80,
        mayoreoGrupo: "g",
        mayoreoEscalones: escalones,
        ...extra,
      });
    // 12 piezas: el escalón ($70) es más barato que el especial ($80).
    const doce = aplicarPreciosCarrito([conEsc("a", 12)], { precioEspecial: true });
    expect(doce[0].descuento).toBe("70");
    expect(doce[0].especialAply).toBeUndefined();
    // 11 piezas: no llega al escalón, el especial sí conviene.
    const once = aplicarPreciosCarrito([conEsc("a", 11)], { precioEspecial: true });
    expect(once[0].precio).toBe("80");
    expect(once[0].especialAply).toBe("1");
    // La línea con especial más barato sigue sumando piezas al escalón de la otra.
    const mezcla = aplicarPreciosCarrito(
      [conEsc("a", 6, { precioEspecial: 60 }), conEsc("b", 6, { precioEspecial: undefined })],
      { precioEspecial: true },
    );
    expect(mezcla[0].precio).toBe("60");
    expect(mezcla[1].descuento).toBe("70");
    // Al quitar al cliente vuelve todo al escalón.
    const sin = aplicarPreciosCarrito(mezcla);
    expect(sin.map((l) => l.descuento)).toEqual(["70", "70"]);
    expect(sin[0].precio).toBe("100");
  });

  it("líneas que no cambian se devuelven con la misma instancia", () => {
    const una = aplicarPreciosCarrito([linea("a", 3)], { precioEspecial: true });
    expect(aplicarPreciosCarrito(una, { precioEspecial: true })[0]).toBe(una[0]);
  });
});

describe("precio especial en cobros especiales y en la escalera", () => {
  const opcion: CobroEspecial = { id: "x", nombre: "Bolsa", precio: 24, menudeo: 30, minPz: 3, especial: 20, activo: true };

  it("valida y cotiza", () => {
    const base = { nombre: "Bolsa", precio: "24", menudeo: "30", minPz: "3" };
    expect(validarCobroEspecial({ ...base, especial: "" })).toBeNull();
    expect(validarCobroEspecial({ ...base, especial: "20" })).toBeNull();
    expect(validarCobroEspecial({ ...base, especial: "24" })).toMatch(/menor que el de mayoreo/);
    expect(especialDeCobro({ precio: 24, especial: 30 })).toBeUndefined();
    expect(lineaCobroEspecial(opcion, 2).precioEspecial).toBe(20);
    expect(cotizarCobroEspecial(opcion, 3, { precioEspecial: true })).toMatchObject({ precio: 20, especial: true, total: 60, ahorro: 30 });
    expect(cotizarCobroEspecial(opcion, 2, { precioEspecial: true })).toMatchObject({ precio: 30, menudeo: true, especial: false });
    expect(cotizarCobroEspecial(opcion, 3)).toMatchObject({ precio: 24, especial: false });
  });

  it("niveles y artículo", () => {
    expect(especialDeNivel({ precio: 22, menudeo: 30, especial: 20 })).toBe(20);
    expect(especialDeNivel({ precio: 22, menudeo: 30, especial: 25 })).toBeUndefined();
    expect(validarPrecioNivel("22", "30", "")).toBeNull();
    expect(validarPrecioNivel("22", "30", "20")).toBeNull();
    expect(validarPrecioNivel("22", "30", "22")).toMatch(/menor que el de mayoreo/);
    const precios = { categorias: { llavero: { precio: 22, menudeo: 30, especial: 20 } } };
    expect(
      resolverPrecioMayoreo({ categoriaId: "llavero", heredaPrecio: true }, precios),
    ).toEqual({ precio: 22, menudeo: 30, especial: 20, origen: "categoria" });
    expect(
      resolverPrecioMayoreo({ heredaPrecio: false, precioVenta: "22", precioMenudeo: "30", precioEspecial: "18" }, null),
    ).toEqual({ precio: 22, menudeo: 30, especial: 18, origen: "articulo" });
    expect(camposPrecioMayoreo({ precio: 22, menudeo: 30, especial: 20 }, { preciCompra: "10", cantidad: "2" }))
      .toMatchObject({ precioVenta: "22", precioMenudeo: "30", precioEspecial: "20" });
    expect(camposPrecioMayoreo({ precio: 22, menudeo: 30 }, { preciCompra: "10", cantidad: "2" }))
      .not.toHaveProperty("precioEspecial");
  });
});
