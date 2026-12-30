import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import {
  agregarEtiquetas,
  arbolCatalogo,
  carpetaDeRuta,
  conMayuscula,
  contenidoCarpeta,
  crearBuscador,
  etiquetasUsadas,
  mensajeAccesoCatalogo,
  nombreArticuloCatalogo,
  nombreDeArchivo,
  normalizarClaveCatalogo,
  ordenarPedidos,
  piezasPorCategoria,
  planCarpetas,
  porQueNoSeVe,
  precioDeCliente,
  puedeMoverCarpeta,
  resumenPedido,
  rutaCarpeta,
  soloCategoria,
  urlFotoCatalogo,
  validarClaveCatalogo,
  validarNombreCarpeta,
  vistaCarpeta,
  MAX_ALIAS_CATALOGO,
  MAX_ETIQUETAS_CATALOGO,
  MAX_NOTA_PEDIDO,
  MAX_PIEZAS_RENGLON,
  MAX_RENGLONES_PEDIDO,
  URL_CATALOGO,
  type ArticuloCatalogo,
  type CarpetaCatalogo,
} from "@shared";

// El servidor tiene copia a mano de la contraseña, el precio del cliente y los
// topes: aquí se compara que las dos digan lo mismo.
const servidor = createRequire(import.meta.url)("../../../../functions/lib/catalogo.js");

const carpeta = (
  id: string,
  nombre: string,
  padreId: string | null = null,
  extra: Partial<CarpetaCatalogo> = {},
): CarpetaCatalogo => ({
  id, nombre, padreId, etiquetas: [], creadoISO: "2026-12-30T18:00:00.000Z", ...extra,
});
const modelo = (
  id: string,
  nombre: string,
  carpetaId: string | null,
  extra: Partial<ArticuloCatalogo> = {},
): ArticuloCatalogo => ({
  id, nombre, carpetaId, categoriaId: "llavero", etiquetas: [], foto: `f-${id}`,
  creadoISO: "2026-12-30T18:00:00.000Z", ...extra,
});
const ids = (xs: ReadonlyArray<{ id: string }>) => xs.map((x) => x.id);

const CATEGORIAS: Record<string, string> = {
  llavero: "Llavero",
  tres: "llavero 3pz",
  porta: "Portagafete",
  pin: "Pin Acrílico",
};
const CARPETAS = [
  carpeta("ani", "Animales", null, { etiquetas: ["mascotas"] }),
  carpeta("gat", "Gatos", "ani", { etiquetas: ["michi"] }),
  carpeta("per", "Perros", "ani"),
  carpeta("kpop", "K-Pop"),
];
const MODELOS = [
  modelo("g1", "Gato 10", "gat"),
  modelo("g2", "Gato 2", "gat", { etiquetas: ["naranja"] }),
  modelo("g3", "", "gat", { categoriaId: "porta" }),
  modelo("p1", "Husky", "per", { categoriaId: "tres" }),
  modelo("k1", "BTS", "kpop", { categoriaId: "pin", etiquetas: ["Música"] }),
  modelo("s1", "Suelto", null),
];
const ARBOL = arbolCatalogo(CARPETAS, MODELOS);

