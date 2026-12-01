import { describe, expect, it } from "vitest";
import {
  avisoCorteYaAbierto,
  instanteDeFechaMX,
  resumenDeCorte,
  sumarVentasDeCorte,
  type Corte,
  type VentaDeCorte,
} from "@shared";

const utc = (y: number, m: number, d: number, h: number, mi = 0, s = 0) =>
  Date.UTC(y, m - 1, d, h, mi, s);

describe("instanteDeFechaMX", () => {
  it("lee la fecha de la caja como hora de México", () => {
    expect(instanteDeFechaMX("2026-11-28 11:36:42")).toBe(utc(2026, 11, 28, 17, 36, 42));
    expect(instanteDeFechaMX("2026-11-28T11:36:42")).toBe(utc(2026, 11, 28, 17, 36, 42));
    expect(instanteDeFechaMX("2026-11-28 11:36")).toBe(utc(2026, 11, 28, 17, 36, 0));
    expect(instanteDeFechaMX(" 2026-1-5 9:05:00 ")).toBe(utc(2026, 1, 5, 15, 5, 0));
  });

  it("cruza bien la medianoche", () => {
    expect(instanteDeFechaMX("2026-11-28 23:30:00")).toBe(utc(2026, 11, 29, 5, 30, 0));
    expect(instanteDeFechaMX("2026-12-31 20:00:00")).toBe(utc(2027, 1, 1, 2, 0, 0));
  });

  it("respeta el horario de verano que hubo antes de 2022", () => {
    expect(instanteDeFechaMX("2021-07-01 12:00:00")).toBe(utc(2021, 7, 1, 17));
    expect(instanteDeFechaMX("2021-12-01 12:00:00")).toBe(utc(2021, 12, 1, 18));
  });

  it("una fecha con zona se lee tal cual", () => {
    expect(instanteDeFechaMX("2026-11-28T17:36:42.500Z")).toBe(utc(2026, 11, 28, 17, 36, 42) + 500);
    expect(instanteDeFechaMX("2026-11-28T11:36:42-06:00")).toBe(utc(2026, 11, 28, 17, 36, 42));
  });

  it("devuelve null si no se entiende", () => {
    expect(instanteDeFechaMX(undefined)).toBeNull();
    expect(instanteDeFechaMX(null)).toBeNull();
    expect(instanteDeFechaMX("")).toBeNull();
    expect(instanteDeFechaMX("hoy")).toBeNull();
    expect(instanteDeFechaMX("15 mar. 2026 4:20:45 p. m.")).toBeNull();
  });
});

const CORTE = { nodoId: "caja1", fecha_inicio: "2026-11-28 11:36:42" };
const ARTICULOS = [{ id: "12300001" }] as unknown as VentaDeCorte["articulos"];

/** Venta de la caja del corte, con artículos, a la hora (de México) dada. */
function venta(horaMX: string, extra: Partial<VentaDeCorte> = {}): VentaDeCorte {
  const [h, mi] = horaMX.split(":").map(Number);
  return {
    nodoId: "caja1",
    montoCobro: "100",
    movimiento: "pagoEfectivo",
    articulos: ARTICULOS,
    fecha: `2026-11-28 ${horaMX}:00`,
    fechaISO: new Date(utc(2026, 11, 28, h! + 6, mi)).toISOString(),
    ...extra,
  };
}

