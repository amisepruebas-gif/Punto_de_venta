import { describe, expect, it } from "vitest";
import {
  aCapturada,
  armarCuentasTransferencia,
  cuentaAMostrar,
  cuentaDeVenta,
  cuentasParaCobrar,
  errorCuentasCapturadas,
  pagadaASecundaria,
  textoCuentaDeVenta,
  tieneCuenta,
  type CuentaCapturada,
  type DatosTransferencia,
} from "@shared";

const STP: DatosTransferencia = {
  banco: "STP / Mercadopago",
  cuenta: "646180000000005651",
  titular: "Amise",
};
const BBVA: DatosTransferencia = {
  banco: "BBVA",
  cuenta: "012180001234567891",
  titular: "Amise",
  referencia: "TIENDA",
};
const VIEJA: DatosTransferencia = { banco: "SANTANDER", cuenta: "5579 0900 4256 7371", titular: "V" };

describe("tieneCuenta", () => {
  it("sirve solo con CLABE o número", () => {
    expect(tieneCuenta(STP)).toBe(true);
    expect(tieneCuenta({ ...STP, cuenta: "   " })).toBe(false);
    expect(tieneCuenta(undefined)).toBe(false);
    expect(tieneCuenta(null)).toBe(false);
    expect(tieneCuenta({ banco: "X" } as unknown as DatosTransferencia)).toBe(false);
  });
});

describe("cuentasParaCobrar", () => {
  it("usa las del negocio, aunque la sucursal tenga la suya", () => {
    const c = cuentasParaCobrar(
      { cuentasTransferencia: { primaria: STP, secundaria: BBVA } },
      { datosTransferencia: VIEJA },
    );
    expect(c).toEqual({ primaria: STP, secundaria: BBVA });
  });

  it("mientras el negocio no tenga cuentas, la de la sucursal es la primaria", () => {
    expect(cuentasParaCobrar({}, { datosTransferencia: VIEJA })).toEqual({
      primaria: VIEJA,
      secundaria: null,
    });
    expect(cuentasParaCobrar(null, null)).toEqual({ primaria: null, secundaria: null });
  });

  it("si el negocio ya las guardó (aunque vacías) no vuelve a la de la sucursal", () => {
    expect(
      cuentasParaCobrar({ cuentasTransferencia: {} }, { datosTransferencia: VIEJA }),
    ).toEqual({ primaria: null, secundaria: null });
  });

  it("ignora una cuenta sin número", () => {
    const c = cuentasParaCobrar(
      { cuentasTransferencia: { primaria: STP, secundaria: { ...BBVA, cuenta: "" } } },
      null,
    );
    expect(c.secundaria).toBeNull();
  });
});

describe("cuentaAMostrar", () => {
  const dos = { primaria: STP, secundaria: BBVA };

  it("muestra la primaria hasta que el cajero pide la segunda", () => {
    expect(cuentaAMostrar(dos, false)).toEqual({ cual: "primaria", datos: STP });
    expect(cuentaAMostrar(dos, true)).toEqual({ cual: "secundaria", datos: BBVA });
  });

  it("sin segunda cuenta sigue en la primaria", () => {
    expect(cuentaAMostrar({ primaria: STP, secundaria: null }, true)).toEqual({
      cual: "primaria",
      datos: STP,
    });
  });

  it("si solo hay segunda, muestra esa", () => {
    expect(cuentaAMostrar({ primaria: null, secundaria: BBVA }, false)).toEqual({
      cual: "secundaria",
      datos: BBVA,
    });
  });

  it("sin cuentas no hay nada que mostrar", () => {
    expect(cuentaAMostrar({ primaria: null, secundaria: null }, true)).toBeNull();
  });
});

