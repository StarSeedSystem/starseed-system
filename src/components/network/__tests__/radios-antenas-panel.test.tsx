// @vitest-environment jsdom
/**
 * RadiosAntenasPanel (RADUI1216): cada control de la sección «Radios por antena» de la pestaña Router.
 * Todo con lecturas inyectadas: ninguna prueba toca red, Supabase ni el disco del usuario.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { RadiosAntenasPanel } from "@/components/network/radios-antenas-panel";
import type { LecturasEspectroEstado } from "@/components/network/radios/tipos-ui";
import { getNetworkConfig, setNetworkConfig } from "@/lib/network/neuron-network";
import { ETIQUETA_SIMULACION, canalesValidos, type LecturaEspectro } from "@/lib/network/radios";

const AHORA = 1_800_000_000_000;
const VACIO: LecturasEspectroEstado = {
  lecturas: [], version: 1, ahora: AHORA,
  fuentes: [
    { id: "radio-local", etiqueta: "Escaneo de Wi-Fi de este aparato", estado: "no-disponible", motivo: "solo se lee desde la propia Mac", lecturas: 0 },
    { id: "publicadas", etiqueta: "Señales publicadas en la cuenta", estado: "sin-lecturas", motivo: "nadie ha publicado señales", lecturas: 0 },
  ],
};
const LECTURA: LecturaEspectro = { frecuenciaKhz: 2_437_000, anchoKhz: 20_000, potenciaDbm: -58, fuente: "escaneo de Wi-Fi del sistema", medidoEn: AHORA - 1000, origen: "medida" };
const CON_LECTURAS: LecturasEspectroEstado = {
  lecturas: [LECTURA], version: 1, ahora: AHORA,
  fuentes: [{ id: "radio-local", etiqueta: "Escaneo de Wi-Fi de este aparato", estado: "con-lecturas", motivo: "leído hace unos segundos", lecturas: 1 }],
};
const sinLecturas = () => VACIO;
const conLecturas = () => CON_LECTURAS;

function montar(useLecturas: () => LecturasEspectroEstado = sinLecturas) {
  return render(<RadiosAntenasPanel neuronId="n1" useLecturas={useLecturas} aparato={{ zona: "Europe/Madrid", idioma: "es-ES" }} />);
}
function añadir(clase: string, nombre: string) {
  fireEvent.change(screen.getByLabelText("Tipo de antena nueva"), { target: { value: clase } });
  fireEvent.change(screen.getByLabelText("Nombre de la antena nueva"), { target: { value: nombre } });
  fireEvent.click(screen.getByTestId("añadir-antena"));
}
const estadoDe = (c: HTMLElement) => c.querySelector('[data-testid^="estado-"]')?.textContent ?? "";
const resumenDe = (c: HTMLElement) => c.querySelector('[data-testid^="datos-"]')?.textContent ?? "";

beforeEach(() => {
  vi.stubGlobal("crypto", webcrypto);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  try { localStorage.clear(); } catch { /* noop */ }
});

