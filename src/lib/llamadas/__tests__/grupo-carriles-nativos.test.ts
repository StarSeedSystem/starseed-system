/**
 * GR-02, GR-03, GR-07 · Llamada de grupo sin internet por Bluetooth y red local nativa.
 * Pruebas puras (sin red, sin DOM) de la lógica nueva en grupo-malla.ts y grupo-malla-motor.ts.
 */
import { describe, expect, it } from "vitest";
import {
    planGrupoMalla,
    decidirMediosGrupo,
    paresSinEnlace,
    textoViaGrupo,
    KBPS_VOZ_POR_PAR,
    MAX_VIDEO_GRUPO_MALLA,
    type EnlaceGrupo,
    type PlanGrupoMalla,
} from "@/lib/llamadas/grupo-malla";

const YO = "u-yo";
const ANA = "u-ana";
const LUIS = "u-luis";
const EVA = "u-eva";

function enl(id: string, extra: Partial<EnlaceGrupo> = {}): EnlaceGrupo {
    return { id: `local:${id}`, nombre: `Aparato ${id}`, abierto: true, ...extra };
}

function enlNeurona(id: string, neurona: string, extra: Partial<EnlaceGrupo> = {}): EnlaceGrupo {
    return { id: `neurona:${id}`, nombre: `Neurona ${id}`, abierto: true, neurona, ...extra };
}

describe("planGrupoMalla con invitados por neurona (sin enlace WebRTC local)", () => {
    it("invita a miembros con enlace local Y a miembros que solo tienen neurona (sin enlace local)", () => {
        const miembros = [YO, ANA, LUIS];
        const enlaces = [
            enl("a", { uid: ANA }),
            enlNeurona("luis-ble", LUIS, { uid: LUIS }),
        ];
        const p = planGrupoMalla({ miembros, miUid: YO, enlaces, pedido: "audio" });
        expect(p.ok).toBe(true);
        expect(p.invitados).toHaveLength(2);
        const uids = p.invitados.map((i) => i.uid).sort();
        expect(uids).toEqual([ANA, LUIS]);
    });

    it("un miembro sin enlace local ni neurona queda en 'fuera' con motivo claro", () => {
        const miembros = [YO, ANA, LUIS, EVA];
        const enlaces = [enl("a", { uid: ANA }), enlNeurona("luis-ble", LUIS, { uid: LUIS })];
        const p = planGrupoMalla({ miembros, miUid: YO, enlaces, pedido: "audio" });
        expect(p.ok).toBe(true);
        const fueraEva = p.fuera.find((f) => f.uid === EVA);
        expect(fueraEva).toBeDefined();
        expect(fueraEva?.motivo).toMatch(/no hay enlace sin internet con su aparato/);
    });

    it("si un aparato tiene AMBOS caminos (enlace local Y neurona), solo aparece UNA vez en invitados", () => {
        const miembros = [YO, ANA];
        const enlaces = [enl("a", { uid: ANA }), enlNeurona("ana-ble", ANA, { uid: ANA })];
        const p = planGrupoMalla({ miembros, miUid: YO, enlaces, pedido: "audio" });
        expect(p.ok).toBe(true);
        expect(p.invitados).toHaveLength(1);
        expect(p.invitados[0].uid).toBe(ANA);
    });

    it("respeta el tope de aparatos (MAX_GRUPO_MALLA) contando TODOS los invitados (locales + neurona)", () => {
        const otros = Array.from({ length: 10 }, (_, i) => `u-${i}`);
        const miembros = [YO, ...otros];
        const enlaces = otros.map((u, i) =>
            i < 3 ? enlNeurona(`${u}-ble`, u, { uid: u }) : enl(`${u}-local`, { uid: u })
        );
        const p = planGrupoMalla({ miembros, miUid: YO, enlaces, pedido: "audio" });
        expect(p.invitados.length).toBeLessThanOrEqual(5);
    });
});

describe("decidirMediosGrupo: Bluetooth solo voz y máximo 3 aparatos", () => {
    it("si algún enlace es Bluetooth (neurona), la llamada es SOLO VOZ", () => {
        const d = decidirMediosGrupo("video", 3, [
            { nombre: "Ana", capacidadKbps: 2000 },
            { nombre: "Luis (BLE)", capacidadKbps: 2000, esBluetooth: true },
        ]);
        expect(d.video).toBe(false);
        expect(d.motivo).toMatch(/Bluetooth.*voz/);
    });

    it("si hay 3 o más enlaces Bluetooth (4 aparatos totales), avisa del tope", () => {
        const d = decidirMediosGrupo("audio", 4, [
            { nombre: "A", capacidadKbps: 1000, esBluetooth: true },
            { nombre: "B", capacidadKbps: 1000, esBluetooth: true },
            { nombre: "C", capacidadKbps: 1000, esBluetooth: true },
        ]);
        expect(d.video).toBe(false);
        expect(d.avisos.some((a) => a.includes("3 aparatos") && a.includes("Bluetooth"))).toBe(true);
    });

    it("la voz sigue funcionando aunque un enlace mida poco, pero avisa", () => {
        const d = decidirMediosGrupo("audio", 3, [
            { nombre: "A", capacidadKbps: KBPS_VOZ_POR_PAR - 1 },
        ]);
        expect(d.video).toBe(false);
        expect(d.avisos.some((a) => a.includes("voz puede cortarse"))).toBe(true);
    });
});

describe("paresSinEnlace: ignora duplicados por aparato (un aparato con dos caminos no duplica)", () => {
    it("un participante que aparece dos veces (local + neurona) no genera pares falsos", () => {
        const pares = paresSinEnlace([
            { uid: YO, nombre: "Yo", alcanza: [ANA, LUIS] },
            { uid: ANA, nombre: "Ana", alcanza: [YO] },
            { uid: LUIS, nombre: "Luis", alcanza: [YO] },
            { uid: LUIS, nombre: "Luis (BLE)", alcanza: [YO] }, // duplicado por neurona
        ]);
        expect(pares).toEqual([["Ana", "Luis"]]);
    });
});

describe("textoViaGrupo refleja la vía nativa", () => {
    it("con Bluetooth dice 'voz' (nunca 'voz y vídeo')", () => {
        expect(textoViaGrupo(3, false)).toBe("Mesh · Sin internet · malla completa · 3 aparatos · solo voz");
    });
});