describe("catálogo — carpetas", () => {
  it("ordena como Windows y deja al final los que no tienen nombre", () => {
    expect(ids(ARBOL.subcarpetas.get(null)!)).toEqual(["ani", "kpop"]);
    expect(ids(ARBOL.articulos.get("gat")!)).toEqual(["g2", "g1", "g3"]);
  });

  it("cuenta los modelos con los de sus subcarpetas", () => {
    expect(ARBOL.modelos.get("ani")).toBe(4);
    expect(ARBOL.modelos.get("gat")).toBe(3);
    expect(ARBOL.modelos.get("kpop")).toBe(1);
  });

  it("lo que perdió su carpeta sale en el inicio, no desaparece", () => {
    const a = arbolCatalogo([carpeta("x", "Huérfana", "ya-no-existe")], [modelo("m", "M", "ya-no-existe")]);
    expect(ids(a.subcarpetas.get(null)!)).toEqual(["x"]);
    expect(ids(a.articulos.get(null)!)).toEqual(["m"]);
  });

  it("dos carpetas una dentro de la otra no se pierden ni ciclan", () => {
    const a = arbolCatalogo(
      [carpeta("a", "A", "b"), carpeta("b", "B", "a"), carpeta("c", "C", "a"), carpeta("d", "D", "d")],
      [modelo("m", "M", "c")],
    );
    expect(ids(a.subcarpetas.get(null)!)).toEqual(["a", "b", "d"]);
    expect(ids(a.subcarpetas.get("a")!)).toEqual(["c"]);
    expect(a.modelos.get("a")).toBe(1);
    expect(ids(rutaCarpeta(a, "c"))).toEqual(["a", "c"]);
  });

  it("da la ruta completa y todo lo que hay dentro", () => {
    expect(ids(rutaCarpeta(ARBOL, "gat"))).toEqual(["ani", "gat"]);
    expect(rutaCarpeta(ARBOL, null)).toEqual([]);
    const d = contenidoCarpeta(ARBOL, "ani");
    expect(ids(d.carpetas)).toEqual(["gat", "per"]);
    expect(ids(d.articulos).sort()).toEqual(["g1", "g2", "g3", "p1"]);
  });

  it("no deja meter una carpeta en sí misma ni en una suya", () => {
    expect(puedeMoverCarpeta(ARBOL, "ani", "ani")).toBe(false);
    expect(puedeMoverCarpeta(ARBOL, "ani", "gat")).toBe(false);
    expect(puedeMoverCarpeta(ARBOL, "gat", "kpop")).toBe(true);
    expect(puedeMoverCarpeta(ARBOL, "gat", null)).toBe(true);
  });

  it("asoma 3 fotos: primero las suyas y luego una de cada subcarpeta", () => {
    expect(ids(vistaCarpeta(ARBOL, "gat"))).toEqual(["g2", "g1", "g3"]);
    // Animales no tiene modelos directos: alterna Gatos y Perros.
    expect(ids(vistaCarpeta(ARBOL, "ani"))).toEqual(["g2", "p1", "g1"]);
    expect(ids(vistaCarpeta(ARBOL, "kpop"))).toEqual(["k1"]);
    const hondo = arbolCatalogo(
      [carpeta("a", "A"), carpeta("b", "B", "a"), carpeta("c", "C", "b")],
      [modelo("m", "M", "c")],
    );
    expect(ids(vistaCarpeta(hondo, "a"))).toEqual(["m"]);
    expect(vistaCarpeta(arbolCatalogo([carpeta("v", "Vacía")], []), "v")).toEqual([]);
  });

  it("al elegir una categoría solo quedan las carpetas que la tienen", () => {
    const a = soloCategoria(ARBOL, "tres");
    expect(ids(a.subcarpetas.get(null)!)).toEqual(["ani"]);
    expect(ids(a.subcarpetas.get("ani")!)).toEqual(["per"]);
    expect(a.modelos.get("ani")).toBe(1);
  });
});

