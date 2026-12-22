/**
 * FPR1221Ab · Redactor común de secretos (FF-CFG-39..40, FF-PRV-06).
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar): `tests/test_redact.py`.
 * Todas las claves son inventadas y se montan al ejecutar: ninguna cadena del archivo tiene forma de clave.
 */
import { describe, expect, it } from "vitest";
import { MARCA_OCULTO as M, MAX_REDACTAR, redactar } from "../redactar";

const CLAVE_OR = ["sk", "or", "v1", "0a".repeat(16)].join("-");
const CLAVE_RARA = ["zz9plural", "z", "alpha", "synthetic", "777"].join("-");
const CLAVE_GOOGLE = "AI" + "za" + "S".repeat(35);
const FICHA = "abcdef" + "1234567890" + "secret";
const PASE = ["synthetic", "proxy", "pass"].join("-");
const JWT = ["ey" + "JhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9", "ey" + "JzdWIiOiJ0ZXN0LXN1YmplY3QifQ", "dGVzdHNpZ25hdHVyZWR1bW15"].join(".");
const BASE64 = "aB3/dE6+gH9j" + "K2mN/5pQ8rS1" + "tU4vW7xY0zA=";
const ENTRE_COMILLAS = JSON.stringify({ api_key: "ab".repeat(6), note: `x ${["sk", "ant", "api03", "a".repeat(8)].join("-")}` });

describe("vectores de Freefall", () => {
  it("un mensaje de error que repite la clave llega redactado y sigue siendo útil", () => {
    expect(redactar(`HTTP 401 · Invalid API key: ${CLAVE_OR}`)).toBe(`HTTP 401 · Invalid API key: ${M}`);
    expect(redactar(`upstream said ${CLAVE_OR}`)).toBe(`upstream said ${M}`);
  });

  it("cuerpo con la consulta y las cabeceras repetidas", () => {
    const s = redactar(`502 Bad Gateway\nGET /v1/chat?key=${CLAVE_GOOGLE}&alt=sse\nAuthorization: Bearer ${CLAVE_OR}\nx-api-key: ${CLAVE_RARA}\n`);
    expect(s).toBe(`502 Bad Gateway\nGET /v1/chat?key=${M}&alt=sse\nAuthorization: Bearer ${M}\nx-api-key: ${M}\n`);
  });

  it("un valor conocido sin forma de clave se tapa donde esté", () => {
    const valor = "valor-sin-forma";
    expect(redactar(`bad token ${valor}`)).toContain(valor);
    expect(redactar(`bad token ${valor}`, [valor])).toBe(`bad token ${M}`);
    expect(redactar("a es b", ["es"])).toBe("a es b"); // demasiado corto para ser una clave
  });

  it("al cortar después de redactar no queda media clave", () => {
    expect(redactar("x ".repeat(190) + CLAVE_OR).slice(0, 400)).not.toContain("sk-");
  });

  it("claves dentro de JSON; las palabras corrientes se quedan", () => {
    const s = redactar(ENTRE_COMILLAS);
    expect(JSON.parse(s)).toEqual({ api_key: M, note: `x ${M}` });
    for (const normal of ["model not found (404), retry later", "quota (rate_limited)", "Bearer"]) expect(redactar(normal)).toBe(normal);
  });

  it.each(["ApiKey", "Token", "OAuth", "Digest"])("Authorization con esquema %s: tapa el token, no el esquema", (esquema) => {
    expect(redactar(`dijo Authorization: ${esquema} ${FICHA} (401)`)).toBe(`dijo Authorization: ${esquema} ${M} (401)`);
  });

  it.each(["CustomScheme", "Foo", "x"])("Authorization con esquema desconocido %s: no sobrevive nada del valor", (esquema) => {
    expect(redactar(`dijo Authorization: ${esquema} abc-def (401)`)).toBe(`dijo Authorization: ${M}`);
  });

  it("JWT", () => {
    expect(redactar(`token rejected: ${JWT} retry later`)).toBe(`token rejected: ${M} retry later`);
  });

  it("el valor conocido más largo gana a su prefijo", () => {
    const largo = "secreto" + "-palabra";
    expect(redactar(`a ${largo} b`, [largo.slice(0, 9), largo])).toBe(`a ${M} b`);
  });

  it.each([
    [`InvalidProxy: socks5h://user:ab/${PASE}@127.0.0.1:9`, `InvalidProxy: socks5h://${M}@127.0.0.1:9`],
    [`cannot connect to http://u:p@ss/${PASE}@proxy.example:3128 now`, `cannot connect to http://${M}@proxy.example:3128 now`],
    ["https://api.example/v1/models is fine", "https://api.example/v1/models is fine"],
  ])("credenciales de URL %#", (texto, esperado) => expect(redactar(texto)).toBe(esperado));

  it.each(["http://a/", "://", "a@", "http://u:p@h/", "eyJabcdefgh-", "authorization ", ".", "a.", "Bearer "])("texto enorme de «%s»: rápido", (trozo) => {
    const inicio = performance.now();
    const s = redactar(trozo.repeat(Math.ceil(200_000 / trozo.length)));
    expect(performance.now() - inicio).toBeLessThan(1500);
    expect(s.length).toBeLessThanOrEqual(MAX_REDACTAR);
  });

  it("solo mira los primeros 64 KB y no deja una clave partida en el corte", () => {
    const relleno = "hola ".repeat(Math.floor(MAX_REDACTAR / 5) - 1);
    const s = redactar(relleno + CLAVE_OR + " cola");
    expect(s).toBe(relleno.trimEnd());
  });
});

