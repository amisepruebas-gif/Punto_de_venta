"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const sharp = require("sharp");
const {LADO, rutaDeFoto, reducir} = require("../lib/miniatura");

test("solo se piden fotos de artículos", () => {
  assert.equal(rutaDeFoto("/mini/12300001"), "media_web_new_version/articulos/12300001.webp");
  assert.equal(rutaDeFoto("/mini/12300001_v-64-G7b"),
      "media_web_new_version/articulos/12300001_v-64-G7b.webp");
  for (const p of [undefined, "", "/", "/mini/", "/mini/a/b", "/mini/..", "/mini/../chat/x",
    "/mini/%2e%2e%2fchat", "/mini/a.webp", "/otra/12300001", "/mini/" + "a".repeat(81)]) {
    assert.equal(rutaDeFoto(p), null, String(p));
  }
});

test("la reduce sin deformarla y sin agrandar las chicas", async () => {
  const foto = (width, height) => sharp({
    create: {width, height, channels: 3, noise: {type: "gaussian", mean: 128, sigma: 20}},
  }).webp({quality: 90}).toBuffer();
  const medir = async (w, h) => {
    const m = await sharp(await reducir(await foto(w, h))).metadata();
    return [m.format, m.width, m.height];
  };
  assert.deepEqual(await medir(2400, 2400), ["webp", LADO, LADO]);
  assert.deepEqual(await medir(1600, 800), ["webp", LADO, LADO / 2]);
  assert.deepEqual(await medir(200, 120), ["webp", 200, 120]);
});

test("un archivo que no es imagen se rechaza", async () => {
  await assert.rejects(reducir(Buffer.from("no soy una foto")));
});
