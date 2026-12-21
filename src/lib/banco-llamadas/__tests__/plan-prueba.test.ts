/**
 * LAB1220A · plan de medios de UNA orden de prueba (puro): qué carril real es cada enlace, qué enlaces sirven para la vía
 * pedida y el plan que sale (sin caer a otro medio). Sin `node:*`, sin `vi.mock`.
 */
import { describe, it, expect } from "vitest";
import {
    carrilDeEnlace,
    carrilDeVia,
    disponibilidadCarril,
    planEnvioDePrueba,
    viaAdmiteCarril,
    type CandidatoPrueba,
} from "@/lib/mensajeria/medios/plan-prueba";

const sinWifi = () => false;

function cand(enlaceId: string, carril: string, extra: Partial<CandidatoPrueba> = {}): CandidatoPrueba {
    return {
        enlaceId,
        carril,
        medio: carril === "cuenta" ? "servidor" : carril.startsWith("ble") ? "bluetooth" : "local",
        etiqueta: enlaceId,
        abierto: true,
        llega: true,
        rttMs: null,
        ruta: null,
        ...extra,
    };
}

describe("carrilDeEnlace · el carril real de cada enlace", () => {
    it("red local nativa, Wi-Fi Aware, AWDL y Wi-Fi directo", () => {
        expect(carrilDeEnlace({ id: "nativo:192.168.1.20", tipo: "nativo" }, sinWifi)).toBe("lan-tcp");
        expect(carrilDeEnlace({ id: "nativo:fe80::1%wlan0", tipo: "nativo" }, sinWifi)).toBe("wifi-aware");
        expect(carrilDeEnlace({ id: "nativo:awdl:fe80::2", tipo: "nativo" }, sinWifi)).toBe("awdl");
        expect(carrilDeEnlace({ id: "nativo:192.168.49.1", tipo: "nativo" }, (id) => id === "nativo:192.168.49.1")).toBe("wifi-direct");
    });

    it("Bluetooth: el modo solo si el enlace lo dice; si no, «ble» (modo sin medir)", () => {
        expect(carrilDeEnlace({ id: "ble:b1", tipo: "ble", modoBle: "gatt" })).toBe("ble-gatt");
        expect(carrilDeEnlace({ id: "ble:b1", tipo: "ble", modoBle: "l2cap" })).toBe("ble-l2cap");
        expect(carrilDeEnlace({ id: "ble:b1", tipo: "ble" })).toBe("ble");
    });

    it("canales WebRTC y relé del servidor no se confunden con la red local ni con el relevo", () => {
        expect(carrilDeEnlace({ id: "local:ab", tipo: "local" })).toBe("webrtc-local");
        expect(carrilDeEnlace({ id: "cuenta:x", tipo: "cuenta" })).toBe("webrtc-cuenta");
        expect(carrilDeEnlace({ id: "rele", tipo: "rele" })).toBe("rele-servidor");
    });
});

describe("carrilDeVia · lo que dice la vía de un mensaje ya enviado", () => {
    it("usa el carril anotado si lo hay; si no, lo deduce del enlace", () => {
        expect(carrilDeVia({ medio: "bluetooth", enlaceId: "ble:b1", carril: "ble-l2cap" })).toBe("ble-l2cap");
        expect(carrilDeVia({ medio: "servidor", enlaceId: "servidor" })).toBe("cuenta");
        expect(carrilDeVia({ medio: "local", enlaceId: "nativo:10.0.0.2" })).toBe("lan-tcp");
        expect(carrilDeVia({ medio: "local", enlaceId: "nativo:192.168.49.1", ruta: "wifi-directo" })).toBe("wifi-direct");
        expect(carrilDeVia({ medio: "bluetooth", enlaceId: "ble:b1" })).toBe("ble");
        // El relé del SERVIDOR no es el relevo por otra neurona: nunca se dice «rele».
        expect(carrilDeVia({ medio: "rele", enlaceId: "rele" })).toBe("rele-servidor");
        expect(carrilDeVia({ medio: "bluetooth", enlaceId: "relevo:e0b9faf2" })).toBe("rele");
        expect(carrilDeVia(null)).toBe("desconocido");
    });
});

