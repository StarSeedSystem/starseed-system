/** LAB1220G · la topología para la matriz, desde lo que ve ESTA neurona (enlaces reales, tabla de relevo, puertas). */
import { describe, expect, it } from "vitest";
import type { EnlaceDisponible } from "@/lib/malla/eleccion-enlace";
import { topologiaDesdeFuentes } from "../topologia-pruebas";

const MAC = "62d50afc-0000-4000-8000-000000000001";
const BOX = "9a543488-0000-4000-8000-000000000002";
const BOARD = "e0b9faf2-0000-4000-8000-000000000003";
const PHONE = "2f497ab2-0000-4000-8000-000000000004";

const enlace = (id: string, tipo: EnlaceDisponible["tipo"], neurona: string | undefined, extra: Partial<EnlaceDisponible> = {}): EnlaceDisponible => ({
    id,
    tipo,
    etiqueta: "x",
    alcanza: neurona ? { neuronDeviceId: neurona } : {},
    abierto: true,
    sinInternet: true,
    admite: { mensaje: true, archivo: true, flujo: false },
    ...extra,
});

describe("topologiaDesdeFuentes (LAB1220G)", () => {
    it("traduce los enlaces de esta neurona a pareja × carril, la tabla de relevo por nombre y las puertas", () => {
        const t = topologiaDesdeFuentes({
            yo: BOARD,
            neuronas: [
                { neuronId: BOARD, nombre: "Maggaboard" },
                { neuronId: MAC, nombre: "MaggaBook" },
                { neuronId: BOX, nombre: "Maggabox" },
                { neuronId: PHONE, nombre: "Maggaphone" },
            ],
            enlaces: [
                enlace("nativo:192.168.1.5:9", "nativo", MAC),
                enlace("ble:ab", "ble", PHONE, { modoBle: "l2cap" }),
                enlace("ble:cd", "ble", PHONE),
                enlace("cuenta:sync1", "cuenta", BOX),
                enlace("nativo:awdl:x", "nativo", MAC), // AWDL: no es un carril que una orden pueda pedir
                enlace("rele:srv", "rele", undefined, { alcanza: { difusion: true } }), // relé del servidor: fuera
                enlace("par:v1", "par", "aaaaaaaa-0000-4000-8000-0000000000ff"), // otra cuenta: fuera
                enlace("local:zz", "local", PHONE, { abierto: false }),
            ],
            relevos: [{ neurona: BOX, por: "Maggaphone" }, { neurona: MAC, por: "Desconocida" }],
            puertas: [{ id: BOX }, { id: "no-es-un-uuid" }],
        });
        const ids = t.neuronas.map((n) => n.id).sort();
        expect(ids).toEqual([BOARD, MAC, BOX, PHONE].sort());
        expect(t.neuronas.every((n) => n.propia)).toBe(true);
        expect(t.neuronas.find((n) => n.id === BOX)?.puerta).toBe(true);
        const ce = t.enlaces.filter((e) => e.vivo).map((e) => `${e.b}:${e.carril}`).sort();
        expect(ce).toEqual([`${MAC}:lan-tcp`, `${PHONE}:ble-gatt`, `${PHONE}:ble-l2cap`, `${BOX}:cuenta`].sort());
        expect(t.enlaces.every((e) => e.a === BOARD)).toBe(true);
        // «por» llega como nombre: se resuelve a id con la lista de la cuenta; un nombre desconocido no se inventa.
        expect(t.relevos).toEqual([{ relevo: PHONE, destino: BOX }]);
    });
});
