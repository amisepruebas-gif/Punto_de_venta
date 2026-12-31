import { describe, expect, it } from "vitest";
import type { Venta } from "@shared";
import {
  diaDe,
  queSeVendio,
  rangoFechas,
  totalesPorDia,
} from "@/features/ventas-admin/listaVentas";
import { ymdPaddedMX } from "@shared";

const venta = (fecha: string, montoCobro: string, articulos: Array<[string, string]> = []) =>
  ({
    fecha,
    montoCobro,
    articulos: articulos.map(([nombrePublico, cantidad]) => ({ nombrePublico, cantidad })),
  }) as unknown as Venta;

/** «2026-12-31 00:00» en la hora del aparato. */
const local = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ` +
  `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

describe("rango de fechas de las ventas", () => {
  const HOY = "2026-12-31";
  const rango = (...[preset, de = "", a = ""]: [Parameters<typeof rangoFechas>[0], string?, string?]) => {
    const r = rangoFechas(preset, HOY, de, a);
    return [local(r.desde), r.hasta && local(r.hasta)];
  };

  it("hoy, 7 y 30 días cuentan el día de hoy y no tienen fin", () => {
    expect(rango("hoy")).toEqual(["2026-12-31 00:00", null]);
    expect(rango("7d")).toEqual(["2026-12-25 00:00", null]);
    expect(rango("30d")).toEqual(["2026-12-02 00:00", null]);
  });

  it("a mano: del primer minuto de un día al último del otro", () => {
    expect(rango("custom", "2026-12-20", "2026-12-24")).toEqual([
      "2026-12-20 00:00",
      "2026-12-24 23:59",
    ]);
  });

  it("al revés se voltea", () => {
    expect(rango("custom", "2026-12-24", "2026-12-20")).toEqual([
      "2026-12-20 00:00",
      "2026-12-24 23:59",
    ]);
  });

  it("una fecha vacía o a medio escribir no pide todo el historial", () => {
    expect(rango("custom", "", "2026-12-20")).toEqual(["2026-12-20 00:00", "2026-12-20 23:59"]);
    expect(rango("custom", "0002-12-20", "2026-12-20")).toEqual([
      "2026-12-20 00:00",
      "2026-12-20 23:59",
    ]);
    expect(rango("custom", "", "")).toEqual(["2026-12-31 00:00", "2026-12-31 23:59"]);
  });
});

describe("lista de ventas en el teléfono", () => {
  it("suma las ventas y el dinero de cada día", () => {
    const dias = totalesPorDia([
      venta("2026-12-31 11:00:00", "100"),
      venta("2026-12-31 00:05:00", "50.5"),
      venta("2026-12-30 23:59:59", "20"),
      venta("2026-12-30 10:00:00", ""),
    ]);
    expect([...dias]).toEqual([
      ["2026-12-31", { ventas: 2, total: 150.5 }],
      ["2026-12-30", { ventas: 2, total: 20 }],
    ]);
  });

  it("el día es el de México, no el del servidor", () => {
    // 10 de la noche del 30 en México ya es 31 en el servidor.
    const fechaISO = "2026-12-31T04:00:00.000Z";
    expect(diaDe(venta("2026-12-30 22:00:00", "1"))).toBe(ymdPaddedMX(new Date(fechaISO)));
  });

  it("junta los renglones con el mismo nombre y no escribe «×1»", () => {
    expect(
      queSeVendio(venta("", "0", [["Llavero", "20"], ["Pin taco", "1"], ["Llavero", "3"]])),
    ).toEqual(["Llavero ×23", "Pin taco"]);
    expect(queSeVendio(venta("", "0", [["", "2"]]))).toEqual(["Artículo ×2"]);
    expect(queSeVendio(venta("", "0"))).toEqual([]);
  });
});
