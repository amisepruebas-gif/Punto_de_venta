import { describe, expect, it } from "vitest";
import {
  DIVISION_VACIA,
  accionRecuperacionClip,
  datosDeDivision,
  desgloseVenta,
  llevaTransferencia,
  montoTarjetaDe,
  pagadaASecundaria,
  partesDePago,
  ponerResto,
  renglonesPagoDividido,
  resolverDivision,
  sumarVentasDeCorte,
  textoPagoDividido,
  ventaSinDescuentoConEfectivo,
  type CobroClip,
  type DivisionCapturada,
} from "@shared";

const con = { conTarjeta: true, comisionPct: 0 };
const div = (x: Partial<DivisionCapturada>): DivisionCapturada => ({ ...DIVISION_VACIA, ...x });

describe("resolverDivision", () => {
  it("vacío: falta todo", () => {
    const r = resolverDivision(DIVISION_VACIA, 500, con);
    expect(r.faltan).toBe(500);
    expect(r.error).toBe("Faltan $500 por repartir");
  });

  it("completo en dos o tres formas se puede cobrar", () => {
    const dos = resolverDivision(div({ efectivo: "200", tarjeta: "300" }), 500, con);
    expect(dos).toMatchObject({ error: null, faltan: 0, sobran: 0, montoPago: 500, cambio: 0 });
    const tres = resolverDivision(div({ efectivo: "100", tarjeta: "250", transferencia: "150" }), 500, con);
    expect(tres.error).toBeNull();
  });

  it("de más, de menos o en una sola forma no se cobra", () => {
    expect(resolverDivision(div({ efectivo: "300", tarjeta: "300" }), 500, con).error).toBe("Te pasaste por $100");
    expect(resolverDivision(div({ efectivo: "100", tarjeta: "300" }), 500, con).error).toBe("Faltan $100 por repartir");
    expect(resolverDivision(div({ efectivo: "500" }), 500, con).error).toMatch(/dos formas/);
  });

  it("efectivo recibido: cambio, y no alcanza", () => {
    const r = resolverDivision(div({ efectivo: "150", transferencia: "350", recibido: "200" }), 500, con);
    expect(r).toMatchObject({ error: null, recibido: 200, cambio: 50, montoPago: 550 });
    const falta = resolverDivision(div({ efectivo: "150", transferencia: "350", recibido: "100" }), 500, con);
    expect(falta.error).toBe("Faltan $50 de efectivo por recibir");
    // Lo recibido no cuenta si ya no hay parte en efectivo.
    const sinEf = resolverDivision(div({ tarjeta: "150", transferencia: "350", recibido: "200" }), 500, con);
    expect(sinEf).toMatchObject({ recibido: 0, cambio: 0, montoPago: 500, error: null });
  });

  it("sin terminal vinculada la tarjeta no cuenta", () => {
    const r = resolverDivision(div({ efectivo: "200", tarjeta: "300" }), 500, { ...con, conTarjeta: false });
    expect(r.tarjeta).toBe(0);
    expect(r.error).toBe("Faltan $300 por repartir");
  });

  it("la comisión es solo sobre la parte de tarjeta", () => {
    const r = resolverDivision(div({ efectivo: "200", tarjeta: "300" }), 500, { conTarjeta: true, comisionPct: 0.04 });
    expect(r).toMatchObject({ comision: 12, tarjetaConComision: 312, montoPago: 512, error: null });
  });

  it("centavos sin errores de redondeo", () => {
    const r = resolverDivision(div({ efectivo: "0.1", tarjeta: "0.2" }), 0.3, con);
    expect(r.error).toBeNull();
    expect(resolverDivision(div({ efectivo: "33.33", transferencia: "66.67" }), 100, con).error).toBeNull();
  });

  it("texto que no es número o negativo cuenta como 0", () => {
    expect(resolverDivision(div({ efectivo: "-100", tarjeta: "abc" }), 500, con).faltan).toBe(500);
  });
});

describe("ponerResto", () => {
  it("completa lo que falta en esa forma y reemplaza lo que tenía", () => {
    expect(ponerResto(div({ efectivo: "200" }), "tarjeta", 500, con).tarjeta).toBe("300");
    expect(ponerResto(div({ efectivo: "200", tarjeta: "900" }), "tarjeta", 500, con).tarjeta).toBe("300");
    expect(ponerResto(div({ efectivo: "500" }), "tarjeta", 500, con).tarjeta).toBe("");
    expect(ponerResto(div({ efectivo: "33.33" }), "transferencia", 100, con).transferencia).toBe("66.67");
  });
  it("sin terminal ignora lo escrito en tarjeta", () => {
    expect(ponerResto(div({ tarjeta: "300" }), "efectivo", 500, { conTarjeta: false }).efectivo).toBe("500");
  });
});

