import { describe, expect, it } from "vitest";
import {
  aplicarPreciosCarrito,
  cobroEspecialATexto,
  cobroEspecialDeTexto,
  cobroEspecialValido,
  cobrosEspecialesActivos,
  COBRO_ESPECIAL_VACIO,
  cotizarCobroEspecial,
  lineaCobroEspecial,
  listaCobrosEspeciales,
  llaveCobroEspecial,
  piezasParaMayoreo,
  precioCobradoLinea,
  subtotalLinea,
  textoCobroEspecial,
  validarCobroEspecial,
  type CobroEspecial,
  type LineaMayoreo,
} from "@shared";

/**
 * Cobros especiales de la caja de mayoreo (`shared/src/cobroEspecial.ts`).
 * Caso del dueño: «artículo a precio menudeo $30, pero su mayoreo $24 a
 * partir de 3».
 */
const LLAVERO: CobroEspecial = {
  id: "ce1",
  nombre: "Llavero especial",
  precio: 24,
  menudeo: 30,
  minPz: 3,
  activo: true,
  creado: 100,
};

const texto = (over: Partial<Record<"nombre" | "precio" | "menudeo" | "minPz" | "especial", string>> = {}) => ({
  nombre: "Llavero especial",
  precio: "24",
  menudeo: "30",
  minPz: "3",
  especial: "",
  ...over,
});

describe("validarCobroEspecial", () => {
  it("completo pasa", () => {
    expect(validarCobroEspecial(texto())).toBeNull();
    expect(validarCobroEspecial(texto({ precio: "24.50", menudeo: "30.5", minPz: "12" }))).toBeNull();
  });

  it("pide el nombre y lo limita", () => {
    expect(validarCobroEspecial(texto({ nombre: "  " }))).toBe("Falta el nombre");
    expect(validarCobroEspecial(texto({ nombre: "x".repeat(41) }))).toMatch(/40 letras/);
  });

  it("pide los dos precios, mayores que 0", () => {
    expect(validarCobroEspecial(texto({ menudeo: "" }))).toBe("Falta el precio menudeo");
    expect(validarCobroEspecial(texto({ menudeo: "0" }))).toMatch(/menudeo debe ser mayor que 0/);
    expect(validarCobroEspecial(texto({ precio: "" }))).toBe("Falta el precio de mayoreo");
    expect(validarCobroEspecial(texto({ precio: "-1" }))).toMatch(/mayoreo debe ser mayor que 0/);
    expect(validarCobroEspecial(texto({ precio: "abc" }))).toMatch(/mayoreo debe ser mayor que 0/);
  });

  it("el menudeo debe ser mayor que el mayoreo", () => {
    expect(validarCobroEspecial(texto({ menudeo: "24" }))).toMatch(/debe ser mayor que el de mayoreo/);
    expect(validarCobroEspecial(texto({ menudeo: "20" }))).toMatch(/debe ser mayor que el de mayoreo/);
  });

  it("las piezas del mayoreo: entero de 2 o más", () => {
    expect(validarCobroEspecial(texto({ minPz: "" }))).toMatch(/desde cuántas piezas/);
    expect(validarCobroEspecial(texto({ minPz: "1" }))).toMatch(/entero de 2 o más/);
    expect(validarCobroEspecial(texto({ minPz: "2.5" }))).toMatch(/entero de 2 o más/);
    expect(validarCobroEspecial(texto({ minPz: "2" }))).toBeNull();
  });

  it("el formulario vacío empieza en 3 piezas y va y viene sin cambiar", () => {
    expect(COBRO_ESPECIAL_VACIO.minPz).toBe("3");
    expect(cobroEspecialDeTexto(texto({ nombre: "  Llavero especial " }))).toEqual({
      nombre: "Llavero especial",
      precio: 24,
      menudeo: 30,
      minPz: 3,
    });
    expect(cobroEspecialATexto(LLAVERO)).toEqual(texto());
  });
});

describe("lo que lee la caja", () => {
  it("descarta lo que no se puede cobrar", () => {
    expect(cobroEspecialValido(LLAVERO)).toBe(true);
    expect(cobroEspecialValido({ ...LLAVERO, menudeo: 24 })).toBe(false);
    expect(cobroEspecialValido({ ...LLAVERO, precio: "24" })).toBe(false);
    expect(cobroEspecialValido({ ...LLAVERO, minPz: 1 })).toBe(false);
    expect(cobroEspecialValido({ ...LLAVERO, nombre: " " })).toBe(false);
    expect(cobroEspecialValido(null)).toBe(false);
  });

  it("lista en el orden en que se crearon; la caja solo ve las prendidas", () => {
    const datos = {
      opciones: {
        b: { ...LLAVERO, id: "b", nombre: "Pulsera", creado: 300 },
        a: { ...LLAVERO, id: "a", nombre: "Llavero", creado: 100 },
        apagada: { ...LLAVERO, id: "apagada", nombre: "Vieja", creado: 200, activo: false },
        rota: { ...LLAVERO, id: "rota", menudeo: 1 },
        nula: null as unknown as CobroEspecial,
      },
    };
    expect(listaCobrosEspeciales(datos).map((o) => o.id)).toEqual(["a", "apagada", "b"]);
    expect(cobrosEspecialesActivos(datos).map((o) => o.id)).toEqual(["a", "b"]);
    expect(listaCobrosEspeciales(null)).toEqual([]);
    expect(listaCobrosEspeciales({})).toEqual([]);
  });

  it("el id es la llave del mapa, aunque el dato traiga otro", () => {
    const datos = { opciones: { real: { ...LLAVERO, id: "otro" } } };
    expect(listaCobrosEspeciales(datos)[0].id).toBe("real");
  });

  it("el texto dice los dos precios", () => {
    expect(textoCobroEspecial(LLAVERO)).toBe("$30 c/u · $24 desde 3 pzas");
  });
});

