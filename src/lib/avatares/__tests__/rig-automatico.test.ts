/** «Rig automático» · el plan, la elección de equipo y las reglas de la puerta al taller. Sin red ni disco. */
import { describe, expect, it } from "vitest";
import { buscar, rutaDe } from "@/lib/creacion/registro";
import type { NeuronaTaller } from "../adaptadores/reparto-taller";
import { leerCapacidades, type CapacidadesTaller3D } from "../adaptadores/taller-cliente";
import { gigasDe, leerConTope, MAX_CUERPO, motivoDelVeto, nombreDeModelo, otraNeurona, planDeRig, rutaDelTaller, sinCarpeta, tokenDelTaller, vetoDelEncargo } from "../rig-automatico";

const caps = (nvidia: boolean): CapacidadesTaller3D => {
  const c = leerCapacidades({
    requisitos: nvidia ? ["cpu", "cuda-8gb"] : ["cpu"], a1: false, recursos: null,
    hierro: { gpu: nvidia ? "nvidia" : "apple", ramGB: 16, vramGB: nvidia ? 12 : null, blender: false },
    motores: { "instant-meshes": { listo: true, motivo: null }, unirig: { listo: nvidia, motivo: nvidia ? null : "UniRig necesita CUDA." } },
  });
  if (!c) throw new Error("capacidades de prueba mal formadas");
  return c;
};
const neurona = (id: string, vramGB: number | null, otros: Partial<NeuronaTaller> = {}): NeuronaTaller => ({
  id, cuenta: "m", ofrecidaPor: [], carga: 0, viva: true,
  hierro: { gpu: vramGB ? "nvidia" : "apple", ramGB: 32, vramGB, blender: true, permiteEspacioHf: false, claveExterna: false }, ...otros,
});

describe("planDeRig", () => {
  it("con NVIDIA solo pone el esqueleto: no remalla aunque el taller sepa hacerlo", () => {
    const p = planDeRig(caps(true));
    expect(p.pasos.find((x) => x.etapa === "riggear")?.motor?.id).toBe("unirig");
    expect(p.pasos.find((x) => x.etapa === "remallar")).toMatchObject({ saltada: true, motor: null });
  });
  it("sin NVIDIA no elige motor y conserva el porqué del taller", () => {
    const paso = planDeRig(caps(false)).pasos.find((x) => x.etapa === "riggear");
    expect(paso?.motor).toBeNull();
    expect(paso?.descartes.join(" ")).toMatch(/UniRig necesita CUDA/);
  });
});

describe("otraNeurona", () => {
  it("nombra el equipo encendido, con NVIDIA y menos ocupado", () => {
    const t = otraNeurona([neurona("mac", null), neurona("apagado", 24, { viva: false }), neurona("lleno", 12, { carga: 3 }), neurona("libre", 12)]);
    expect(t).toContain("«libre»");
  });
  it("distingue no haber ninguno de no haber podido mirar", () => {
    expect(otraNeurona([neurona("mac", null)])).toMatch(/Ningún equipo encendido/);
    expect(otraNeurona(null)).toMatch(/No se pudo leer/);
  });
});

describe("gigasDe", () => {
  it("suma solo los modelos y no inventa un tamaño si falta", () => {
    expect(gigasDe({ siblings: [{ rfilename: "skeleton/a/model.ckpt", size: 1e9 }, { rfilename: "skin/b/model.ckpt", size: 5e8 }, { rfilename: "README.md", size: 9e9 }] })).toBe(1.5);
    expect(gigasDe({ siblings: [{ rfilename: "skin/b/model.ckpt" }] })).toBeNull();
    expect(gigasDe({ siblings: [{ rfilename: "a/model.ckpt", size: 1e9 }, { rfilename: "b/model.ckpt" }] })).toBeNull();
    expect(gigasDe(null)).toBeNull();
  });
});

