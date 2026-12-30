import { useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { Eye, EyeOff, Minus, Plus } from "lucide-react";
import { MAX_PIEZAS_RENGLON } from "@shared";

export function Boton({
  suave = false,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { suave?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className={`flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 font-semibold transition active:scale-[0.98] disabled:opacity-50 ${
        suave ? "border border-borde bg-white text-tinta" : "bg-azul text-white"
      } ${className}`}
    />
  );
}

export function Campo({
  etiqueta,
  ayuda,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { etiqueta: string; ayuda?: ReactNode }) {
  const esClave = props.type === "password";
  const [ver, setVer] = useState(false);
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{etiqueta}</span>
      <span className="relative block">
        <input
          {...props}
          {...(esClave && { type: ver ? "text" : "password" })}
          // El teclado del teléfono pone mayúsculas y corrige: aquí estorba.
          {...(esClave && { autoCapitalize: "none", autoCorrect: "off", spellCheck: false })}
          className={`h-12 w-full rounded-xl border border-borde bg-white px-4 text-base outline-none focus:border-azul focus:ring-2 focus:ring-azul/20 ${
            esClave ? "pr-12" : ""
          }`}
        />
        {esClave && (
          <button
            type="button"
            onClick={() => setVer(!ver)}
            aria-label={ver ? "Ocultar contraseña" : "Ver contraseña"}
            className="absolute inset-y-0 right-0 px-3.5 text-gris"
          >
            {ver ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
          </button>
        )}
      </span>
      {ayuda && <span className="mt-1 block text-sm text-gris">{ayuda}</span>}
    </label>
  );
}

export function Aviso({ tipo = "error", children }: { tipo?: "error" | "nota"; children: ReactNode }) {
  if (!children) return null;
  return (
    <p
      role={tipo === "error" ? "alert" : "status"}
      className={`rounded-xl px-4 py-3 text-sm ${
        tipo === "error" ? "bg-[#fde8ea] text-[#8f1d2c]" : "bg-[#fff1cc] text-[#6b4400]"
      }`}
    >
      {children}
    </p>
  );
}

/** «Agregar» y, ya en el pedido, − cantidad +. La cantidad también se puede
 *  escribir. */
export function Cantidad({
  valor,
  onCambiar,
  nombre,
}: {
  valor: number;
  onCambiar: (n: number) => void;
  nombre: string;
}) {
  // Lo que se está escribiendo; borrarlo todo no lo quita hasta salirse.
  const [texto, setTexto] = useState<string | null>(null);
  if (valor === 0 && texto === null) {
    return (
      <Boton
        onClick={() => onCambiar(1)}
        aria-label={`Agregar ${nombre} al pedido`}
        className="!min-h-11 w-full !px-2"
      >
        <Plus className="h-4 w-4" /> Agregar
      </Boton>
    );
  }
  // En el iPhone el campo sigue activo al tocar − o +: ahí se ve lo nuevo.
  function mover(n: number) {
    setTexto(null);
    onCambiar(n);
  }
  const paso = "flex h-11 w-11 shrink-0 items-center justify-center text-azul active:bg-azul-suave";
  return (
    <div className="flex w-full items-center justify-between overflow-hidden rounded-xl border border-azul bg-white">
      <button
        type="button"
        onClick={() => mover(valor - 1)}
        aria-label={`Quitar una pieza de ${nombre}`}
        className={paso}
      >
        <Minus className="h-4 w-4" />
      </button>
      <input
        value={texto ?? String(valor)}
        inputMode="numeric"
        aria-label={`Piezas de ${nombre}`}
        onFocus={(e) => {
          setTexto(String(valor));
          e.target.select();
        }}
        onChange={(e) => {
          const t = e.target.value.replace(/\D/g, "").slice(0, String(MAX_PIEZAS_RENGLON).length);
          setTexto(t);
          if (Number(t) > 0) onCambiar(Number(t));
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        onBlur={() => {
          if (texto !== null && !Number(texto)) onCambiar(0);
          setTexto(null);
        }}
        className="h-11 w-full min-w-0 bg-transparent text-center text-base font-semibold text-azul outline-none"
      />
      <button
        type="button"
        onClick={() => mover(Math.min(valor + 1, MAX_PIEZAS_RENGLON))}
        aria-label={`Agregar una pieza de ${nombre}`}
        className={paso}
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}
