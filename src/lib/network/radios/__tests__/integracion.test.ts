import { describe, expect, it } from "vitest";
import * as radios from "../index";
import { crearClaveContenido } from "@/lib/malla/cifrado-archivo";

const AHORA = 1_800_000_000_000;

describe("de punta a punta: detector → pares → fraccionado → reensamblado", () => {
  it("varias antenas, capa privada, se pierde una antena entera y el contenido llega intacto", async () => {
    const c = {
      ...radios.configPorDefecto("n1", "US", "US"),
      antenas: [
        { id: "w5", clase: "wifi-5g" as const, etiqueta: "Wi-Fi 5", capacidades: { anchosMhz: [20, 40, 80], estandaresWifi: ["vht" as const] } },
        { id: "w24", clase: "wifi-2g4" as const, etiqueta: "Wi-Fi 2,4" },
        { id: "ble", clase: "ble" as const, etiqueta: "Bluetooth" },
        { id: "lr", clase: "lora-subghz" as const, etiqueta: "LoRa" },
      ],
    };
    const r = radios.resolverConfig(c, [], AHORA);
    // capacidad medida: el detector solo da nominal; aquí se declara lo que «se midió»
    const pares = radios.paresDeElecciones(r.elecciones, { w5: 20000, w24: 5000, ble: 800, lr: 1 });
    expect(pares).toHaveLength(4);
    const dato = new TextEncoder().encode("contenido privado ".repeat(900));
    const clave = (await crearClaveContenido("flujo-e2e"))!;
    const plan = await radios.planificarFraccionado(dato, pares, { idFlujo: "flujo-e2e", capa: "privada", tamTrozo: 600, fecK: 1 }, { clave });
    expect(plan.ok).toBe(true);
    expect(plan.repartoBytes["w5/" + r.elecciones[0].canal!.id]).toBeGreaterThan(plan.repartoBytes["ble/salto-adaptativo"]);
    const perdido = pares[1].id;
    const salida = await radios.reensamblar(plan.manifiesto!, radios.trozosQueLlegan(plan, [perdido]), { clave });
    expect(salida.ok).toBe(true);
    expect(new TextDecoder().decode(salida.contenido!)).toBe(new TextDecoder().decode(dato));
  });
  it("el índice exporta las piezas que usa la interfaz", () => {
    for (const nombre of [
      "perfilAntena", "canalesValidos", "detectarYElegir", "exportarMeshtastic", "exportarReticulum", "crearCascada", "añadirFila",
      "planificarFraccionado", "reensamblar", "resolverConfig", "exportarTodo", "aptitudParaUso", "tasaWifiMbps", "PRESETS_MESHTASTIC",
    ]) expect((radios as Record<string, unknown>)[nombre], nombre).toBeDefined();
  });
});
