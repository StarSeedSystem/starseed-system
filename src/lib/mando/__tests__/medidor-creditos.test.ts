import { describe, it, expect } from "vitest";
import { detalleDeMedidor, medidoresVisibles, configuracionPorDefecto } from "@/lib/mando/medidores";

const ejemplo = {
  version: 1,
  t: "2026-10-06T18:05:00-06:00",
  medidores: {
    claude: {
      id: "claude",
      proveedor: "anthropic",
      nombre: "Claude · plan",
      tipo: "plan",
      plan: "suscripción",
      ventanas: [
        { id: "sesion", etiqueta: "Sesión (5 h)", usado_pct: 23, reinicia: "2026-10-06T18:10:00-06:00" },
        { id: "semana", etiqueta: "Semana (todos los modelos)", usado_pct: 41, reinicia: "2026-10-10T04:00:00-06:00" },
      ],
      saldo: null,
      extras: {},
      fuente: "terminal: claude -p /usage",
      leido: "2026-10-06T18:05:00-06:00",
      ok: true,
      obsoleto: false,
      error: null,
      enlace: "https://claude.ai/settings/usage",
    },
    codex: {
      id: "codex",
      proveedor: "openai",
      nombre: "ChatGPT · Codex",
      tipo: "plan",
      plan: "plus",
      ventanas: [
        { id: "5h", etiqueta: "5 horas", usado_pct: 0, reinicia: "2026-10-06T22:58:40-06:00" },
        { id: "semana", etiqueta: "Semana", usado_pct: 100, reinicia: "2026-10-09T22:12:51-06:00" },
      ],
      saldo: { valor: 0, unidad: "créditos" },
      extras: { bloqueado: "rate_limit_reached", uso_normal: false, reinicios_gratis: 1, reinicio_gratis_vence: "2026-10-29T12:10:00-06:00" },
      fuente: "terminal: codex app-server",
      leido: "2026-10-06T18:05:00-06:00",
      ok: true,
      obsoleto: false,
      error: null,
      enlace: "https://chatgpt.com/codex/settings/usage",
    },
  },
};

const ahora = Date.parse("2026-10-06T18:05:00-06:00");

const cloudroomConExtras = {
  version: 1,
  t: "2026-10-06T18:05:00-06:00",
  medidores: {
    cloudroom: {
      id: "cloudroom",
      proveedor: "cloudroom",
      nombre: "Cloudroom",
      tipo: "cupo",
      plan: "gratis",
      ventanas: [
        { id: "mes", etiqueta: "Mes (30 días)", usado_pct: 21, reinicia: "2026-11-05T18:05:00-06:00" },
      ],
      saldo: null,
      extras: {
        resumen: { usados: 21, quedan: 79, entregados: 1, olvidados: 1, sin_registro: 1, por_harness: {}, por_modelo: {} },
        hilos: [
          {
            hilo: "hilo-1",
            tarea: "TG1",
            creado: "2026-10-05T10:00:00-06:00",
            harness: "pi",
            modelo: "minimax-m3.1-flash",
            estado: "completed",
            final: "traida",
            de_metagenesis: true,
            entrego: true,
            gasto: 0.05,
          },
          {
            hilo: "hilo-2",
            tarea: "TG2",
            creado: "2026-10-04T10:00:00-06:00",
            harness: "pi",
            modelo: "nemotron-3-ultra",
            estado: "idle",
            final: "olvidada",
            de_metagenesis: true,
            entrego: false,
            gasto: 0.02,
          },
          {
            hilo: "hilo-3",
            tarea: "TG3",
            creado: "2026-10-03T10:00:00-06:00",
            harness: "pi",
            modelo: "gpt-oss-120b",
            estado: "completed",
            final: "sin_registro",
            de_metagenesis: false,
            entrego: false,
            gasto: 0.01,
          },
        ],
      },
      fuente: "medidor_cloudroom.py",
      leido: "2026-10-06T18:05:00-06:00",
      ok: true,
      obsoleto: false,
      error: null,
      enlace: "https://cloudroom.ai",
    },
  },
};

const cloudroomSinExtras = {
  version: 1,
  t: "2026-10-06T18:05:00-06:00",
  medidores: {
    cloudroom: {
      id: "cloudroom",
      proveedor: "cloudroom",
      nombre: "Cloudroom",
      tipo: "cupo",
      plan: "gratis",
      ventanas: [
        { id: "mes", etiqueta: "Mes (30 días)", usado_pct: 21, reinicia: "2026-11-05T18:05:00-06:00" },
      ],
      saldo: null,
      extras: {},
      fuente: "medidor_cloudroom.py",
      leido: "2026-10-06T18:05:00-06:00",
      ok: true,
      obsoleto: false,
      error: null,
      enlace: "https://cloudroom.ai",
    },
  },
};

