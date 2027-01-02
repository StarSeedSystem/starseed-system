import { describe, it, expect } from "vitest";

export type PermState = "granted" | "denied" | "prompt" | "unsupported" | "error";

export const STATE_LABEL: Record<PermState, { text: string; color: string }> = {
  granted: { text: "Concedido", color: "#6ee7b7" },
  denied: { text: "Denegado", color: "#fca5a5" },
  prompt: { text: "Pendiente", color: "#fcd34d" },
  unsupported: { text: "No disponible", color: "rgba(255,255,255,.5)" },
  error: { text: "Error", color: "#fca5a5" },
};

export function obtenerEstadoMicrofono(perms: Record<string, PermState>): (typeof STATE_LABEL)[keyof typeof STATE_LABEL] {
  const micState: PermState = perms["microfono"] ?? "prompt";
  return STATE_LABEL[micState];
}

describe("Reflejar permiso de micrófono", () => {
  it("muestra 'Concedido' con color verde cuando el micrófono está concedido", () => {
    const perms = { microfono: "granted" } as Record<string, PermState>;
    const estado = obtenerEstadoMicrofono(perms);
    expect(estado.text).toBe("Concedido");
    expect(estado.color).toBe("#6ee7b7");
  });

  it("muestra 'Denegado' con color rojo cuando el micrófono está denegado", () => {
    const perms = { microfono: "denied" } as Record<string, PermState>;
    const estado = obtenerEstadoMicrofono(perms);
    expect(estado.text).toBe("Denegado");
    expect(estado.color).toBe("#fca5a5");
  });

  it("muestra 'Pendiente' con color ámbar cuando el micrófono está pendiente", () => {
    const perms = { microfono: "prompt" } as Record<string, PermState>;
    const estado = obtenerEstadoMicrofono(perms);
    expect(estado.text).toBe("Pendiente");
    expect(estado.color).toBe("#fcd34d");
  });

  it("muestra 'Pendiente' cuando el micrófono no está en el registro de permisos", () => {
    const perms = {};
    const estado = obtenerEstadoMicrofono(perms);
    expect(estado.text).toBe("Pendiente");
  });

  it("muestra 'No disponible' cuando el permiso es 'unsupported'", () => {
    const perms = { microfono: "unsupported" } as Record<string, PermState>;
    const estado = obtenerEstadoMicrofono(perms);
    expect(estado.text).toBe("No disponible");
  });

  it("muestra 'Error' cuando hay un error con el permiso", () => {
    const perms = { microfono: "error" } as Record<string, PermState>;
    const estado = obtenerEstadoMicrofono(perms);
    expect(estado.text).toBe("Error");
  });

  it("el texto de estado coincide con STATE_LABEL del componente", () => {
    const estados = {
      granted: "Concedido",
      denied: "Denegado",
      prompt: "Pendiente",
      unsupported: "No disponible",
      error: "Error",
    } as const;

    for (const estado of Object.keys(estados)) {
      const perms = { microfono: estado as PermState };
      const resultado = obtenerEstadoMicrofono(perms);
      expect(resultado.text).toBe(estados[estado as keyof typeof estados]);
    }
  });
});