describe("la línea del carrito", () => {
  const cobrado = (l: LineaMayoreo) => precioCobradoLinea(l);

  it("no es un artículo: id 00000000, con su alias y su marca", () => {
    const l = lineaCobroEspecial(LLAVERO, 5);
    expect(l).toEqual({
      id: "00000000",
      cantidad: "5",
      precio: "24",
      nombrePublico: "Llavero especial",
      descripcion: "",
      cobroEspecialId: "ce1",
      precioMenudeo: 30,
      menudeoMinPz: 3,
    });
    expect(llaveCobroEspecial("ce1")).toBe("especial_ce1");
  });

  it("2 piezas: menudeo ($60); 3: mayoreo ($72); 5: $120", () => {
    const [en2] = aplicarPreciosCarrito([lineaCobroEspecial(LLAVERO, 2)]);
    expect(en2).toMatchObject({ precio: "30", menudeoAply: "1" });
    expect(subtotalLinea(en2)).toBe(60);
    const [en3] = aplicarPreciosCarrito([{ ...en2, cantidad: "3" }]);
    expect(en3.menudeoAply).toBeUndefined();
    expect(subtotalLinea(en3)).toBe(72);
    const [en5] = aplicarPreciosCarrito([lineaCobroEspecial(LLAVERO, 5)]);
    expect(subtotalLinea(en5)).toBe(120);
    // Y de regreso a 2 vuelve al menudeo.
    const [otraVez2] = aplicarPreciosCarrito([{ ...en3, cantidad: "2" }]);
    expect(otraVez2).toEqual(en2);
  });

  it("las piezas se cuentan en todo el ticket, como con los artículos", () => {
    const articulo: LineaMayoreo = { cantidad: "2", precio: "35", precioMenudeo: 45 };
    const [esp, art] = aplicarPreciosCarrito([lineaCobroEspecial(LLAVERO, 1), articulo]);
    expect(cobrado(esp)).toBe(24);
    expect(cobrado(art)).toBe(35);
  });

  it("cada opción usa su propio mínimo", () => {
    const docena: CobroEspecial = { ...LLAVERO, id: "ce2", minPz: 12, precio: 7, menudeo: 10 };
    expect(piezasParaMayoreo(lineaCobroEspecial(docena, 1))).toBe(12);
    expect(piezasParaMayoreo({})).toBe(3);
    expect(piezasParaMayoreo({ menudeoMinPz: 1 })).toBe(3);

    // 5 piezas en el ticket: el artículo y el llavero ya son mayoreo; la
    // opción de docena sigue en menudeo.
    const articulo: LineaMayoreo = { cantidad: "1", precio: "35", precioMenudeo: 45 };
    const [a, b, c] = aplicarPreciosCarrito([
      lineaCobroEspecial(docena, 3),
      lineaCobroEspecial(LLAVERO, 1),
      articulo,
    ]);
    expect(cobrado(a)).toBe(10);
    expect(cobrado(b)).toBe(24);
    expect(cobrado(c)).toBe(35);

    const [en12] = aplicarPreciosCarrito([lineaCobroEspecial(docena, 12)]);
    expect(subtotalLinea(en12)).toBe(84);
  });

  it("una línea desmarcada no se cobra ni cuenta piezas", () => {
    const [esp, otra] = aplicarPreciosCarrito([
      { ...lineaCobroEspecial(LLAVERO, 5), desmarcado: true },
      lineaCobroEspecial({ ...LLAVERO, id: "ce3" }, 2),
    ]);
    expect(esp.menudeoAply).toBeUndefined();
    expect(cobrado(otra)).toBe(30);
  });
});

describe("cotizarCobroEspecial (lo que enseña la caja antes de agregar)", () => {
  it("solo en el ticket", () => {
    expect(cotizarCobroEspecial(LLAVERO, 2)).toEqual({ precio: 30, menudeo: true, especial: false, total: 60, piezasTicket: 2 });
    expect(cotizarCobroEspecial(LLAVERO, 3)).toEqual({ precio: 24, menudeo: false, especial: false, total: 72, piezasTicket: 3 });
    expect(cotizarCobroEspecial(LLAVERO, 5).total).toBe(120);
  });

  it("cuenta lo que ya lleva el ticket, sin desmarcadas ni regalos", () => {
    const otras: LineaMayoreo[] = [
      { cantidad: "2", precio: "35" },
      { cantidad: "9", precio: "35", desmarcado: true },
      { cantidad: "1", precio: "200", giftCard: true },
    ];
    expect(cotizarCobroEspecial(LLAVERO, 1, otras)).toEqual({ precio: 24, menudeo: false, especial: false, total: 24, piezasTicket: 3 });
    expect(cotizarCobroEspecial(LLAVERO, 1, otras.slice(1)).menudeo).toBe(true);
  });

  it("coincide con lo que cobra el carrito", () => {
    for (const cantidad of [1, 2, 3, 4, 10]) {
      const [l] = aplicarPreciosCarrito([lineaCobroEspecial(LLAVERO, cantidad)]);
      expect(subtotalLinea(l)).toBe(cotizarCobroEspecial(LLAVERO, cantidad).total);
    }
  });
});
