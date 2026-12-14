import { describe, it, expect } from "vitest";
import {
    UMBRAL_COLGADO_S,
    agentesColgados,
    fraseVerificacion,
    verificarOrquestador,
} from "../mando/verificar-orquestador";

const AHORA_S = 1_700_000_000;

describe("agentesColgados (VER311-001)", () => {
    it("marca colgado a un agente escribiendo más de 300 s sin avanzar en bytes", () => {
        const colgados = agentesColgados(
            [{ tarea: "VER311-001", fase: "escribiendo", quietoSegundos: 301, bytesLog: 2048 }],
            AHORA_S,
        );
        expect(colgados).toEqual([{ tarea: "VER311-001", fase: "escribiendo", quietoSegundos: 301 }]);
    });

    it("exactamente en el umbral no es colgado, y un agente reciente tampoco", () => {
        expect(
            agentesColgados(
                [
                    { tarea: "en-el-borde", fase: "escribiendo", quietoSegundos: UMBRAL_COLGADO_S },
                    { tarea: "reciente", fase: "tsc", quietoSegundos: 12 },
                ],
                AHORA_S,
            ),
        ).toEqual([]);
    });

    it("una fase no activa quieta mucho tiempo no es un cuelgue", () => {
        expect(
            agentesColgados([{ tarea: "esperando", fase: "esperando-memoria", quietoSegundos: 3600 }], AHORA_S),
        ).toEqual([]);
    });

    it("sin dato de avance no se acusa de colgado", () => {
        expect(agentesColgados([{ tarea: "ciego", fase: "escribiendo" }], AHORA_S)).toEqual([]);
    });

    it("acepta el avance como instante en epoch (segundos) y ordena por mayor quietud", () => {
        const colgados = agentesColgados(
            [
                { tarea: "corto", fase: "revision", avance: AHORA_S - 400 },
                { tarea: "largo", fase: "escribiendo", avance: AHORA_S - 900 },
            ],
            AHORA_S,
        );
        expect(colgados.map((c) => c.tarea)).toEqual(["largo", "corto"]);
        expect(colgados[0].quietoSegundos).toBe(900);
    });
});

describe("verificarOrquestador (VER311-001)", () => {
    it("orquestador vivo con cola y Genesis en 200 → ok, con la cola deduplicada", () => {
        const v = verificarOrquestador({
            procesos: [{ cola: "cola-ver311.json" }, { cola: "cola-ver311.json" }],
            genesisHttp: 200,
            agentes: [{ tarea: "VER311-001", fase: "escribiendo", quietoSegundos: 30 }],
            ahoraS: AHORA_S,
        });
        expect(v.ok).toBe(true);
        expect(v.orquestadorCorriendo).toBe(true);
        expect(v.procesos).toBe(2);
        expect(v.colas).toEqual(["cola-ver311.json"]);
        expect(v.genesisOk).toBe(true);
        expect(v.colgados).toEqual([]);
        expect(v.resumen).toContain("HTTP 200");
        expect(v.resumen).toContain("orquestador vivo");
    });

    it("hay un agente colgado >300 s sin bytes: se avisa nombrándolo y el resumen lo dice", () => {
        const v = verificarOrquestador({
            procesos: [{ cola: "cola-311.json" }],
            genesisHttp: 200,
            agentes: [{ tarea: "TG1-colgado", fase: "escribiendo", quietoSegundos: 620, bytesLog: 0 }],
            ahoraS: AHORA_S,
        });
        expect(v.colgados).toEqual([{ tarea: "TG1-colgado", fase: "escribiendo", quietoSegundos: 620 }]);
        expect(v.resumen).toContain("TG1-colgado");
        expect(v.resumen).toContain("colgado");
        expect(v.resumen).toContain("300 s");
        // El orquestador está vivo precisamente para reportar ese cuelgue.
        expect(v.ok).toBe(true);
    });

    it("sin procesos el veredicto no es ok y el resumen lo dice sin inventar colas", () => {
        const v = verificarOrquestador({ procesos: [], genesisHttp: 200, agentes: [], ahoraS: AHORA_S });
        expect(v.ok).toBe(false);
        expect(v.orquestadorCorriendo).toBe(false);
        expect(v.colas).toEqual([]);
        expect(v.resumen).toContain("sin orquestador");
    });

    it("Genesis sin 200 tumba el veredicto aunque el orquestador viva", () => {
        const v = verificarOrquestador({
            procesos: [{ cola: "cola-311.json" }],
            genesisHttp: 503,
            agentes: [],
            ahoraS: AHORA_S,
        });
        expect(v.ok).toBe(false);
        expect(v.genesisOk).toBe(false);
        expect(v.resumen).toContain("HTTP 503");
        expect(v.resumen).toContain("no 200");
    });

    it("ni el resumen ni el veredicto llevan rutas del disco ni claves", () => {
        const v = verificarOrquestador({
            procesos: [{ cola: "cola-311.json" }],
            genesisHttp: 200,
            agentes: [{ tarea: "X1", fase: "escribiendo", quietoSegundos: 999 }],
            ahoraS: AHORA_S,
        });
        const texto = JSON.stringify(v);
        expect(texto).not.toContain("/Users/");
        expect(texto).not.toContain("starseed-enjambre.py");
        expect(texto.toLowerCase()).not.toContain("api_key");
        expect(texto.toLowerCase()).not.toContain("secret");
        expect(v.resumen).toContain("colgado");
        expect(fraseVerificacion(v)).toBe(v.resumen);
    });
});
