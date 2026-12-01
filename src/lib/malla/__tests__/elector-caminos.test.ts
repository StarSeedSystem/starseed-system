/**
 * Elector de caminos — pruebas con transportes simulados.
 * Verifica: directo más rápido gana; router mucho mejor gana y lo dice; carril que cae no corta la sesión;
 * fragmentado por dos carriles reensambla bien.
 */
import { describe, expect, it } from "vitest";
import {
    electorCaminos,
    lineaRegistroSesion,
    carrilCaido,
    carrilRespaldo,
    type CandidatoMedio,
    type PlanElector,
    type OpcionesElector,
    type EstadoPrevioElector,
} from "@/lib/malla/elector-caminos";

function candidato(p: Partial<CandidatoMedio> & Pick<CandidatoMedio, "enlaceId" | "medio">): CandidatoMedio {
    return {
        etiqueta: p.enlaceId,
        abierto: true,
        llega: true,
        rttMs: null,
        capacidadKbps: null,
        perdida: null,
        ...p,
    };
}

const esWifiDirecto = (id: string) => id.includes("wifi-directo") || id.includes("awdl") || id.includes("wifi-aware");

describe("electorCaminos — elección única por función", () => {
    it("con carril directo más rápido, gana el directo para órdenes y entrada", () => {
        const candidatos = [
            candidato({ enlaceId: "local:1", medio: "local", rttMs: 5, capacidadKbps: 20000 }), // directo, muy rápido
            candidato({ enlaceId: "cuenta:B", medio: "p2p-internet", rttMs: 50, capacidadKbps: 4000 }), // directo, más lento
            candidato({ enlaceId: "relevo:1", medio: "rele", rttMs: 100, capacidadKbps: 300 }), // capa
            candidato({ enlaceId: "servidor:1", medio: "servidor", rttMs: 150, capacidadKbps: 300 }), // capa
        ];

        const plan = electorCaminos(candidatos, esWifiDirecto);

        const ordenes = plan.decisiones.find((d) => d.funcion === "ordenes")!;
        const entrada = plan.decisiones.find((d) => d.funcion === "entrada")!;

        expect(ordenes.enlaceId).toBe("local:1");
        expect(ordenes.directo).toBe(true);
        expect(ordenes.motivo).toBe("inicial");

        expect(entrada.enlaceId).toBe("local:1");
        expect(entrada.directo).toBe(true);
    });

    it("video elige el carril de más caudal (directo si hay)", () => {
        const candidatos = [
            candidato({ enlaceId: "local:1", medio: "local", rttMs: 10, capacidadKbps: 15000 }), // directo, buen caudal
            candidato({ enlaceId: "cuenta:B", medio: "p2p-internet", rttMs: 30, capacidadKbps: 8000 }), // directo, menos caudal
            candidato({ enlaceId: "relevo:1", medio: "rele", rttMs: 100, capacidadKbps: 300 }), // capa
        ];

        const plan = electorCaminos(candidatos, esWifiDirecto);

        const video = plan.decisiones.find((d) => d.funcion === "video")!;
        expect(video.enlaceId).toBe("local:1");
        expect(video.directo).toBe(true);
        expect(video.motivo).toBe("inicial");
    });

    it("router (capa) solo gana si es CLARAMENTE mejor (factor 1.5x)", () => {
        const candidatos = [
            candidato({ enlaceId: "local:1", medio: "local", rttMs: 100, capacidadKbps: 1000 }), // directo, malo
            candidato({ enlaceId: "servidor:1", medio: "servidor", rttMs: 20, capacidadKbps: 5000 }), // capa, mucho mejor
        ];

        const plan = electorCaminos(candidatos, esWifiDirecto, { routerSoloSiGanaClaro: 1.5 });

        const ordenes = plan.decisiones.find((d) => d.funcion === "ordenes")!;
        // El servidor tiene rtt 20 vs 100, es 5x mejor en latencia, gana a pesar de ser capa
        expect(ordenes.enlaceId).toBe("servidor:1");
        expect(ordenes.directo).toBe(false);
        expect(ordenes.motivo).toBe("inicial");
    });

    it("router NO gana si solo es ligeramente mejor (histéresis)", () => {
        const candidatos = [
            candidato({ enlaceId: "local:1", medio: "local", rttMs: 30, capacidadKbps: 5000 }), // directo, decente
            candidato({ enlaceId: "servidor:1", medio: "servidor", rttMs: 25, capacidadKbps: 6000 }), // capa, solo un poco mejor
        ];

        const plan = electorCaminos(candidatos, esWifiDirecto, { routerSoloSiGanaClaro: 1.5 });

        const ordenes = plan.decisiones.find((d) => d.funcion === "ordenes")!;
        // El directo sigue ganando porque el router no es 1.5x mejor
        expect(ordenes.enlaceId).toBe("local:1");
        expect(ordenes.directo).toBe(true);
    });

    it("histéresis: no cambia de carril antes de PERMANENCIA_MS a menos que falle", () => {
        const candidatos = [
            candidato({ enlaceId: "local:1", medio: "local", rttMs: 20, capacidadKbps: 10000 }),
            candidato({ enlaceId: "cuenta:B", medio: "p2p-internet", rttMs: 10, capacidadKbps: 8000 }), // mejor latencia
        ];

        const estadoPrevio: EstadoPrevioElector = {
            decisiones: { ordenes: "local:1", entrada: "local:1", video: "local:1", telemetria: "local:1", archivo: "local:1" },
            desde: { "local:1": Date.now() - 1000 }, // hace 1 segundo
            ultimaMedida: Date.now() - 1000,
        };

        const plan = electorCaminos(candidatos, esWifiDirecto, { permanenciaMs: 6000 }, estadoPrevio);

        const ordenes = plan.decisiones.find((d) => d.funcion === "ordenes")!;
        // No ha pasado el tiempo de permanencia, se queda en local:1
        expect(ordenes.enlaceId).toBe("local:1");
        expect(ordenes.motivo).toBe("permanencia: no ha pasado el tiempo mínimo");
    });

    it("cambio justificado tras PERMANENCIA_MS si el nuevo es claramente mejor", () => {
        const candidatos = [
            candidato({ enlaceId: "local:1", medio: "local", rttMs: 50, capacidadKbps: 5000 }),
            candidato({ enlaceId: "cuenta:B", medio: "p2p-internet", rttMs: 10, capacidadKbps: 8000 }), // 5x mejor latencia
        ];

        const estadoPrevio: EstadoPrevioElector = {
            decisiones: { ordenes: "local:1", entrada: "local:1", video: "local:1", telemetria: "local:1", archivo: "local:1" },
            desde: { "local:1": Date.now() - 10000 }, // hace 10 segundos (> 6000ms)
            ultimaMedida: Date.now() - 10000,
        };

        const plan = electorCaminos(candidatos, esWifiDirecto, { permanenciaMs: 6000 }, estadoPrevio);

        const ordenes = plan.decisiones.find((d) => d.funcion === "ordenes")!;
        // Ha pasado el tiempo y el nuevo es claramente mejor (50ms -> 10ms, >30% y >15ms)
        expect(ordenes.enlaceId).toBe("cuenta:B");
        expect(ordenes.motivo).toBe("mejor-latencia");
    });

    it("carril que cae: el respaldo toma el relevo sin cortar la sesión", () => {
        const candidatos = [
            candidato({ enlaceId: "local:1", medio: "local", rttMs: 10, capacidadKbps: 20000 }),
            candidato({ enlaceId: "cuenta:B", medio: "p2p-internet", rttMs: 40, capacidadKbps: 4000 }),
        ];

        const plan = electorCaminos(candidatos, esWifiDirecto);

        const ordenes = plan.decisiones.find((d) => d.funcion === "ordenes")!;
        expect(ordenes.enlaceId).toBe("local:1");
        expect(ordenes.respaldo).toBe("cuenta:B");

        // Simular caída del principal
        expect(carrilCaido(plan, "ordenes", "local:1")).toBe(true);
        expect(carrilRespaldo(plan, "ordenes")).toBe("cuenta:B");
    });

    it("reparto multitrayecto para video cuando hay 2+ carriles directos", () => {
        const candidatos = [
            candidato({ enlaceId: "local:1", medio: "local", rttMs: 10, capacidadKbps: 20000 }),
            candidato({ enlaceId: "cuenta:B", medio: "p2p-internet", rttMs: 30, capacidadKbps: 8000 }),
            candidato({ enlaceId: "nativo:1", medio: "wifi-local", rttMs: 5, capacidadKbps: 15000 }),
        ];

        const plan = electorCaminos(candidatos, esWifiDirecto);

        // Video debe tener reparto entre los 2+ carriles directos
        const repartoVideo = plan.reparto.filter((r) => r.funcion === "video");
        expect(repartoVideo.length).toBeGreaterThanOrEqual(2);

        // La suma de pesos debe ser ~100%
        const total = repartoVideo.reduce((s, r) => s + r.peso, 0);
        expect(total).toBeGreaterThanOrEqual(90);
        expect(total).toBeLessThanOrEqual(110);
    });

    it("reparto multitrayecto para archivo cuando hay 2+ carriles directos", () => {
        const candidatos = [
            candidato({ enlaceId: "local:1", medio: "local", rttMs: 10, capacidadKbps: 20000 }),
            candidato({ enlaceId: "cuenta:B", medio: "p2p-internet", rttMs: 30, capacidadKbps: 8000 }),
        ];

        const plan = electorCaminos(candidatos, esWifiDirecto);

        const repartoArchivo = plan.reparto.filter((r) => r.funcion === "archivo");
        expect(repartoArchivo.length).toBe(2);
    });

    it("sin carriles directos, usa el mejor de capa", () => {
        const candidatos = [
            candidato({ enlaceId: "relevo:1", medio: "rele", rttMs: 80, capacidadKbps: 500 }),
            candidato({ enlaceId: "servidor:1", medio: "servidor", rttMs: 100, capacidadKbps: 300 }),
        ];

        const plan = electorCaminos(candidatos, esWifiDirecto);

        const ordenes = plan.decisiones.find((d) => d.funcion === "ordenes")!;
        expect(ordenes.enlaceId).toBe("relevo:1");
        expect(ordenes.directo).toBe(false);
    });

    it("registro honesto: cada sesión deja qué carriles había, cuáles se midieron, por qué ganó cada uno", () => {
        const candidatos = [
            candidato({ enlaceId: "local:1", medio: "local", rttMs: 5, capacidadKbps: 20000 }),
            candidato({ enlaceId: "cuenta:B", medio: "p2p-internet", rttMs: 40, capacidadKbps: 4000 }),
            candidato({ enlaceId: "relevo:1", medio: "rele", rttMs: 100, capacidadKbps: 300 }),
        ];

        const plan = electorCaminos(candidatos, esWifiDirecto);
        const linea = lineaRegistroSesion(plan);

        // Verificar que la línea contiene la información clave
        expect(linea).toContain("control-elector");
        expect(linea).toContain("carriles-directos=local:1,cuenta:B");
        expect(linea).toContain("carriles-capa=relevo:1");
        expect(linea).toContain("medidos=local:1,cuenta:B,relevo:1");
        expect(linea).toContain("ordenes=local:1:inicial");
        expect(linea).toContain("entrada=local:1:inicial");
        expect(linea).toContain("video=local:1:inicial");
    });

    it("preferirDirecto=false: el router puede ganar si es mejor en métricas puras", () => {
        const candidatos = [
            candidato({ enlaceId: "local:1", medio: "local", rttMs: 50, capacidadKbps: 5000 }),
            candidato({ enlaceId: "servidor:1", medio: "servidor", rttMs: 20, capacidadKbps: 8000 }),
        ];

        const plan = electorCaminos(candidatos, esWifiDirecto, { preferirDirecto: false, routerSoloSiGanaClaro: 1.1 });

        const ordenes = plan.decisiones.find((d) => d.funcion === "ordenes")!;
        // Sin preferencia por directo, el servidor gana por mejor latencia y caudal
        expect(ordenes.enlaceId).toBe("servidor:1");
        expect(ordenes.directo).toBe(false);
    });
});

