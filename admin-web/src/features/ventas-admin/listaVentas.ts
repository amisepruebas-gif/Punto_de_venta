import type { Venta } from "@shared";

export type RangoPreset = "hoy" | "7d" | "30d" | "custom";

const DIAS_ATRAS = { hoy: 0, "7d": 6, "30d": 29 };

/** De cuándo a cuándo se piden las ventas. `de` y `a` son los días elegidos a mano
 *  («2026-12-31»): uno a medio escribir no cuenta, y al revés se voltean. */
export function rangoFechas(preset: RangoPreset, hoy: string, de: string, a: string) {
  if (preset === "custom") {
    const [desde = hoy, hasta = desde] = [de, a].filter((d) => d > "2020").sort();
    // Con la hora: una fecha sola se lee en otra zona y empieza la tarde anterior.
    return { desde: new Date(`${desde}T00:00:00`), hasta: new Date(`${hasta}T23:59:59.999`) };
  }
  const desde = new Date(`${hoy}T00:00:00`);
  desde.setDate(desde.getDate() - DIAS_ATRAS[preset]);
  return { desde, hasta: null };
}

/** El día de una venta en México: «2026-12-31». */
export const diaDe = (v: Pick<Venta, "fecha">): string => v.fecha.slice(0, 10);

/** Cuántas ventas y cuánto dinero hubo cada día. */
export function totalesPorDia(ventas: Pick<Venta, "fecha" | "montoCobro">[]) {
  const dias = new Map<string, { ventas: number; total: number }>();
  for (const v of ventas) {
    const dia = dias.get(diaDe(v)) ?? { ventas: 0, total: 0 };
    dia.ventas += 1;
    dia.total += Number(v.montoCobro) || 0;
    dias.set(diaDe(v), dia);
  }
  return dias;
}

/** Lo que lleva una venta, juntando los renglones del mismo nombre:
 *  «Llavero ×20», «Pin taco». */
export function queSeVendio(v: Pick<Venta, "articulos">): string[] {
  const piezas = new Map<string, number>();
  for (const a of v.articulos) {
    const nombre = (a.nombrePublico || a.descripcion || "Artículo").trim();
    piezas.set(nombre, (piezas.get(nombre) ?? 0) + (Number(a.cantidad) || 0));
  }
  return [...piezas].map(([nombre, n]) => (n > 1 ? `${nombre} ×${n}` : nombre));
}
