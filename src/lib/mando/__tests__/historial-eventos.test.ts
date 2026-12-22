import { describe, it, expect } from "vitest";
import { resumirHistorial, type IndiceHistorial } from "../historial-eventos";

describe("resumirHistorial", () => {
  const ahora = new Date("2026-12-15T02:57:54.000Z").getTime();

  it("devuelve ceros y texto amable con índice nulo", () => {
    const r = resumirHistorial(null, ahora);
    expect(r).toEqual({
      partes: 0,
      eventos: 0,
      bytes: 0,
      desde: null,
      hasta: null,
      ultimaPasada: null,
      texto: "Aún no hay historial guardado.",
      avisos: [],
    });
  });

  it("devuelve ceros y texto amable con índice undefined", () => {
    const r = resumirHistorial(undefined, ahora);
    expect(r.texto).toBe("Aún no hay historial guardado.");
  });

  it("devuelve ceros y texto amable con índice corrupto (no objeto)", () => {
    const r = resumirHistorial("no es objeto", ahora);
    expect(r.texto).toBe("Aún no hay historial guardado.");
  });

  it("devuelve ceros y texto amable con índice sin partes", () => {
    const r = resumirHistorial({ reglas: 1, partes: [] }, ahora);
    expect(r.texto).toBe("Aún no hay historial guardado.");
  });

  it("suma bien con 3 partes válidas", () => {
    const indice: IndiceHistorial = {
      reglas: 1,
      partes: [
        {
          archivo: "partes/eventos-2026-12-10_2026-12-11_20261212T000000Z.jsonl.gz",
          sha256: "abc123",
          bytes: 1024 * 1024, // 1 MB
          desde: "2026-12-10",
          hasta: "2026-12-11",
          id_min: 100,
          id_max: 200,
          origen: "nube",
          creada: "2026-12-12T00:00:00.000Z",
          subida: true,
          leidas: 5000,
          telemetria: 4800,
          conservadas: 200,
        },
        {
          archivo: "partes/eventos-2026-12-12_2026-12-13_20261214T000000Z.jsonl.gz",
          sha256: "def456",
          bytes: 2 * 1024 * 1024, // 2 MB
          desde: "2026-12-12",
          hasta: "2026-12-13",
          id_min: 201,
          id_max: 400,
          origen: "nube",
          creada: "2026-12-14T00:00:00.000Z",
          subida: true,
          leidas: 6000,
          telemetria: 5700,
          conservadas: 300,
        },
        {
          archivo: "partes/eventos-2026-12-14_2026-12-14_20261215T000000Z.jsonl.gz",
          sha256: "ghi789",
          bytes: 512 * 1024, // 0.5 MB
          desde: "2026-12-14",
          hasta: "2026-12-14",
          id_min: 401,
          id_max: 500,
          origen: "nube",
          creada: "2026-12-15T00:00:00.000Z",
          subida: false,
          leidas: 2000,
          telemetria: 1800,
          conservadas: 200,
        },
      ],
    };

    const r = resumirHistorial(indice, ahora);
    expect(r.partes).toBe(3);
    expect(r.eventos).toBe(700); // 200 + 300 + 200
    expect(r.bytes).toBe(1024 * 1024 + 2 * 1024 * 1024 + 512 * 1024);
    expect(r.desde).toBe("2026-12-10");
    expect(r.hasta).toBe("2026-12-14");
    expect(r.ultimaPasada).toBe("2026-12-15T00:00:00.000Z");
    expect(r.texto).toContain("3 partes");
    expect(r.texto).toContain("700 eventos");
    expect(r.texto).toContain("3,5 MB"); // 3.5 MB formatted
    expect(r.avisos).toEqual([]);
  });

  it("formatea bytes en texto legible (KB, MB, GB)", () => {
    const indice: IndiceHistorial = {
      reglas: 1,
      partes: [
        {
          archivo: "partes/a.jsonl.gz",
          sha256: "a",
          bytes: 1500, // ~1.5 KB
          desde: "2026-12-10",
          hasta: "2026-12-10",
          id_min: 1,
          id_max: 1,
          origen: "nube",
          creada: "2026-12-10T00:00:00.000Z",
          subida: true,
          leidas: 10,
          telemetria: 5,
          conservadas: 5,
        },
      ],
    };
    const r = resumirHistorial(indice, ahora);
    expect(r.texto).toContain("1,5 KB");
  });

  it("avisa si hay más de 400 partes", () => {
    const muchasPartes = Array.from({ length: 401 }, (_, i) => ({
      archivo: `partes/e${i}.jsonl.gz`,
      sha256: "x",
      bytes: 1000,
      desde: "2026-12-10",
      hasta: "2026-12-10",
      id_min: i,
      id_max: i,
      origen: "nube",
      creada: "2026-12-10T00:00:00.000Z",
      subida: true,
      leidas: 10,
      telemetria: 5,
      conservadas: 5,
    }));
    const indice: IndiceHistorial = { reglas: 1, partes: muchasPartes };
    const r = resumirHistorial(indice, ahora);
    expect(r.avisos).toContain("Hay muchas partes; conviene podar las antiguas, con tu permiso.");
  });

  it("avisa si la última pasada tiene más de 48 horas", () => {
    const hace49Horas = ahora - 49 * 60 * 60 * 1000;
    const indice: IndiceHistorial = {
      reglas: 1,
      partes: [
        {
          archivo: "partes/a.jsonl.gz",
          sha256: "a",
          bytes: 1000,
          desde: "2026-12-10",
          hasta: "2026-12-10",
          id_min: 1,
          id_max: 1,
          origen: "nube",
          creada: new Date(hace49Horas).toISOString(),
          subida: true,
          leidas: 10,
          telemetria: 5,
          conservadas: 5,
        },
      ],
    };
    const r = resumirHistorial(indice, ahora);
    expect(r.avisos).toContain("La última pasada del historial fue hace más de 2 días.");
  });

  it("no avisa si la última pasada tiene exactamente 48 horas", () => {
    const hace48Horas = ahora - 48 * 60 * 60 * 1000;
    const indice: IndiceHistorial = {
      reglas: 1,
      partes: [
        {
          archivo: "partes/a.jsonl.gz",
          sha256: "a",
          bytes: 1000,
          desde: "2026-12-10",
          hasta: "2026-12-10",
          id_min: 1,
          id_max: 1,
          origen: "nube",
          creada: new Date(hace48Horas).toISOString(),
          subida: true,
          leidas: 10,
          telemetria: 5,
          conservadas: 5,
        },
      ],
    };
    const r = resumirHistorial(indice, ahora);
    expect(r.avisos).not.toContain("La última pasada del historial fue hace más de 2 días.");
  });

  it("tolerante a partes sin bytes (bytes como texto o undefined)", () => {
    const indice = {
      reglas: 1,
      partes: [
        {
          archivo: "partes/a.jsonl.gz",
          sha256: "a",
          bytes: "1024" as unknown, // string en vez de number
          desde: "2026-12-10",
          hasta: "2026-12-10",
          id_min: 1,
          id_max: 1,
          origen: "nube",
          creada: "2026-12-10T00:00:00.000Z",
          subida: true,
          leidas: 10,
          telemetria: 5,
          conservadas: 5,
        },
        {
          archivo: "partes/b.jsonl.gz",
          sha256: "b",
          // sin bytes
          desde: "2026-12-11",
          hasta: "2026-12-11",
          id_min: 2,
          id_max: 2,
          origen: "nube",
          creada: "2026-12-11T00:00:00.000Z",
          subida: true,
          leidas: 10,
          telemetria: 5,
          conservadas: 5,
        },
      ],
    };
    const r = resumirHistorial(indice, ahora);
    expect(r.bytes).toBe(1024); // solo suma el válido
    expect(r.partes).toBe(2);
    expect(r.eventos).toBe(10);
  });

  it("ultimaPasada es la fecha de creación más reciente", () => {
    const indice: IndiceHistorial = {
      reglas: 1,
      partes: [
        {
          archivo: "partes/a.jsonl.gz",
          sha256: "a",
          bytes: 1000,
          desde: "2026-12-10",
          hasta: "2026-12-10",
          id_min: 1,
          id_max: 1,
          origen: "nube",
          creada: "2026-12-10T00:00:00.000Z",
          subida: true,
          leidas: 10,
          telemetria: 5,
          conservadas: 5,
        },
        {
          archivo: "partes/b.jsonl.gz",
          sha256: "b",
          bytes: 1000,
          desde: "2026-12-11",
          hasta: "2026-12-11",
          id_min: 2,
          id_max: 2,
          origen: "nube",
          creada: "2026-12-12T00:00:00.000Z", // más reciente
          subida: true,
          leidas: 10,
          telemetria: 5,
          conservadas: 5,
        },
      ],
    };
    const r = resumirHistorial(indice, ahora);
    expect(r.ultimaPasada).toBe("2026-12-12T00:00:00.000Z");
  });
});