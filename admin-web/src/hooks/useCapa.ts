import { useCallback, useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";

/**
 * Una ventana (foto, hoja, corrección) que también se cierra con el «atrás» del
 * teléfono, en vez de sacar a la persona de la página: abrirla agrega un paso al
 * historial y cerrarla lo quita.
 */
export function useCapa(nombre: string) {
  const navigate = useNavigate();
  const { pathname, search, state, key } = useLocation();
  const abierta = (state as { capa?: string } | null)?.capa === nombre;

  // Regresar tarda un instante: dos toques en «Cerrar» no deben regresar dos pasos.
  const cerrando = useRef(false);
  useEffect(() => {
    cerrando.current = false;
  }, [key]);

  // Al recargar la página, el historial sigue diciendo que está abierta.
  useEffect(() => {
    if (abierta) navigate(pathname + search, { replace: true, state: { ...state, capa: undefined } });
    // Solo al montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const abrir = useCallback(
    () => navigate(pathname + search, { state: { ...state, capa: nombre } }),
    [navigate, pathname, search, state, nombre],
  );
  const cerrar = useCallback(() => {
    if (!abierta || cerrando.current) return;
    cerrando.current = true;
    navigate(-1);
  }, [navigate, abierta]);

  return { abierta, abrir, cerrar };
}
