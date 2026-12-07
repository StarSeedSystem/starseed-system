import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect } from "vitest";
import {
    obtenerEstadoCanalEspecializado,
    sanearAdjuntoRico,
    sanearContextoEntrega,
    sanearNodosSync,
    sanearPermisosCapa,
    sanearRespuestaArchivo,
    parsearRegistroJson,
    resumenAlcanceSinPersonas,
} from "../canales-direccion-servidor";

describe("canales-direccion-ricos", () => {
    describe("sanearAdjuntoRico", () => {
        it("sanea adjunto válido con nombre y formato", () => {
            const adjunto = { nombre: "doc.pdf", formato: "pdf" };
            const resultado = sanearAdjuntoRico(adjunto);
            expect(resultado).toEqual({ nombre: "doc.pdf", formato: "pdf" });
        });

        it("sanea adjunto con todos los campos opcionales", () => {
            const adjunto = {
                nombre: "doc.pdf",
                formato: "pdf",
                categoria_media: "documento",
                mime: "application/pdf",
                tamano: 1024,
                ruta_capa: "/library/docs",
                url_biblioteca: "/biblioteca/doc.pdf",
                url_visor: "https://visor/doc.pdf",
                url_preview: "https://preview/doc.pdf",
                url_drive: "https://drive.google.com/doc.pdf",
                extracto: "Extracto del documento",
                herramientas_abiertas: true,
                version: "v2",
                versiones: ["v1", "v2"],
            };
            const resultado = sanearAdjuntoRico(adjunto);
            expect(resultado).toMatchObject({
                nombre: "doc.pdf",
                formato: "pdf",
                categoria_media: "documento",
                mime: "application/pdf",
                tamano: 1024,
                ruta_capa: "/library/docs",
                url_biblioteca: "/biblioteca/doc.pdf",
                url_visor: "https://visor/doc.pdf",
                url_preview: "https://preview/doc.pdf",
                url_drive: "https://drive.google.com/doc.pdf",
                extracto: "Extracto del documento",
                herramientas_abiertas: true,
                version: "v2",
                versiones: ["v1", "v2"],
            });
        });

        it("devuelve null si faltan nombre o formato", () => {
            expect(sanearAdjuntoRico({ nombre: "test.pdf" })).toBeNull();
            expect(sanearAdjuntoRico({ formato: "pdf" })).toBeNull();
            expect(sanearAdjuntoRico({})).toBeNull();
            expect(sanearAdjuntoRico(null)).toBeNull();
        });

        it("devuelve null si nombre o formato no son strings", () => {
            expect(sanearAdjuntoRico({ nombre: 123, formato: "pdf" })).toBeNull();
            expect(sanearAdjuntoRico({ nombre: "test.pdf", formato: 456 })).toBeNull();
        });

        it("no recorta espacios de strings (solo oculta secrets)", () => {
            const adjunto = { nombre: "  test.pdf  ", formato: "  pdf  " };
            const resultado = sanearAdjuntoRico(adjunto);
            expect(resultado?.nombre).toBe("  test.pdf  ");
            expect(resultado?.formato).toBe("  pdf  ");
        });
    });

    describe("sanearContextoEntrega", () => {
        it("sanea contexto válido con todos los campos requeridos", () => {
            const ctx = {
                proyecto: "proyecto-test",
                paso: "paso-1",
                parte: "parte-A",
                plan: "plan-test",
                estado: "pendiente",
                resumen: "resumen",
                version: "1.0.0",
            };
            const resultado = sanearContextoEntrega(ctx);
            expect(resultado).toEqual(ctx);
        });

        it("devuelve null si faltan campos requeridos", () => {
            expect(sanearContextoEntrega({
                proyecto: "test",
                paso: "1",
            })).toBeNull();
            expect(sanearContextoEntrega(null)).toBeNull();
        });

        it("no recorta espacios de strings", () => {
            const ctx = {
                proyecto: "  mi-proyecto  ",
                paso: "paso-1",
                parte: "parte-A",
                plan: "plan-test",
                estado: "en-progreso",
                resumen: "resumen del paso",
                version: "1.0.0",
            };
            const resultado = sanearContextoEntrega(ctx);
            expect(resultado?.proyecto).toBe("  mi-proyecto  ");
        });
    });

    describe("sanearNodosSync", () => {
        it("sanea array de nodos válidos", () => {
            const nodos = [
                { nodo: "nodo-1", estado: "ok" },
                { nodo: "nodo-2", estado: "error", detalle: "timeout" },
            ];
            const resultado = sanearNodosSync(nodos);
            expect(resultado).toHaveLength(2);
            expect(resultado?.[0]).toEqual({ nodo: "nodo-1", estado: "ok" });
            expect(resultado?.[1]).toEqual({ nodo: "nodo-2", estado: "error", detalle: "timeout" });
        });

        it("filtra nodos inválidos", () => {
            const nodos = [
                { nodo: "nodo-1", estado: "ok" },
                { invalido: true },
                { nodo: 123, estado: "ok" },
            ];
            const resultado = sanearNodosSync(nodos);
            expect(resultado).toHaveLength(1);
        });

        it("devuelve null si no es array o está vacío", () => {
            expect(sanearNodosSync(null)).toBeNull();
            expect(sanearNodosSync({})).toBeNull();
            expect(sanearNodosSync([])).toBeNull();
        });

        it("no recorta espacios de strings", () => {
            const nodos = [{ nodo: "  nodo-1  ", estado: "  ok  " }];
            const resultado = sanearNodosSync(nodos);
            expect(resultado?.[0]).toEqual({ nodo: "  nodo-1  ", estado: "  ok  " });
        });
    });

    describe("sanearPermisosCapa", () => {
        it("sanea permisos válidos con todos los campos requeridos", () => {
            const perms = {
                capa: "biblioteca",
                visibilidad: "privada",
                acceso: "read",
                propietario: "alex",
                ruta_raiz: "/library",
            };
            const resultado = sanearPermisosCapa(perms);
            expect(resultado).toEqual(perms);
        });

        it("devuelve null si faltan campos requeridos", () => {
            expect(sanearPermisosCapa({
                capa: "biblioteca",
                visibilidad: "privada",
            })).toBeNull();
            expect(sanearPermisosCapa(null)).toBeNull();
        });

        it("no recorta espacios de strings", () => {
            const perms = {
                capa: "  biblioteca  ",
                visibilidad: "privada",
                acceso: "read",
                propietario: "alex",
                ruta_raiz: "/library",
            };
            const resultado = sanearPermisosCapa(perms);
            expect(resultado?.capa).toBe("  biblioteca  ");
        });
    });

    describe("sanearRespuestaArchivo", () => {
        it("sanea respuesta válida con todos los campos", () => {
            const resp = {
                mensaje_id: "msg-123",
                archivo: "documento.txt",
                version: "1.0",
                accion: "editar",
            };
            const resultado = sanearRespuestaArchivo(resp);
            expect(resultado).toEqual(resp);
        });

        it("devuelve objeto solo con campos válidos", () => {
            const resp = {
                mensaje_id: "msg-123",
                archivo: 456,
                accion: "editar",
            };
            const resultado = sanearRespuestaArchivo(resp);
            expect(resultado).toEqual({ mensaje_id: "msg-123", accion: "editar" });
        });

        it("devuelve null si no es objeto", () => {
            expect(sanearRespuestaArchivo(null)).toBeNull();
            expect(sanearRespuestaArchivo("string")).toBeNull();
        });

        it("no recorta espacios de strings", () => {
            const resp = {
                mensaje_id: "  msg-123  ",
                archivo: "documento.txt",
            };
            const resultado = sanearRespuestaArchivo(resp);
            expect(resultado?.mensaje_id).toBe("  msg-123  ");
        });
    });

    describe("parsearRegistroJson", () => {
        it("parsea registros y filtra tipo entrega", () => {
            const records = [
                { id: "msg-1", de: "user", texto: "Hola" },
                { id: "entrega-1", tipo: "entrega", texto: "Entrega" },
                { id: "msg-2", de: "user", texto: "Adiós" },
            ];
            const resultado = parsearRegistroJson(records);
            expect(resultado).toHaveLength(2);
            expect(resultado[0].id).toBe("msg-1");
            expect(resultado[1].id).toBe("msg-2");
        });

        it("incluye campos ricos cuando están presentes", () => {
            const records = [
                {
                    id: "msg-1",
                    de: "user",
                    texto: "Con adjuntos",
                    archivos: [
                        { nombre: "doc.pdf", formato: "pdf", tamano: 1024 },
                    ],
                    contexto: {
                        proyecto: "proyecto-test",
                        paso: "paso-1",
                        parte: "A",
                        plan: "plan",
                        estado: "activo",
                        resumen: "Resumen",
                        version: "1.0",
                    },
                    nodos_sync: [{ nodo: "nodo-1", estado: "ok" }],
                    capa_permisos: {
                        capa: "lib",
                        visibilidad: "priv",
                        acceso: "read",
                        propietario: "alex",
                        ruta_raiz: "/lib",
                    },
                    respuesta_a: {
                        mensaje_id: "msg-orig",
                        archivo: "orig.txt",
                        version: "1.0",
                        accion: "subir",
                    },
                },
            ];
            const resultado = parsearRegistroJson(records);
            expect(resultado[0].archivos).toBeDefined();
            expect(resultado[0].contexto).toBeDefined();
            expect(resultado[0].nodos_sync).toBeDefined();
            expect(resultado[0].capa_permisos).toBeDefined();
            expect(resultado[0].respuesta_a).toBeDefined();
        });

        it("asigna ID autogenerado cuando falta", () => {
            const records = [
                { de: "user", texto: "Sin id" },
            ];
            const resultado = parsearRegistroJson(records);
            expect(resultado[0].id).toBe("msg-0");
        });

        it("filtra mensajes vacíos", () => {
            const records = [
                { id: "msg-1", de: "user", texto: "Válido" },
                { id: "msg-2", de: "user", texto: "   " },
            ];
            const resultado = parsearRegistroJson(records);
            expect(resultado).toHaveLength(1);
        });

        it("asigna valores por defecto", () => {
            const records = [{ id: "msg-1", texto: "Minimal" }];
            const resultado = parsearRegistroJson(records);
            expect(resultado[0].de).toBe("sistema");
            expect(resultado[0].rol).toBe("director");
        });
    });

    describe("MensajeCanalEspecializado", () => {
        it("incluye archivos como AdjuntoRicoCanal[] opcional", () => {
            const adjunto = { nombre: "test.pdf", formato: "pdf", categoria_media: "documento" };
            const mensaje = {
                id: "msg-1",
                de: "test",
                rol: "director",
                texto: "mensaje con adjunto",
                archivos: [adjunto],
            };
            expect(mensaje.archivos).toBeDefined();
            expect(mensaje.archivos?.[0].nombre).toBe("test.pdf");
        });

        it("incluye contexto como ContextoEntregaCanal opcional", () => {
            const ctx = {
                proyecto: "proyecto-test",
                paso: "paso-1",
                parte: "parte-A",
                plan: "plan-test",
                estado: "pendiente",
                resumen: "resumen",
                version: "1.0.0",
            };
            const mensaje = {
                id: "msg-2",
                de: "test",
                rol: "director",
                texto: "mensaje con contexto",
                contexto: ctx,
            };
            expect(mensaje.contexto).toBeDefined();
            expect(mensaje.contexto?.proyecto).toBe("proyecto-test");
        });

        it("incluye nodos_sync como EstadoNodoSincronia[] opcional", () => {
            const nodos = [
                { nodo: "nodo-1", estado: "ok" },
                { nodo: "nodo-2", estado: "error", detalle: "fallo" },
            ];
            const mensaje = {
                id: "msg-3",
                de: "test",
                rol: "director",
                texto: "mensaje con nodos",
                nodos_sync: nodos,
            };
            expect(mensaje.nodos_sync).toBeDefined();
            expect(mensaje.nodos_sync?.length).toBe(2);
            expect(mensaje.nodos_sync?.[1].detalle).toBe("fallo");
        });

        it("incluye capa_permisos como PermisosCapaCanal opcional", () => {
            const perms = {
                capa: "capa-test",
                visibilidad: "privada",
                acceso: "read",
                propietario: "alex",
                ruta_raiz: "/library",
            };
            const mensaje = {
                id: "msg-4",
                de: "test",
                rol: "director",
                texto: "mensaje con permisos",
                capa_permisos: perms,
            };
            expect(mensaje.capa_permisos).toBeDefined();
            expect(mensaje.capa_permisos?.capa).toBe("capa-test");
        });

        it("incluye respuesta_a como RespuestaArchivoCanal opcional", () => {
            const resp = {
                mensaje_id: "msg-original",
                archivo: "archivo.txt",
                version: "1.0.0",
                accion: "subir",
            };
            const mensaje = {
                id: "msg-5",
                de: "test",
                rol: "director",
                texto: "respuesta a archivo",
                respuesta_a: resp,
            };
            expect(mensaje.respuesta_a).toBeDefined();
            expect(mensaje.respuesta_a?.mensaje_id).toBe("msg-original");
            expect(mensaje.respuesta_a?.archivo).toBe("archivo.txt");
        });
    });

    describe("resumenAlcanceSinPersonas", () => {
        it("conserva los conteos y quita el nombre o dirección del último objetivo", () => {
            const resumen = {
                pendientes: 3,
                aprobadosSinEnviar: 1,
                contactosListas: 2,
                contactosTotal: 40,
                ultimoObjetivo: "persona@ejemplo.com",
                ultimoEstado: "borrador",
            };
            const limpio = resumenAlcanceSinPersonas(resumen);
            expect(limpio).toEqual({
                pendientes: 3,
                aprobadosSinEnviar: 1,
                contactosListas: 2,
                contactosTotal: 40,
                ultimoEstado: "borrador",
            });
            expect("ultimoObjetivo" in limpio).toBe(false);
            expect(resumen.ultimoObjetivo).toBe("persona@ejemplo.com");
        });

        it("no falla cuando el resumen no trae último objetivo", () => {
            const resumen = {
                pendientes: 0,
                aprobadosSinEnviar: 0,
                contactosListas: 0,
                contactosTotal: 0,
            };
            expect(resumenAlcanceSinPersonas(resumen)).toEqual(resumen);
        });
    });

    describe("obtenerEstadoCanalEspecializado · contactos", () => {
        it("aplica el resumen de alcance sin personas en el hilo de contactos", async () => {
            const tmp = mkdtempSync(path.join(os.tmpdir(), "starseed-contactos-"));
            const home = path.join(tmp, "home");
            const raiz = path.join(tmp, "repo");
            const dirAlcance = path.join(raiz, "starseed_memory_root", "alcance");
            mkdirSync(dirAlcance, { recursive: true });
            mkdirSync(path.join(home, ".starseed"), { recursive: true });
            writeFileSync(
                path.join(dirAlcance, "pendientes.json"),
                JSON.stringify([
                    {
                        destinatario: "Persona Real <persona@ejemplo.com>",
                        estado: "borrador",
                        aprobado: true,
                    },
                ]),
            );
            writeFileSync(
                path.join(dirAlcance, "contactos-comunidades.json"),
                JSON.stringify([{ id: "a" }, { id: "b" }]),
            );

            const previoRaiz = process.env.STARSEED_ROOT;
            const previoHome = process.env.HOME;
            process.env.STARSEED_ROOT = raiz;
            process.env.HOME = home;
            try {
                const estado = await obtenerEstadoCanalEspecializado("contactos");
                expect(estado.canal).toBe("contactos");
                expect(estado.produccion?.alcance).toEqual({
                    pendientes: 1,
                    aprobadosSinEnviar: 1,
                    contactosListas: 1,
                    contactosTotal: 2,
                    ultimoEstado: "borrador",
                });
                expect(estado.produccion?.alcance).not.toHaveProperty("ultimoObjetivo");
            } finally {
                if (previoRaiz === undefined) delete process.env.STARSEED_ROOT;
                else process.env.STARSEED_ROOT = previoRaiz;
                if (previoHome === undefined) delete process.env.HOME;
                else process.env.HOME = previoHome;
                rmSync(tmp, { recursive: true, force: true });
            }
        });
    });
});