describe("contrato del redactor común", () => {
  const SECRETOS: [string, string][] = [
    ["32 o más alfanuméricos", "k".repeat(32)],
    ["lo que marca pareceClave", "abcdefghij" + "0123456789"],
    ["lo que marca pareceSecreto", "aB3$dE6" + "!gH9.jK2%mN5" + "&pQ8*rS1"],
    ["base64 con barras", BASE64],
    ["clave ya enmascarada", "gs" + "k_ab12" + "*".repeat(8) + "wxyz"],
    ["AWS", "AK" + "IA" + "Z7".repeat(8)],
    ["GitHub", "gh" + "p_" + "aZ".repeat(10)],
  ];
  it.each(SECRETOS)("%s", (_nombre, secreto) => {
    expect(redactar(`falló con ${secreto}.`)).toBe(`falló con ${M}.`);
    expect(redactar(`{"valor":"${secreto}"}`)).toBe(`{"valor":"${M}"}`);
  });

  it("token en la ruta o el fragmento de una URL, y contraseñas con etiqueta", () => {
    expect(redactar(`https://h.example/gancho/${FICHA}/x`)).toBe(`https://h.example/gancho/${M}/x`);
    expect(redactar("https://h.example/#access_token=abc&tipo=1")).toBe(`https://h.example/#access_token=${M}&tipo=1`);
    expect(redactar('password=perro-azul y "contraseña": "gato-verde"')).toBe(`password=${M} y "contraseña": "${M}"`);
  });

  it.each(["abre Documentos y baja", "", "contraseña: incorrecta", "/tmp/registro.log", "~/Documentos/notas.md", "src/lib/control-directo/redactar.ts:12:5",
    "modelo=qwen3-coder-plus en http://127.0.0.1:8790/completion", "2026-12-21T10:58:02.123Z · 3 avisos", "línea 1\n\n  línea 2\ttab"])("no cambia «%s»", (texto) => {
    expect(redactar(texto)).toBe(texto);
  });

  it("es idempotente, también con mezclas de trozos", () => {
    const trozos = [CLAVE_OR, CLAVE_RARA, CLAVE_GOOGLE, JWT, BASE64, FICHA, "Authorization: ", "Bearer ", "Foo ", "Token ", "?key=", "api_key=", "password=", "http://u:", "@h/", "://", " ", "\n", '"', ",", ".", "=", "[", "****", "abc"];
    let semilla = 7;
    const azar = () => (semilla = (semilla * 48271) % 2147483647);
    for (let i = 0; i < 4000; i++) {
      const x = Array.from({ length: 1 + (azar() % 7) }, () => trozos[azar() % trozos.length]).join("");
      const una = redactar(x);
      expect(redactar(una), JSON.stringify(x)).toBe(una);
    }
  });
});
