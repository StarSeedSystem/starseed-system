import { describe, it, expect } from "vitest";
import { resumirHistorial } from "../historial-eventos";

const indiceEjemplo: unknown = {
  reglas: 1,
  partes: [
    {
      archivo: "partes/eventos-20240115_20240120.jsonl.gz",
      sha256: "a1b2c3d4e5f60718293a4b5c6d7e8f901234567890abcdef1234567890abcdef",
      bytes: 1048576,
      desde: "2024-01-15",
      hasta: "2024-01-20",
      id_min: 1001,
      id_max: 1050,
      origen: "nube",
      creada: "2024-01-20T22:00:00Z",
      subida: true,
      reglas: 1,
      conservadas: 42,
      leidas: 50,
      telemetria: 8,
    },
    {
      archivo: "partes/eventos-20240121_20240125.jsonl.gz",
      sha256: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      bytes: 2097152,
      desde: "2024-01-21",
      hasta: "2024-01-25",
      id_min: 2001,
      id_max: 2080,
      origen: "nube",
      creada: "2024-01-25T14:30:00Z",
      subida: true,
      reglas: 1,
      conservadas: 55,
      leidas: 60,
      telemetria: 5,
    },
    {
      archivo: "partes/eventos-20240126_20240130.jsonl.gz",
      sha256: "111111111111111111111111111111111111111111111111111111111111111",
      bytes: 524288,
      desde: "2024-01-26",
      hasta: "2024-01-30",
      id_min: 3001,
      id_max: 3030,
      origen: "nube",
      creada: "2024-01-30T08:00:00Z",
      subida: false,
      reglas: 1,
      conservadas: 30,
      leidas: 35,
      telemetria: 2,
    },
  ],
};

describe("resumirHistorial", () => {
  it("resume un índice con 3 partes correctamente", () => {
    const ahora = Date.UTC(2024, 0, 31, 12, 0, 0);
    const res = resumirHistorial(indiceEjemplo, ahora);

    expect(res.partes).toBe(3);
    expect(res.eventos).toBe(127);
    expect(res.bytes).toBe(3670016);
    expect(res.desde).toBe("2024-01-15");
    expect(res.hasta).toBe("2024-01-30");
    expect(res.ultimaPasada).toBe("2024-01-30");
    expect(res.texto).toContain("3 partes");
    expect(res.avisos).toEqual([]);
  });

  it("devuelve vacío para índice nulo", () => {
    const res = resumirHistorial(null, Date.now());
    expect(res.partes).toBe(0);
    expect(res.eventos).toBe(0);
    expect(res.texto).toBe("Aún no hay historial guardado.");
    expect(res.avisos).toEqual([]);
  });

  it("devuelve vacío para índice sin partes", () => {
    const res = resumirHistorial({ partes: [] }, Date.now());
    expect(res.partes).toBe(0);
    expect(res.texto).toBe("Aún no hay historial guardado.");
  });

  it("formatea bytes en MB cuando es grande", () => {
    const indiceGrande: unknown = {
      partes: [
        {
          archivo: "partes/x.jsonl.gz",
      bytes: 2_621_440,
      desde: "2024-01-01",
      hasta: "2024-01-01",
      creada: "2024-01-01T10:00:00Z",
      conservadas: 100,
      leidas: 100,
      telemetria: 0,
    },
      ],
    };
    const res = resumirHistorial(indiceGrande, Date.now());
    expect(res.texto).toContain("2,5 MB");
  });

  it("avisa si hay más de 400 partes", () => {
    const muchasPartes = Array.from({ length: 401 }, (_, i) => ({
      archivo: `partes/${i}.jsonl.gz`,
      bytes: 1000,
      desde: "2024-01-01",
      hasta: "2024-01-01",
      creada: "2024-01-01T10:00:00Z",
      conservadas: 1,
      leidas: 1,
      telemetria: 0,
    }));
    const res = resumirHistorial({ partes: muchasPartes }, Date.now());
    expect(res.avisos).toContain("Hay muchas partes; conviene podar las antiguas, con tu permiso.");
  });

  it("avisa si la última pasada tiene más de 48 h", () => {
    const haceTresDias = Date.now() - 3 * 24 * 60 * 60 * 1000;
    const res = resumirHistorial(
      {
        partes: [
          {
            archivo: "partes/x.jsonl.gz",
            bytes: 1000,
            desde: "2024-01-01",
            hasta: "2024-01-01",
            creada: new Date(haceTresDias).toISOString(),
            conservadas: 1,
            leidas: 1,
            telemetria: 0,
          },
        ],
      },
      Date.now()
    );
    expect(res.avisos).toContain("La última pasada del historial fue hace más de 2 días.");
  });

  it("no lanza ante undefined o números como texto en campos", () => {
    const res = resumirHistorial(
      {
        partes: [
          {
            archivo: "partes/x.jsonl.gz",
            bytes: "5000" as unknown as number,
            desde: "2024-01-01" as unknown as string,
            hasta: "2024-01-01" as unknown as string,
            creada: "2024-01-01T10:00:00Z" as unknown as string,
            conservadas: "30" as unknown as number,
            leidas: "35" as unknown as number,
            telemetria: "2" as unknown as number,
          },
        ],
      },
      Date.now()
    );
    expect(res.partes).toBe(1);
    expect(res.eventos).toBe(30);
    expect(res.texto).toContain("1 partes");
  });
});