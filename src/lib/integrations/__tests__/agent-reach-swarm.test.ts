import { describe, it, expect, vi } from "vitest";
import type { IntegrationConfig, IntegrationResult } from "../types";
import {
  web_search,
  read_web,
  read_youtube,
  read_github,
  health,
} from "../clients/agent-reach";
import {
  manejarErrorReach,
  ejecutarConReintentos,
  verificarDisponibilidad,
  workerReach,
  formatearParaIntegracion,
  type TareaReach,
  type TareaBusqueda,
  type TareaLectura,
  type TareaYouTube,
} from "../clients/agent-reach-swarm";

const cfg: IntegrationConfig = {};

describe("Agent-Reach · integración enjambre (CAP1119)", () => {
  describe("ejecutarTareaReach · tipos de tarea", () => {
    it("busqueda web devuelve estructura esperada", async () => {
      const fetchOriginal = global.fetch;
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          content: "# Resultado\n\nContenido",
          items: [{ title: "Test", url: "https://test.com", text: "Contenido" }],
        }),
      }) as any;

      const res = await web_search(cfg, { q: "test", limit: 3 });
      expect(res.ok).toBe(true);
      expect((res.data as any)?.items).toHaveLength(1);

      global.fetch = fetchOriginal;
    });

    it("lectura web valida URL y rechaza localhost (SSRF) via proxy", async () => {
      const fetchOriginal = global.fetch;
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({
          ok: false,
          error: "No se leen hosts locales, privados ni de metadatos.",
          motivo: "BAD_INPUT",
        }),
      }) as any;

      const res = await read_web(cfg, { url: "http://localhost:9002/api/mando/estado" });
      expect(res.ok).toBe(false);
      expect(res.error).toContain("host");

      global.fetch = fetchOriginal;
    });

    it("lectura web rechaza URLs con credenciales via proxy", async () => {
      const fetchOriginal = global.fetch;
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({
          ok: false,
          error: "La URL no puede llevar credenciales.",
          motivo: "BAD_INPUT",
        }),
      }) as any;

      const res = await read_web(cfg, { url: "https://user:pass@example.org/" });
      expect(res.ok).toBe(false);
      expect(res.error).toContain("credenciales");

      global.fetch = fetchOriginal;
    });

    it("youtube transcript usa capability correcta", async () => {
      const fetchOriginal = global.fetch;
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          content: "Transcripción...",
          items: [{ title: "Video", url: "https://youtu.be/x", text: "Transcripción" }],
        }),
      }) as any;

      const res = await read_youtube(cfg, { url: "https://youtu.be/dQw4w9WgXcQ" });
      expect(res.ok).toBe(true);

      global.fetch = fetchOriginal;
    });

    it("github read usa capability correcta", async () => {
      const fetchOriginal = global.fetch;
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          content: "# Repo\n\nREADME",
          items: [{ title: "README", url: "https://github.com/a/b", text: "README" }],
        }),
      }) as any;

      const res = await read_github(cfg, { url: "https://github.com/StarSeedSystem/starseed-system" });
      expect(res.ok).toBe(true);

      global.fetch = fetchOriginal;
    });
  });

  describe("manejarErrorReach · ramificación por código", () => {
    it("éxito continúa sin mensaje de error", () => {
      const res: IntegrationResult = { ok: true, data: { content: "ok", items: [] } };
      const { continuar, mensaje } = manejarErrorReach(res);
      expect(continuar).toBe(true);
      expect(mensaje).toBe("Éxito");
    });

    it("NEED_LOGIN_BLOQUEADO (R1) detiene y reporta motivo", () => {
      const res: IntegrationResult = {
        ok: false,
        error: "Canal con sesión apagado (R1)",
        data: { motivo: "NEED_LOGIN_BLOQUEADO" },
      };
      const { continuar, mensaje } = manejarErrorReach(res);
      expect(continuar).toBe(false);
      expect(mensaje).toContain("R1");
    });

    it("RATE_LIMITED permite reintentar con espera", () => {
      const res: IntegrationResult = {
        ok: false,
        error: "Rate limited",
        data: { code: "RATE_LIMITED", hint: "retry_after_seconds: 60" },
      };
      const { continuar, esperaMs } = manejarErrorReach(res);
      expect(continuar).toBe(true);
      expect(esperaMs).toBeGreaterThan(0);
    });

    it("PLATFORM_BLOCKED detiene sin reintentar", () => {
      const res: IntegrationResult = {
        ok: false,
        error: "Blocked",
        data: { code: "PLATFORM_BLOCKED" },
      };
      const { continuar } = manejarErrorReach(res);
      expect(continuar).toBe(false);
    });

    it("NEED_SETUP permite reintentar tras configurar", () => {
      const res: IntegrationResult = {
        ok: false,
        error: "Setup needed",
        data: { code: "NEED_SETUP" },
      };
      const { continuar } = manejarErrorReach(res);
      expect(continuar).toBe(true);
    });

    it("código desconocido detiene", () => {
      const res: IntegrationResult = {
        ok: false,
        error: "Unknown",
        data: { code: "UNKNOWN_CODE" },
      };
      const { continuar } = manejarErrorReach(res);
      expect(continuar).toBe(false);
    });
  });

  describe("ejecutarConReintentos · reintentos controlados", () => {
    it("éxito en primer intento devuelve resultado", async () => {
      let llamadas = 0;
      const fn = vi.fn().mockImplementation(async () => {
        llamadas++;
        return { ok: true, data: { content: "ok", items: [] } };
      });

      const res = await ejecutarConReintentos(fn, 3);
      expect(res.ok).toBe(true);
      expect(llamadas).toBe(1);
    });

    it("falla no reintenable detiene en primer intento", async () => {
      let llamadas = 0;
      const fn = vi.fn().mockImplementation(async () => {
        llamadas++;
        return { ok: false, error: "Blocked", data: { code: "PLATFORM_BLOCKED" } };
      });

      const res = await ejecutarConReintentos(fn, 3);
      expect(res.ok).toBe(false);
      expect(llamadas).toBe(1);
    });

    it("falla reintenable reintenta hasta máximo", async () => {
      vi.useFakeTimers();
      let llamadas = 0;
      const fn = vi.fn().mockImplementation(async () => {
        llamadas++;
        return { ok: false, error: "Rate limited", data: { code: "RATE_LIMITED", hint: "retry_after_seconds: 0" } };
      });

      const promise = ejecutarConReintentos(fn, 3);
      // Avanzar timers para saltar las esperas
      await vi.runAllTimersAsync();
      const res = await promise;
      expect(res.ok).toBe(false);
      expect(llamadas).toBe(3);
      vi.useRealTimers();
    });
  });

  describe("verificarDisponibilidad · health check", () => {
    it("CLI presente devuelve disponible true", async () => {
      const fetchOriginal = global.fetch;
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ ok: true, service: "starseed-agent-reach-proxy", version: "1.6.0" }),
      }) as any;

      const res = await verificarDisponibilidad(cfg);
      expect(res.disponible).toBe(true);
      expect(res.version).toBe("1.6.0");

      global.fetch = fetchOriginal;
    });

    it("CLI ausente devuelve disponible false", async () => {
      const fetchOriginal = global.fetch;
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ ok: false, version: null }),
      }) as any;

      const res = await verificarDisponibilidad(cfg);
      expect(res.disponible).toBe(false);

      global.fetch = fetchOriginal;
    });
  });

  describe("workerReach · procesa cola de tareas", () => {
    it("procesa múltiples tareas y reporta progreso", async () => {
      const fetchOriginal = global.fetch;
      let callCount = 0;
      global.fetch = vi.fn().mockImplementation(async () => {
        callCount++;
        return {
          ok: true,
          status: 200,
          json: async () => ({ ok: true, content: `Result ${callCount}`, items: [] }),
        };
      }) as any;

      const cola: TareaReach[] = [
        { tipo: "busqueda", consulta: "test1", limite: 1 },
        { tipo: "lectura", url: "https://example.org/1" },
        { tipo: "youtube", url: "https://youtu.be/1", accion: "subtitle" },
      ];

      const progreso: number[] = [];
      const resultados = await workerReach(cfg, cola, (hechas) => progreso.push(hechas));

      expect(resultados).toHaveLength(3);
      expect(resultados.every((r) => r.ok)).toBe(true);
      expect(progreso).toEqual([0, 1, 2]);

      global.fetch = fetchOriginal;
    });

    it("detiene cola si Agent Reach no disponible", async () => {
      const fetchOriginal = global.fetch;
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ ok: false, version: null }),
      }) as any;

      const cola: TareaReach[] = [{ tipo: "busqueda", consulta: "test" }];
      const resultados = await workerReach(cfg, cola);

      expect(resultados).toHaveLength(1);
      expect(resultados[0].ok).toBe(false);
      expect(resultados[0].error).toContain("no disponible");

      global.fetch = fetchOriginal;
    });
  });

  describe("formatearParaIntegracion · salida Markdown", () => {
    it("genera Markdown con resumen y detalles", () => {
      const resultados = [
        { ok: true, tarea: { tipo: "busqueda" as const, consulta: "test" }, items: [{ title: "A", url: "https://a.com", text: "..." }] },
        { ok: false, tarea: { tipo: "lectura" as const, url: "https://fail.com" }, error: "Not found", code: "NOT_FOUND" },
      ];

      const md = formatearParaIntegracion(resultados);
      expect(md).toContain("# Resultado Agent Reach");
      expect(md).toContain("2 (1 ok, 1 fallidas)");
      expect(md).toContain("## ✅ Exitosas");
      expect(md).toContain("## ❌ Fallidas");
      expect(md).toContain("NOT_FOUND");
    });
  });
});