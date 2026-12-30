// Pruebas de ../storage.rules contra el emulador de Storage.
//
// Correr (desde la RAÍZ del repo; usa el firebase.json de la raíz):
//   npx firebase emulators:exec --project demo-test --only storage "node rules-test/storage.test.mjs"
// emulators:exec le pasa al proceso dónde quedó el emulador; no hay puerto fijo.
//
// REGLAS=<archivo> prueba otra versión de las reglas (p. ej. la de main).
// Los casos esperan lo que hacen las reglas de ESTA rama, así que con otras
// reglas los casos que fallan son justo lo que cambia entre las dos.
// DETALLE=1 muestra el error de cada caso que falla.
//
// Qué cubre: cada rol real (con sus claims) contra cada ruta del bucket y
// cada operación del SDK: leer (metadatos), listar, subir, reemplazar (subir
// encima), cambiar metadatos y borrar. Más el tipo y el tamaño de lo que se
// sube, y el flujo real de cada app (subir y luego pedir la URL).
//
// Los casos van uno por uno: con varios a la vez el emulador pierde
// respuestas y la prueba se queda colgada.
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} from "@firebase/rules-unit-testing";
import {
  ref,
  uploadBytes,
  getMetadata,
  getDownloadURL,
  updateMetadata,
  list,
  deleteObject,
} from "firebase/storage";
import { readFileSync } from "node:fs";

const ARCHIVO_REGLAS = process.env.REGLAS || new URL("../storage.rules", import.meta.url);
const RULES = readFileSync(ARCHIVO_REGLAS, "utf8");
const NID = "amise";
const OTRO = "otro";

const env = await initializeTestEnvironment({
  projectId: "demo-test",
  storage: { rules: RULES },
});

// Roles reales con sus claims (los que ponen las Cloud Functions).
const CLAIMS = {
  anon: null, // sin sesión: chat de escritorio GOMU v1.6.2, la tienda, internet
  sinRol: {}, // cuenta de Google sin claims (p. ej. GOMU web)
  revocado: { role: "revocado" },
  vendedor: { role: "vendedor", negocioId: NID },
  nodo: { role: "nodo", negocioId: NID, sucursalId: "suc1", nodoId: "n1" },
  nodoOtro: { role: "nodo", negocioId: OTRO, sucursalId: "s9", nodoId: "n9" },
  colaborador: { role: "colaborador", negocioId: NID, colaboradorId: "c1" },
  mercancia: { role: "mercancia", negocioId: NID, sucursalId: "suc1", mercanciaUid: "m1" },
  admin: { role: "admin", negocioId: NID },
  adminOtro: { role: "admin", negocioId: OTRO },
  superadmin: { role: "superadmin" }, // sin negocioId
  // Teléfonos que entraron por un enlace de lote (function canjearEnlaceLote).
  enlaceFotos: {
    role: "enlace", negocioId: NID, enlaceId: "F1", tipo: "recibir", gen: 0,
    resurtidoId: "LOTE1", sucursalId: "suc1", vence: Date.now() + 30 * 60_000,
  },
  enlaceFotosVencido: {
    role: "enlace", negocioId: NID, enlaceId: "F2", tipo: "recibir", gen: 0,
    resurtidoId: "LOTE1", sucursalId: "suc1", vence: Date.now() - 1000,
  },
  enlaceArmar: {
    role: "enlace", negocioId: NID, enlaceId: "E1", tipo: "armar", gen: 0,
    letra: "A", vence: 4102444800000,
  },
};
const ROLES = Object.keys(CLAIMS);

// Un Storage por rol. El SDK reintenta hasta 10 min si el servidor responde
// con error; aquí un error debe salir rápido.
const STORAGE = Object.fromEntries(
  ROLES.map((r) => {
    const c = CLAIMS[r] === null
      ? env.unauthenticatedContext()
      : env.authenticatedContext(`uid-${r}`, CLAIMS[r]);
    const s = c.storage(); // versión compat: los tiempos se cambian con setters
    s.setMaxUploadRetryTime(3000);
    s.setMaxOperationRetryTime(3000);
    return [r, s];
  }),
);
const en = (r, path) => ref(STORAGE[r], path);

