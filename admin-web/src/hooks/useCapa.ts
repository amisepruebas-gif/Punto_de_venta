import { useCallback, useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";

/**
 * Una ventana (foto, hoja, corrección) que también se cierra con el «atrás» del
 * teléfono, en vez de sacar a la persona de la página: abrirla agrega un paso al
 * historial y cerrarla lo quita.
 *
 * Si desde la ventana se abre otra página, `recordar` antes de irse: al regresar
 * con «atrás» sigue abierta y `recuerdo` trae lo que se guardó.
 */
export function useCapa<Recuerdo = unknown>(nombre: string) {
  const navigate = useNavigate();
  const { pathname, search, state, key } = useLocation();
  const abierta = (state as { capa?: string } | null)?.capa === nombre;
  const recuerdo = abierta ? (state as { recuerdo?: Recuerdo }).recuerdo : undefined;

  // Regresar tarda un instante: dos toques en «Cerrar» no deben regresar dos pasos.
  const cerrando = useRef(false);
  useEffect(() => {
    cerrando.current = false;
  }, [key]);

  // Al recargar la página, el historial sigue diciendo que está abierta.
  useEffect(() => {
    if (abierta && recuerdo === undefined) {
      navigate(pathname + search, { replace: true, state: { ...state, capa: undefined } });
    }
    // Solo al montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const abrir = useCallback(
    () =>
      navigate(pathname + search, { state: { ...state, capa: nombre, recuerdo: undefined } }),
    [navigate, pathname, search, state, nombre],
  );
  const recordar = useCallback(
    (r: Recuerdo) =>
      navigate(pathname + search, { replace: true, state: { ...state, recuerdo: r } }),
    [navigate, pathname, search, state],
  );
  const cerrar = useCallback(() => {
    if (!abierta || cerrando.current) return;
    cerrando.current = true;
    navigate(-1);
  }, [navigate, abierta]);

  return { abierta, abrir, cerrar, recuerdo, recordar };
}
