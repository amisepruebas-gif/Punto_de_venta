import { describe, expect, it } from "vitest";
import { limitesISO, rangoDePreset } from "@/features/clientes-mayoreo/rangos";

describe("fechas del historial de un cliente", () => {
  it("los accesos rápidos incluyen el día de hoy", () => {
    expect(rangoDePreset("todo", "2026-12-28")).toEqual({ desde: "", hasta: "" });
    expect(rangoDePreset("hoy", "2026-12-28")).toEqual({ desde: "2026-12-28", hasta: "2026-12-28" });
    expect(rangoDePreset("25d", "2026-12-28")).toEqual({ desde: "2026-12-04", hasta: "2026-12-28" });
    expect(rangoDePreset("mes", "2026-12-28")).toEqual({ desde: "2026-12-01", hasta: "2026-12-28" });
  });

  it("el mes pasado va completo, también al cambiar de año", () => {
    expect(rangoDePreset("mesPasado", "2027-01-05")).toEqual({
      desde: "2026-12-01",
      hasta: "2026-12-31",
    });
    expect(rangoDePreset("mesPasado", "2026-03-31")).toEqual({
      desde: "2026-02-01",
      hasta: "2026-02-28",
    });
  });

  it("la consulta va de las 00:00 del primer día a las 00:00 del día que sigue (México)", () => {
    expect(limitesISO({ desde: "2026-12-28", hasta: "2026-12-28" })).toEqual({
      desde: "2026-12-28T06:00:00.000Z",
      hasta: "2026-12-29T06:00:00.000Z",
    });
    expect(limitesISO({ desde: "", hasta: "" })).toEqual({ desde: null, hasta: null });
  });
});
