/**
 * Carpeta de vidrio: se asoman tres fotos de lo que tiene dentro, o la imagen
 * que le puso la tienda. Su estilo está en shared/src/carpeta-vidrio.css.
 */
export function CarpetaVidrio({
  nombre,
  detalle,
  imagen,
  fotos,
}: {
  nombre: string;
  detalle: string;
  imagen?: string | null;
  fotos: readonly string[];
}) {
  return (
    <span className="cv">
      <span className="cv-forma">
        {imagen ? (
          <img className="cv-fondo" src={imagen} alt="" loading="lazy" />
        ) : (
          fotos.map((f) => <img key={f} className="cv-foto" src={f} alt="" loading="lazy" />)
        )}
        <span className="cv-frente">
          <span className="cv-nombre">{nombre}</span>
          <span className="cv-detalle">{detalle}</span>
        </span>
      </span>
    </span>
  );
}
