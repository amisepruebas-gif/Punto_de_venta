import { useEffect, useMemo, useState } from "react";
import { ymdMX } from "@shared";

const CADA_MS = 30_000;

function diaDeHoy(): string {
  const { y, m, d } = ymdMX();
  return `${y}-${m}-${d}`;
}

/**
 * El día de hoy en México (año, mes y día sin ceros, como van en las rutas),
 * que cambia solo cuando cambia el día.
 *
 * La caja puede pasar días abierta en la tablet sin recargarse: lo que es
 * «de hoy» no puede calcularse una sola vez al cargar. Se revisa cada medio
 * minuto y al volver a la app (una tablet dormida no corre relojes).
 */
export function useDiaMX(): { y: string; m: string; d: string } {
  const [dia, setDia] = useState(diaDeHoy);

  useEffect(() => {
    // Con el mismo día React no vuelve a pintar.
    const revisar = () => setDia(diaDeHoy());
    revisar();
    const reloj = window.setInterval(revisar, CADA_MS);
    document.addEventListener("visibilitychange", revisar);
    window.addEventListener("focus", revisar);
    return () => {
      window.clearInterval(reloj);
      document.removeEventListener("visibilitychange", revisar);
      window.removeEventListener("focus", revisar);
    };
  }, []);

  return useMemo(() => {
    const [y = "", m = "", d = ""] = dia.split("-");
    return { y, m, d };
  }, [dia]);
}
