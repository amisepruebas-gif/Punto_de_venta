import { useEffect, useState } from "react";
import { ymdPaddedMX } from "@shared";

/** El día de hoy en México («2026-12-31»). Cambia solo: en el teléfono la página
 *  se queda abierta varios días sin recargarse. */
export function useHoy(): string {
  const [hoy, setHoy] = useState(() => ymdPaddedMX());
  useEffect(() => {
    const revisar = () => setHoy(ymdPaddedMX());
    const cada = setInterval(revisar, 60_000);
    document.addEventListener("visibilitychange", revisar);
    return () => {
      clearInterval(cada);
      document.removeEventListener("visibilitychange", revisar);
    };
  }, []);
  return hoy;
}