const TODOS = ROLES;
const NADIE = [];
const STAFF = ["mercancia", "admin", "adminOtro", "superadmin"];
const CHAT_AMISE = ["nodo", "colaborador", "admin", "superadmin"];
const ADMIN_AMISE = ["admin", "superadmin"];
const CHAT_OTRO = ["nodoOtro", "adminOtro", "superadmin"];
const ADMIN_OTRO = ["adminOtro", "superadmin"];
// Fotos de lotes: las ven admin, la caja y mercancía del negocio. Subirlas
// (con el nombre obligado) se prueba aparte, en la sección 5.
const LOTES_AMISE = ["nodo", "mercancia", "admin", "superadmin"];
const LOTES_OTRO = ["nodoOtro", "adminOtro", "superadmin"];
const deLotes = (ven, admins) => ({
  get: ven, list: ven, create: NADIE, encima: NADIE, update: NADIE, delete: admins,
});

const BYTES = new Uint8Array([82, 73, 70, 70, 0, 0, 0, 0, 87, 69, 66, 80]);
const WEBP = { contentType: "image/webp" };
const MB = 1024 * 1024;

// get = leer · list = listar · create = subir · encima = subir sobre uno que
// ya existe (en Storage también es create) · update = cambiar metadatos ·
// delete = borrar.
const soloLeer = { get: TODOS, list: NADIE, create: NADIE, encima: NADIE, update: NADIE, delete: NADIE };
const cerrado = { get: NADIE, list: NADIE, create: NADIE, encima: NADIE, update: NADIE, delete: NADIE };
const deArticulos = { get: TODOS, list: STAFF, create: STAFF, encima: STAFF, update: STAFF, delete: STAFF };
// Catálogo en línea: las fotos se ven por su nombre (la página del cliente no
// tiene sesión de Firebase); lo demás, solo admin de ese negocio.
const deCatalogo = (admins) => ({
  get: TODOS, list: admins, create: admins, encima: admins, update: admins, delete: admins,
});
const deChat = (miembros, admins) => ({
  get: miembros, list: miembros, create: miembros, encima: miembros, update: miembros, delete: admins,
});

// Quién puede qué, por ruta. Así deben quedar las reglas de esta rama.
const ZONAS = [
  { nombre: "imágenes de artículos", base: "media_web_new_version/articulos", ...deArticulos },
  { nombre: "imágenes de artículos (subcarpeta)", base: "media_web_new_version/articulos/sub", ...deArticulos },
  { nombre: "media/articulos (GOMU web)", base: "media/articulos", ...deArticulos },
  { nombre: "catálogo en línea de amise", base: `catalogo_media_web_new_version/${NID}`, ...deCatalogo(ADMIN_AMISE) },
  { nombre: "catálogo en línea de otro negocio", base: `catalogo_media_web_new_version/${OTRO}`, ...deCatalogo(ADMIN_OTRO) },
  { nombre: "catálogo en línea con subcarpeta de más", base: `catalogo_media_web_new_version/${NID}/sub`, ...soloLeer },
  { nombre: "chat nuevo de amise (grupo del nodo)", base: `chat_media_web_new_version/${NID}/n1`, ...deChat(CHAT_AMISE, ADMIN_AMISE) },
  { nombre: "chat nuevo de amise (chat directo)", base: `chat_media_web_new_version/${NID}/a1__c1`, ...deChat(CHAT_AMISE, ADMIN_AMISE) },
  { nombre: "chat nuevo de otro negocio", base: `chat_media_web_new_version/${OTRO}/n9`, ...deChat(CHAT_OTRO, ADMIN_OTRO) },
  { nombre: "chat nuevo con subcarpeta de más", base: `chat_media_web_new_version/${NID}/n1/sub`, ...cerrado },
  { nombre: "chat_media (escritorio GOMU v1.6.2, cerrado)", base: "chat_media/chat1", ...cerrado },
  { nombre: "mensajes_media (chat viejo)", base: `mensajes_media/${NID}`, ...cerrado },
  { nombre: "fotos de lotes de amise", base: `lotes_media_web_new_version/${NID}/LOTE1`, ...deLotes(LOTES_AMISE, ADMIN_AMISE) },
  { nombre: "fotos de lotes de otro negocio", base: `lotes_media_web_new_version/${OTRO}/LOTE9`, ...deLotes(LOTES_OTRO, ADMIN_OTRO) },
  { nombre: "fotos de lotes con subcarpeta de más", base: `lotes_media_web_new_version/${NID}/LOTE1/sub`, ...cerrado },
  { nombre: "fotos de lotes sin lote", base: `lotes_media_web_new_version/${NID}`, ...cerrado },
  { nombre: "carpeta vieja con ID", base: "4Zv-EZe", ...soloLeer },
  { nombre: "fotos_articulos (vieja)", base: "fotos_articulos", ...soloLeer },
  { nombre: "media/mensajes (Android viejo)", base: "media/mensajes/2026", ...soloLeer },
  { nombre: "otra carpeta en media_web_new_version", base: "media_web_new_version/otra-carpeta", ...soloLeer },
  { nombre: "uploads (nadie la usa)", base: "uploads", ...soloLeer },
  { nombre: "raíz del bucket", base: "", ...soloLeer },
];

