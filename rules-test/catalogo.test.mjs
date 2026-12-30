// Pruebas de las reglas del CATÁLOGO EN LÍNEA de mayoreo: las carpetas y los
// modelos son solo de admin; los pedidos los crea el servidor y admin solo les
// cambia el estado; contraseñas, sesiones e intentos están cerrados. También
// el acceso de cada cliente (`clientes_especiales.catalogo`): admin lo prende y
// lo apaga, pero no lo crea ni lo borra (../firestore.rules.candidata, igual a
// ../firestore.rules).
//
// Correr (desde rules-test/):
//   npx firebase emulators:exec --project demo-test --only firestore "node catalogo.test.mjs"
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} from "@firebase/rules-unit-testing";
import {
  collection, deleteDoc, deleteField, doc, getDoc, getDocs, increment, limit, orderBy, query,
  setDoc, updateDoc, where, writeBatch,
} from "firebase/firestore";
import { readFileSync } from "node:fs";

const RULES = readFileSync(new URL("../firestore.rules.candidata", import.meta.url), "utf8");
const NID = "amise", MAYOREO = "suc2";

const env = await initializeTestEnvironment({
  projectId: "demo-test",
  firestore: { rules: RULES, host: "127.0.0.1", port: 8155 },
});
await env.clearFirestore();

const ctx = (uid, claims) => env.authenticatedContext(uid, claims).firestore();
const QUIENES = {
  admin: ctx("a1", { role: "admin", negocioId: NID }),
  superadmin: ctx("s1", { role: "superadmin" }),
  adminOtro: ctx("a9", { role: "admin", negocioId: "otro" }),
  cajaMayoreo: ctx("n2", { role: "nodo", negocioId: NID, sucursalId: MAYOREO, nodoId: "n2" }),
  mercancia: ctx("m2", { role: "mercancia", negocioId: NID, sucursalId: MAYOREO, mercanciaUid: "m2" }),
  colaborador: ctx("c1", { role: "colaborador", negocioId: NID, colaboradorId: "c1" }),
  google: ctx("g1", {}),
  anon: env.unauthenticatedContext().firestore(),
};
const { admin, superadmin, adminOtro, cajaMayoreo, mercancia } = QUIENES;
const DE_FUERA = ["adminOtro", "cajaMayoreo", "mercancia", "colaborador", "google", "anon"];

const N = `negocios_web_new_version/${NID}`;
const CARPETAS = `${N}/catalogo_carpetas_web_new_version`;
const ARTICULOS = `${N}/catalogo_articulos_web_new_version`;
const PEDIDOS = `${N}/catalogo_pedidos_web_new_version`;
const VERSION = `${N}/datos_web_new_version/_catalogo`;
const CLIENTES = `${N}/clientes_especiales_web_new_version`;
const CON = `${CLIENTES}/5512345678`, SIN = `${CLIENTES}/5598765432`;
const CERRADAS = ["accesos", "sesiones", "intentos"].map((c) => `${N}/catalogo_${c}_web_new_version/x1`);

await env.withSecurityRulesDisabled(async (c) => {
  const db = c.firestore();
  const pon = (ruta, datos) => setDoc(doc(db, ruta), datos);
  await pon(`${N}/sucursales_web_new_version/${MAYOREO}`, { nombre: "Mayoreo", activa: true, modoMayoreo: true });
  await pon(`${CARPETAS}/c1`, { id: "c1", nombre: "Gatos", padreId: null });
  await pon(`${ARTICULOS}/a1`, { id: "a1", nombre: "", carpetaId: "c1" });
  await pon(`${PEDIDOS}/p1`, {
    id: "p1", telefono: "5512345678", estado: "pendiente", creadoISO: "2026-12-30T18:00:00.000Z",
    totalCentavos: 2400,
  });
  const base = { altaISO: "2026-12-01T06:00:00.000Z", sucursalAlta: MAYOREO };
  await pon(CON, {
    ...base, telefono: "5512345678", nombre: "Ana",
    catalogo: { activo: true, verPrecios: true, desdeISO: "2026-12-30T18:00:00.000Z" },
  });
  await pon(SIN, { ...base, telefono: "5598765432", nombre: "Beto" });
  for (const ruta of CERRADAS) await pon(ruta, { telefono: "5512345678", claveHash: "x" });
});

const res = [];
async function check(name, expect, p) {
  try {
    await (expect === "ok" ? assertSucceeds(p) : assertFails(p));
    res.push([true, name]);
  } catch (e) {
    res.push([false, `${name}  <- ${e.message || e}`]);
  }
}

