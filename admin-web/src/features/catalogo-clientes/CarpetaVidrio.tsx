import "@shared/carpeta-vidrio.css";

/**
 * La carpeta de vidrio como la ve el cliente: tres fotos de adentro asomadas,
 * o la imagen que se le puso, y su nombre abajo.
 */
export function CarpetaVidrio({
  nombre,
  detalle,
  imagen,
  fotos,
}: {
  nombre: string;
  detalle?: string;
  imagen?: string | null;
  fotos: readonly string[];
}) {
  return (
    <span className="cv">
      <span className="cv-forma">
        {imagen ? (
          <img className="cv-fondo" src={imagen} alt="" loading="lazy" draggable={false} />
        ) : (
          fotos.map((f) => (
            <img key={f} className="cv-foto" src={f} alt="" loading="lazy" draggable={false} />
          ))
        )}
        <span className="cv-frente">
          <span className="cv-nombre">{nombre}</span>
          {detalle && <span className="cv-detalle">{detalle}</span>}
        </span>
      </span>
    </span>
  );
}
