import { describe, expect, it } from "vitest";
import { horaDe, nombreDeDia } from "@/lib/dias";
import { sinLeer } from "@/features/chat/sinLeer";

describe("nombre del día", () => {
  // Mediodía del jueves 31 de diciembre en México.
  const ahora = new Date("2026-12-31T18:00:00Z");

  it("hoy, ayer y los demás con su nombre", () => {
    expect(nombreDeDia("20261231", ahora)).toBe("Hoy");
    expect(nombreDeDia("2026-12-30", ahora)).toBe("Ayer");
    expect(nombreDeDia("2026-12-28", ahora)).toBe("Lunes 28 de diciembre");
  });

  it("dice el año si es otro", () => {
    expect(nombreDeDia("20250105", ahora)).toBe("Domingo 5 de enero de 2025");
  });

  it("en la noche de México sigue siendo hoy, aunque en el servidor ya sea mañana", () => {
    expect(nombreDeDia("2026-12-30", new Date("2026-12-31T05:59:00Z"))).toBe("Hoy");
    expect(nombreDeDia("2026-12-30", new Date("2026-12-31T06:00:00Z"))).toBe("Ayer");
  });

  it("lo que no es un día se queda igual", () => {
    expect(nombreDeDia("nada", ahora)).toBe("nada");
  });

  it("la hora es la de México", () => {
    expect(horaDe("2026-12-31T23:05:00Z")).toMatch(/^5:05\sp\.\s?m\.$/);
    expect(horaDe("")).toBe("");
  });
});

describe("mensajes sin leer", () => {
  const ultimoMensaje = {
    huella: "h2",
    textoPreview: "Hola",
    fechaISO: "2026-12-31T18:00:00.000Z",
    remitenteId: "nodo1",
    remitenteNombre: "Nodo 1",
  };
  const con = (mio?: { ultimaApertura: string; ultimoMensajeLeido?: string }) =>
    sinLeer({ ultimoMensaje, estadoPorMiembro: mio ? { yo: mio } : {} } as Parameters<typeof sinLeer>[0], "yo");

  it("nunca lo ha abierto, o lo abrió antes del mensaje", () => {
    expect(con()).toBe(true);
    expect(con({ ultimaApertura: "2026-12-31T17:59:00.000Z", ultimoMensajeLeido: "h1" })).toBe(true);
  });

  it("lo abrió después, o le llegó con el chat abierto", () => {
    expect(con({ ultimaApertura: "2026-12-31T18:00:01.000Z" })).toBe(false);
    expect(con({ ultimaApertura: "2026-12-31T17:00:00.000Z", ultimoMensajeLeido: "h2" })).toBe(false);
  });

  it("lo que escribió uno mismo y los chats vacíos no cuentan", () => {
    expect(sinLeer({ ultimoMensaje: { ...ultimoMensaje, remitenteId: "yo" }, estadoPorMiembro: {} }, "yo")).toBe(false);
    expect(sinLeer({ estadoPorMiembro: {} }, "yo")).toBe(false);
  });
});
