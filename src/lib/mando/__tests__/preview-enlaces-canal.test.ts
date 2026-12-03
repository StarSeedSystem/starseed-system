import { describe, it, expect } from "vitest";
import { esUrlExternaSegura, extraerMetadatosOpenGraph, resolverRutaSeguraCapa, mimeSeguroPorExtension } from "../preview-enlaces-canal";

describe("esUrlExternaSegura", () => {
    it("acepta URLs http:// y https:// válidas", () => {
        expect(esUrlExternaSegura("http://example.com")).toBe(true);
        expect(esUrlExternaSegura("https://example.com")).toBe(true);
    });

    it("rechaza localhost", () => {
        expect(esUrlExternaSegura("http://localhost:3000")).toBe(false);
        expect(esUrlExternaSegura("http://127.0.0.1")).toBe(false);
    });

    it("rechaza rangos de IP privados", () => {
        expect(esUrlExternaSegura("http://10.0.0.1")).toBe(false);
        expect(esUrlExternaSegura("http://192.168.1.1")).toBe(false);
        expect(esUrlExternaSegura("http://169.254.0.1")).toBe(false);
    });

    it("rechaza IPv6 localhost", () => {
        expect(esUrlExternaSegura("http://[::1]")).toBe(false);
    });

    it("rechaza URLs con credenciales embebidas", () => {
        expect(esUrlExternaSegura("http://user:pass@example.com")).toBe(false);
    });
});

describe("extraerMetadatosOpenGraph", () => {
    it("extrae título y descripción de etiquetas og", () => {
        const html = `<html><head><meta property="og:title" content="Test Title" /><meta property="og:description" content="Test Description" /></head></html>`;
        const result = extraerMetadatosOpenGraph(html, "http://example.com");
        expect(result.titulo).toBe("Test Title");
        expect(result.descripcion).toBe("Test Description");
    });

    it("resuelve URLs relativas para imagen y favicon", () => {
        const html = `<html><head><meta property="og:image" content="/img/logo.png" /><meta property="og:site_name" content="Site" /></head></html>`;
        const result = extraerMetadatosOpenGraph(html, "http://example.com/pagina");
        expect(result.imagenUrl).toBe("http://example.com/img/logo.png");
    });

    it("devuelve camposvacíos cuando no hay etiquetas", () => {
        const html = `<html><head></head></html>`;
        const result = extraerMetadatosOpenGraph(html, "http://example.com");
        expect(result.titulo).toBe("");
        expect(result.descripcion).toBe("");
        expect(result.imagenUrl).toBe("");
        expect(result.faviconUrl).toBe("");
    });
});

describe("resolverRutaSeguraCapa", () => {
    it("acepta rutas limpias bajo produccion-starseed", () => {
        expect(resolverRutaSeguraCapa("produccion-starseed/archivo.txt")).toBe(true);
    });

    it("acepta rutas limpias bajo revision-taller", () => {
        expect(resolverRutaSeguraCapa("revision-taller/archivo.txt")).toBe(true);
    });

    it("rechaza rutas con ..", () => {
        expect(resolverRutaSeguraCapa("../secretos.txt")).toBe(false);
    });

    it("rechaza rutas codificadas %2e%2e", () => {
        expect(resolverRutaSeguraCapa("%2e%2e/secretos.txt")).toBe(false);
    });

    it("rechaza rutas absolutas", () => {
        expect(resolverRutaSeguraCapa("/etc/passwd")).toBe(false);
    });

    it("rechaza archivos de secretos *env*", () => {
        expect(resolverRutaSeguraCapa(".env.backend")).toBe(false);
    });

    it("rechaza archivos *.key", () => {
        expect(resolverRutaSeguraCapa("certificate.key")).toBe(false);
    });

    it("rechaza archivos *token*", () => {
        expect(resolverRutaSeguraCapa("api_token")).toBe(false);
    });
});

describe("mimeSeguroPorExtension", () => {
    it("acepta extensiones de texto e imagen seguras", () => {
        expect(mimeSeguroPorExtension("archivo.txt")).toBe(true);
        expect(mimeSeguroPorExtension("foto.png")).toBe(true);
        expect(mimeSeguroPorExtension("captura.jpg")).toBe(true);
    });

    it("rechaza extensiones ejecutables peligrosas", () => {
        expect(mimeSeguroPorExtension("script.js")).toBe(false);
        expect(mimeSeguroPorExtension("ejecutable.sh")).toBe(false);
    });
});