describe("medidor creditos", () => {
  it("devuelve 2 filas en orden claude, codex con estados ok y peligro", () => {
    const ahora = Date.parse("2026-10-06T18:05:00-06:00");
    const detalle = detalleDeMedidor("creditos", { creditosPago: ejemplo }, ahora);
    expect(detalle.clave).toBe("creditos");
    expect(detalle.titulo).toBe("Créditos de pago");
    expect(detalle.filas).toHaveLength(2);
    expect(detalle.filas[0].id).toBe("claude");
    expect(detalle.filas[0].estado).toBe("ok");
    expect(detalle.filas[1].id).toBe("codex");
    expect(detalle.filas[1].estado).toBe("peligro");
  });

  it("con null devuelve vacio", () => {
    const detalle = detalleDeMedidor("creditos", { creditosPago: null });
    expect(detalle.vacio).toBe("Sin lecturas todavía: el servicio com.starseed.medidores lee Claude y Codex por terminal cada 10 min.");
    expect(detalle.filas).toHaveLength(0);
  });

  it("medidoresVisibles incluye creditos detrás de credito-claude", () => {
    const visibles = medidoresVisibles(configuracionPorDefecto());
    const idxClaude = visibles.indexOf("credito-claude");
    const idxCreditos = visibles.indexOf("creditos");
    expect(idxClaude).toBeGreaterThan(-1);
    expect(idxCreditos).toBe(idxClaude + 1);
  });

  it("una fila por ventana: etiqueta de la ventana y valor con usado, queda y reinicia", () => {
    const ahora = Date.parse("2026-10-06T18:05:00-06:00");
    const detalle = detalleDeMedidor("creditos", { creditosPago: ejemplo }, ahora);
    const claude = detalle.filas[0];
    const sesion = claude.ficha?.find((f) => f.etiqueta === "Sesión (5 h)");
    const semana = claude.ficha?.find((f) => f.etiqueta === "Semana (todos los modelos)");
    expect(sesion?.valor.startsWith("23 % usado · queda 77 % · reinicia ")).toBe(true);
    expect(semana?.valor.startsWith("41 % usado · queda 59 % · reinicia ")).toBe(true);
    expect(claude.ficha?.filter((f) => f.etiqueta === "Usado")).toHaveLength(0);
  });

  it("ventana pasada dice «se reinició» y cuenta 0 % usado", () => {
    const ahora = Date.parse("2026-10-06T18:15:00-06:00");
    const detalle = detalleDeMedidor("creditos", { creditosPago: ejemplo }, ahora);
    const sesion = detalle.filas[0]?.ficha?.find((f) => f.etiqueta === "Sesión (5 h)");
    expect(sesion?.valor).toBe("0 % usado · queda 100 % · se reinició");
  });

  it("porque usa el resumen y los extras, sin « · » colgando", () => {
    const ahora = Date.parse("2026-10-06T18:05:00-06:00");
    const detalle = detalleDeMedidor("creditos", { creditosPago: ejemplo }, ahora);
    const claude = detalle.filas[0];
    expect(claude.porque?.endsWith(" ·")).toBe(false);
    expect(claude.porque?.startsWith("41 % semana · reinicia ")).toBe(true);
    const codex = detalle.filas[1];
    expect(codex.porque).toContain("1 reinicio gratis hasta el 29 oct");
    expect(codex.porque).toContain("bloqueado: rate_limit_reached");
  });

  it("el resumen del panel nombra el peor medidor y SU ventana más usada", () => {
    const ahora = Date.parse("2026-10-06T18:05:00-06:00");
    const detalle = detalleDeMedidor("creditos", { creditosPago: ejemplo }, ahora);
    expect(detalle.resumen).toBe("2 créditos · peor: ChatGPT · Codex, Semana al 100 %");
  });

  it("el saldo sale con 2 decimales y separador español", () => {
    const ahora = Date.parse("2026-10-06T18:05:00-06:00");
    const detalle = detalleDeMedidor("creditos", { creditosPago: ejemplo }, ahora);
    const codex = detalle.filas[1];
    expect(codex.ficha?.find((f) => f.etiqueta === "Saldo")?.valor).toBe("0,00 créditos");
    const conSaldo = { ...ejemplo, medidores: { ...ejemplo.medidores, extra: {
      id: "extra", proveedor: "banco", nombre: "Banco", tipo: "saldo", ventanas: [],
      saldo: { valor: 7.5, unidad: "USD" }, ok: true,
    } } };
    const d2 = detalleDeMedidor("creditos", { creditosPago: conSaldo }, ahora);
    expect(d2.filas[2]?.ficha?.find((f) => f.etiqueta === "Saldo")?.valor).toBe("7,50 USD");
  });

  describe("Cloudroom con extras", () => {
    it("la fila Cloudroom incluye la línea de resumen en porque", () => {
      const detalle = detalleDeMedidor("creditos", { creditosPago: cloudroomConExtras }, ahora);
      const fila = detalle.filas.find((f) => f.id === "cloudroom");
      expect(fila).toBeDefined();
      expect(fila?.porque).toContain("Cloudroom: 21/100");
      expect(fila?.porque).toContain("1 entregado");
      expect(fila?.porque).toContain("1 olvidado");
      expect(fila?.porque).toContain("1 sin registro local");
    });

    it("la ficha tiene sección «En qué se usó» con hilos (máx 8, más nuevos primero)", () => {
      const detalle = detalleDeMedidor("creditos", { creditosPago: cloudroomConExtras }, ahora);
      const fila = detalle.filas.find((f) => f.id === "cloudroom");
      const enQueSeUso = fila?.ficha?.find((f) => f.etiqueta === "—" && f.valor === "En qué se usó");
      expect(enQueSeUso).toBeDefined();
      const hilos = fila?.ficha?.filter((f) => f.etiqueta === "·") ?? [];
      expect(hilos).toHaveLength(3);
      // Más nuevo primero: TG1, TG2, TG3
      expect(hilos[0]?.valor).toContain("TG1 · pi/minimax-m3.1-flash · completed · entregó");
      expect(hilos[1]?.valor).toContain("TG2 · pi/nemotron-3-ultra · idle");
      expect(hilos[2]?.valor).toContain("TG3 · pi/gpt-oss-120b · completed");
      expect(hilos[1]?.valor).not.toContain("entregó");
      expect(hilos[2]?.valor).not.toContain("entregó");
    });

    it("la ficha tiene fila Cupo con usados/quedan", () => {
      const detalle = detalleDeMedidor("creditos", { creditosPago: cloudroomConExtras }, ahora);
      const fila = detalle.filas.find((f) => f.id === "cloudroom");
      const cupo = fila?.ficha?.find((f) => f.etiqueta === "Cupo");
      expect(cupo?.valor).toBe("21/100");
    });

    it("la ficha tiene fila Resumen con entregados/olvidados/sin registro", () => {
      const detalle = detalleDeMedidor("creditos", { creditosPago: cloudroomConExtras }, ahora);
      const fila = detalle.filas.find((f) => f.id === "cloudroom");
      const resumen = fila?.ficha?.find((f) => f.etiqueta === "Resumen");
      expect(resumen?.valor).toContain("1 entregado");
      expect(resumen?.valor).toContain("1 olvidado");
      expect(resumen?.valor).toContain("1 sin registro");
    });

    it("no muestra ceros inventados en Resumen", () => {
      const sinCeros = {
        ...cloudroomConExtras,
        medidores: {
          cloudroom: {
            ...cloudroomConExtras.medidores.cloudroom,
            extras: {
              resumen: { usados: 10, quedan: 90, entregados: 0, olvidados: 0, sin_registro: 0, por_harness: {}, por_modelo: {} },
              hilos: [],
            },
          },
        },
      };
      const detalle = detalleDeMedidor("creditos", { creditosPago: sinCeros }, ahora);
      const fila = detalle.filas.find((f) => f.id === "cloudroom");
      const resumen = fila?.ficha?.find((f) => f.etiqueta === "Resumen");
      // No debe haber fila Resumen si todo es cero
      expect(resumen).toBeUndefined();
    });
  });

  describe("Cloudroom sin extras", () => {
    it("la fila Cloudroom NO tiene sección «En qué se usó»", () => {
      const detalle = detalleDeMedidor("creditos", { creditosPago: cloudroomSinExtras }, ahora);
      const fila = detalle.filas.find((f) => f.id === "cloudroom");
      const enQueSeUso = fila?.ficha?.find((f) => f.etiqueta === "—" && f.valor === "En qué se usó");
      expect(enQueSeUso).toBeUndefined();
    });

    it("el porque no incluye línea de Cloudroom", () => {
      const detalle = detalleDeMedidor("creditos", { creditosPago: cloudroomSinExtras }, ahora);
      const fila = detalle.filas.find((f) => f.id === "cloudroom");
      expect(fila?.porque).not.toContain("Cloudroom:");
    });
  });
});
