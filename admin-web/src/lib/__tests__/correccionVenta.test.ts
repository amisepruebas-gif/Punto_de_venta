import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import {
  cobroDeVenta,
  cobroRegistrado,
  corregidasDeCorte,
  diferenciaDeVenta,
  partesDePago,
  planearCorreccion,
  resumenDeCorte,
  sumarVentasDeCorte,
  textoCambioEnCorte,
  textoCobro,
  textoDiferencia,
  ventaEnCorte,
  type Corte,
  type CorreccionCapturada,
  type FormaDePago,
  type Venta,
} from "@shared";

// El servidor tiene copia a mano del plan: aquí se compara que los dos den lo
// mismo, para que lo que admin ve antes de guardar sea lo que queda.
const servidor = createRequire(import.meta.url)("../../../../functions/lib/correccionVenta.js");

const PRIMARIA = { cual: "primaria" as const, banco: "STP", cuenta: "646180000000005651" };
const SEGUNDA = { cual: "secundaria" as const, banco: "BBVA", cuenta: "012180001234567891" };

/** Venta de $100 en efectivo, pagada con un billete de $200. */
const venta = (extra: Partial<Venta> = {}): Venta => ({
  ventaId: "v1",
  numeroDeVenta: "12",
  id_registro: "2026 12 28",
  huella: "h",
  enTurno: "Ana",
  montoCobro: "100",
  montoPago: "200",
  cambio: "100",
  movimiento: "pagoEfectivo",
  articulos: [{ id: "00000000", cantidad: "1", precio: "100", nombrePublico: "Pedido", descripcion: "" }],
  apartado: "0",
  fecha: "2026-12-28 13:05:09",
  fechaISO: "2026-12-28T19:05:09.300Z",
  negocioId: "amise",
  nodoId: "caja1",
  sucursalId: "S1",
  ...extra,
});
const captura = (extra: Partial<CorreccionCapturada> = {}): CorreccionCapturada => ({
  efectivo: 0,
  tarjeta: 0,
  transferencia: 0,
  motivo: "Ya habían dado anticipo",
  ...extra,
});
const ANTICIPO = { diferencia: { tipo: "anticipo" as const, forma: "transferencia" as const } };

/** La venta ya corregida, como la deja la function. */
function corregida(v: Venta, c: CorreccionCapturada): Venta {
  const p = planearCorreccion(v, c);
  if (p.error !== null) throw new Error(p.error);
  const { datosPagoDividido: _d, comicion: _c, statusComision: _s, cuentaTransferencia: _t, ...resto } = v;
  return {
    ...resto,
    ...p.ahora,
    corregida: true,
    correcciones: [
      ...(v.correcciones ?? []),
      {
        id: `c${v.correcciones?.length ?? 0}`,
        fechaISO: "2026-12-29T01:00:00.000Z",
        por: "admin",
        motivo: c.motivo,
        antes: cobroDeVenta(v),
        ahora: p.ahora,
        ...(p.diferencia ? { diferencia: p.diferencia } : {}),
      },
    ],
  };
}