describe("sumarVentasDeCorte", () => {
  it("suma por forma de pago las ventas de la caja desde que abrió", () => {
    const t = sumarVentasDeCorte(CORTE, [
      venta("12:00", { montoCobro: "300" }),
      venta("12:30", { montoCobro: "250", movimiento: "pagoTransferencia" }),
      venta("13:00", { montoCobro: "80", movimiento: "pagoTarjeta" }),
      venta("13:10", { montoCobro: "120.5" }),
    ]);
    expect(t).toEqual({ efectivo: 420.5, transferencia: 250, transferenciaSecundaria: 0, tarjeta: 80, total: 750.5, ventas: 4 });
  });

  it("reparte el pago dividido y cuenta su monto en el total", () => {
    const t = sumarVentasDeCorte(CORTE, [
      venta("12:00", {
        montoCobro: "500",
        movimiento: "pagoDividido",
        datosPagoDividido: { efectivo: "200", transferencia: "250", tarjeta: 50 },
      }),
      venta("12:05", { montoCobro: "90", movimiento: "pagoDividido" }),
    ]);
    expect(t).toEqual({ efectivo: 200, transferencia: 250, transferenciaSecundaria: 0, tarjeta: 50, total: 590, ventas: 2 });
  });

  it("deja fuera lo vendido antes de abrir el corte", () => {
    const t = sumarVentasDeCorte(CORTE, [
      venta("10:00", { montoCobro: "999" }),
      venta("11:36", { montoCobro: "999" }), // 11:36:00, 42 s antes de abrir
      venta("11:37", { montoCobro: "50" }),
    ]);
    expect(t.total).toBe(50);
    expect(t.ventas).toBe(1);
  });

  it("cuenta la venta hecha en el mismo segundo en que abrió", () => {
    const justo = new Date(utc(2026, 11, 28, 17, 36, 42)).toISOString();
    expect(sumarVentasDeCorte(CORTE, [venta("11:36", { fechaISO: justo })]).ventas).toBe(1);
  });

  it("deja fuera las ventas de otra caja y los documentos sin artículos", () => {
    const t = sumarVentasDeCorte(CORTE, [
      venta("12:00", { nodoId: "caja2", montoCobro: "700" }),
      venta("12:00", { articulos: undefined, montoCobro: "700" }),
      venta("12:00", { montoCobro: "10" }),
    ]);
    expect(t).toEqual({ efectivo: 10, transferencia: 0, transferenciaSecundaria: 0, tarjeta: 0, total: 10, ventas: 1 });
  });

  it("si la venta no trae fechaISO usa su fecha de México", () => {
    const t = sumarVentasDeCorte(CORTE, [
      venta("11:00", { fechaISO: undefined, montoCobro: "999" }),
      venta("12:00", { fechaISO: undefined, montoCobro: "40" }),
    ]);
    expect(t.total).toBe(40);
  });

  it("como la caja: una venta sin fecha legible sí se cuenta", () => {
    const t = sumarVentasDeCorte(CORTE, [
      venta("12:00", { fechaISO: undefined, fecha: "28 nov. 2026 9:00:00 a. m.", montoCobro: "30" }),
    ]);
    expect(t.total).toBe(30);
  });

  it("si el corte no trae inicio legible suma todo lo de su caja", () => {
    const t = sumarVentasDeCorte({ nodoId: "caja1", fecha_inicio: "" }, [venta("08:00"), venta("12:00")]);
    expect(t.total).toBe(200);
  });

  it("un monto que no es número vale 0 pero la venta se cuenta", () => {
    const t = sumarVentasDeCorte(CORTE, [venta("12:00", { montoCobro: "abc" })]);
    expect(t).toEqual({ efectivo: 0, transferencia: 0, transferenciaSecundaria: 0, tarjeta: 0, total: 0, ventas: 1 });
  });

  it("aparta lo pagado a la segunda cuenta dentro de transferencia", () => {
    const segunda = { cual: "secundaria" as const, banco: "BBVA", cuenta: "012180001234567891" };
    const primaria = { cual: "primaria" as const, banco: "STP", cuenta: "646180000000005651" };
    const t = sumarVentasDeCorte(CORTE, [
      venta("12:00", { montoCobro: "250", movimiento: "pagoTransferencia" }), // de antes: primaria
      venta("12:10", { montoCobro: "300", movimiento: "pagoTransferencia", cuentaTransferencia: primaria }),
      venta("12:20", { montoCobro: "400", movimiento: "pagoTransferencia", cuentaTransferencia: segunda }),
      // Solo cuenta si de verdad se pagó con transferencia.
      venta("12:30", { montoCobro: "50", movimiento: "pagoEfectivo", cuentaTransferencia: segunda }),
    ]);
    expect(t).toEqual({ efectivo: 50, transferencia: 950, transferenciaSecundaria: 400, tarjeta: 0, total: 1000, ventas: 4 });
  });

  it("sin ventas da ceros", () => {
    expect(sumarVentasDeCorte(CORTE, [])).toEqual({ efectivo: 0, transferencia: 0, transferenciaSecundaria: 0, tarjeta: 0, total: 0, ventas: 0 });
  });
});