describe("catálogo — buscador global", () => {
  const buscar = crearBuscador(ARBOL, (id) => CATEGORIAS[id]);
  const modelos = (q: string) => ids(buscar(q)!.articulos).sort();
  const carpetas = (q: string) => ids(buscar(q)!.carpetas).sort();

  it("sin nada escrito no busca", () => {
    expect(buscar("")).toBeNull();
    expect(buscar("  ")).toBeNull();
    expect(buscar("¿?")).toBeNull();
  });

  it("por categoría salen todos sus artículos", () => {
    expect(modelos("portagafete")).toEqual(["g3"]);
    expect(modelos("llavero")).toEqual(["g1", "g2", "p1", "s1"]);
    expect(modelos("llavero 3pz")).toEqual(["p1"]);
    expect(modelos("3 pz")).toEqual(["p1"]);
    expect(modelos("pin acrilico")).toEqual(["k1"]);
  });

  it("por etiqueta del artículo o de su carpeta, sin importar acentos", () => {
    expect(modelos("naranja")).toEqual(["g2"]);
    expect(modelos("musica")).toEqual(["k1"]);
    expect(modelos("#michi")).toEqual(["g1", "g2", "g3"]);
    expect(carpetas("michi")).toEqual(["gat"]);
    // La etiqueta de la carpeta de arriba vale para todo lo de adentro.
    expect(modelos("mascotas")).toEqual(["g1", "g2", "g3", "p1"]);
    expect(carpetas("mascotas")).toEqual(["ani"]);
  });

  it("por nombre de carpeta, en singular o plural", () => {
    expect(carpetas("gatos")).toEqual(["gat"]);
    expect(carpetas("gato")).toEqual(["gat"]);
    expect(carpetas("animal")).toEqual(["ani"]);
    expect(modelos("llaveros")).toEqual(["g1", "g2", "p1", "s1"]);
    expect(modelos("k-pop")).toEqual(["k1"]);
    expect(modelos("kpop")).toEqual(["k1"]);
    expect(modelos("k pop")).toEqual(["k1"]);
  });

  it("con varias palabras tienen que estar todas, en cualquier lado", () => {
    expect(modelos("llavero gatos")).toEqual(["g1", "g2"]);
    expect(modelos("portagafete, michi")).toEqual(["g3"]);
    expect(modelos("gato 2")).toEqual(["g2"]);
    expect(modelos("llavero dinosaurio")).toEqual([]);
    expect(carpetas("animales gatos")).toEqual(["gat"]);
  });

  it("no encuentra a la mitad de una palabra", () => {
    // "ato" no trae los gatos; "gat" sí, porque así empieza.
    expect(modelos("ato")).toEqual([]);
    expect(modelos("gat")).toEqual(["g1", "g2", "g3"]);
  });

  it("primero lo que lo dice en sí mismo", () => {
    const a = arbolCatalogo(
      [carpeta("f", "Fiesta gato")],
      [modelo("a", "Abeja", "f"), modelo("z", "Zorro y gato", null)],
    );
    expect(ids(crearBuscador(a, () => "Llavero")("gato")!.articulos)).toEqual(["z", "a"]);
  });
});

describe("catálogo — etiquetas y nombres", () => {
  it("separa por comas, quita # y no repite", () => {
    expect(agregarEtiquetas(["Gatito"], "#michi, gatito ,  k  pop;Navidad,,"))
      .toEqual(["Gatito", "michi", "k pop", "Navidad"]);
    expect(agregarEtiquetas([], "Música, musica")).toEqual(["Música"]);
    const muchas = Array.from({ length: 40 }, (_, i) => `t${i}`).join(",");
    expect(agregarEtiquetas([], muchas)).toHaveLength(MAX_ETIQUETAS_CATALOGO);
  });

  it("junta las que ya se usan", () => {
    expect(etiquetasUsadas([...CARPETAS, ...MODELOS, { etiquetas: ["MICHI"] }]))
      .toEqual(["mascotas", "michi", "Música", "naranja"]);
  });

  it("saca el nombre del archivo y deja vacíos los automáticos", () => {
    const con: Array<[string, string]> = [
      ["gato_naranja.png", "Gato naranja"],
      ["Animales/Gatos/gato-10.JPG", "Gato 10"],
      ["pikachu3.webp", "Pikachu3"],
      ["Mar.png", "Mar"],
      ["Día de muertos.jpeg", "Día de muertos"],
      ["ñoño.png", "Ñoño"],
      ["Capibara (2).png", "Capibara (2)"],
      ["gato2negro.png", "Gato2negro"],
    ];
    for (const [archivo, nombre] of con) expect(nombreDeArchivo(archivo), archivo).toBe(nombre);
    for (const archivo of [
      "IMG_2031.jpg", "IMG-20261230-WA0012.jpg", "20261230_101010.jpg", "PXL_20261230_101010123.MP.jpg",
      "WhatsApp Image 2026-12-30 at 10.22.33 AM (1).jpeg", "Captura de pantalla 2026-12-30 102233.png",
      "Screenshot_20261230-102233_Chrome.jpg", "descarga (3).png", "1.png", "FB_IMG_1690000000000.jpg",
      "3f2a9c1e-4b2d-4c3e-9f1a-12345678abcd.jpg", "ChatGPT Image 30 dic 2026, 10_22_33.png",
      "Generated Image December 30, 2026 - 10_22AM.png", "pngwing.com (4).png",
    ]) {
      expect(nombreDeArchivo(archivo), archivo).toBe("");
    }
    expect(nombreDeArchivo("a".repeat(200) + "bc.png")).toHaveLength(60);
  });

  it("sin nombre se muestra la categoría", () => {
    expect(nombreArticuloCatalogo({ nombre: "" }, "Llavero")).toBe("Llavero");
    expect(nombreArticuloCatalogo({ nombre: "Gato" }, "Llavero")).toBe("Gato");
    expect(nombreArticuloCatalogo({ nombre: "" }, undefined)).toBe("Modelo");
    expect(conMayuscula("llavero 3pz")).toBe("Llavero 3pz");
    expect(conMayuscula("")).toBe("");
  });

  it("valida el nombre de la carpeta", () => {
    expect(validarNombreCarpeta("  ")).toBe("Escribe el nombre de la carpeta");
    expect(validarNombreCarpeta("x".repeat(61))).toContain("60");
    expect(validarNombreCarpeta("Gatos")).toBeNull();
  });
});