describe("corrección de una venta", () => {
  it("el caso del dueño: $100 en efectivo que eran $50 y un anticipo por transferencia", () => {
    const v = corregida(venta(), captura({ efectivo: 50, ...ANTICIPO }));
    expect(v.montoCobro).toBe("50");
    expect(textoCobro(cobroRegistrado(v))).toBe("$100 en efectivo");
    expect(textoCobro(v)).toBe("$50 en efectivo");
    expect(textoDiferencia(diferenciaDeVenta(v)!)).toBe(
      "Anticipo de otro día: $50 por transferencia (no suma aquí)",
    );
  });

  it("escribe cada forma de pago", () => {
    expect(textoCobro(corregida(venta(), captura({ efectivo: 20, tarjeta: 30.5, transferencia: 49.5 })))).toBe(
      "$20 en efectivo + $49.50 por transferencia + $30.50 con tarjeta",
    );
    expect(textoCobro(corregida(venta(), captura({ diferencia: { tipo: "error" } })))).toBe("$0");
    expect(textoDiferencia({ tipo: "error", monto: "1250" })).toBe("No se cobró: $1,250 (error)");
  });

  it("dice qué cambia en el corte", () => {
    const cambio = (c: CorreccionCapturada) => textoCambioEnCorte(venta(), corregida(venta(), c));
    expect(cambio(captura({ efectivo: 50, ...ANTICIPO }))).toBe("$50 menos en efectivo");
    expect(cambio(captura({ efectivo: 20, transferencia: 80 }))).toBe(
      "$80 menos en efectivo, $80 más por transferencia",
    );
    expect(cambio(captura({ efectivo: 100, tarjeta: 12.5 }))).toBe("$12.50 más con tarjeta");
    expect(textoCambioEnCorte(venta(), venta())).toBe("");
  });

  it("el servidor calcula exactamente lo mismo", () => {
    const ventas = [
      venta(),
      venta({ montoCobro: "82.5", montoPago: "100", cambio: "17.5" }),
      venta({ movimiento: "pagoTransferencia" }),
      venta({ movimiento: "pagoTransferencia", cuentaTransferencia: SEGUNDA }),
      venta({ movimiento: "pagoTarjeta", montoPago: "104", comicion: "4", statusComision: "con comision" }),
      venta({ movimiento: "pagoTarjeta", montoPago: "100", comicion: "0", statusComision: "sin comision" }),
      venta({
        movimiento: "pagoDividido",
        datosPagoDividido: { efectivo: "20", tarjeta: "50", transferencia: "30" },
        comicion: "2",
        statusComision: "con comision",
        cuentaTransferencia: PRIMARIA,
      }),
      venta({ movimiento: "pagoDividido" }),
      corregida(venta(), captura({ efectivo: 50, ...ANTICIPO })),
      corregida(venta({ movimiento: "pagoTransferencia", cuentaTransferencia: SEGUNDA }), captura({ efectivo: 100 })),
    ];
    const montos = [0, 30, 50, 82.5, 100, 130, -1, 10.005, Number.NaN];
    const diferencias: CorreccionCapturada["diferencia"][] = [
      undefined,
      { tipo: "error" },
      { tipo: "anticipo" },
      { tipo: "anticipo", forma: "efectivo" },
    ];
    let casos = 0;
    let guardables = 0;
    for (const v of ventas)
      for (const efectivo of montos)
        for (const tarjeta of [0, 25, 50, 100])
          for (const transferencia of [0, 30, 100])
            for (const diferencia of diferencias)
              for (const cuentaTransferencia of [undefined, PRIMARIA, SEGUNDA])
                for (const motivo of ["Anticipo", " "]) {
                  const c = { efectivo, tarjeta, transferencia, motivo, diferencia, cuentaTransferencia };
                  const aqui = planearCorreccion(v, c);
                  expect(servidor.planearCorreccion(v, c)).toEqual(aqui);
                  casos++;
                  if (aqui.error === null) {
                    guardables++;
                    // Lo que queda repartido es lo que se escribió.
                    const p = partesDePago(aqui.ahora);
                    expect([p.efectivo, p.tarjeta, p.transferencia]).toEqual([efectivo, tarjeta, transferencia]);
                    expect(Number(aqui.ahora.montoCobro)).toBeCloseTo(efectivo + tarjeta + transferencia, 9);
                  }
                }
    expect(casos).toBe(ventas.length * montos.length * 4 * 3 * 4 * 3 * 2);
    expect(guardables).toBeGreaterThan(3000);
  });
});

