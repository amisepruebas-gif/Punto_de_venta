import { describe, expect, it } from "vitest";
import type { Articulo } from "@shared";
import {
  articuloConCodigo,
  buscarArticulos,
  indexarArticulos,
  nombresClasificacion,
  rutaArticulo,
} from "../buscarArticulos";
import { urlMiniatura } from "../FotoArticulo";

const art = (id: string, nombre: string, extra: Partial<Articulo> = {}) =>
  ({ id, nombre, sigla: "A", referencia: "", precioVenta: "10", ...extra }) as Articulo;
const nombres = nombresClasificacion(
  [{ categoriaId: "c1", nombre: "Peluches", fechaCreacion: "" }],
  [],
  [{ generoId: "g1", nombre: "Anime", fechaCreacion: "" }],
);
const buscar = (arts: Articulo[], q: string) => buscarArticulos(indexarArticulos(arts, nombres), q);
const ids = (arts: Articulo[], q: string) => buscar(arts, q).map((r) => r.articulo.id);

describe("búsqueda de artículos", () => {
  it("la palabra cuenta al principio, en medio y al final, con o sin acentos", () => {
    const arts = [
      art("1", "Peluche oso"),
      art("2", "ANILLO PELUCHE rosa"),
      art("3", "Oso péluche"),
      art("4", "minipeluches"),
      art("5", "Taza"),
    ];
    expect(ids(arts, "peluche")).toEqual(["1", "2", "3", "4"]);
    expect(ids(arts, "  PELUCHE  ")).toEqual(["1", "2", "3", "4"]);
  });

  it("salen todos: no hay tope", () => {
    const arts = Array.from({ length: 700 }, (_, i) => art(String(i), `Peluche ${i}`));
    expect(ids(arts, "peluche")).toHaveLength(700);
  });

  it("sin palabras no busca", () => {
    expect(ids([art("1", "Peluche")], "   ")).toEqual([]);
  });

  it("varias palabras, en cualquier orden", () => {
    const arts = [art("1", "Peluche oso"), art("2", "Oso de peluche"), art("3", "Peluche gato")];
    expect(ids(arts, "oso peluche")).toEqual(["1", "2"]);
  });

  it("también por referencia, código, etiqueta, categoría y género, después de los de nombre", () => {
    const arts = [
      art("1", "Bolsa", { referencia: "de peluche" }),
      art("2", "Diadema", { etiquetas: ["Peluche"] }),
      art("3", "Conejo", { categoriaId: "c1" }),
      art("4", "Peluche oso"),
      art("5", "Pin", { generoId: "g1" }),
    ];
    expect(ids(arts, "peluche")).toEqual(["4", "1", "2", "3"]);
    expect(buscar(arts, "peluche").map((r) => r.orden)).toEqual([0, 2, 2, 2]);
    expect(ids(arts, "anime")).toEqual(["5"]);
  });

  it("primero los que tienen foto, propia o de una variación", () => {
    const arts = [
      art("1", "Peluche a"),
      art("2", "Peluche b", { subvariaciones: [{ nombre: "x", imagenUrl: "u" }] }),
      art("3", "Peluche c"),
      art("4", "Peluche d", { imagenUrl: "u" }),
    ];
    expect(ids(arts, "peluche")).toEqual(["2", "4", "1", "3"]);
  });

  describe("variaciones", () => {
    const llavero = art("1", "Llavero acrílico", {
      subvariaciones: [
        { nombre: "Stitch/ Elvis", codigo: "v-1-aaa" },
        { nombre: "Snoopy", codigo: "v-1-bbb", codigoBarras: "12399999" },
        { nombre: "Stitch/ corazón", codigo: "v-1-ccc" },
      ],
    });
    const arts = [llavero, art("2", "Peluche Stitch")];
    const solo = (q: string) => buscar(arts, q).find((r) => r.articulo.id === "1")?.solo;

    it("si la palabra solo está en algunas, trae nada más esas", () => {
      expect(solo("stitch")?.map((v) => v.codigo)).toEqual(["v-1-aaa", "v-1-ccc"]);
      expect(ids(arts, "stitch")).toEqual(["2", "1"]);
    });
    it("una palabra del artículo y otra de la variación", () => {
      expect(solo("llavero stitch")?.map((v) => v.codigo)).toEqual(["v-1-aaa", "v-1-ccc"]);
      expect(solo("corazon llavero")?.map((v) => v.codigo)).toEqual(["v-1-ccc"]);
    });
    it("dos palabras de variaciones distintas no hacen un resultado", () => {
      expect(solo("snoopy corazon")).toBeUndefined();
    });
    it("si coincide el artículo, no se aparta ninguna", () => {
      expect(solo("llavero")).toBeNull();
    });
  });

  it("un código exacto lleva a su artículo o a su variación", () => {
    const ix = indexarArticulos(
      [
        art("12300001", "Taza"),
        art("12300002", "Llavero", {
          subvariaciones: [
            { nombre: "a", codigo: "v-2-aBc" },
            { nombre: "b", codigo: "v-2-abc", codigoBarras: "12300777" },
          ],
        }),
      ],
      nombres,
    );
    const ruta = (q: string) => {
      const r = articuloConCodigo(ix, q);
      return r && rutaArticulo(r.articulo, r.variacion);
    };
    expect(ruta(" 12300001 ")).toBe("/articulos/12300001");
    expect(ruta("v-2-abc")).toBe("/articulos/12300002?sub=v-2-abc");
    expect(ruta("v-2-aBc")).toBe("/articulos/12300002?sub=v-2-aBc");
    expect(ruta("12300777")).toBe("/articulos/12300002?sub=v-2-abc");
    expect(ruta("1230000")).toBeNull();
    expect(ruta("")).toBeNull();
  });

  it("los de solo mayoreo abren su propia ficha", () => {
    expect(rutaArticulo(art("9", "x", { soloMayoreo: true }))).toBe("/articulos/mayoreo/9");
  });
});

describe("foto en chico", () => {
  const base = "https://firebasestorage.googleapis.com/v0/b/x.appspot.com/o/";
  it("usa el nombre de la foto y su token", () => {
    expect(
      urlMiniatura(`${base}media_web_new_version%2Farticulos%2F123_v-01-aBc.webp?alt=media&token=t1`),
    ).toBe("/mini/123_v-01-aBc?v=t1");
  });
  it("lo que no es foto de artículo se queda igual", () => {
    for (const u of [
      `${base}chat_media_web_new_version%2Fn%2Fc%2Fh.webp?alt=media&token=t`,
      `${base}media_web_new_version%2Farticulos%2Fotra%2F1.webp?alt=media`,
      "https://ejemplo.com/a.webp",
      "blob:https://x/1",
    ]) {
      expect(urlMiniatura(u)).toBe(u);
    }
  });
});
