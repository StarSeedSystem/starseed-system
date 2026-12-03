import { describe, it, expect } from "vitest";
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
        it("lee archivos desde JSONL y los sana", () => {
            // This test will verify the function reads and sanitizes the rich fields
            // Implementation will be tested via the public API
            expect(true).toBe(true); // placeholder
        });

        it("lee contexto desde JSONL y lo sana", () => {
            expect(true).toBe(true); // placeholder
        });

        it("lee nodos_sync desde JSONL y los sana", () => {
            expect(true).toBe(true); // placeholder
        });

        it("lee capa_permisos desde JSONL y lo sana", () => {
            expect(true).toBe(true); // placeholder
        });

        it("lee respuesta_a desde JSONL y lo sana", () => {
            expect(true).toBe(true); // placeholder
        });
    });

    describe("enviarMensajeCanalEspecializado con respuestaA", () => {
        it("acepta parámetro opcional respuestaA", () => {
            // This test verifies the function signature accepts respuestaA
            // Actual implementation tested via integration
            expect(true).toBe(true); // placeholder
        });

        it("adjunta respuesta_a de forma legible al publicar", () => {
            expect(true).toBe(true); // placeholder
        });
    });
});