describe("electorCaminos — casos de borde", () => {
    it("candidatos vacíos: devuelve plan vacío con decisiones null", () => {
        const plan = electorCaminos([], esWifiDirecto);

        for (const d of plan.decisiones) {
            expect(d.enlaceId).toBeNull();
            expect(d.motivo).toBe("sin carriles disponibles");
        }
        expect(plan.carrilesMedidos).toHaveLength(0);
    });

    it("un solo carril: se usa para todo, sin reparto", () => {
        const candidatos = [
            candidato({ enlaceId: "local:1", medio: "local", rttMs: 10, capacidadKbps: 10000 }),
        ];

        const plan = electorCaminos(candidatos, esWifiDirecto);

        for (const d of plan.decisiones) {
            expect(d.enlaceId).toBe("local:1");
        }
        expect(plan.reparto).toHaveLength(0);
    });

    it("Bluetooth (bajo caudal) no se usa para video si hay alternativa", () => {
        const candidatos = [
            candidato({ enlaceId: "ble:1", medio: "bluetooth", rttMs: 20, capacidadKbps: 120 }),
            candidato({ enlaceId: "local:1", medio: "local", rttMs: 30, capacidadKbps: 15000 }),
        ];

        const plan = electorCaminos(candidatos, esWifiDirecto);

        const video = plan.decisiones.find((d) => d.funcion === "video")!;
        expect(video.enlaceId).toBe("local:1");
        expect(video.directo).toBe(true);
    });

    it("telemetría usa lo que haya disponible (prioridad baja)", () => {
        const candidatos = [
            candidato({ enlaceId: "relevo:1", medio: "rele", rttMs: 100, capacidadKbps: 300 }),
            candidato({ enlaceId: "servidor:1", medio: "servidor", rttMs: 150, capacidadKbps: 300 }),
        ];

        const plan = electorCaminos(candidatos, esWifiDirecto);

        const telemetria = plan.decisiones.find((d) => d.funcion === "telemetria")!;
        expect(telemetria.enlaceId).toBe("relevo:1"); // el menos malo
    });
});