let n = 0;
const nuevo = (base, ext = "webp") => {
  const archivo = `${String(++n).padStart(4, "0")}.${ext}`;
  return base ? `${base}/${archivo}` : archivo;
};

async function sembrar(path, bytes = BYTES, meta = WEBP) {
  await env.withSecurityRulesDisabled(async (c) => {
    await uploadBytes(ref(c.storage(), path), bytes, meta);
  });
}

const OPERACIONES = {
  get: { verbo: "lee", hacer: async (r, base) => {
    const p = nuevo(base);
    await sembrar(p);
    return getMetadata(en(r, p));
  } },
  list: { verbo: "lista", hacer: async (r, base) => {
    await sembrar(nuevo(base));
    return list(en(r, base), { maxResults: 5 });
  } },
  create: { verbo: "sube", hacer: (r, base) => uploadBytes(en(r, nuevo(base)), BYTES, WEBP) },
  encima: { verbo: "reemplaza (sube encima)", hacer: async (r, base) => {
    const p = nuevo(base);
    await sembrar(p);
    return uploadBytes(en(r, p), BYTES, WEBP);
  } },
  update: { verbo: "cambia metadatos", hacer: async (r, base) => {
    const p = nuevo(base);
    await sembrar(p);
    return updateMetadata(en(r, p), { customMetadata: { prueba: "1" } });
  } },
  delete: { verbo: "borra", hacer: async (r, base) => {
    const p = nuevo(base);
    await sembrar(p);
    return deleteObject(en(r, p));
  } },
};

let ok = 0;
const fallas = [];
const LIMITE_MS = 30000;
async function caso(nombre, fn) {
  let reloj;
  const tope = new Promise((_, rechazar) => {
    reloj = setTimeout(() => rechazar(new Error(`tardó más de ${LIMITE_MS / 1000} s`)), LIMITE_MS);
  });
  try {
    await Promise.race([fn(), tope]);
    ok++;
  } catch (e) {
    fallas.push(nombre);
    if (process.env.DETALLE) console.error(`  ${nombre}: ${e && e.message}`);
  } finally {
    clearTimeout(reloj);
  }
}
const debe = (puede, fn) => (puede ? assertSucceeds(fn()) : assertFails(fn()));
const inicio = Date.now();
const avance = (que) => console.error(`[${((Date.now() - inicio) / 1000).toFixed(1)} s] ${que}`);

// --- 1. La matriz: cada rol × cada ruta × cada operación ---
for (const z of ZONAS) {
  avance(z.nombre);
  for (const [op, { verbo, hacer }] of Object.entries(OPERACIONES)) {
    for (const r of ROLES) {
      const puede = z[op].includes(r);
      await caso(`${r} ${puede ? "SÍ" : "NO"} ${verbo} en ${z.nombre}`, () =>
        debe(puede, () => hacer(r, z.base)),
      );
    }
  }
}

