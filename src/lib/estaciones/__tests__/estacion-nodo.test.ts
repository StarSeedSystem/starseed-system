import { describe, expect, it } from "vitest";
import { validarEnlaceEstacion, enlaceConNodo, type EnlaceLeidoConNodo } from "@/lib/estaciones/transmision-parametrica";

const ID = "abcdefghijklmnopqrstuv";
const PRIV = `/estaciones/vivo/${ID}#f=ZmljaGE&k=dG9rZW4tc2VjcmV0bw`;
const PUB = `/estaciones/vivo/${ID}?f=ZmljaGE`;

describe("ES-04 · enlaceConNodo", () => {
  it("codifica un enlace con url, pase y modo en el fragmento n", () => {
    const enlace = `/estaciones/vivo/${ID}?f=ZmljaGE`;
    const datos: EnlaceLeidoConNodo = { u: "https://nodo.example.com", p: "1234567890.abc", m: "nodo" };
    const result = enlaceConNodo(enlace, datos);
    expect(result).toContain(enlace);
    expect(result).toContain("#n=");
    const frag = result.split("#")[1];
    const decoded = atob(frag.slice(2).replace(/-/g, "+").replace(/_/g, "/"));
    const obj = JSON.parse(decoded);
    expect(obj.u).toBe("https://nodo.example.com");
    expect(obj.p).toBe("1234567890.abc");
    expect(obj.m).toBe("nodo");
  });

  it("codifica modo 'solo-nodo'", () => {
    const result = enlaceConNodo(PUB, { u: "https://nodo.example.com", p: "1234567890.abc", m: "solo-nodo" });
    expect(result).toContain("#n=");
    const frag = result.split("#")[1];
    const decoded = atob(frag.slice(2).replace(/-/g, "+").replace(/_/g, "/"));
    const obj = JSON.parse(decoded);
    expect(obj.m).toBe("solo-nodo");
  });

  it("agrega n al final del fragmento existente", () => {
    const result = enlaceConNodo(PRIV, { u: "https://nodo.example.com", p: "1234567890.abc", m: "nodo" });
    expect(result).toContain("#n=");
  });
});

describe("ES-04 · validarEnlaceEstacion con n", () => {
  it("acepta una estación privada con n válido", () => {
    const datos: EnlaceLeidoConNodo = { u: "https://nodo.example.com", p: "1234567890.abc", m: "nodo" };
    const result = enlaceConNodo(PUB, datos);
    const parsed = validarEnlaceEstacion(result);
    expect(parsed).not.toBeNull();
    expect(parsed?.nodo).toEqual(datos);
    expect(parsed?.privada).toBe(false);
  });

  it("rechaza n mal formado", () => {
    const badN =PUB + "&n=malformado";
    expect(validarEnlaceEstacion(badN)).toBeNull();
  });

  it("rechaza claves desconocidas en el fragmento", () => {
    expect(validarEnlaceEstacion(`${PRIV}&c=clave`)).toBeNull();
    expect(validarEnlaceEstacion(`${PRIV}&x=valor`)).toBeNull();
  });
});