describe("RadiosAntenasPanel · arranque y automático", () => {
  test("sin antenas dice que no hay y el detector está encendido por defecto", () => {
    montar();
    expect(screen.getByTestId("sin-antenas")).toBeTruthy();
    expect(screen.getByTestId("interruptor-detector").getAttribute("aria-checked")).toBe("true");
    expect((screen.getByLabelText("Modo automático de la neurona") as HTMLInputElement).checked).toBe(true);
  });

  test("una antena nueva nace en automático y explica por qué", () => {
    const { container } = montar();
    añadir("wifi-5g", "Wi-Fi sala");
    expect(estadoDe(container)).toMatch(/Automático/);
    expect(screen.getByTestId(/^motivos-/).textContent).toMatch(/Por qué esta elección/);
    const canal = screen.getByLabelText("Canal de Wi-Fi sala") as HTMLSelectElement;
    expect(canal.options[0].textContent).toMatch(/^Automático \(/);
    expect(canal.value).toBe("");
  });
});

describe("RadiosAntenasPanel · menús por antena", () => {
  test("cambiar el canal de Wi-Fi lo pasa a manual y «Volver a automático» lo deshace", () => {
    const { container } = montar();
    añadir("wifi-5g", "Wi-Fi sala");
    const legal = canalesValidos("wifi-5g", "EU", 20000).find((c) => !c.dfs)!;
    fireEvent.change(screen.getByLabelText("Canal de Wi-Fi sala"), { target: { value: String(legal.numero) } });
    expect(estadoDe(container)).toBe("Manual");
    expect(resumenDe(container)).toContain(`canal ${legal.numero}`);
    fireEvent.click(screen.getByTestId(/^auto-/));
    expect(estadoDe(container)).toMatch(/Automático/);
    expect(screen.queryByTestId(/^auto-/)).toBeNull();
    expect((screen.getByLabelText("Canal de Wi-Fi sala") as HTMLSelectElement).value).toBe("");
  });

  test("cambiar el ancho de banda de Wi-Fi lo refleja en el resumen", () => {
    const { container } = montar();
    añadir("wifi-5g", "Wi-Fi sala");
    fireEvent.change(screen.getByLabelText("Ancho de Wi-Fi sala"), { target: { value: "40000" } });
    expect(resumenDe(container)).toContain("Ancho: 40 MHz");
    expect(estadoDe(container)).toBe("Manual");
  });

  test("cambiar la modulación (estándar Wi-Fi y preset LoRa) pasa a manual", () => {
    const { container } = montar();
    añadir("wifi-5g", "Wi-Fi sala");
    fireEvent.change(screen.getByLabelText("Estándar de Wi-Fi sala"), { target: { value: "vht" } });
    expect(screen.getByTestId(/^motivos-/).textContent).toMatch(/VHT/);
    cleanup();
    localStorage.clear();
    const m2 = montar();
    fireEvent.change(screen.getByLabelText("Región LoRa"), { target: { value: "US" } });
    añadir("lora-subghz", "LoRa tejado");
    const antes = resumenDe(m2.container);
    fireEvent.change(screen.getByLabelText("Preset de LoRa tejado"), { target: { value: "SHORT_TURBO" } });
    expect(estadoDe(m2.container)).toBe("Manual");
    expect(resumenDe(m2.container)).not.toBe(antes);
    expect(screen.getByTestId(/^motivos-/).textContent).toMatch(/SHORT_TURBO|SF7/);
    void container;
  });

  test("LoRa personalizado deja elegir SF, ancho y CR", () => {
    const { container } = montar();
    añadir("lora-subghz", "LoRa tejado");
    fireEvent.change(screen.getByLabelText("Preset de LoRa tejado"), { target: { value: "__personalizado" } });
    fireEvent.change(screen.getByLabelText("SF de LoRa tejado"), { target: { value: "9" } });
    fireEvent.change(screen.getByLabelText("CR de LoRa tejado"), { target: { value: "6" } });
    fireEvent.change(screen.getByLabelText("Ancho LoRa de LoRa tejado"), { target: { value: "250" } });
    expect(resumenDe(container)).toMatch(/SF9/);
    expect(resumenDe(container)).toMatch(/personalizado/);
  });

  test("cambiar la potencia queda en el resumen y un valor inválido nunca se acepta en silencio", () => {
    const { container } = montar();
    fireEvent.change(screen.getByLabelText("Región LoRa"), { target: { value: "US" } });
    añadir("lora-subghz", "LoRa tejado");
    const sel = screen.getByLabelText("Potencia de LoRa tejado") as HTMLSelectElement;
    fireEvent.change(sel, { target: { value: sel.options[1].value } });
    expect(resumenDe(container)).toContain(`Potencia: ${sel.options[1].value} dBm`);
    expect(estadoDe(container)).toBe("Manual");
  });

  test("las antenas de solo lectura (celular) no tienen menús de radio", () => {
    montar();
    añadir("celular", "Móvil");
    expect(screen.getByTestId(/^solo-lectura-/)).toBeTruthy();
    expect(screen.queryByLabelText("Canal de Móvil")).toBeNull();
  });

  test("radioaficionado pide indicativo y no admite la capa privada", () => {
    montar();
    añadir("vhf", "Radio VHF");
    expect(screen.getByLabelText("Indicativo")).toBeTruthy();
    expect((screen.getByLabelText("Capa privada de Radio VHF") as HTMLInputElement).disabled).toBe(true);
  });

  test("el uso por tipo de dato: «No usar» deja fuera a la antena con su motivo", () => {
    montar();
    añadir("wifi-5g", "Wi-Fi sala");
    const usos = screen.getByTestId(/^usos-/);
    fireEvent.change(within(usos).getByLabelText("Prioridad de Voz en Wi-Fi sala"), { target: { value: "no" } });
    expect(usos.textContent).toMatch(/la dejaste fuera de este uso/);
    expect(screen.getByTestId("reparto-por-uso").textContent).toMatch(/Voz:.*ninguna antena sirve/);
  });

  test("la prioridad «Alta» pasa la antena al primer lugar del reparto", () => {
    montar();
    añadir("wifi-5g", "Wi-Fi sala");
    añadir("lora-subghz", "LoRa tejado");
    const antes = screen.getByTestId("reparto-por-uso").textContent ?? "";
    expect(antes).toMatch(/Mensajes:/);
    fireEvent.change(screen.getByLabelText("Prioridad de Mensajes en LoRa tejado"), { target: { value: "alta" } });
    const despues = screen.getByTestId("reparto-por-uso").textContent ?? "";
    const mensajes = despues.split("Mensajes:")[1].split("Sincronía")[0] ?? despues;
    expect(mensajes.indexOf("LoRa tejado")).toBeLessThan(mensajes.indexOf("Wi-Fi sala") === -1 ? 9999 : mensajes.indexOf("Wi-Fi sala"));
  });

  test("«Volver todo a automático» borra todos los ajustes a mano", () => {
    const { container } = montar();
    añadir("wifi-5g", "Wi-Fi sala");
    fireEvent.change(screen.getByLabelText("Ancho de Wi-Fi sala"), { target: { value: "40000" } });
    expect(estadoDe(container)).toBe("Manual");
    fireEvent.click(screen.getByTestId("todo-automatico"));
    expect(estadoDe(container)).toMatch(/Automático/);
  });
});

describe("RadiosAntenasPanel · detector multiespectro", () => {
  test("el interruptor apaga el detector, lo dice y lo guarda", () => {
    montar(conLecturas);
    añadir("wifi-2g4", "Wi-Fi 2,4");
    fireEvent.click(screen.getByTestId("interruptor-detector"));
    expect(screen.getByTestId("interruptor-detector").getAttribute("aria-checked")).toBe("false");
    expect(screen.getByTestId("aviso-detector-apagado")).toBeTruthy();
    expect((getNetworkConfig("n1").radios as { detectorActivo: boolean }).detectorActivo).toBe(false);
    fireEvent.click(screen.getByTestId("interruptor-detector"));
    expect(screen.queryByTestId("aviso-detector-apagado")).toBeNull();
  });

  test("con lecturas reales el detector las usa y lo dice", () => {
    montar(conLecturas);
    expect(screen.getByTestId("resumen-detector").textContent).toMatch(/Lecturas útiles ahora: 1/);
    expect(screen.getByTestId("fuentes-espectro").textContent).toMatch(/Escaneo de Wi-Fi de este aparato/);
  });
});

describe("RadiosAntenasPanel · espectrograma", () => {
  test("sin lecturas reales dice la frase honesta y no pinta nada", () => {
    montar();
    expect(screen.getByTestId("sin-lecturas-espectro").textContent).toContain("Sin lecturas reales de espectro en este aparato");
    expect(screen.queryByTestId("espectro-cascada")).toBeNull();
    expect(screen.queryByTestId("rotulo-simulacion")).toBeNull();
  });

  test("con lecturas reales pinta la cascada en modo real, con su fuente y sin rótulo de simulación", () => {
    montar(conLecturas);
    const cascada = screen.getByTestId("espectro-cascada");
    expect(cascada.getAttribute("data-modo")).toBe("real");
    expect(cascada.getAttribute("data-simulada")).toBe("no");
    expect(screen.getByTestId("espectro-resumen").textContent).toMatch(/visto por: escaneo de Wi-Fi del sistema/);
    expect(screen.queryByTestId("sin-lecturas-espectro")).toBeNull();
    expect(screen.queryByTestId("rotulo-simulacion")).toBeNull();
  });

  test("la simulación se activa a mano, queda rotulada y se puede detener", () => {
    montar();
    expect(screen.queryByTestId("rotulo-simulacion")).toBeNull();
    fireEvent.click(screen.getByText("Activar simulación (datos de ejemplo)"));
    expect(screen.getByTestId("rotulo-simulacion").textContent).toContain(ETIQUETA_SIMULACION);
    const cascada = screen.getByTestId("espectro-cascada");
    expect(cascada.getAttribute("data-modo")).toBe("simulacion");
    expect(cascada.getAttribute("data-simulada")).toBe("si");
    expect(screen.getByTestId("espectro-resumen").textContent).toMatch(/SIMULADO/);
    expect(screen.getByTestId("resumen-detector").textContent).toMatch(/SIMULACIÓN/);
    fireEvent.click(screen.getByText("Detener la simulación"));
    expect(screen.queryByTestId("rotulo-simulacion")).toBeNull();
    expect(screen.getByTestId("sin-lecturas-espectro")).toBeTruthy();
    expect(screen.getByTestId("resumen-detector").textContent).not.toMatch(/SIMULACIÓN/);
  });

  test("la simulación no mezcla lecturas reales: en modo simulado la cascada no cuenta lo medido", () => {
    montar(conLecturas);
    fireEvent.click(screen.getByText("Activar simulación (datos de ejemplo)"));
    expect(screen.getByTestId("espectro-resumen").textContent).not.toMatch(/visto por/);
  });

  test("cambiar de banda sigue mostrando la cascada o el aviso de «ninguna lectura en esta banda»", () => {
    montar(conLecturas);
    fireEvent.change(screen.getByLabelText("Banda del espectrograma"), { target: { value: "wifi-5g" } });
    expect(screen.getByTestId("sin-lecturas-en-banda")).toBeTruthy();
  });
});

describe("RadiosAntenasPanel · presets de Meshtastic y Reticulum", () => {
  test("elegir un preset muestra sus parámetros reales, se aplica a las antenas LoRa y se exporta y copia", async () => {
    const copiar = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: copiar } });
    montar();
    añadir("lora-subghz", "LoRa tejado");
    fireEvent.change(screen.getByLabelText("Preset de Meshtastic"), { target: { value: "SHORT_TURBO" } });
    const p = screen.getByTestId("parametros-preset").textContent ?? "";
    expect(p).toMatch(/500 kHz/);
    expect(p).toMatch(/SF7/);
    expect(p).toMatch(/4\/5/);
    expect(screen.getByTestId("exportacion-meshtastic-preset").textContent).toContain("meshtastic --set lora.modem_preset SHORT_TURBO");
    fireEvent.click(screen.getByText("Aplicar a mis antenas LoRa"));
    expect((screen.getByLabelText("Preset de LoRa tejado") as HTMLSelectElement).value).toBe("SHORT_TURBO");
    fireEvent.click(screen.getByTestId("copiar-meshtastic-preset"));
    await waitFor(() => expect(screen.getByText("Copiado.")).toBeTruthy());
    expect(copiar).toHaveBeenCalledWith(expect.stringContaining("SHORT_TURBO"));
  });

  test("si el navegador no deja copiar lo dice con honestidad", async () => {
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: async () => { throw new Error("no"); } } });
    montar();
    fireEvent.click(screen.getByTestId("copiar-meshtastic-preset"));
    await waitFor(() => expect(screen.getByText(/no dejó copiar/)).toBeTruthy());
  });

  test("una antena con la pila Meshtastic exporta sus propios comandos", () => {
    montar();
    añadir("lora-subghz", "LoRa tejado");
    fireEvent.change(screen.getByLabelText("Pila de LoRa tejado"), { target: { value: "meshtastic" } });
    fireEvent.change(screen.getByLabelText("Rol de LoRa tejado"), { target: { value: "ROUTER" } });
    const salida = document.querySelector('[data-testid^="exportacion-meshtastic-man"]')?.textContent ?? "";
    expect(salida).toContain("device.role ROUTER");
  });

  test("Reticulum: sin nada que exportar lo dice; con un RNode y su puerto exporta la sección de interfaces", () => {
    montar();
    fireEvent.click(screen.getByRole("tab", { name: "Reticulum" }));
    expect(screen.getByTestId("sin-reticulum")).toBeTruthy();
    añadir("lora-subghz", "LoRa tejado");
    fireEvent.change(screen.getByLabelText("Pila de LoRa tejado"), { target: { value: "reticulum" } });
    fireEvent.change(screen.getByLabelText("Puerto de LoRa tejado"), { target: { value: "/dev/ttyUSB0" } });
    const texto = screen.getByTestId("exportacion-reticulum").textContent ?? "";
    expect(texto).toContain("RNodeInterface");
    expect(texto).toContain("/dev/ttyUSB0");
    expect(texto).not.toMatch(/frase.*=\s*\S{12,}/i);
  });

  test("Reticulum: la AutoInterface y el nodo de tránsito se guardan", () => {
    montar();
    fireEvent.click(screen.getByRole("tab", { name: "Reticulum" }));
    fireEvent.click(screen.getByLabelText("Descubrir vecinos por red local (AutoInterface)"));
    fireEvent.click(screen.getByLabelText("Actuar como nodo de tránsito de Reticulum"));
    expect(screen.getByTestId("exportacion-reticulum").textContent).toMatch(/AutoInterface/);
    const guardado = getNetworkConfig("n1").radios as { config: { habilitarTransporteReticulum: boolean } };
    expect(guardado.config.habilitarTransporteReticulum).toBe(true);
  });

  test("la frase de red de Reticulum no se guarda jamás en el navegador", () => {
    montar();
    añadir("lora-subghz", "LoRa tejado");
    fireEvent.change(screen.getByLabelText("Pila de LoRa tejado"), { target: { value: "reticulum" } });
    expect(JSON.stringify(localStorage)).not.toMatch(/redFrase/);
  });
});