describe("catálogo — subir una carpeta de la computadora", () => {
  it("crea las que faltan y junta las que ya existen", () => {
    const plan = planCarpetas(
      ["ANIMALES/Gatos/a.png", "ANIMALES/Gatos/b.png", "ANIMALES/Aves/Loros/c.png", "ANIMALES/d.png"],
      ARBOL,
      null,
    );
    expect(Object.fromEntries(plan.existentes)).toEqual({ ANIMALES: "ani", "ANIMALES/Gatos": "gat" });
    expect(plan.nuevas).toEqual([
      { ruta: "ANIMALES/Aves", nombre: "Aves", rutaPadre: "ANIMALES" },
      { ruta: "ANIMALES/Aves/Loros", nombre: "Loros", rutaPadre: "ANIMALES/Aves" },
    ]);
  });

  it("dentro de otra carpeta y con archivos sueltos", () => {
    const plan = planCarpetas(["Gatos/a.png", "b.png"], ARBOL, "kpop");
    // Hay "Gatos", pero en Animales: aquí es otra.
    expect(plan.existentes.size).toBe(0);
    expect(plan.nuevas).toEqual([{ ruta: "Gatos", nombre: "Gatos", rutaPadre: null }]);
    expect(planCarpetas(["b.png"], ARBOL, null).nuevas).toEqual([]);
    expect(carpetaDeRuta("Gatos/a.png")).toBe("Gatos");
    expect(carpetaDeRuta("a.png")).toBe("");
  });

  it("una nueva dentro de otra nueva no se confunde con una que ya existe", () => {
    const plan = planCarpetas(["Nueva/Gatos/a.png"], ARBOL, null);
    expect(plan.nuevas.map((n) => n.ruta)).toEqual(["Nueva", "Nueva/Gatos"]);
  });
});

