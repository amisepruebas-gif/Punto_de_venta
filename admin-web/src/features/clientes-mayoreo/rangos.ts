import { diaMX, msDeDiaMX } from "@shared";

/** Días "AAAA-MM-DD" (México), los dos incluidos; vacío = sin límite. */
export type RangoDias = { desde: string; hasta: string };

export type PresetRango = "todo" | "hoy" | "25d" | "mes" | "mesPasado";

export const PRESETS_RANGO: ReadonlyArray<{ id: PresetRango; etiqueta: string }> = [
  { id: "todo", etiqueta: "Todo" },
  { id: "hoy", etiqueta: "Hoy" },
  { id: "25d", etiqueta: "Últimos 25 días" },
  { id: "mes", etiqueta: "Este mes" },
  { id: "mesPasado", etiqueta: "Mes pasado" },
];

const DIA_MS = 86_400_000;

/** El día `n` días después (o antes, si es negativo). */
export function sumarDias(dia: string, n: number): string {
  return diaMX(msDeDiaMX(dia) + n * DIA_MS);
}

export function rangoDePreset(preset: PresetRango, hoy: string): RangoDias {
  const inicioMes = `${hoy.slice(0, 8)}01`;
  if (preset === "hoy") return { desde: hoy, hasta: hoy };
  if (preset === "25d") return { desde: sumarDias(hoy, -24), hasta: hoy };
  if (preset === "mes") return { desde: inicioMes, hasta: hoy };
  if (preset === "mesPasado") {
    const ultimo = sumarDias(inicioMes, -1);
    return { desde: `${ultimo.slice(0, 8)}01`, hasta: ultimo };
  }
  return { desde: "", hasta: "" };
}

/** Desde (incluido) y hasta (sin incluir) como `fechaISO`, para la consulta;
 *  null = sin límite de ese lado. */
export function limitesISO(r: RangoDias): { desde: string | null; hasta: string | null } {
  return {
    desde: r.desde ? new Date(msDeDiaMX(r.desde)).toISOString() : null,
    hasta: r.hasta ? new Date(msDeDiaMX(r.hasta) + DIA_MS).toISOString() : null,
  };
}
