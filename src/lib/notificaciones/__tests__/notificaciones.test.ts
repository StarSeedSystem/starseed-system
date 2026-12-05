import { describe, expect, it } from "vitest";
import {
    NotificacionConectada,
    enviarNotificacion,
    formatearNotificacion,
    agruparNotificaciones,
    filtrarCanales,
    CanalNotificacion,
    ConfirmacionEntrega,
    ConfiguracionCanales,
} from "../index";

describe("Conector de notificaciones multichat · CNP1002", () => {
    describe("NotificacionConectada · interfaz", () => {
        it("define los campos requeridos: canal, mensaje, tipo, timestamp, origen", () => {
            const notificacion: NotificacionConectada = {
                canal: "chat-principal",
                mensaje: "Tarea completada",
                tipo: "hecho",
                timestamp: Date.now(),
                origen: "enjambre",
            };
            expect(notificacion.canal).toBe("chat-principal");
            expect(notificacion.mensaje).toBe("Tarea completada");
            expect(notificacion.tipo).toBe("hecho");
            expect(typeof notificacion.timestamp).toBe("number");
            expect(notificacion.origen).toBe("enjambre");
        });

        it("acepta los tres tipos válidos: aviso, hecho, error", () => {
            const tipos: Array<NotificacionConectada["tipo"]> = ["aviso", "hecho", "error"];
            for (const tipo of tipos) {
                const n: NotificacionConectada = {
                    canal: "test",
                    mensaje: "msg",
                    tipo,
                    timestamp: Date.now(),
                    origen: "test",
                };
                expect(n.tipo).toBe(tipo);
            }
        });
    });

    describe("formatearNotificacion", () => {
        const baseNotificacion: NotificacionConectada = {
            canal: "chat-principal",
            mensaje: "Se completó la tarea TG1",
            tipo: "hecho",
            timestamp: Date.parse("2026-12-05T10:30:00Z"),
            origen: "enjambre",
        };

        it("formato 'plain' para Genesis: texto plano con prefijo de tipo y timestamp", () => {
            const resultado = formatearNotificacion(baseNotificacion, "plain");
            expect(resultado).toContain("[HECHO]");
            expect(resultado).toContain("Se completó la tarea TG1");
            expect(resultado).toContain("10:30:00");
            expect(resultado).not.toContain("**");
            expect(resultado).not.toContain("#");
        });

        it("formato 'markdown' para NotebookLM: con encabezados y énfasis", () => {
            const resultado = formatearNotificacion(baseNotificacion, "markdown");
            expect(resultado).toContain("## Notificación");
            expect(resultado).toContain("**Tipo:** Hecho");
            expect(resultado).toContain("**Mensaje:** Se completó la tarea TG1");
            expect(resultado).toContain("**Origen:** enjambre");
            expect(resultado).toContain("**Timestamp:**");
        });

        it("formato 'telegram': corto, con emoji por tipo y sin timestamp detallado", () => {
            const resultado = formatearNotificacion(baseNotificacion, "telegram");
            expect(resultado).toContain("✅");
            expect(resultado).toContain("TG1");
            expect(resultado.length).toBeLessThan(200);
        });

        it("tipo 'aviso' usa emoji ⚠️ en telegram y prefijo [AVISO] en plain", () => {
            const aviso = { ...baseNotificacion, tipo: "aviso" as const, mensaje: "Revisión pendiente" };
            expect(formatearNotificacion(aviso, "plain")).toContain("[AVISO]");
            expect(formatearNotificacion(aviso, "telegram")).toContain("⚠️");
        });

        it("tipo 'error' usa emoji ❌ en telegram y prefijo [ERROR] en plain", () => {
            const error = { ...baseNotificacion, tipo: "error" as const, mensaje: "Fallo en integración" };
            expect(formatearNotificacion(error, "plain")).toContain("[ERROR]");
            expect(formatearNotificacion(error, "telegram")).toContain("❌");
        });

        it("incluye el origen en todos los formatos", () => {
            const conOrigen = { ...baseNotificacion, origen: "director-a" };
            expect(formatearNotificacion(conOrigen, "plain")).toContain("director-a");
            expect(formatearNotificacion(conOrigen, "markdown")).toContain("director-a");
            expect(formatearNotificacion(conOrigen, "telegram")).toContain("director-a");
        });
    });

    describe("enviarNotificacion", () => {
        const notificacion: NotificacionConectada = {
            canal: "chat-principal",
            mensaje: "Nueva tarea en cola",
            tipo: "aviso",
            timestamp: Date.now(),
            origen: "orquestador",
        };

        it("distribuye a todos los canales habilitados por defecto", async () => {
            const confirmaciones = await enviarNotificacion(notificacion);
            expect(confirmaciones.length).toBeGreaterThan(0);
            for (const c of confirmaciones) {
                expect(c.canal).toBeDefined();
                expect(c.entregado).toBe(true);
                expect(c.timestamp).toBeDefined();
            }
        });

        it("devuelve confirmación por cada canal: chat-principal, telegram, drive", async () => {
            const confirmaciones = await enviarNotificacion(notificacion);
            const canales = confirmaciones.map((c) => c.canal).sort();
            expect(canales).toContain("chat-principal");
            expect(canales).toContain("telegram");
            expect(canales).toContain("drive");
        });

        it("incluye el mensaje formateado en cada confirmación", async () => {
            const confirmaciones = await enviarNotificacion(notificacion);
            for (const c of confirmaciones) {
                expect(c.mensajeFormateado).toBeDefined();
                expect(c.mensajeFormateado.length).toBeGreaterThan(0);
            }
        });

        it("marca como no entregado si el canal está deshabilitado", async () => {
            const config: ConfiguracionCanales = {
                "chat-principal": true,
                telegram: false,
                drive: true,
            };
            const confirmaciones = await enviarNotificacion(notificacion, config);
            const tg = confirmaciones.find((c) => c.canal === "telegram");
            expect(tg?.entregado).toBe(false);
            expect(tg?.razon).toBe("canal_deshabilitado");
        });
    });

    describe("agruparNotificaciones", () => {
        const base = Date.parse("2026-12-05T10:00:00Z");

        it("agrupa notificaciones del mismo tipo y origen en ventana de 5 minutos", () => {
            const notificaciones: NotificacionConectada[] = [
                { canal: "c1", mensaje: "Tarea 1", tipo: "hecho", timestamp: base, origen: "enjambre" },
                { canal: "c1", mensaje: "Tarea 2", tipo: "hecho", timestamp: base + 2 * 60 * 1000, origen: "enjambre" },
                { canal: "c1", mensaje: "Tarea 3", tipo: "hecho", timestamp: base + 4 * 60 * 1000, origen: "enjambre" },
            ];
            const grupos = agruparNotificaciones(notificaciones, 5 * 60 * 1000);
            expect(grupos.length).toBe(1);
            expect(grupos[0].notificaciones.length).toBe(3);
            expect(grupos[0].tipo).toBe("hecho");
            expect(grupos[0].origen).toBe("enjambre");
        });

        it("no agrupa notificaciones de tipos diferentes", () => {
            const notificaciones: NotificacionConectada[] = [
                { canal: "c1", mensaje: "Tarea 1", tipo: "hecho", timestamp: base, origen: "enjambre" },
                { canal: "c1", mensaje: "Alerta", tipo: "aviso", timestamp: base + 1 * 60 * 1000, origen: "enjambre" },
            ];
            const grupos = agruparNotificaciones(notificaciones, 5 * 60 * 1000);
            expect(grupos.length).toBe(2);
        });

        it("no agrupa notificaciones de orígenes diferentes", () => {
            const notificaciones: NotificacionConectada[] = [
                { canal: "c1", mensaje: "Tarea 1", tipo: "hecho", timestamp: base, origen: "enjambre" },
                { canal: "c1", mensaje: "Tarea 2", tipo: "hecho", timestamp: base + 1 * 60 * 1000, origen: "director" },
            ];
            const grupos = agruparNotificaciones(notificaciones, 5 * 60 * 1000);
            expect(grupos.length).toBe(2);
        });

        it("respeta la ventana de tiempo: separa grupos si pasa el intervalo", () => {
            const notificaciones: NotificacionConectada[] = [
                { canal: "c1", mensaje: "Tarea 1", tipo: "hecho", timestamp: base, origen: "enjambre" },
                { canal: "c1", mensaje: "Tarea 2", tipo: "hecho", timestamp: base + 6 * 60 * 1000, origen: "enjambre" },
            ];
            const grupos = agruparNotificaciones(notificaciones, 5 * 60 * 1000);
            expect(grupos.length).toBe(2);
        });

        it("ordena las notificaciones dentro de cada grupo por timestamp", () => {
            const notificaciones: NotificacionConectada[] = [
                { canal: "c1", mensaje: "Tarea 3", tipo: "hecho", timestamp: base + 4 * 60 * 1000, origen: "enjambre" },
                { canal: "c1", mensaje: "Tarea 1", tipo: "hecho", timestamp: base, origen: "enjambre" },
                { canal: "c1", mensaje: "Tarea 2", tipo: "hecho", timestamp: base + 2 * 60 * 1000, origen: "enjambre" },
            ];
            const grupos = agruparNotificaciones(notificaciones, 5 * 60 * 1000);
            const tiempos = grupos[0].notificaciones.map((n) => n.timestamp);
            expect(tiempos).toEqual([...tiempos].sort((a, b) => a - b));
        });

        it("devuelve array vacío si no hay notificaciones", () => {
            const grupos = agruparNotificaciones([], 5 * 60 * 1000);
            expect(grupos).toEqual([]);
        });
    });

    describe("filtrarCanales", () => {
        it("activa canales según configuración", () => {
            const config: ConfiguracionCanales = {
                "chat-principal": true,
                telegram: false,
                drive: true,
            };
            const resultado = filtrarCanales(config);
            expect(resultado["chat-principal"]).toBe(true);
            expect(resultado.telegram).toBe(false);
            expect(resultado.drive).toBe(true);
        });

        it("por defecto todos los canales están activos", () => {
            const resultado = filtrarCanales({});
            expect(resultado["chat-principal"]).toBe(true);
            expect(resultado.telegram).toBe(true);
            expect(resultado.drive).toBe(true);
        });

        it("permite desactivar todos los canales", () => {
            const config: ConfiguracionCanales = {
                "chat-principal": false,
                telegram: false,
                drive: false,
            };
            const resultado = filtrarCanales(config);
            expect(resultado["chat-principal"]).toBe(false);
            expect(resultado.telegram).toBe(false);
            expect(resultado.drive).toBe(false);
        });

        it("ignora canales desconocidos y mantiene los conocidos", () => {
            const config: ConfiguracionCanales = {
                "chat-principal": true,
                telegram: true,
                drive: true,
                desconocido: true,
            };
            const resultado = filtrarCanales(config);
            expect(resultado["chat-principal"]).toBe(true);
            expect(resultado.telegram).toBe(true);
            expect(resultado.drive).toBe(true);
            expect(resultado.desconocido).toBeUndefined();
        });
    });
});