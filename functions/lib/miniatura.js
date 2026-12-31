"use strict";
// ============================================================
// Fotos de artículos en chico (function `miniatura`)
// ============================================================
// Las originales miden 2400×2400 y pesan ~480 KB: en una pantalla con 50
// serían 25 MB. En chico pesan ~18 KB. Pruebas: test/miniatura.test.js
// ============================================================

/** Media pantalla de un teléfono, nítida. */
const LADO = 600;
const CALIDAD = 70;

/** "/mini/12300001_v-01-XYZ" → su foto en Storage. `null` si no es el nombre
 *  de una foto de artículo: nada más se puede pedir por aquí. */
function rutaDeFoto(path) {
  const m = /^\/mini\/([\w-]{1,80})$/.exec(path || "");
  return m && `media_web_new_version/articulos/${m[1]}.webp`;
}

function reducir(original) {
  // Se carga hasta que se usa: las demás functions no la necesitan.
  const sharp = require("sharp");
  return sharp(original)
      .rotate() // la endereza según la cámara
      .resize(LADO, LADO, {fit: "inside", withoutEnlargement: true})
      .webp({quality: CALIDAD})
      .toBuffer();
}

module.exports = {LADO, rutaDeFoto, reducir};