// --- 2. Qué se sube: tipo y tamaño ---
avance("tipo y tamaño");
const ART = "media_web_new_version/articulos";
const CHAT = `chat_media_web_new_version/${NID}/n1`;
for (const r of ["admin", "mercancia", "superadmin"]) {
  await caso(`${r} SÍ sube JPEG y PNG a artículos`, async () => {
    await assertSucceeds(uploadBytes(en(r, nuevo(ART, "jpg")), BYTES, { contentType: "image/jpeg" }));
    await assertSucceeds(uploadBytes(en(r, nuevo(ART, "png")), BYTES, { contentType: "image/png" }));
  });
  await caso(`${r} NO sube algo que no es imagen a artículos`, () =>
    assertFails(uploadBytes(en(r, nuevo(ART, "txt")), BYTES, { contentType: "text/plain" })),
  );
  await caso(`${r} NO sube imagen de 5 MB o más a artículos`, () =>
    assertFails(uploadBytes(en(r, nuevo(ART)), new Uint8Array(5 * MB), WEBP)),
  );
  await caso(`${r} NO reemplaza una imagen de artículo con algo que no es imagen`, async () => {
    const p = nuevo(ART);
    await sembrar(p);
    await assertFails(uploadBytes(en(r, p), BYTES, { contentType: "application/pdf" }));
  });
}
await caso("admin SÍ sube a media/articulos (GOMU web) en JPEG", () =>
  assertSucceeds(uploadBytes(en("admin", nuevo("media/articulos", "jpg")), BYTES, { contentType: "image/jpeg" })),
);
const CATALOGO = `catalogo_media_web_new_version/${NID}`;
await caso("admin SÍ sube una foto de casi 2 MB al catálogo", () =>
  assertSucceeds(uploadBytes(en("admin", nuevo(CATALOGO)), new Uint8Array(2 * MB - 1), WEBP)),
);
await caso("admin NO sube una foto de 2 MB o más al catálogo", () =>
  assertFails(uploadBytes(en("admin", nuevo(CATALOGO)), new Uint8Array(2 * MB), WEBP)),
);
await caso("admin NO sube algo que no es imagen al catálogo", () =>
  assertFails(uploadBytes(en("admin", nuevo(CATALOGO, "pdf")), BYTES, { contentType: "application/pdf" })),
);
for (const r of ["nodo", "admin", "colaborador"]) {
  await caso(`${r} NO sube algo que no es imagen al chat nuevo`, () =>
    assertFails(uploadBytes(en(r, nuevo(CHAT, "pdf")), BYTES, { contentType: "application/pdf" })),
  );
  await caso(`${r} NO sube imagen de 5 MB o más al chat nuevo`, () =>
    assertFails(uploadBytes(en(r, nuevo(CHAT)), new Uint8Array(5 * MB), WEBP)),
  );
}
await caso("nodo SÍ sube imagen de casi 5 MB al chat nuevo", () =>
  assertSucceeds(uploadBytes(en("nodo", nuevo(CHAT)), new Uint8Array(5 * MB - 1), WEBP)),
);
// chat_media quedó cerrado: ningún tipo de archivo, con o sin sesión.
for (const r of ["anon", "colaborador", "admin", "superadmin"]) {
  await caso(`${r} NO sube ningún tipo de archivo a chat_media`, async () => {
    for (const [ext, tipo] of [
      ["pdf", "application/pdf"],
      ["rar", "application/x-rar-compressed"],
      ["bin", "application/octet-stream"],
      ["png", "image/png"],
    ]) {
      await assertFails(uploadBytes(en(r, nuevo("chat_media/chat1", ext)), BYTES, { contentType: tipo }));
    }
    await assertFails(uploadBytes(en(r, nuevo("chat_media", "png")), BYTES, { contentType: "image/png" }));
  });
}

