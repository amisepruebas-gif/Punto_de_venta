import { MessageCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  pesosClienteEspecial,
  telefonoLegible,
  textoSemaforo,
  type ColorSemaforo,
  type EstadoCliente,
  type SemaforoCliente,
} from "@shared";

const PUNTO: Record<ColorSemaforo, string> = {
  verde: "bg-emerald-500",
  amarillo: "bg-yellow-400",
  naranja: "bg-orange-500",
  rojo: "bg-red-600",
};

export function PuntoSemaforo({ color, className }: { color: ColorSemaforo; className?: string }) {
  return (
    <span
      role="img"
      aria-label={`Semáforo ${color}`}
      data-color={color}
      className={cn("inline-block h-3 w-3 shrink-0 rounded-full", PUNTO[color], className)}
    />
  );
}

/** ● 18 días sin venir */
export function Semaforo({ s }: { s: SemaforoCliente }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <PuntoSemaforo color={s.color} />
      {textoSemaforo(s)}
    </span>
  );
}

/** «De valor», o «Dejó de ser de valor» si lo era hace poco. */
export function EtiquetaValor({ e }: { e: EstadoCliente }) {
  if (!e.valor.deValor && !e.valor.dejoDeSerlo) return null;
  return (
    <span
      data-valor={e.valor.deValor ? "si" : "dejo"}
      className={cn(
        "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium",
        e.valor.deValor ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900",
      )}
    >
      {e.valor.deValor ? "De valor" : "Dejó de ser de valor"}
    </span>
  );
}

/** Lo que compra cada 25 días, en pesos cerrados: es un promedio. */
export function pesosPromedio(e: EstadoCliente): string {
  return pesosClienteEspecial(Math.round(e.valor.promedioCentavos / 100) * 100);
}

/** «Compra $4,200 cada 25 días». */
export function textoPromedio(e: EstadoCliente): string {
  return `Compra ${pesosPromedio(e)} cada 25 días`;
}

/** Su celular; al tocarlo se abre su chat de WhatsApp. */
export function CelularWhatsApp({ telefono }: { telefono: string }) {
  return (
    <a
      href={`https://wa.me/52${telefono}`}
      target="_blank"
      rel="noreferrer"
      title="Abrir su chat de WhatsApp"
      className="inline-flex items-center gap-1 tabular-nums underline-offset-2 hover:underline"
    >
      <MessageCircle className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
      {telefonoLegible(telefono)}
    </a>
  );
}