// Artículos $500: $150 efectivo (recibe $200), $250 tarjeta (+$10), $100 transferencia.
const r = resolverDivision(
  div({ efectivo: "150", tarjeta: "250", transferencia: "100", recibido: "200" }),
  500,
  { conTarjeta: true, comisionPct: 0.04 },
);
const segunda = { cual: "secundaria" as const, banco: "BBVA", cuenta: "012180001234567891" };
const venta = {
  movimiento: "pagoDividido" as const,
  montoCobro: "500",
  montoPago: String(r.montoPago),
  cambio: String(r.cambio),
  comicion: String(r.comision),
  statusComision: "con comision",
  datosPagoDividido: datosDeDivision(r) as Record<string, unknown>,
  cuentaTransferencia: segunda,
};

describe("la venta de pago dividido", () => {
  it("lo entregado menos cambio y comisión es lo cobrado", () => {
    expect(venta.montoPago).toBe("560");
    expect(r.montoPago - r.cambio - r.comision).toBe(500);
  });

  it("a la terminal va solo la tarjeta con su comisión", () => {
    expect(montoTarjetaDe(venta)).toBe(260);
    expect(montoTarjetaDe({ movimiento: "pagoTarjeta", montoPago: "416" })).toBe(416);
    const cobro = { estado: "aprobado", montoCentavos: 26000 } as CobroClip;
    expect(accionRecuperacionClip("terminal", cobro, { montoPago: String(montoTarjetaDe(venta)) })).toBe("terminar-venta");
  });

  it("el corte reparte cada parte y aparta la segunda cuenta", () => {
    expect(partesDePago(venta)).toEqual({ efectivo: 150, tarjeta: 250, transferencia: 100, transferenciaSecundaria: 100 });
    const t = sumarVentasDeCorte({ nodoId: "c1", fecha_inicio: "" }, [{ ...venta, nodoId: "c1", articulos: [] }]);
    expect(t).toMatchObject({ efectivo: 150, tarjeta: 250, transferencia: 100, transferenciaSecundaria: 100, total: 500 });
  });

  it("segunda cuenta solo si el reparto trae transferencia", () => {
    const sin = { ...venta, datosPagoDividido: { efectivo: "250", tarjeta: "250", transferencia: "0" } };
    expect(llevaTransferencia(venta)).toBe(true);
    expect(pagadaASecundaria(venta)).toBe(true);
    expect(llevaTransferencia(sin)).toBe(false);
    expect(pagadaASecundaria(sin)).toBe(false);
  });

  it("ticket: renglones, comisión y texto corto", () => {
    expect(renglonesPagoDividido(venta)).toEqual([
      { etiqueta: "Efectivo", monto: 150 },
      { etiqueta: "Tarjeta", monto: 260 },
      { etiqueta: "Transferencia", monto: 100 },
      { etiqueta: "Efectivo recibido", monto: 200 },
      { etiqueta: "Cambio", monto: 50 },
    ]);
    expect(renglonesPagoDividido({ movimiento: "pagoEfectivo", montoPago: "5", cambio: "0" })).toEqual([]);
    expect(textoPagoDividido(venta)).toBe("Efectivo $150 + Tarjeta $260 + Transferencia $100");
    expect(desgloseVenta(venta)).toMatchObject({ total: 500, comision: 10, totalConComision: 510 });
  });

  it("si falla el cashback ya cobrada la tarjeta, la diferencia va al efectivo sin perder la transferencia", () => {
    const x = ventaSinDescuentoConEfectivo({ ...venta, descuentoPuntos: "40" }, "cashback");
    expect(x.montoCobro).toBe("540");
    expect(x.datosPagoDividido).toEqual({ efectivo: "190", tarjeta: "250", transferencia: "100" });
    expect(x.cambio).toBe("50");
    expect(montoTarjetaDe(x)).toBe(260);
    expect(Number(x.montoPago) - Number(x.cambio) - Number(x.comicion)).toBe(540);
  });
});