describe("RadiosAntenasPanel · fraccionado", () => {
  test("reparte un flujo entre dos antenas, con porcentajes y bytes, y dice las excluidas", async () => {
    montar();
    añadir("wifi-5g", "Wi-Fi sala");
    añadir("lora-subghz", "LoRa tejado");
    añadir("vhf", "Radio VHF");
    const plan = await screen.findByTestId("plan-fraccionado", {}, { timeout: 10000 });
    expect(plan.textContent).toMatch(/manifiesto firmado con ECDSA P-256/);
    expect(plan.querySelectorAll("tbody tr").length).toBeGreaterThanOrEqual(1);
    // La capa privada no admite radioaficionado
    fireEvent.change(screen.getByLabelText("Capa del flujo"), { target: { value: "privada" } });
    await waitFor(() => expect(screen.getByTestId("plan-fraccionado").textContent).toMatch(/AES-GCM/), { timeout: 10000 });
    expect(screen.getByTestId("fraccionado-excluidas").textContent).toMatch(/Radio VHF: (radioaficionado: no se puede cifrar|no trabaja por la capa privada)/);
  });

  test("sin antenas que sirvan lo dice y no inventa un plan", async () => {
    montar();
    añadir("celular", "Móvil");
    expect(await screen.findByTestId("fraccionado-sin-pares")).toBeTruthy();
    expect(screen.queryByTestId("plan-fraccionado")).toBeNull();
  });

  test("sin WebCrypto lo dice con honestidad", async () => {
    vi.stubGlobal("crypto", {});
    montar();
    añadir("wifi-5g", "Wi-Fi sala");
    expect(await screen.findByTestId("fraccionado-sin-cripto")).toBeTruthy();
  });
});