// --- 3. El flujo real de cada app: subir y luego pedir la URL ---
avance("flujos de cada app");
const flujos = [
  ["admin", "admin-web: imagen de artículo", `${ART}/12300001.webp`, true],
  ["superadmin", "admin-web: imagen de subvariación", `${ART}/12300001_v-01-XYZ.webp`, true],
  ["mercancia", "mercancia-web: imagen de artículo", `${ART}/12300002.webp`, true],
  ["nodo", "nodo-web: imagen al chat de su nodo", `${CHAT}/huella1.webp`, true],
  ["admin", "admin-web: imagen al chat de un nodo", `${CHAT}/huella2.webp`, true],
  ["admin", "admin-web: imagen a un chat directo", `chat_media_web_new_version/${NID}/a1__c1/huella3.webp`, true],
  ["superadmin", "admin-web (superadmin): imagen al chat", `${CHAT}/huella4.webp`, true],
  ["colaborador", "GOMU escritorio v2 (en desarrollo): imagen al chat nuevo", `${CHAT}/huella5.webp`, true],
  ["anon", "GOMU escritorio v1.6.2 (sin sesión): archivo a chat_media (cerrado)", "chat_media/chat1/1771972083028_wjtx.png", false],
  ["colaborador", "GOMU escritorio v2 hoy: archivo a chat_media (cerrado)", "chat_media/chat1/1771972083029_abcd.png", false],
  ["admin", "GOMU web con cuenta de admin: imagen de artículo", "media/articulos/123.webp", true],
  ["sinRol", "GOMU web con cuenta sin claims: imagen de artículo", "media/articulos/124.webp", false],
  ["anon", "GOMU escritorio v1.6.2 (sin sesión): imagen de artículo", "media/articulos/125.webp", false],
  ["nodoOtro", "nodo de otro negocio: imagen al chat de amise", `${CHAT}/huella6.webp`, false],
];
for (const [r, nombre, p, puede] of flujos) {
  await caso(`${puede ? "SÍ" : "NO"}: ${nombre}`, () =>
    debe(puede, async () => {
      await uploadBytes(en(r, p), BYTES, WEBP);
      return getDownloadURL(en(r, p));
    }),
  );
}

// --- 4. Lo ya publicado (4-nov): nadie de fuera borra imágenes de artículos ---
for (const r of ["anon", "sinRol", "nodo", "colaborador", "revocado"]) {
  await caso(`${r} NO borra imágenes de artículos aunque tenga la URL`, async () => {
    const p = nuevo(ART);
    await sembrar(p);
    await assertFails(deleteObject(en(r, p)));
  });
}

