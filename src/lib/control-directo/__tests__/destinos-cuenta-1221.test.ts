import { describe, it, expect, vi } from "vitest";
import { destinosDeLaCuenta, destinoPorDefecto } from "../destinos-cuenta";
import type { DestinoControl, TipoDestino } from "../destinos";
import type { DeviceInfo } from "@/lib/network/device-registry";

function crearDeviceInfo(sobrescrituras: Partial<DeviceInfo> = {}): DeviceInfo {
  return {
    id: "dev-123",
    label: "Dispositivo",
    platform: "Mac",
    userAgent: "Mozilla/5.0",
    publicIp: "1.2.3.4",
    lastSeen: Date.now(),
    ...sobrescrituras,
  };
}

function crearDestino(sobrescrituras: Partial<DestinoControl> = {}): DestinoControl {
  return {
    id: "dest-1",
    tipo: "esta-neurona",
    nombre: "Esta neurona",
    color: "#007fff",
    nivelPermiso: "controlar",
    medioPreferido: "capa",
    requiereConsentimiento: false,
    ...sobrescrituras,
  };
}

describe("destinos-cuenta · destinosDeLaCuenta", () => {
  it("con 4 aparatos falsos devuelve los 4 con su tipo y color, y esta neurona primero", async () => {
    const idEsta = "neurona-actual";
    const dispositivos: DeviceInfo[] = [
      { ...crearDeviceInfo({ id: idEsta, label: "Esta neurona", publicIp: "1.2.3.4" }) },
      { ...crearDeviceInfo({ id: "neurona-otra", label: "Neurona del salón", publicIp: "1.2.3.4" }) },
      { ...crearDeviceInfo({ id: "nodo-publico-1", label: "Nodo público Madrid", publicIp: null }) },
      { ...crearDeviceInfo({ id: "servidor-privado-1", label: "Mi servidor casero", publicIp: "5.6.7.8" }) },
    ];

    const fuente = vi.fn().mockResolvedValue(dispositivos);
    const resultado = await destinosDeLaCuenta(fuente, { idNeuronaActual: idEsta });

    expect(resultado).toHaveLength(4);
    expect(resultado[0].tipo).toBe("esta-neurona");
    expect(resultado[0].id).toBe(idEsta);
    expect(resultado[1].tipo).toBe("neurona-cuenta");
    expect(resultado[2].tipo).toBe("nodo-publico");
    expect(resultado[3].tipo).toBe("servidor-privado");

    for (const d of resultado) {
      expect(d.color).toMatch(/^#[0-9a-f]{6}$/);
      expect(d.nombre).toBeTruthy();
      expect(d.nivelPermiso).toBeTruthy();
      expect(d.medioPreferido).toBeTruthy();
    }
  });

  it("con registro vacío devuelve solo esta neurona y no lanza", async () => {
    const idEsta = "neurona-vacia";
    const dispositivos: DeviceInfo[] = [
      { ...crearDeviceInfo({ id: idEsta, label: "Esta neurona", publicIp: "1.2.3.4" }) },
    ];

    const fuente = vi.fn().mockResolvedValue(dispositivos);
    const resultado = await destinosDeLaCuenta(fuente, { idNeuronaActual: idEsta });

    expect(resultado).toHaveLength(1);
    expect(resultado[0].tipo).toBe("esta-neurona");
    expect(resultado[0].id).toBe(idEsta);
  });

  it("dos llamadas con los mismos datos dan el mismo orden (estable)", async () => {
    const idEsta = "neurona-estable";
    const dispositivos: DeviceInfo[] = [
      { ...crearDeviceInfo({ id: idEsta, label: "Esta neurona", publicIp: "1.2.3.4" }) },
      { ...crearDeviceInfo({ id: "otra-1", label: "Otra 1", publicIp: "1.2.3.4" }) },
      { ...crearDeviceInfo({ id: "otra-2", label: "Otra 2", publicIp: "1.2.3.4" }) },
    ];

    const fuente = vi.fn().mockResolvedValue(dispositivos);
    const r1 = await destinosDeLaCuenta(fuente, { idNeuronaActual: idEsta });
    const r2 = await destinosDeLaCuenta(fuente, { idNeuronaActual: idEsta });

    expect(r1.map((d) => d.id)).toEqual(r2.map((d) => d.id));
  });
});

describe("destinos-cuenta · destinoPorDefecto", () => {
  const ajustesBase: Record<TipoDestino, "ninguno" | "ver" | "controlar" | "modificar" | "administrar"> = {
    "esta-neurona": "controlar",
    "neurona-cuenta": "controlar",
    "nodo-privado": "ver",
    "nodo-publico": "ver",
    "servidor-privado": "ver",
    "servidor-publico": "ver",
  };

  it("nunca devuelve el nodo público sin contenedor aislado", () => {
    const lista: DestinoControl[] = [
      crearDestino({ id: "local", tipo: "esta-neurona", nombre: "Esta neurona" }),
      crearDestino({ id: "np1", tipo: "nodo-publico", nombre: "Nodo público", soloContenedorAislado: false }),
      crearDestino({ id: "sp1", tipo: "servidor-privado", nombre: "Servidor privado" }),
    ];

    const resultado = destinoPorDefecto(lista, ajustesBase);
    expect(resultado).not.toBeNull();
    expect(resultado?.tipo).not.toBe("nodo-publico");
  });

  it("elige la esta neurona cuando está disponible y permitida", () => {
    const lista: DestinoControl[] = [
      crearDestino({ id: "local", tipo: "esta-neurona", nombre: "Esta neurona" }),
      crearDestino({ id: "otra", tipo: "neurona-cuenta", nombre: "Otra neurona" }),
    ];

    const resultado = destinoPorDefecto(lista, ajustesBase);
    expect(resultado?.tipo).toBe("esta-neurona");
  });

  it("devuelve null si todos los destinos tienen nivel 'ninguno'", () => {
    const ajustesNinguno: Record<TipoDestino, "ninguno" | "ver" | "controlar" | "modificar" | "administrar"> = {
      "esta-neurona": "ninguno",
      "neurona-cuenta": "ninguno",
      "nodo-privado": "ninguno",
      "nodo-publico": "ninguno",
      "servidor-privado": "ninguno",
      "servidor-publico": "ninguno",
    };

    const lista: DestinoControl[] = [
      crearDestino({ id: "local", tipo: "esta-neurona" }),
      crearDestino({ id: "otra", tipo: "neurona-cuenta" }),
    ];

    const resultado = destinoPorDefecto(lista, ajustesNinguno);
    expect(resultado).toBeNull();
  });

  it("devuelve null si la lista está vacía", () => {
    const resultado = destinoPorDefecto([], ajustesBase);
    expect(resultado).toBeNull();
  });

  it("respeta el orden de prioridad de tipos cuando esta neurona no está", () => {
    const lista: DestinoControl[] = [
      crearDestino({ id: "np1", tipo: "nodo-publico", nombre: "Nodo público", soloContenedorAislado: true }),
      crearDestino({ id: "npriv1", tipo: "nodo-privado", nombre: "Nodo privado" }),
      crearDestino({ id: "sp1", tipo: "servidor-privado", nombre: "Servidor privado" }),
    ];

    const resultado = destinoPorDefecto(lista, ajustesBase);
    expect(resultado?.tipo).toBe("nodo-privado");
  });
});
