import { useState, type CSSProperties } from "react";
import { Package } from "lucide-react";
import { parseStorageUrl } from "@shared";
import { cn } from "@/lib/utils";

const FOTO = /\/o\/media_web_new_version%2Farticulos%2F([\w-]+)\.webp$/;

/**
 * Dirección de la foto en chico (~18 KB; la original pesa ~480 KB y mide
 * 2400×2400). La hace la function `miniatura` y la guarda la CDN de Hosting.
 * `?v=` cambia cuando se reemplaza la foto. Lo que no es una foto de artículo
 * se queda con su dirección.
 */
export function urlMiniatura(url: string): string {
  const partes = parseStorageUrl(url);
  const nombre = partes && FOTO.exec(partes.canonicalPath)?.[1];
  return nombre ? `/mini/${nombre}?v=${partes.token ?? ""}` : url;
}

/**
 * Foto de un artículo o de una variación, para verla en chico. Si la miniatura
 * no se puede, sale la foto completa. Sin foto, un recuadro.
 */
export function FotoArticulo({
  url,
  alt,
  className,
  style,
}: {
  url?: string;
  alt: string;
  className?: string;
  style?: CSSProperties;
}) {
  const [sinMini, setSinMini] = useState<string>();
  if (!url) {
    return (
      <span
        aria-hidden
        style={style}
        className={cn(
          "flex items-center justify-center bg-muted text-muted-foreground/40",
          className,
        )}
      >
        <Package className="h-1/2 max-h-8 w-1/2 max-w-8" />
      </span>
    );
  }
  return (
    <img
      src={sinMini === url ? url : urlMiniatura(url)}
      onError={() => setSinMini(url)}
      alt={alt}
      loading="lazy"
      decoding="async"
      draggable={false}
      style={style}
      className={cn("bg-muted object-cover", className)}
    />
  );
}