describe("viaAdmiteCarril", () => {
    it("cada vía solo admite su carril; Bluetooth sin modo medido vale para las dos vías Bluetooth", () => {
        expect(viaAdmiteCarril("lan-tcp", "lan-tcp")).toBe(true);
        expect(viaAdmiteCarril("lan-tcp", "wifi-direct")).toBe(false);
        expect(viaAdmiteCarril("ble-gatt", "ble-l2cap")).toBe(false);
        expect(viaAdmiteCarril("ble-l2cap", "ble-gatt")).toBe(false);
        expect(viaAdmiteCarril("ble-gatt", "ble")).toBe(true);
        expect(viaAdmiteCarril("cuenta", "webrtc-cuenta")).toBe(false);
        expect(viaAdmiteCarril("cuenta", "cuenta")).toBe(true);
    });
});

describe("planEnvioDePrueba · carril fijo sin caer a otro medio", () => {
    it("carril fijo con enlace vivo hacia el destino: un solo paso, por él", () => {
        const plan = planEnvioDePrueba("lan-tcp", [cand("ble:b1", "ble-gatt"), cand("nativo:10.0.0.2", "lan-tcp"), cand("servidor", "cuenta")]);
        expect(plan.sinCamino).toBe(false);
        expect(plan.pasos.map((p) => p.enlaceId)).toEqual(["nativo:10.0.0.2"]);
        expect(plan.siNinguno).toBe("avisar");
        expect(plan.descartados.map((d) => d.enlaceId)).toEqual(expect.arrayContaining(["ble:b1", "servidor"]));
    });

    it("carril fijo sin enlace con ESE destino (aunque lo haya con otro): sin camino, avisa y no espera", () => {
        const otro = cand("nativo:10.0.0.9", "lan-tcp", { llega: false, motivoNoLlega: "ese enlace va a otro aparato" });
        const plan = planEnvioDePrueba("lan-tcp", [otro, cand("ble:b1", "ble-gatt"), cand("servidor", "cuenta")]);
        expect(plan.sinCamino).toBe(true);
        expect(plan.pasos).toEqual([]);
        expect(plan.siNinguno).toBe("avisar");
        expect(plan.aviso).toContain("lan-tcp");
        expect(disponibilidadCarril("lan-tcp", [otro, cand("ble:b1", "ble-gatt")])).toMatchObject({ ok: false, motivo: "carril-no-disponible" });
    });

    it("via cuenta: solo el canal de la cuenta, aunque haya red local", () => {
        const plan = planEnvioDePrueba("cuenta", [cand("nativo:10.0.0.2", "lan-tcp"), cand("servidor", "cuenta")]);
        expect(plan.pasos.map((p) => p.medio)).toEqual(["servidor"]);
        const sinServidor = planEnvioDePrueba("cuenta", [cand("nativo:10.0.0.2", "lan-tcp"), cand("servidor", "cuenta", { abierto: false })]);
        expect(sinServidor.sinCamino).toBe(true);
    });

    it("Bluetooth por GATT ahora: ble-l2cap no está; ble-gatt sí", () => {
        const c = [cand("ble:b1", "ble-gatt")];
        expect(disponibilidadCarril("ble-l2cap", c)).toMatchObject({ ok: false, motivo: "carril-no-disponible" });
        expect(disponibilidadCarril("ble-gatt", c)).toMatchObject({ ok: true });
        expect(planEnvioDePrueba("ble-gatt", c).pasos.map((p) => p.enlaceId)).toEqual(["ble:b1"]);
    });

    it("un enlace cerrado no cuenta como disponible", () => {
        expect(disponibilidadCarril("wifi-aware", [cand("nativo:fe80::1", "wifi-aware", { abierto: false })]).ok).toBe(false);
    });
});
