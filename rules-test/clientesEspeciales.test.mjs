// Pruebas de las reglas de CLIENTES CON PRECIO ESPECIAL (cajas de mayoreo):
// los leen admin y las cajas de sucursales de mayoreo (para reconocerlos sin
// internet); nadie los escribe desde las apps (solo el servidor). Las compras
// sumadas solo las lee admin y el índice de tarjetas está cerrado
// (../firestore.rules.candidata, igual a ../firestore.rules).
//
// Correr (desde rules-test/):
//   npx firebase emulators:exec --project demo-test --only firestore "node clientesEspeciales.test.mjs"
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} from "@firebase/rules-unit-testing";
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from "firebase/firestore";
import { readFileSync } from "node:fs";

const RULES = readFileSync(new URL("../firestore.rules.candidata", import.meta.url), "utf8");
const NID = "amise", NORMAL = "suc1", MAYOREO = "suc2";

const env = await initializeTestEnvironment({
  projectId: "demo-test",
  firestore: { rules: RULES, host: "127.0.0.1", port: 8155 },
});
await env.clearFirestore();

const ctx = (uid, claims) => env.authenticatedContext(uid, claims).firestore();
const anon = env.unauthenticatedContext().firestore();
const admin = ctx("a1", { role: "admin", negocioId: NID });
const cajaMayoreo = ctx("n2", { role: "nodo", negocioId: NID, sucursalId: MAYOREO, nodoId: "n2" });
const cajaNormal = ctx("n1", { role: "nodo", negocioId: NID, sucursalId: NORMAL, nodoId: "n1" });
const cajaOtroNegocio = ctx("n9", { role: "nodo", negocioId: "otro", sucursalId: MAYOREO, nodoId: "n9" });
const merc = ctx("m2", { role: "mercancia", negocioId: NID, sucursalId: MAYOREO, mercanciaUid: "m2" });

const N = `negocios_web_new_version/${NID}`;
const CLIENTE = `${N}/clientes_especiales_web_new_version/5512345678`;
const COMPRA = `${CLIENTE}/compras/v1`;
const TARJETA = `${N}/tarjetas_especiales_web_new_version/4006381333931`;
const CLIENTES = `${N}/clientes_especiales_web_new_version`;

await env.withSecurityRulesDisabled(async (c) => {
  const db = c.firestore();
  await setDoc(doc(db, `${N}/sucursales_web_new_version/${NORMAL}`), { nombre: "Centro", activa: true });
  await setDoc(doc(db, `${N}/sucursales_web_new_version/${MAYOREO}`), { nombre: "Mayoreo", activa: true, modoMayoreo: true });
  await setDoc(doc(db, CLIENTE), {
    telefono: "5512345678", nombre: "Juan", tarjeta: "4006381333931",
    altaISO: "2026-11-15T06:00:00.000Z", sucursalAlta: MAYOREO, comprasPorMes: { 0: 50000 },
  });
  await setDoc(doc(db, COMPRA), { ventaId: "v1", centavos: 50000, mes: 0 });
  await setDoc(doc(db, TARJETA), { telefono: "5512345678" });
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

// Lectura
await check("admin lee un cliente", "ok", getDoc(doc(admin, CLIENTE)));
await check("admin lista los clientes", "ok", getDocs(collection(admin, CLIENTES)));
await check("admin lee las compras sumadas", "ok", getDoc(doc(admin, COMPRA)));
await check("la caja de mayoreo lee un cliente", "ok", getDoc(doc(cajaMayoreo, CLIENTE)));
await check("la caja de mayoreo lista los clientes (sin internet los reconoce)", "ok", getDocs(collection(cajaMayoreo, CLIENTES)));
await check("la caja de mayoreo NO lee las compras", "fail", getDoc(doc(cajaMayoreo, COMPRA)));
await check("la caja normal NO lee clientes", "fail", getDoc(doc(cajaNormal, CLIENTE)));
await check("la caja normal NO los lista", "fail", getDocs(collection(cajaNormal, CLIENTES)));
await check("caja de otro negocio NO", "fail", getDoc(doc(cajaOtroNegocio, CLIENTE)));
await check("mercancía NO lee clientes", "fail", getDoc(doc(merc, CLIENTE)));
await check("sin sesión NO", "fail", getDoc(doc(anon, CLIENTE)));
await check("índice de tarjetas cerrado (ni admin lo lee)", "fail", getDoc(doc(admin, TARJETA)));
await check("índice de tarjetas cerrado (caja de mayoreo)", "fail", getDoc(doc(cajaMayoreo, TARJETA)));

// Escritura: nadie desde las apps
await check("la caja de mayoreo NO crea clientes", "fail",
  setDoc(doc(cajaMayoreo, `${CLIENTES}/5598765432`), { telefono: "5598765432", nombre: "X", altaISO: "2026-12-01T06:00:00.000Z" }));
await check("la caja de mayoreo NO se sube las compras", "fail",
  updateDoc(doc(cajaMayoreo, CLIENTE), { comprasPorMes: { 0: 999999 } }));
await check("admin tampoco escribe clientes (solo el servidor)", "fail",
  updateDoc(doc(admin, CLIENTE), { nombre: "Otro" }));
await check("nadie borra un cliente", "fail", deleteDoc(doc(admin, CLIENTE)));
await check("nadie escribe compras", "fail", setDoc(doc(admin, `${CLIENTE}/compras/v2`), { centavos: 1 }));
await check("nadie escribe el índice de tarjetas", "fail", setDoc(doc(cajaMayoreo, TARJETA), { telefono: "5598765432" }));

// Si la sucursal deja de ser de mayoreo, su caja deja de leer al instante.
await env.withSecurityRulesDisabled(async (c) => {
  await updateDoc(doc(c.firestore(), `${N}/sucursales_web_new_version/${MAYOREO}`), { modoMayoreo: false });
});
await check("sucursal que deja de ser de mayoreo: su caja ya no lee", "fail", getDoc(doc(cajaMayoreo, CLIENTE)));

let ok = true;
for (const [pass, name] of res) { console.log((pass ? "PASS" : "FALLA") + "  " + name); if (!pass) ok = false; }
await env.cleanup();
console.log(ok ? `\nOK: ${res.length}/${res.length} reglas de clientes especiales verificadas` : `\nFALLAS presentes`);
process.exit(ok ? 0 : 1);
