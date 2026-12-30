import { ref, uploadBytes } from "firebase/storage";
import { storage } from "@/firebase/config";
import { rutaFotoCatalogo, type TamanoFotoCatalogo } from "@shared";

/**
 * Fotos del catálogo: de cada una se guardan dos tamaños, la grande (al abrir
 * el modelo) y la mini (en las carpetas y los pedidos).
 */
const LADO: Record<TamanoFotoCatalogo, number> = { grande: 1400, mini: 480 };
/** Las reglas de Storage no dejan pasar de 2 MB. */
const MAX_BYTES = 1.9 * 1024 * 1024;

function reducir(origen: ImageBitmap | HTMLCanvasElement, lado: number): HTMLCanvasElement {
  const escala = Math.min(1, lado / Math.max(origen.width, origen.height));
  const lienzo = document.createElement("canvas");
  lienzo.width = Math.max(1, Math.round(origen.width * escala));
  lienzo.height = Math.max(1, Math.round(origen.height * escala));
  const ctx = lienzo.getContext("2d");
  if (!ctx) throw new Error("El navegador no pudo preparar la foto");
  // Lo transparente queda en blanco: así se ve igual en todos lados.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, lienzo.width, lienzo.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(origen, 0, 0, lienzo.width, lienzo.height);
  return lienzo;
}

function aBlob(lienzo: HTMLCanvasElement, tipo: string, calidad: number): Promise<Blob | null> {
  return new Promise((listo) => lienzo.toBlob(listo, tipo, calidad));
}

async function comprimir(lienzo: HTMLCanvasElement): Promise<Blob> {
  for (const calidad of [0.82, 0.7, 0.55]) {
    let blob = await aBlob(lienzo, "image/webp", calidad);
    // Safari no hace WebP: va en JPEG.
    if (blob && blob.type !== "image/webp") blob = await aBlob(lienzo, "image/jpeg", calidad);
    if (blob && blob.size <= MAX_BYTES) return blob;
  }
  throw new Error("La foto pesa demasiado");
}

async function abrir(archivo: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(archivo);
  } catch {
    throw new Error(
      /\.hei[cf]$/i.test(archivo.name) || /hei[cf]/.test(archivo.type)
        ? "Es una foto HEIC de iPhone: guárdala como JPG"
        : "No es una imagen que se pueda abrir",
    );
  }
}

/** Prepara y sube una foto; devuelve su id. La de una carpeta solo lleva mini. */
export async function subirFotoCatalogo(
  negocioId: string,
  archivo: File,
  tamanos: readonly TamanoFotoCatalogo[] = ["grande", "mini"],
): Promise<string> {
  const bitmap = await abrir(archivo);
  let grande: HTMLCanvasElement;
  try {
    grande = reducir(bitmap, LADO.grande);
  } finally {
    bitmap.close();
  }
  const id = crypto.randomUUID();
  await Promise.all(
    tamanos.map(async (t) => {
      const blob = await comprimir(t === "grande" ? grande : reducir(grande, LADO.mini));
      await uploadBytes(ref(storage, rutaFotoCatalogo(negocioId, id, t)), blob, {
        contentType: blob.type,
        // El id cambia con cada foto: el navegador la puede guardar para siempre.
        cacheControl: "public, max-age=31536000, immutable",
      });
    }),
  );
  return id;
}

// ---------- Archivos elegidos o soltados ----------

/** `ruta` lleva sus carpetas: "Animales/Gatos/gato.png". */
export type ArchivoSubir = { archivo: File; ruta: string };

const RE_IMAGEN = /\.(jpe?g|png|webp|gif|bmp|avif|hei[cf])$/i;
/** Deja fuera lo que no es foto (Thumbs.db, .DS_Store, un PDF). */
const esImagen = (f: File) =>
  (f.type.startsWith("image/") || RE_IMAGEN.test(f.name)) && !f.name.startsWith(".");

export function deInput(archivos: FileList | null): ArchivoSubir[] {
  return [...(archivos ?? [])]
    .filter(esImagen)
    .map((archivo) => ({ archivo, ruta: archivo.webkitRelativePath || archivo.name }));
}

async function deEntrada(entrada: FileSystemEntry, ruta: string): Promise<ArchivoSubir[]> {
  if (entrada.isFile) {
    const archivo = await new Promise<File>((si, no) =>
      (entrada as FileSystemFileEntry).file(si, no),
    );
    return esImagen(archivo) ? [{ archivo, ruta: ruta + archivo.name }] : [];
  }
  const lector = (entrada as FileSystemDirectoryEntry).createReader();
  const dentro: ArchivoSubir[] = [];
  // Entrega de 100 en 100: hay que pedir hasta que ya no dé nada.
  for (;;) {
    const parte = await new Promise<FileSystemEntry[]>((si, no) => lector.readEntries(si, no));
    if (parte.length === 0) return dentro;
    for (const e of parte) dentro.push(...(await deEntrada(e, `${ruta}${entrada.name}/`)));
  }
}

/** Lo que se soltó encima, con las carpetas y lo que traen dentro. */
export async function deSoltado(datos: DataTransfer): Promise<ArchivoSubir[]> {
  // Las entradas se piden antes de esperar nada: después ya no están.
  const entradas = [...datos.items].map((i) => i.webkitGetAsEntry?.() ?? null);
  if (entradas.some((e) => e === null)) return deInput(datos.files);
  const partes = await Promise.all(entradas.map((e) => deEntrada(e!, "")));
  return partes.flat();
}