describe("nombreDeModelo", () => {
  const bytes = (s: string) => new TextEncoder().encode(s);
  it("manda lo que el archivo es, luego el título y luego la dirección", () => {
    expect(nombreDeModelo("Zorro", "https://x/a", bytes("glTF\u0002"))).toBe("Zorro.glb");
    expect(nombreDeModelo("Zorro", "https://x/a", bytes("Kaydara FBX Binary"))).toBe("Zorro.fbx");
    expect(nombreDeModelo("zorro.OBJ", "https://x/a", bytes("v 0 0 0"))).toBe("zorro.OBJ");
    expect(nombreDeModelo("Zorro", "https://x/zorro.obj?token=1", bytes("v 0 0 0"))).toBe("Zorro.obj");
  });
  it("si no se sabe qué es, no inventa la extensión", () => {
    expect(nombreDeModelo("Zorro", "https://x/a", bytes("v 0 0 0"))).toBeNull();
    expect(nombreDeModelo("zorro.stl", "https://x/a", bytes("solid"))).toBeNull();
  });
});

describe("puerta al taller", () => {
  const ID = "a".repeat(32);
  it("solo pasan las rutas que usa el cliente, cada una con su método", () => {
    expect(rutaDelTaller("GET", ["capacidades"])).toBe("capacidades");
    expect(rutaDelTaller("GET", ["trabajos", ID, "resultado"])).toBe(`trabajos/${ID}/resultado`);
    expect(rutaDelTaller("POST", ["trabajos"])).toBe("trabajos");
    for (const r of [["salud"], ["trabajos"], ["trabajos", ".."], ["trabajos", ID, "otra"], ["capacidades\n"]]) expect(rutaDelTaller("GET", r), r.join("/")).toBeNull();
    expect(rutaDelTaller("POST", ["capacidades"])).toBeNull();
  });
  it("lee el token del archivo del taller y rechaza uno corto o ausente", () => {
    const valor = "k".repeat(40);
    expect(tokenDelTaller(`# nota\nTALLER3D_TOKEN='${valor}'\n`)).toBe(valor);
    expect(tokenDelTaller("TALLER3D_TOKEN=corto\n")).toBeNull();
    expect(tokenDelTaller("")).toBeNull();
  });
  it("no deja salir la carpeta de la persona", () => {
    expect(sinCarpeta("UniRig no está clonado en /home/ana/.starseed/UniRig", "/home/ana")).toBe("UniRig no está clonado en ~/.starseed/UniRig");
  });
  it("encargar exige JSON y un tamaño que el taller acepte", () => {
    expect(vetoDelEncargo("text/plain", "10")?.status).toBe(415);
    expect(vetoDelEncargo(null, null)?.status).toBe(415);
    expect(vetoDelEncargo("application/json", String(MAX_CUERPO + 1))?.status).toBe(413);
    expect(vetoDelEncargo("application/json; charset=utf-8", null)).toBeNull();
  });
  it("deja de leer al pasar del tope, aunque nadie declare el tamaño", async () => {
    let pedidos = 0;
    const sinFin = new ReadableStream<Uint8Array>({ pull: (c) => { pedidos++; c.enqueue(new Uint8Array(10)); } });
    expect(await leerConTope(sinFin, 25)).toBeNull();
    expect(pedidos).toBeLessThan(6);
    expect(await leerConTope(new Response("{\"a\":\"ñ\"}").body, 25)).toBe("{\"a\":\"ñ\"}");
    expect(await leerConTope(null, 25)).toBe("");
  });
  it("explica cada veto con su causa", () => {
    expect(motivoDelVeto(401)).toMatch(/Inicia sesión/);
    expect(motivoDelVeto(404)).toMatch(/tu propio equipo/);
    expect(motivoDelVeto(403)).toMatch(/permiso/);
    expect(motivoDelVeto(503)).toMatch(/Inténtalo/);
  });
});

it("se encuentra en el Centro de Creación por lo que la persona busca", () => {
  for (const q of ["rig", "esqueleto", "animar"]) expect(buscar(q).map((h) => h.id), q).toContain("rig-automatico");
  expect(rutaDe("rig-automatico")).toBe("/escena#rig-automatico");
});