// --- 5. Fotos de lotes: solo el enlace de fotos, de su lote y con nombre fijo ---
avance("fotos de lotes");
const LOTE = `lotes_media_web_new_version/${NID}/LOTE1`;
const JPG = { contentType: "image/jpeg" };
const mia = (n, ext = "webp") => `${LOTE}/uid-enlaceFotos_${n}.${ext}`;
await caso("enlace de fotos SÍ sube la foto 00 de su lote (WebP)", () =>
  assertSucceeds(uploadBytes(en("enlaceFotos", mia("00")), BYTES, WEBP)),
);
await caso("enlace de fotos SÍ sube la foto 29 de su lote (JPG)", () =>
  assertSucceeds(uploadBytes(en("enlaceFotos", mia("29", "jpg")), BYTES, JPG)),
);
await caso("enlace de fotos SÍ sube una foto de casi 2 MB", () =>
  assertSucceeds(uploadBytes(en("enlaceFotos", mia("01")), new Uint8Array(2 * MB - 1), WEBP)),
);
await caso("enlace de fotos NO pasa de 30 (foto 30)", () =>
  assertFails(uploadBytes(en("enlaceFotos", mia("30")), BYTES, WEBP)),
);
await caso("enlace de fotos NO sube una foto de 2 MB o más", () =>
  assertFails(uploadBytes(en("enlaceFotos", mia("02")), new Uint8Array(2 * MB), WEBP)),
);
await caso("enlace de fotos NO sube PNG ni algo que no es imagen", async () => {
  await assertFails(uploadBytes(en("enlaceFotos", mia("03")), BYTES, { contentType: "image/png" }));
  await assertFails(uploadBytes(en("enlaceFotos", mia("03")), BYTES, { contentType: "application/pdf" }));
});
await caso("enlace de fotos NO reemplaza una foto ya subida", () =>
  assertFails(uploadBytes(en("enlaceFotos", mia("00")), BYTES, WEBP)),
);
await caso("enlace de fotos NO usa el nombre de otro teléfono", () =>
  assertFails(uploadBytes(en("enlaceFotos", `${LOTE}/uid-otro_00.webp`), BYTES, WEBP)),
);
await caso("enlace de fotos NO sube con un nombre libre", () =>
  assertFails(uploadBytes(en("enlaceFotos", `${LOTE}/foto.webp`), BYTES, WEBP)),
);
await caso("enlace de fotos NO sube a otro lote", () =>
  assertFails(uploadBytes(en("enlaceFotos", `lotes_media_web_new_version/${NID}/LOTE2/uid-enlaceFotos_00.webp`), BYTES, WEBP)),
);
await caso("enlace de fotos NO sube a otro negocio", () =>
  assertFails(uploadBytes(en("enlaceFotos", `lotes_media_web_new_version/${OTRO}/LOTE1/uid-enlaceFotos_00.webp`), BYTES, WEBP)),
);
await caso("enlace de fotos NO lee, lista ni borra lo que subió", async () => {
  await assertFails(getMetadata(en("enlaceFotos", mia("00"))));
  await assertFails(getDownloadURL(en("enlaceFotos", mia("00"))));
  await assertFails(list(en("enlaceFotos", LOTE), { maxResults: 5 }));
  await assertFails(deleteObject(en("enlaceFotos", mia("00"))));
});
await caso("enlace de fotos vencido NO sube", () =>
  assertFails(uploadBytes(en("enlaceFotosVencido", `${LOTE}/uid-enlaceFotosVencido_00.webp`), BYTES, WEBP)),
);
await caso("enlace de armar NO sube fotos", () =>
  assertFails(uploadBytes(en("enlaceArmar", `${LOTE}/uid-enlaceArmar_00.webp`), BYTES, WEBP)),
);
for (const r of ["anon", "sinRol", "nodo", "mercancia", "admin", "superadmin"]) {
  await caso(`${r} NO sube fotos de lotes ni con el nombre correcto`, () =>
    assertFails(uploadBytes(en(r, `${LOTE}/uid-${r}_00.webp`), BYTES, WEBP)),
  );
}
for (const r of ["enlaceFotos", "enlaceArmar"]) {
  await caso(`${r} NO sube imágenes de artículos ni al chat`, async () => {
    await assertFails(uploadBytes(en(r, nuevo(ART)), BYTES, WEBP));
    await assertFails(uploadBytes(en(r, nuevo(CHAT)), BYTES, WEBP));
  });
}
await caso("SÍ: la foto que sube el teléfono la ven admin y la caja (URL)", async () => {
  await assertSucceeds(getDownloadURL(en("admin", mia("00"))));
  await assertSucceeds(getDownloadURL(en("nodo", mia("00"))));
});
await caso("admin SÍ borra una foto de lote; la caja NO", async () => {
  await assertFails(deleteObject(en("nodo", mia("29", "jpg"))));
  await assertSucceeds(deleteObject(en("admin", mia("29", "jpg"))));
});

await env.cleanup();
avance("fin");
const total = ok + fallas.length;
console.log(`Reglas: ${ARCHIVO_REGLAS}`);
if (fallas.length === 0) {
  console.log(`OK: ${ok}/${total} casos`);
} else {
  console.log(`FALLARON ${fallas.length} de ${total} casos (lo que esperan las reglas de esta rama y estas no cumplen):`);
  for (const f of fallas) console.log(`  - ${f}`);
}
process.exit(fallas.length === 0 ? 0 : 1);