describe("catálogo — lo que ve el cliente", () => {
  it("dice por qué un modelo no le sale", () => {
    const arbol = arbolCatalogo(
      [carpeta("a", "A", null, { oculta: true }), carpeta("b", "B", "a")],
      [],
    );
    const cats = new Map([["llavero", { activo: true }], ["off", { activo: false }]]);
    const de = (extra: Partial<ArticuloCatalogo>) => porQueNoSeVe(modelo("m", "M", null, extra), arbol, cats);
    expect(de({})).toBeNull();
    expect(de({ oculto: true })).toBe("Oculto");
    expect(de({ carpetaId: "b" })).toBe("Carpeta oculta");
    expect(de({ categoriaId: "off" })).toBe("Categoría apagada");
    expect(de({ categoriaId: "borrada" })).toBe("Sin categoría");
  });

  it("arma la dirección de la foto", () => {
    expect(urlFotoCatalogo("https://x/o/", "amise", "abc", "mini")).toBe(
      "https://x/o/catalogo_media_web_new_version%2Famise%2Fabc_m.webp?alt=media",
    );
  });

  it("el mensaje lleva la dirección, el celular y la contraseña", () => {
    const m = mensajeAccesoCatalogo({ nombre: "Ana", telefono: "5512345678", clave: "k7mq2wxr" });
    for (const parte of ["Ana", URL_CATALOGO, "55 1234 5678", "k7mq2wxr"]) expect(m).toContain(parte);
  });
});

describe("catálogo — contraseña", () => {
  it("rechaza las cortas y las fáciles, igual que el servidor", () => {
    const TEL = "5512345678";
    const malas = ["", "abc", "  ab1  ", "111111", "aabbaa", "123456", "987654", "012345678", "345678",
      "Password", "CONTRASEÑA", "x".repeat(61), "551234"];
    const buenas = ["gatito22", "k7mq2wxr", "MiTienda", "ñandú azul", "135790"];
    for (const c of [...malas, ...buenas]) {
      expect(servidor.validarClave(c, TEL), c).toBe(validarClaveCatalogo(c, TEL));
      expect(servidor.normalizarClave(c), c).toBe(normalizarClaveCatalogo(c));
    }
    for (const c of malas) expect(validarClaveCatalogo(c, TEL), c).toBeTypeOf("string");
    for (const c of buenas) expect(validarClaveCatalogo(c, TEL), c).toBeNull();
  });

  it("no importan mayúsculas ni espacios de las orillas", () => {
    expect(normalizarClaveCatalogo("  Gatito22 ")).toBe("gatito22");
  });

  it("el precio del cliente y los topes son los mismos en el servidor", () => {
    const o = { id: "x", precio: 24 };
    for (const precios of [{}, { x: 20 }, { x: 24 }, { x: 30 }, { x: 0 }, { x: -1 }, { x: NaN }, { y: 5 }]) {
      expect(servidor.precioDeCliente(o, precios)).toBe(precioDeCliente(o, precios as Record<string, number>));
    }
    expect([servidor.MAX_ALIAS, servidor.MAX_NOTA, servidor.MAX_PIEZAS, servidor.MAX_RENGLONES])
      .toEqual([MAX_ALIAS_CATALOGO, MAX_NOTA_PEDIDO, MAX_PIEZAS_RENGLON, MAX_RENGLONES_PEDIDO]);
  });
});

describe("catálogo — pedidos", () => {
  const renglones = [
    { categoria: "Llavero", cantidad: 2 },
    { categoria: "llavero 3pz", cantidad: 1 },
    { categoria: "Llavero", cantidad: 3 },
  ];

  it("resume las piezas de cada categoría", () => {
    expect(piezasPorCategoria(renglones)).toEqual([
      { categoria: "Llavero", piezas: 5 },
      { categoria: "llavero 3pz", piezas: 1 },
    ]);
    expect(resumenPedido({ renglones })).toBe("5 Llavero, 1 Llavero 3pz");
  });

  it("primero los pendientes, del más viejo al más nuevo", () => {
    const p = (id: string, estado: "pendiente" | "entregado" | "cancelado", dia: number) =>
      ({ id, estado, creadoISO: `2026-12-${dia}T10:00:00.000Z` });
    expect(
      ids(ordenarPedidos([
        p("e1", "entregado", 10), p("p2", "pendiente", 22), p("c1", "cancelado", 25), p("p1", "pendiente", 20),
      ])),
    ).toEqual(["p1", "p2", "c1", "e1"]);
  });
});
