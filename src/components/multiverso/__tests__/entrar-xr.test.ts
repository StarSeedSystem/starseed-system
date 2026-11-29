import { describe, it, expect, vi } from "vitest";

// Las funciones puras no usan el hook ni el enlace: se apagan para no arrastrar
// el sondeo del navegador al entorno `node` de vitest.
vi.mock("@/components/xr/shell/use-capacidades-xr", () => ({ useCapacidadesXR: () => ({}) }));
vi.mock("next/link", () => ({ default: () => null }));

import type { CapacidadesXR, DatosNavegador } from "@/lib/xr/capacidades";
import { evaluarCapacidades } from "@/lib/xr/capacidades";
import {
  debeMostrarEntradaXR,
  etiquetaEntradaMultiverso,
  modoEntradaMultiverso,
  rutaXRRamas,
} from "../entrar-xr";

const UA_QUEST = "Mozilla/5.0 (X11; Linux x86_64) OculusBrowser/38.0 Chrome/134.0 VR Safari/537.36 Quest 3";
const UA_ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/134.0 Mobile Safari/537.36";
const UA_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile Safari/604.1";
const UA_ESCRITORIO = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/134.0 Safari/537.36";

const BASE: DatosNavegador = {
  ua: "",
  seguro: true,
  tieneXR: true,
  vr: false,
  ar: false,
  ofreceSesion: false,
  tactil: false,
  webgl2: true,
  webgpu: false,
  instalada: false,
};

function aparato(ua: string, extra: Partial<DatosNavegador> = {}): CapacidadesXR {
  return evaluarCapacidades({ ...BASE, ua, ...extra });
}

describe("debeMostrarEntradaXR", () => {
  it("mientras sondea no pinta nada: no hay botón que pueda fallar", () => {
    expect(debeMostrarEntradaXR("sondeando", aparato(UA_QUEST, { vr: true, ar: true }))).toBe(false);
  });

  it("en un aparato con VR o AR sí aparece", () => {
    expect(debeMostrarEntradaXR("listo", aparato(UA_QUEST, { vr: true, ar: true }))).toBe(true);
    expect(debeMostrarEntradaXR("listo", aparato(UA_QUEST, { vr: false, ar: true }))).toBe(true);
    expect(debeMostrarEntradaXR("listo", aparato(UA_ANDROID, { vr: false, ar: true }))).toBe(true);
  });

  it("en iPhone o escritorio sin WebXR no aparece (nada de «entrar en AR» donde no se puede)", () => {
    expect(debeMostrarEntradaXR("listo", aparato(UA_IPHONE, { tieneXR: false, vr: false, ar: false }))).toBe(false);
    expect(debeMostrarEntradaXR("listo", aparato(UA_ESCRITORIO, { tieneXR: false, vr: false, ar: false }))).toBe(false);
  });
});

describe("modoEntradaMultiverso", () => {
  it("prefiere VR, luego AR con cámara y por último AR de móvil", () => {
    expect(modoEntradaMultiverso(aparato(UA_QUEST, { vr: true, ar: true }))).toBe("vr-inmersivo");
    expect(modoEntradaMultiverso(aparato(UA_QUEST, { vr: false, ar: true }))).toBe("ar-passthrough");
    expect(modoEntradaMultiverso(aparato(UA_ANDROID, { vr: false, ar: true }))).toBe("ar-mano");
  });

  it("sin modos inmersivos no hay destino", () => {
    expect(modoEntradaMultiverso(aparato(UA_IPHONE, { tieneXR: false, vr: false, ar: false }))).toBeNull();
  });
});

describe("textos y ruta del botón", () => {
  it("usa el mismo tono que la entrada XR del OS", () => {
    expect(etiquetaEntradaMultiverso("vr-inmersivo")).toBe("Entrar en VR");
    expect(etiquetaEntradaMultiverso("ar-passthrough")).toBe("Entrar en AR");
    expect(etiquetaEntradaMultiverso("ar-mano")).toBe("Ver en mi cuarto (AR)");
  });

  it("abre el shell XR existente con el modo confirmado y la vista del multiverso", () => {
    expect(rutaXRRamas("vr-inmersivo")).toBe("/xr/os?modo=vr&vista=multiverso");
    expect(rutaXRRamas("ar-passthrough")).toBe("/xr/os?modo=ar&vista=multiverso");
    expect(rutaXRRamas("ar-mano")).toBe("/xr/os?modo=ar&vista=multiverso");
  });
});