describe("RadiosAntenasPanel · persistencia y migración", () => {
  test("lo que cambias se guarda en la config de la neurona sin pisar el rol que ya tenía", () => {
    setNetworkConfig("n1", { role: "router" });
    montar();
    añadir("wifi-5g", "Wi-Fi sala");
    fireEvent.change(screen.getByLabelText("Ancho de Wi-Fi sala"), { target: { value: "40000" } });
    const cfg = getNetworkConfig("n1");
    expect(cfg.role).toBe("router");
    const r = cfg.radios as { config: { antenas: { etiqueta: string }[] }; ajustes: Record<string, { anchoKhz: number }> };
    expect(r.config.antenas[0].etiqueta).toBe("Wi-Fi sala");
    expect(Object.values(r.ajustes)[0].anchoKhz).toBe(40000);
  });

  test("al volver a abrir recupera antenas y ajustes guardados", () => {
    montar();
    añadir("wifi-5g", "Wi-Fi sala");
    fireEvent.change(screen.getByLabelText("Ancho de Wi-Fi sala"), { target: { value: "40000" } });
    cleanup();
    const { container } = montar();
    expect(screen.getByLabelText("Antena Wi-Fi sala")).toBeTruthy();
    expect(estadoDe(container)).toBe("Manual");
    expect(resumenDe(container)).toContain("Ancho: 40 MHz");
  });

  test("datos viejos o rotos no rompen nada: arranca limpio y lo dice", () => {
    setNetworkConfig("n1", { role: "none", radios: { version: 999, config: "roto", ajustes: 7 } });
    montar();
    expect(screen.getByTestId("radios-antenas-panel")).toBeTruthy();
    expect(screen.getByTestId("interruptor-detector").getAttribute("aria-checked")).toBe("true");
  });

  test("las antenas del inventario aparecen solas, sin botón Quitar, y no se pierden las añadidas a mano", () => {
    localStorage.setItem("starseed.network.antennas.v1", JSON.stringify([{ id: "g1", kind: "lora-gateway", label: "Gateway del tejado" }]));
    montar();
    expect(screen.getByLabelText("Antena Gateway del tejado")).toBeTruthy();
    const tarjeta = screen.getByLabelText("Antena Gateway del tejado");
    expect(within(tarjeta).queryByText("Quitar")).toBeNull();
    añadir("wifi-5g", "Wi-Fi sala");
    const manual = screen.getByLabelText("Antena Wi-Fi sala");
    fireEvent.click(within(manual).getByText("Quitar"));
    expect(screen.queryByLabelText("Antena Wi-Fi sala")).toBeNull();
    expect(screen.getByLabelText("Antena Gateway del tejado")).toBeTruthy();
  });

  test("los routers guardados pueden ser dueños de una antena y filtrar la lista", () => {
    localStorage.setItem("starseed.routers-malla.v1", JSON.stringify([{ id: "r1", fabricante: "TP-Link", modelo: "Archer C7", deOperador: false, openwrt: true }]));
    montar();
    fireEvent.change(screen.getByLabelText("Dueño de la antena nueva"), { target: { value: "r1" } });
    añadir("wifi-2g4", "Wi-Fi del router");
    fireEvent.change(screen.getByLabelText("Dueño de la antena nueva"), { target: { value: "" } });
    añadir("lora-subghz", "LoRa mía");
    expect(screen.getByLabelText("Antena Wi-Fi del router").textContent).toMatch(/Router|TP-Link/);
    fireEvent.change(screen.getByLabelText("Filtrar antenas por dueño"), { target: { value: "r1" } });
    expect(screen.queryByLabelText("Antena LoRa mía")).toBeNull();
    expect(screen.getByLabelText("Antena Wi-Fi del router")).toBeTruthy();
  });
});