describe("la corrección en los cortes", () => {
  const abierto = { nodoId: "caja1", estado: "corte_enCurso", fecha_inicio: "2026-12-28 10:00:00" } as Corte;
  const cerrado = { ...abierto, estado: "corte_finalizado", fecha_fin: "2026-12-28 18:30:00" } as Corte;
  const a = (hora: string) => venta({ fecha: `2026-12-28 ${hora}`, fechaISO: new Date(`2026-12-28T${hora}.400-06:00`).toISOString() });

  it("el corte abierto suma lo corregido y no el anticipo", () => {
    const v = corregida(venta(), captura({ efectivo: 50, ...ANTICIPO }));
    const t = sumarVentasDeCorte(abierto, [v, venta({ ventaId: "v2", montoCobro: "30" })]);
    expect([t.efectivo, t.transferencia, t.total, t.ventas]).toEqual([80, 0, 80, 2]);
    expect(resumenDeCorte({ ...abierto, fondoInicial: "200" } as Corte, t).esperado).toBe(280);
  });

  it("sabe qué ventas son de cada corte, igual que el servidor", () => {
    const horas: Array<[string, boolean, boolean]> = [
      ["09:59:59", false, false],
      ["10:00:00", true, true],
      ["18:30:00", true, true],
      ["18:30:01", true, false],
    ];
    for (const [hora, enAbierto, enCerrado] of horas) {
      expect([hora, ventaEnCorte(abierto, a(hora)), ventaEnCorte(cerrado, a(hora))]).toEqual([hora, enAbierto, enCerrado]);
      expect(servidor.corteDeLaVenta(cerrado, a(hora))).toBe(enCerrado ? "cerrado" : null);
      expect(servidor.corteDeLaVenta(abierto, a(hora))).toBe(enAbierto ? "abierto" : null);
    }
    expect(ventaEnCorte(abierto, { ...a("12:00:00"), nodoId: "caja2" })).toBe(false);
    const sinFecha = venta({ fecha: "28 dic", fechaISO: "" });
    expect([ventaEnCorte(abierto, sinFecha), ventaEnCorte(cerrado, sinFecha)]).toEqual([true, false]);
  });

  it("lista solo las corregidas de ese corte, por hora", () => {
    const c = (hora: string, id: string) => ({ ...corregida(a(hora), captura({ efectivo: 50, ...ANTICIPO })), ventaId: id });
    const lista = corregidasDeCorte(cerrado, [c("17:00:00", "tarde"), a("12:00:00"), c("11:00:00", "temprano"), c("19:00:00", "fuera")]);
    expect(lista.map((v) => v.ventaId)).toEqual(["temprano", "tarde"]);
  });

  it("el corte cerrado que corrige el servidor da lo mismo que volver a sumar sus ventas", () => {
    const formas: Array<Record<FormaDePago, number>> = [
      { efectivo: 50, tarjeta: 0, transferencia: 0 },
      { efectivo: 0, tarjeta: 0, transferencia: 100 },
      { efectivo: 40, tarjeta: 20, transferencia: 40 },
      { efectivo: 0, tarjeta: 0, transferencia: 0 },
    ];
    const guardado = (t: ReturnType<typeof sumarVentasDeCorte>) => ({
      totalEfectivo: t.efectivo.toFixed(0),
      totalTransferencia: t.transferencia.toFixed(0),
      totalTransferenciaSecundaria: t.transferenciaSecundaria.toFixed(0),
      totalTarjeta: t.tarjeta.toFixed(0),
      totalGeneral: t.total.toFixed(0),
    });
    const otras = [venta({ ventaId: "v2", montoCobro: "300" }), venta({ ventaId: "v3", montoCobro: "80", movimiento: "pagoTarjeta" })];
    for (const f of formas) {
      const antes = venta();
      const despues = corregida(antes, captura({ ...f, cuentaTransferencia: SEGUNDA, diferencia: { tipo: "error" } }));
      const corte = { ...cerrado, ...guardado(sumarVentasDeCorte(abierto, [antes, ...otras])) };
      const { alCerrar, ...totales } = servidor.corteCorregido(corte, cobroDeVenta(antes), cobroDeVenta(despues));
      expect(totales).toEqual(guardado(sumarVentasDeCorte(abierto, [despues, ...otras])));
      expect(alCerrar.totalEfectivo).toBe("400");
    }
  });
});