describe("resumenDeCorte", () => {
  const abierto: Pick<Corte, "estado" | "fondoInicial" | "totalEfectivo" | "totalTransferencia" | "totalTarjeta" | "totalGeneral"> = {
    estado: "corte_enCurso",
    fondoInicial: "619",
    totalEfectivo: "0",
    totalTransferencia: "0",
    totalTarjeta: "0",
    totalGeneral: "0",
  };
  const vivo = { efectivo: 3293, transferencia: 5112, transferenciaSecundaria: 1000, tarjeta: 0, total: 8405, ventas: 11 };

  it("corte abierto: muestra lo que llevan sus ventas y el fondo aparte", () => {
    expect(resumenDeCorte(abierto, vivo)).toEqual({
      fondo: 619,
      efectivo: 3293,
      transferencia: 5112,
      transferenciaSecundaria: 1000,
      tarjeta: 0,
      total: 8405,
      esperado: 3912,
    });
  });

  it("corte abierto sin ventas leídas: solo se sabe el fondo", () => {
    expect(resumenDeCorte(abierto)).toEqual({
      fondo: 619,
      efectivo: 0,
      transferencia: 0,
      transferenciaSecundaria: 0,
      tarjeta: 0,
      total: 0,
      esperado: 619,
    });
    expect(resumenDeCorte(abierto, null).total).toBe(0);
  });

  it("corte cerrado: manda lo guardado, no las ventas", () => {
    const cerrado = {
      ...abierto,
      estado: "corte_finalizado" as const,
      totalEfectivo: "1500",
      totalTransferencia: "800",
      totalTransferenciaSecundaria: "300",
      totalTarjeta: "200",
      totalGeneral: "2500",
    };
    expect(resumenDeCorte(cerrado, vivo)).toEqual({
      fondo: 619,
      efectivo: 1500,
      transferencia: 800,
      transferenciaSecundaria: 300,
      tarjeta: 200,
      total: 2500,
      esperado: 2119,
    });
  });

  it("corte cerrado de antes (sin lo de la segunda cuenta): 0", () => {
    const viejo = { ...abierto, estado: "corte_finalizado" as const, totalTransferencia: "800" };
    expect(resumenDeCorte(viejo, vivo).transferenciaSecundaria).toBe(0);
    expect(resumenDeCorte({ ...viejo, totalTransferenciaSecundaria: "abc" }).transferenciaSecundaria).toBe(0);
  });

  it("un corte viejo sin fondo guardado lo toma como 0", () => {
    const viejo = { ...abierto, fondoInicial: undefined };
    expect(resumenDeCorte(viejo, vivo).fondo).toBe(0);
    expect(resumenDeCorte(viejo, vivo).esperado).toBe(3293);
    expect(resumenDeCorte({ ...abierto, fondoInicial: "abc" }).fondo).toBe(0);
  });
});

describe("avisoCorteYaAbierto", () => {
  it("dice desde qué hora está abierto y con qué fondo", () => {
    expect(
      avisoCorteYaAbierto({ fecha_inicio: "2026-11-30 12:13:24", fondoInicial: "743" }),
    ).toBe(
      "Esta caja ya tiene un corte abierto hoy (desde las 12:13, fondo $743). No se abrió otro.",
    );
  });

  it("acepta la hora sin segundos y de una cifra", () => {
    expect(avisoCorteYaAbierto({ fecha_inicio: "2026-11-30 9:05", fondoInicial: "0" })).toContain(
      "(desde las 9:05, fondo $0)",
    );
  });

  it("un corte viejo sin fondo guardado se avisa con fondo $0", () => {
    expect(
      avisoCorteYaAbierto({ fecha_inicio: "2026-11-30 08:00:00", fondoInicial: undefined }),
    ).toContain("(desde las 08:00, fondo $0)");
  });

  it("sin una hora que se entienda, avisa sin el detalle", () => {
    expect(avisoCorteYaAbierto({ fecha_inicio: "", fondoInicial: "50" })).toBe(
      "Esta caja ya tiene un corte abierto hoy. No se abrió otro.",
    );
  });
});
