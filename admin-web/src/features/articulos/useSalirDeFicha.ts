import { useLocation, useNavigate } from "react-router-dom";

/** `state` de una ficha que se abrió desde los resultados de una búsqueda. */
export const DESDE_BUSQUEDA = { desdeBusqueda: true };

/**
 * Al terminar con la ficha de un artículo (guardar, cancelar, borrar): a los
 * resultados, donde iban, si se abrió desde una búsqueda; si no, a la lista.
 */
export function useSalirDeFicha() {
  const navigate = useNavigate();
  const { state } = useLocation();
  const haciaResultados = !!(state as { desdeBusqueda?: boolean } | null)?.desdeBusqueda;
  return {
    haciaResultados,
    salir: (opciones?: { replace: boolean }) =>
      haciaResultados ? navigate(-1) : navigate("/articulos", opciones),
  };
}
