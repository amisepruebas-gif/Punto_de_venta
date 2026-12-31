import { FotoArticulo } from "./FotoArticulo";

/**
 * Miniatura de la foto de un artículo (o de una de sus variaciones). Sin
 * foto, un recuadro con ícono del mismo tamaño: así toda mención de un
 * artículo lleva su imagen y las filas no brincan.
 */
export function Miniatura({
  url,
  alt,
  size = 40,
}: {
  url?: string;
  alt: string;
  size?: number;
}) {
  return (
    <FotoArticulo
      url={url}
      alt={alt}
      style={{ width: size, height: size }}
      className="shrink-0 rounded-md border"
    />
  );
}