describe("cuentaDeVenta y textoCuentaDeVenta", () => {
  it("la venta guarda cuál, banco y número", () => {
    expect(cuentaDeVenta({ cual: "secundaria", datos: { ...BBVA, banco: " BBVA " } })).toEqual({
      cual: "secundaria",
      banco: "BBVA",
      cuenta: "012180001234567891",
    });
  });

  it("se nombra sin enseñar la cuenta completa", () => {
    expect(textoCuentaDeVenta({ cual: "secundaria", banco: "BBVA", cuenta: "012180001234567891" })).toBe(
      "Segunda cuenta · BBVA ••7891",
    );
    expect(textoCuentaDeVenta({ cual: "primaria", banco: "", cuenta: "5579 0900 4256 7371" })).toBe(
      "Cuenta primaria · ••7371",
    );
    expect(textoCuentaDeVenta({ cual: "primaria", banco: "", cuenta: "" })).toBe("Cuenta primaria");
  });

  it("pagadaASecundaria solo con transferencia a la segunda", () => {
    const segunda = { cual: "secundaria" as const, banco: "BBVA", cuenta: "1" };
    expect(pagadaASecundaria({ movimiento: "pagoTransferencia", cuentaTransferencia: segunda })).toBe(true);
    expect(
      pagadaASecundaria({ movimiento: "pagoTransferencia", cuentaTransferencia: { ...segunda, cual: "primaria" } }),
    ).toBe(false);
    expect(pagadaASecundaria({ movimiento: "pagoTransferencia" })).toBe(false);
    expect(pagadaASecundaria({ movimiento: "pagoEfectivo", cuentaTransferencia: segunda })).toBe(false);
  });
});

describe("captura en admin", () => {
  const vacia: CuentaCapturada = { banco: "", cuenta: "", titular: "", referencia: "" };
  const p: CuentaCapturada = { banco: "STP", cuenta: "6461 8000 0000 005651", titular: "Amise", referencia: "" };
  const s: CuentaCapturada = { banco: "BBVA", cuenta: "012180001234567891", titular: "", referencia: " TIENDA " };

  it("aCapturada llena el formulario (o lo deja vacío)", () => {
    expect(aCapturada(BBVA)).toEqual({
      banco: "BBVA",
      cuenta: "012180001234567891",
      titular: "Amise",
      referencia: "TIENDA",
    });
    expect(aCapturada(undefined)).toEqual(vacia);
  });

  it("acepta las dos bien capturadas, o las dos vacías", () => {
    expect(errorCuentasCapturadas(p, s)).toBeNull();
    expect(errorCuentasCapturadas(p, vacia)).toBeNull();
    expect(errorCuentasCapturadas(vacia, vacia)).toBeNull();
  });

  it("pide número, solo dígitos y de 10 a 18", () => {
    expect(errorCuentasCapturadas({ ...p, cuenta: "" }, vacia)).toMatch(/Falta la CLABE.*primaria/);
    expect(errorCuentasCapturadas(p, { ...s, cuenta: "0121-8000-ABC" })).toMatch(/solo números/);
    expect(errorCuentasCapturadas(p, { ...s, cuenta: "123456789" })).toMatch(/de 10 a 18/);
    expect(errorCuentasCapturadas(p, { ...s, cuenta: "1234567890123456789" })).toMatch(/de 10 a 18/);
  });

  it("pide el banco", () => {
    expect(errorCuentasCapturadas(p, { ...s, banco: " " })).toMatch(/Falta el banco de la segunda/);
  });

  it("no deja segunda sin primaria ni las dos iguales", () => {
    expect(errorCuentasCapturadas(vacia, s)).toBe("Primero captura la cuenta primaria.");
    expect(errorCuentasCapturadas(p, { ...s, cuenta: "646180000000005651" })).toBe(
      "La segunda cuenta es igual a la primaria.",
    );
  });

  it("arma lo que se guarda, sin vacíos", () => {
    expect(armarCuentasTransferencia(p, s)).toEqual({
      primaria: { banco: "STP", cuenta: "6461 8000 0000 005651", titular: "Amise" },
      secundaria: { banco: "BBVA", cuenta: "012180001234567891", titular: "", referencia: "TIENDA" },
    });
    expect(armarCuentasTransferencia(p, vacia)).toEqual({
      primaria: { banco: "STP", cuenta: "6461 8000 0000 005651", titular: "Amise" },
    });
    expect(armarCuentasTransferencia(vacia, vacia)).toEqual({});
  });
});