// Carpetas y modelos: solo admin
for (const [quien, db] of [["admin", admin], ["superadmin", superadmin]]) {
  await check(`${quien} lee las carpetas`, "ok", getDocs(collection(db, CARPETAS)));
  await check(`${quien} lee los modelos`, "ok", getDocs(collection(db, ARTICULOS)));
  const lote = writeBatch(db);
  lote.set(doc(db, `${CARPETAS}/n-${quien}`), { id: "x", nombre: "Perros", padreId: null });
  lote.set(doc(db, `${ARTICULOS}/n-${quien}`), { id: "x", nombre: "Husky", carpetaId: null });
  lote.update(doc(db, `${ARTICULOS}/a1`), { etiquetas: ["michi"] });
  lote.set(doc(db, VERSION), { version: increment(1) }, { merge: true });
  await check(`${quien} sube, cambia y mueve la versión de un jalón`, "ok", lote.commit());
  await check(`${quien} borra un modelo`, "ok", deleteDoc(doc(db, `${ARTICULOS}/n-${quien}`)));
}
for (const quien of DE_FUERA) {
  const db = QUIENES[quien];
  await check(`${quien} NO lee las carpetas`, "fail", getDocs(collection(db, CARPETAS)));
  await check(`${quien} NO lee un modelo`, "fail", getDoc(doc(db, `${ARTICULOS}/a1`)));
  await check(`${quien} NO sube modelos`, "fail", setDoc(doc(db, `${ARTICULOS}/z-${quien}`), { id: "z" }));
  await check(`${quien} NO borra carpetas`, "fail", deleteDoc(doc(db, `${CARPETAS}/c1`)));
  await check(`${quien} NO mueve la versión`, "fail", setDoc(doc(db, VERSION), { version: 99 }));
  await check(`${quien} NO lee los pedidos`, "fail", getDocs(collection(db, PEDIDOS)));
  await check(`${quien} NO le cambia el estado a un pedido`, "fail",
    updateDoc(doc(db, `${PEDIDOS}/p1`), { estado: "entregado", estadoISO: "2026-12-30T19:00:00.000Z" }));
}

// Pedidos: admin los ve y solo les cambia el estado
const p1 = doc(admin, `${PEDIDOS}/p1`);
const con = (estado, extra = {}) => ({ estado, estadoISO: "2026-12-30T19:00:00.000Z", ...extra });
await check("admin lee los pendientes", "ok", getDocs(query(collection(admin, PEDIDOS), where("estado", "==", "pendiente"))));
await check("admin lee los últimos", "ok", getDocs(query(collection(admin, PEDIDOS), orderBy("creadoISO", "desc"), limit(50))));
for (const e of ["entregado", "cancelado", "pendiente"]) {
  await check(`admin lo marca ${e}`, "ok", updateDoc(p1, con(e)));
}
await check("superadmin también", "ok", updateDoc(doc(superadmin, `${PEDIDOS}/p1`), con("entregado")));
await check("NO con un estado inventado", "fail", updateDoc(p1, con("pagado")));
await check("NO sin la fecha del cambio", "fail", updateDoc(p1, { estado: "cancelado", estadoISO: deleteField() }));
await check("NO le cambia el total", "fail", updateDoc(p1, con("entregado", { totalCentavos: 1 })));
await check("NO le cambia lo que pidió", "fail", updateDoc(p1, { renglones: [] }));
await check("admin NO crea pedidos", "fail", setDoc(doc(admin, `${PEDIDOS}/p2`), con("pendiente")));
await check("admin NO los borra", "fail", deleteDoc(p1));

// El acceso del cliente
await check("admin apaga el catálogo de un cliente", "ok", updateDoc(doc(admin, CON), { "catalogo.activo": false }));
await check("admin le quita los precios", "ok", updateDoc(doc(admin, CON), { "catalogo.verPrecios": false }));
await check("superadmin lo vuelve a prender", "ok", updateDoc(doc(superadmin, CON), { "catalogo.activo": true }));
await check("NO con algo que no es sí o no", "fail", updateDoc(doc(admin, CON), { "catalogo.activo": "si" }));
await check("NO le agrega otra cosa", "fail", updateDoc(doc(admin, CON), { "catalogo.clave": "123" }));
await check("NO le cambia desde cuándo", "fail", updateDoc(doc(admin, CON), { "catalogo.desdeISO": "2020-01-01" }));
await check("NO se lo borra", "fail", updateDoc(doc(admin, CON), { catalogo: deleteField() }));
await check("NO se lo crea a quien no tiene contraseña", "fail",
  updateDoc(doc(admin, SIN), { catalogo: { activo: true, verPrecios: true } }));
await check("NO le cambia el alias", "fail", updateDoc(doc(admin, CON), { alias: "X" }));
await check("al que no tiene catálogo le sigue cambiando sus precios", "ok",
  updateDoc(doc(admin, SIN), { precios: { pines: 18 } }));
await check("y al que tiene, su nombre", "ok", updateDoc(doc(admin, CON), { nombre: "Ana María" }));
await check("admin de otro negocio NO lo prende", "fail", updateDoc(doc(adminOtro, CON), { "catalogo.activo": true }));
await check("la caja NO lo prende", "fail", updateDoc(doc(cajaMayoreo, CON), { "catalogo.activo": true }));
await check("mercancía NO lo prende", "fail", updateDoc(doc(mercancia, CON), { "catalogo.activo": true }));

// Contraseñas, sesiones e intentos: ni admin
for (const ruta of CERRADAS) {
  const que = ruta.match(/catalogo_([a-z]+)_/)[1];
  for (const [quien, db] of Object.entries(QUIENES)) {
    await check(`${quien} NO lee ${que}`, "fail", getDoc(doc(db, ruta)));
    await check(`${quien} NO escribe ${que}`, "fail", setDoc(doc(db, ruta), { telefono: "5512345678" }));
  }
}

let ok = true;
for (const [pass, name] of res) { console.log((pass ? "PASS" : "FALLA") + "  " + name); if (!pass) ok = false; }
await env.cleanup();
console.log(ok ? `\nOK: ${res.length}/${res.length} reglas del catálogo verificadas` : `\nFALLAS presentes`);
process.exit(ok ? 0 : 1);
