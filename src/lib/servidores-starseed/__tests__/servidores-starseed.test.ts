// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { EVENTO_DONDE_EJECUTAR, filaServidorStarseed, lugaresParaEjecutar, pedirDondeEjecutar } from "../abrir";
import { loQueQueda, ordenDeGasto, pasoDelLimite, repartir, saldo, type Lote } from "../cartera";
import { INTERRUPTORES, NO_DISPONIBLE, SERVICIOS, puedeUsarse } from "../interruptores";
import { estimarHora, estimarMes, type Configuracion } from "../tarifas";

describe("interruptores", () => {
  it("todo nace apagado y no hay regiones", () => {
    expect(INTERRUPTORES.general).toBe(false);
    expect(Object.values(INTERRUPTORES.servicios).some(Boolean)).toBe(false);
    expect(INTERRUPTORES.regiones).toEqual({});
    for (const s of SERVICIOS) expect(puedeUsarse(s, "mexico")).toEqual({ ok: false, motivo: NO_DISPONIBLE });
  });
  it("hacen falta los tres: general, servicio y región", () => {
    const i = { general: true, servicios: { ...INTERRUPTORES.servicios, ia: true }, regiones: { mexico: true, espana: false } };
    expect(puedeUsarse("ia", "mexico", i).ok).toBe(true);
    expect(puedeUsarse("ia", "espana", i).ok).toBe(false);
    expect(puedeUsarse("ia", undefined, i).ok).toBe(false);
    expect(puedeUsarse("abrir", "mexico", i).ok).toBe(false);
    expect(puedeUsarse("ia", "mexico", { ...i, general: false }).ok).toBe(false);
  });
});

describe("tarifas: los casos del documento", () => {
  const grupo: Configuracion = { almacenGb: 500, copias: 1, ambito: "grupo", vcpu: 2, ramGb: 4, reparto: "compartido", discoGb: 0, encendido: "siempre", horasMes: 240, gpu: "24", gpuHorasMes: 10, salidaGb: 0, zona: "cercana" };
  it("grupo siempre encendido y suspendiéndose", () => {
    expect(estimarMes(grupo).mes).toBe(6936.6);
    expect(estimarMes({ ...grupo, encendido: "suspender" }).mes).toBe(4280.8);
    expect(estimarMes({ ...grupo, encendido: "suspender", reparto: "dedicado" }).mes).toBe(12_388);
  });
  it("la hora con GPU de 24 GB", () => expect(Math.round(estimarHora({ vcpu: 8, ramGb: 16, gpu: "24" }))).toBe(240));
  it("una bebida media del Café ≈ 1 hora del servidor de referencia", () => expect(estimarHora({ vcpu: 2, ramGb: 4, gpu: "ninguna" })).toBe(5.42));
  it("sin nada elegido cuesta cero", () => {
    expect(estimarMes({ ...grupo, almacenGb: 0, vcpu: 0, ramGb: 0, gpu: "ninguna" }).mes).toBe(0);
  });
});

describe("cartera", () => {
  const ahora = Date.parse("2026-12-23T00:00:00Z");
  const lotes: Lote[] = [
    { id: "compradas", origen: "comprada", restante: 50, caduca: null },
    { id: "plan", origen: "plan", restante: 80, caduca: "2027-01-20T00:00:00Z" },
    { id: "regalo", origen: "regalo", restante: 100, caduca: "2026-12-28T00:00:00Z" },
    { id: "viejo", origen: "regalo", restante: 9, caduca: "2026-12-01T00:00:00Z" },
  ];
  it("gasta primero lo que antes caduca y no cuenta lo caducado", () => {
    expect(saldo(lotes, ahora)).toBe(230);
    expect(ordenDeGasto(lotes, ahora).map((l) => l.id)).toEqual(["regalo", "plan", "compradas"]);
    expect(repartir(lotes, 190, ahora)).toEqual([{ id: "regalo", cantidad: 100 }, { id: "plan", cantidad: 80 }, { id: "compradas", cantidad: 10 }]);
  });
  it("si no alcanza no toca nada", () => expect(repartir(lotes, 231, ahora)).toBeNull());
  it("avisa por pasos y manda el límite más estricto", () => {
    expect([49, 50, 75, 90, 100].map((g) => pasoDelLimite(g, 100))).toEqual(["nada", "aviso", "notificacion", "pausa-segundo-plano", "guardar-y-suspender"]);
    expect(pasoDelLimite(0, 0)).toBe("guardar-y-suspender");
    expect(loQueQueda([{ limite: 1000, gastado: 900 }, { limite: 200, gastado: 30 }])).toBe(100);
  });
});

describe("dónde ejecutar", () => {
  it("lo que gasta está apagado y dice por qué; lo propio funciona", () => {
    for (const l of lugaresParaEjecutar()) {
      expect(l.disponible).toBe(!l.gasta);
      if (l.gasta) expect(l.motivo).toBe(NO_DISPONIBLE);
    }
    expect(filaServidorStarseed()).toMatchObject({ disponible: false, recomendada: false });
  });
  it("pide la ventana sin abrir nada por su cuenta", () => {
    const abrirAqui = vi.fn(), oye = vi.fn();
    window.addEventListener(EVENTO_DONDE_EJECUTAR, oye, { once: true });
    pedirDondeEjecutar({ nombre: "Plano", abrirAqui });
    expect(oye).toHaveBeenCalledOnce();
    expect(abrirAqui).not.toHaveBeenCalled();
  });
});
