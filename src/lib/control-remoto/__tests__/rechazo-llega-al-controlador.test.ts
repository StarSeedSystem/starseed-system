import { describe, it, expect } from "vitest";
import { destinoRespuestaControl } from "../canal";

describe("destinoRespuestaControl", () => {
    it("usa syncDeviceId del origen cuando el controlador no está en la lista de permisos", () => {
        const mensaje = {
            id: "msg-1",
            canal: "control-neuronas",
            cuerpo: { t: "control.sellado", v: 1, s: {} },
            origen: { tipo: "p2p" as const, enlaceId: "link-1", etiqueta: "teléfono", syncDeviceId: "neurona-controlador-123" },
            at: Date.now(),
        };
        const permiso = { encendido: true, nivel: "controlar" as const, controladores: [], pendientes: [] };
        const orden = { carga: { de: "huella-desconocida", accion: { nombre: "abrir-sesion", args: {} } } };

        const destino = destinoRespuestaControl(mensaje, permiso, orden);
        expect(destino).toBe("neurona-controlador-123");
    });

    it("usa neurona del controlador aceptado cuando está en controladores", () => {
        const mensaje = {
            id: "msg-2",
            canal: "control-neuronas",
            cuerpo: { t: "control.sellado", v: 1, s: {} },
            origen: { tipo: "p2p" as const, enlaceId: "link-2", etiqueta: "tableta", syncDeviceId: "neurona-origen-distinta" },
            at: Date.now(),
        };
        const permiso = {
            encendido: true,
            nivel: "controlar" as const,
            controladores: [{ huella: "huella-conocida", spki: "spki", cuenta: "cuenta", nombre: "Controlador", neurona: "neurona-controlador-aceptado", desde: new Date().toISOString() }],
            pendientes: [],
        };
        const orden = { carga: { de: "huella-conocida", accion: { nombre: "abrir-sesion", args: {} } } };

        const destino = destinoRespuestaControl(mensaje, permiso, orden);
        expect(destino).toBe("neurona-controlador-aceptado");
    });

    it("usa neurona del controlador pendiente cuando está en pendientes", () => {
        const mensaje = {
            id: "msg-3",
            canal: "control-neuronas",
            cuerpo: { t: "control.sellado", v: 1, s: {} },
            origen: { tipo: "p2p" as const, enlaceId: "link-3", etiqueta: "móvil", syncDeviceId: "neurona-origen-distinta" },
            at: Date.now(),
        };
        const permiso = {
            encendido: true,
            nivel: "controlar" as const,
            controladores: [],
            pendientes: [{ huella: "huella-pendiente", spki: "spki", cuenta: "cuenta", nombre: "Pendiente", neurona: "neurona-pendiente", desde: new Date().toISOString() }],
        };
        const orden = { carga: { de: "huella-pendiente", accion: { nombre: "presentarse", args: { neurona: "neurona-desde-args" } } } };

        const destino = destinoRespuestaControl(mensaje, permiso, orden);
        expect(destino).toBe("neurona-pendiente");
    });

    it("usa neurona de los args en presentarse si no hay controlador ni pendiente", () => {
        const mensaje = {
            id: "msg-4",
            canal: "control-neuronas",
            cuerpo: { t: "control.sellado", v: 1, s: {} },
            origen: { tipo: "p2p" as const, enlaceId: "link-4", etiqueta: "nuevo", syncDeviceId: "neurona-origen" },
            at: Date.now(),
        };
        const permiso = { encendido: true, nivel: "controlar" as const, controladores: [], pendientes: [] };
        const orden = { carga: { de: "huella-nueva", accion: { nombre: "presentarse", args: { neurona: "neurona-desde-args-presentarse" } } } };

        const destino = destinoRespuestaControl(mensaje, permiso, orden);
        expect(destino).toBe("neurona-desde-args-presentarse");
    });

    it("devuelve null si no hay syncDeviceId ni controlador ni args.neurona", () => {
        const mensaje = {
            id: "msg-5",
            canal: "control-neuronas",
            cuerpo: { t: "control.sellado", v: 1, s: {} },
            origen: { tipo: "p2p" as const, enlaceId: "link-5", etiqueta: "desconocido", syncDeviceId: undefined },
            at: Date.now(),
        };
        const permiso = { encendido: true, nivel: "controlar" as const, controladores: [], pendientes: [] };
        const orden = { carga: { de: "huella-desconocida", accion: { nombre: "abrir-sesion", args: {} } } };

        const destino = destinoRespuestaControl(mensaje, permiso, orden);
        expect(destino).toBeNull();
    });
});