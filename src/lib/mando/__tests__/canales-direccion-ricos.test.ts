import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { existsSync, writeFileSync, rmSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import {
    AdjuntoRicoCanal,
    ContextoEntregaCanal,
    EstadoNodoSincronia,
    PermisosCapaCanal,
    RespuestaArchivoCanal,
} from "../mensajes-ricos-canal";
import { leerMensajesJsonl, enviarMensajeCanalEspecializado } from "../canales-direccion-servidor";

describe("canales-direccion-ricos", () => {
    describe("MensajeCanalEspecializado campos ricos", () => {
        it("incluye archivos como AdjuntoRicoCanal[] opcional", () => {
            const adjunto: AdjuntoRicoCanal = {
                nombre: "test.pdf",
                formato: "pdf",
                categoria_media: "documento",
            };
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
            const ctx: ContextoEntregaCanal = {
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
            const nodos: EstadoNodoSincronia[] = [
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
            const perms: PermisosCapaCanal = {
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
            const resp: RespuestaArchivoCanal = {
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

    describe("leerMensajesJsonl saneado", () => {
        const testDir = join(__dirname, "..", "..", "..", "..", ".test-tmp");
        const testFile = join(testDir, "test-canal.jsonl");

        beforeAll(() => {
            if (!existsSync(testDir)) mkdirSync(testDir, { recursive: true });
        });

        afterAll(() => {
            if (existsSync(testFile)) rmSync(testFile);
            if (existsSync(testDir)) rmSync(testDir, { recursive: true });
        });

        it("lee archivos desde JSONL y los sana", () => {
            const jsonl = [
                {
                    id: "msg-1",
                    de: "usuario",
                    rol: "director",
                    texto: "Hola con adjunto",
                    archivos: [
                        { nombre: "  test.pdf  ", formato: "pdf", categoria_media: "documento", mime: "application/pdf" },
                        { nombre: "imagen.png", formato: "png", categoria_media: "imagen" },
                    ],
                },
                {
                    id: "msg-2",
                    de: "usuario",
                    rol: "director",
                    texto: "Sin adjuntos",
                },
            ].map((l) => JSON.stringify(l)).join("\n");

            writeFileSync(testFile, jsonl, "utf-8");
            const mensajes = leerMensajesJsonl(testFile, 10);

            expect(mensajes.length).toBe(2);
            expect(mensajes[0].archivos).toBeDefined();
            expect(mensajes[0].archivos?.length).toBe(2);
            expect(mensajes[0].archivos?.[0].nombre).toBe("  test.pdf  ");
            expect(mensajes[0].archivos?.[0].formato).toBe("pdf");
            expect(mensajes[0].archivos?.[0].categoria_media).toBe("documento");
            expect(mensajes[0].archivos?.[0].mime).toBe("application/pdf");
            expect(mensajes[0].archivos?.[1].nombre).toBe("imagen.png");
            expect(mensajes[1].archivos).toBeUndefined();
        });

        it("lee contexto desde JSONL y lo sana", () => {
            const jsonl = [
                {
                    id: "msg-1",
                    de: "usuario",
                    rol: "director",
                    texto: "Con contexto",
                    contexto: {
                        proyecto: "  mi-proyecto  ",
                        paso: "paso-1",
                        parte: "parte-A",
                        plan: "plan-test",
                        estado: "en-progreso",
                        resumen: "resumen del paso",
                        version: "1.0.0",
                    },
                },
            ].map((l) => JSON.stringify(l)).join("\n");

            writeFileSync(testFile, jsonl, "utf-8");
            const mensajes = leerMensajesJsonl(testFile, 10);

            expect(mensajes.length).toBe(1);
            expect(mensajes[0].contexto).toBeDefined();
            expect(mensajes[0].contexto?.proyecto).toBe("  mi-proyecto  ");
            expect(mensajes[0].contexto?.paso).toBe("paso-1");
            expect(mensajes[0].contexto?.parte).toBe("parte-A");
        });

        it("lee nodos_sync desde JSONL y los sana", () => {
            const jsonl = [
                {
                    id: "msg-1",
                    de: "usuario",
                    rol: "director",
                    texto: "Con nodos sync",
                    nodos_sync: [
                        { nodo: "  nodo-1  ", estado: "ok" },
                        { nodo: "nodo-2", estado: "error", detalle: "  timeout  " },
                        { invalido: true },
                    ],
                },
            ].map((l) => JSON.stringify(l)).join("\n");

            writeFileSync(testFile, jsonl, "utf-8");
            const mensajes = leerMensajesJsonl(testFile, 10);

            expect(mensajes.length).toBe(1);
            expect(mensajes[0].nodos_sync).toBeDefined();
            expect(mensajes[0].nodos_sync?.length).toBe(2);
            expect(mensajes[0].nodos_sync?.[0].nodo).toBe("  nodo-1  ");
            expect(mensajes[0].nodos_sync?.[0].estado).toBe("ok");
            expect(mensajes[0].nodos_sync?.[1].nodo).toBe("nodo-2");
            expect(mensajes[0].nodos_sync?.[1].estado).toBe("error");
            expect(mensajes[0].nodos_sync?.[1].detalle).toBe("  timeout  ");
        });

        it("lee capa_permisos desde JSONL y lo sana", () => {
            const jsonl = [
                {
                    id: "msg-1",
                    de: "usuario",
                    rol: "director",
                    texto: "Con permisos",
                    capa_permisos: {
                        capa: "  biblioteca  ",
                        visibilidad: "privada",
                        acceso: "read",
                        propietario: "alex",
                        ruta_raiz: "/library",
                    },
                },
            ].map((l) => JSON.stringify(l)).join("\n");

            writeFileSync(testFile, jsonl, "utf-8");
            const mensajes = leerMensajesJsonl(testFile, 10);

            expect(mensajes.length).toBe(1);
            expect(mensajes[0].capa_permisos).toBeDefined();
            expect(mensajes[0].capa_permisos?.capa).toBe("  biblioteca  ");
            expect(mensajes[0].capa_permisos?.visibilidad).toBe("privada");
            expect(mensajes[0].capa_permisos?.acceso).toBe("read");
            expect(mensajes[0].capa_permisos?.propietario).toBe("alex");
            expect(mensajes[0].capa_permisos?.ruta_raiz).toBe("/library");
        });

        it("lee respuesta_a desde JSONL y lo sana", () => {
            const jsonl = [
                {
                    id: "msg-1",
                    de: "usuario",
                    rol: "director",
                    texto: "Respondiendo a archivo",
                    respuesta_a: {
                        mensaje_id: "  msg-original  ",
                        archivo: "archivo.txt",
                        version: "1.0.0",
                        accion: "subir",
                    },
                },
            ].map((l) => JSON.stringify(l)).join("\n");

            writeFileSync(testFile, jsonl, "utf-8");
            const mensajes = leerMensajesJsonl(testFile, 10);

            expect(mensajes.length).toBe(1);
            expect(mensajes[0].respuesta_a).toBeDefined();
            expect(mensajes[0].respuesta_a?.mensaje_id).toBe("  msg-original  ");
            expect(mensajes[0].respuesta_a?.archivo).toBe("archivo.txt");
            expect(mensajes[0].respuesta_a?.version).toBe("1.0.0");
            expect(mensajes[0].respuesta_a?.accion).toBe("subir");
        });

        it("ignora líneas tipo entrega", () => {
            const jsonl = [
                { id: "msg-1", de: "usuario", rol: "director", texto: "Normal", tipo: "chat" },
                { id: "entrega-1", de: "sistema", rol: "sistema", texto: "Entrega", tipo: "entrega" },
                { id: "msg-2", de: "usuario", rol: "director", texto: "Otro normal" },
            ].map((l) => JSON.stringify(l)).join("\n");

            writeFileSync(testFile, jsonl, "utf-8");
            const mensajes = leerMensajesJsonl(testFile, 10);

            expect(mensajes.length).toBe(2);
            expect(mensajes[0].id).toBe("msg-1");
            expect(mensajes[1].id).toBe("msg-2");
        });

        it("devuelve array vacío si el archivo no existe", () => {
            const mensajes = leerMensajesJsonl(join(testDir, "no-existe.jsonl"), 10);
            expect(mensajes).toEqual([]);
        });

        it("sanea campos opcionales de AdjuntoRicoCanal", () => {
            const jsonl = [
                {
                    id: "msg-1",
                    de: "usuario",
                    rol: "director",
                    texto: "Adjunto completo",
                    archivos: [
                        {
                            nombre: "doc.pdf",
                            formato: "pdf",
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
                        },
                    ],
                },
            ].map((l) => JSON.stringify(l)).join("\n");

            writeFileSync(testFile, jsonl, "utf-8");
            const mensajes = leerMensajesJsonl(testFile, 10);

            expect(mensajes[0].archivos?.[0]).toMatchObject({
                nombre: "doc.pdf",
                formato: "pdf",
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
    });

    describe("enviarMensajeCanalEspecializado con respuestaA", () => {
        it("acepta parámetro opcional respuestaA en la firma", () => {
            const respuestaA: RespuestaArchivoCanal = {
                mensaje_id: "msg-123",
                archivo: "test.txt",
                version: "1.0",
                accion: "editar",
            };

            expect(typeof enviarMensajeCanalEspecializado).toBe("function");
            expect(enviarMensajeCanalEspecializado.length).toBe(2);
        });

        it("tiene el parámetro respuestaA opcional en la signatura TypeScript", () => {
            const respuestaA: RespuestaArchivoCanal = {
                mensaje_id: "msg-123",
                archivo: "test.txt",
                version: "1.0",
                accion: "editar",
            };

            expect(() => {
                enviarMensajeCanalEspecializado("principal", "test", "origen", respuestaA);
            }).not.toThrow();

            expect(() => {
                enviarMensajeCanalEspecializado("principal", "test");
            }).not.toThrow();
        });

        it("rechaza mensaje vacío sin llamar al script", async () => {
            const result = await enviarMensajeCanalEspecializado("principal", "   ", "test");

            expect(result.ok).toBe(false);
            expect(result.detalle).toBe("El mensaje está vacío.");
            expect(result.canal).toBe("principal");
        });
    });
});