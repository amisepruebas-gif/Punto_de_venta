import { textoCobro, textoDiferencia, type Venta } from "@shared";

const formato = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/** «28 dic, 5:30 p.m.», en hora de México. Vacío si no es una fecha. */
export function fechaHoraMX(iso: string): string {
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? "" : formato.format(ms);
}

/** Las correcciones de una venta: cuánto era, en cuánto quedó, por qué, quién
 *  y cuándo. La primera parte de lo que registró la caja. */
export function CorreccionesDeVenta({ venta }: { venta: Pick<Venta, "correcciones"> }) {
  return (
    <ul className="space-y-1.5">
      {(venta.correcciones ?? []).map((c) => (
        <li key={c.id} className="leading-snug" data-correccion>
          <p className="tabular-nums">
            Era {textoCobro(c.antes)} → quedó en{" "}
            <span className="font-semibold">{textoCobro(c.ahora)}</span>
          </p>
          {c.diferencia && <p className="tabular-nums">{textoDiferencia(c.diferencia)}</p>}
          <p className="break-words">Motivo: {c.motivo}</p>
          <p className="break-words opacity-75">
            {c.por} · {fechaHoraMX(c.fechaISO)}
          </p>
        </li>
      ))}
    </ul>
  );
}