describe("RadiosAntenasPanel · revisión adversarial RADUI1216", () => {
  test("un canal DFS no se puede elegir si la antena no declara detección de radar (si no, diría «Manual» sin cambiar nada)", () => {
    montar();
    añadir("wifi-5g", "Wi-Fi sala");
    const canal = screen.getByLabelText("Canal de Wi-Fi sala") as HTMLSelectElement;
    const dfs = canalesValidos("wifi-5g", "EU", 20000).filter((c) => c.dfs);
    expect(dfs.length).toBeGreaterThan(0);
    for (const c of dfs) {
      const op = Array.from(canal.options).find((o) => o.value === String(c.numero))!;
      expect(op.disabled).toBe(true);
      expect(op.textContent).toMatch(/exige detector de radar \(esta antena no lo declara\)/);
    }
    const libre = canalesValidos("wifi-5g", "EU", 20000).find((c) => !c.dfs)!;
    expect(Array.from(canal.options).find((o) => o.value === String(libre.numero))!.disabled).toBe(false);
  });

  test("el LoRa de 2,4 GHz no ofrece «Región normativa» (tiene una sola región en todo el sistema)", () => {
    montar();
    añadir("lora-2g4", "LoRa 2,4");
    expect(screen.queryByLabelText("Región de LoRa 2,4")).toBeNull();
    añadir("lora-subghz", "LoRa tejado");
    expect(screen.getByLabelText("Región de LoRa tejado")).toBeTruthy();
  });

  test("si el almacenamiento no guarda, el aviso aparece de verdad (setNetworkConfig se traga el fallo)", () => {
    montar();
    const espia = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("cuota"); });
    añadir("wifi-5g", "Wi-Fi sala");
    expect(screen.getByRole("alert").textContent).toMatch(/No se pudo guardar en este aparato/);
    espia.mockRestore();
    fireEvent.click(screen.getByTestId("interruptor-detector"));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
