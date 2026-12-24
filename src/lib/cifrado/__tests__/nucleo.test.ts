import { describe, expect, it } from "vitest";
import {
  VUELTAS, abrirLlave, cifrarTexto, conSobres, crearLlave, descifrarTexto, esCifrado, hacerSobre, importarClave,
  leerCabecera, leerLlavero, nuevoCodigo, normalizarCodigo, problemaContrasena,
} from "../nucleo.mjs";

const RAPIDO = 100_000;
const FRASE = "una frase larga de prueba";

describe("núcleo del cifrado", () => {
  it("cifra y abre cualquier texto con la contraseña y con el código", async () => {
    const k = await crearLlave(FRASE, RAPIDO);
    const clave = await importarClave(k.bytes);
    for (const texto of ["", "hola", "ñandú · 🌱\n---\nx", "a".repeat(300_000)]) {
      const cerrado = await cifrarTexto(clave, k, texto);
      expect(esCifrado(cerrado)).toBe(true);
      if (texto) expect(cerrado).not.toContain(texto);
      expect(await descifrarTexto(clave, cerrado)).toBe(texto);
    }
    expect(await abrirLlave(k, FRASE)).toEqual(k.bytes);
    expect(await abrirLlave(k, k.codigo.toLowerCase().replaceAll("-", " "))).toEqual(k.bytes);
    expect(await abrirLlave(k, "otra frase larga distinta")).toBeNull();
    expect(await abrirLlave(k, nuevoCodigo())).toBeNull();
  });

  it("cada copia se abre sola: los sobres viajan en la cabecera", async () => {
    const k = await crearLlave(FRASE, RAPIDO);
    const cerrado = await cifrarTexto(await importarClave(k.bytes), k, "dato");
    const bytes = await abrirLlave(leerCabecera(cerrado)!, FRASE);
    expect(await descifrarTexto(await importarClave(bytes!), cerrado)).toBe("dato");
  });

  it("nota si alguien cambia el contenido y nunca repite el mismo cifrado", async () => {
    const k = await crearLlave(FRASE, RAPIDO);
    const clave = await importarClave(k.bytes);
    const cerrado = await cifrarTexto(clave, k, "dato importante");
    expect(await cifrarTexto(clave, k, "dato importante")).not.toBe(cerrado);
    const lineas = cerrado.split("\n");
    const cuerpo = lineas[2];
    lineas[2] = (cuerpo[0] === "A" ? "B" : "A") + cuerpo.slice(1);
    await expect(descifrarTexto(clave, lineas.join("\n"))).rejects.toThrow();
  });

  it("cambiar los sobres cambia la contraseña sin tocar el contenido", async () => {
    const k = await crearLlave(FRASE, RAPIDO);
    const clave = await importarClave(k.bytes);
    const cerrado = await cifrarTexto(clave, k, "dato");
    const otro = conSobres(cerrado, [await hacerSobre(k.bytes, k.llave, "contrasena", "la segunda frase larga", RAPIDO)]);
    expect(await abrirLlave(leerCabecera(otro)!, FRASE)).toBeNull();
    expect(await abrirLlave(leerCabecera(otro)!, "la segunda frase larga")).toEqual(k.bytes);
    expect(await descifrarTexto(clave, otro)).toBe("dato");
  });

  it("rechaza llaveros falsos y vueltas fuera de rango, y ordena los campos siempre igual", async () => {
    expect(VUELTAS).toBeGreaterThanOrEqual(600_000);
    const k = await crearLlave(FRASE, RAPIDO);
    expect(leerLlavero(null)).toBeNull();
    expect(leerLlavero({ ...k, llave: "../x" })).toBeNull();
    expect(leerLlavero({ ...k, sobres: k.sobres.map((s) => ({ ...s, vueltas: 1e12 })) })).toBeNull();
    const revuelto = k.sobres.map((s) => Object.fromEntries(Object.entries(s).reverse()));
    expect(JSON.stringify(leerLlavero({ llave: k.llave, sobres: revuelto })!.sobres)).toBe(JSON.stringify(k.sobres));
  });

  it("contraseñas cortas fuera; el código admite letras que se confunden", () => {
    expect(problemaContrasena("corta")).toBeTruthy();
    expect(problemaContrasena(FRASE)).toBeNull();
    expect(normalizarCodigo("oO-iIlL")).toBe("001111");
  });
});
