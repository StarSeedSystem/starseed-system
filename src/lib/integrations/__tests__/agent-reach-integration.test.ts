import { describe, it, expect } from "vitest";
import {
  web_search,
  read_web,
  read_youtube,
  read_github,
  health,
  interpretarRespuestaProxy,
  interpretarSalud,
} from "../clients/agent-reach";
import { CAPACIDADES, IDS_CAPACIDADES, resolverComando, leerSobre, HINT_INSTALACION } from "../agent-reach-comandos";

describe("Agent-Reach · Integración completa para el enjambre", () => {
  describe("Cliente TypeScript expone todas las funciones necesarias", () => {
    it("web_search existe y acepta q/query y limit", () => {
      expect(typeof web_search).toBe("function");
      // Verificar signature via TypeScript compilation (aquí solo existence)
    });

    it("read_web existe y acepta url", () => {
      expect(typeof read_web).toBe("function");
    });

    it("read_youtube existe y acepta url", () => {
      expect(typeof read_youtube).toBe("function");
    });

    it("read_github existe y acepta url", () => {
      expect(typeof read_github).toBe("function");
    });

    it("health existe", () => {
      expect(typeof health).toBe("function");
    });

    it("interpretarRespuestaProxy e interpretarSalud son públicas para tests", () => {
      expect(typeof interpretarRespuestaProxy).toBe("function");
      expect(typeof interpretarSalud).toBe("function");
    });
  });

  describe("Mapa de capacidades (fuente única) cubre todos los ids del README", () => {
    it("IDS_CAPACIDADES incluye web-search, search, read-web, web, rss", () => {
      expect(IDS_CAPACIDADES).toContain("web-search");
      expect(IDS_CAPACIDADES).toContain("search");
      expect(IDS_CAPACIDADES).toContain("read-web");
      expect(IDS_CAPACIDADES).toContain("web");
      expect(IDS_CAPACIDADES).toContain("rss");
    });

    it("IDS_CAPACIDADES incluye youtube-transcript, youtube", () => {
      expect(IDS_CAPACIDADES).toContain("youtube-transcript");
      expect(IDS_CAPACIDADES).toContain("youtube");
    });

    it("IDS_CAPACIDADES incluye github-read, github", () => {
      expect(IDS_CAPACIDADES).toContain("github-read");
      expect(IDS_CAPACIDADES).toContain("github");
    });

    it("IDS_CAPACIDADES incluye bilibili y health", () => {
      expect(IDS_CAPACIDADES).toContain("bilibili");
      expect(IDS_CAPACIDADES).toContain("health");
    });

    it("Canales con sesión implementados están en CAPACIDADES con conSesion=true", () => {
      // Solo reddit, reddit-search y twitter están implementados en el proxy (línea 28 de agent-reach-comandos.ts)
      for (const c of ["reddit", "reddit-search", "twitter"]) {
        expect(CAPACIDADES[c as keyof typeof CAPACIDADES]?.conSesion).toBe(true);
      }
    });

    it("resolverComando mapea cada id a argv correcto de v1.6", () => {
      const casos = [
        { cap: "web-search", body: { q: "test" }, expected: ["web", "search", "test", "--limit", "5"] },
        { cap: "search", body: { query: "test" }, expected: ["web", "search", "test", "--limit", "5"] },
        { cap: "read-web", body: { url: "https://a.org" }, expected: ["read", "https://a.org"] },
        { cap: "web", body: { url: "https://a.org" }, expected: ["read", "https://a.org"] },
        { cap: "rss", body: { feed: "https://a.org/feed.xml" }, expected: ["read", "https://a.org/feed.xml"] },
        { cap: "youtube-transcript", body: { url: "https://youtu.be/x" }, expected: ["youtube", "subtitle", "https://youtu.be/x"] },
        { cap: "youtube", body: { url: "https://youtu.be/x" }, expected: ["youtube", "subtitle", "https://youtu.be/x"] },
        { cap: "github-read", body: { url: "https://github.com/a/b" }, expected: ["github", "read", "https://github.com/a/b"] },
        { cap: "github", body: { repo: "a/b" }, expected: ["github", "read", "a/b"] },
        { cap: "bilibili", body: { q: "test" }, expected: ["bilibili", "search", "test"] },
        { cap: "health", body: {}, expected: ["version"] },
      ];

      for (const { cap, body, expected } of casos) {
        const r = resolverComando(cap, body);
        expect(r.ok).toBe(true);
        if (r.ok) expect(r.argv).toEqual(expected);
      }
    });
  });

  describe("Validación de entrada (SSRF, argumentos) coincide con documentación", () => {
    it("bloquea localhost, IPs privadas, metadata", () => {
      const bloqueadas = [
        "http://localhost:9002/", "http://127.0.0.1/", "http://10.0.0.1/",
        "http://172.16.0.1/", "http://192.168.1.1/", "http://169.254.169.254/",
        "http://metadata.google.internal/", "http://[::1]/", "http://[fd00::1]/",
      ];
      for (const u of bloqueadas) {
        const r = resolverComando("read-web", { url: u });
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.motivo).toBe("BAD_INPUT");
      }
    });

    it("acepta IPs públicas válidas", () => {
      const r = resolverComando("read-web", { url: "http://172.32.0.1/" });
      expect(r.ok).toBe(true);
    });

    it("rechaza argumentos que empiezan por guion", () => {
      const r = resolverComando("web-search", { q: "-rf" });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.motivo).toBe("BAD_INPUT");
    });

    it("limita q a 300 caracteres", () => {
      expect(resolverComando("web-search", { q: "a".repeat(300) }).ok).toBe(true);
      expect(resolverComando("web-search", { q: "a".repeat(301) }).ok).toBe(false);
    });

    it("requiere argumento no vacío", () => {
      expect(resolverComando("web-search", {}).ok).toBe(false);
      expect(resolverComando("read-web", { url: "" }).ok).toBe(false);
    });
  });

  describe("lectura de JSON v1.6 (leerSobre) maneja todos los casos documentados", () => {
    it("convierte items a Markdown con fuente", () => {
      const s = leerSobre(JSON.stringify({ ok: true, items: [
        { title: "Uno", url: "https://a.org", text: "Hola" },
        { title: "", url: "https://b.org", text: "Adiós" },
      ] }));
      expect(s.ok).toBe(true);
      expect(s.content).toContain("### Uno");
      expect(s.content).toContain("Fuente: https://a.org");
      expect(s.content).toContain("### https://b.org");
    });

    it("tolera ruido antes del JSON", () => {
      expect(leerSobre('log\n{"ok":true,"items":[]}').ok).toBe(true);
    });

    it("devuelve BAD_OUTPUT para basura", () => {
      for (const basura of ["", "no json", "[]", "null", "{roto", "42"]) {
        expect(leerSobre(basura).ok).toBe(false);
        expect(leerSobre(basura).error?.code).toBe("BAD_OUTPUT");
      }
    });

    it("lee códigos de error con hint personalizada y fallback", () => {
      const codigos = ["NEED_SETUP", "NEED_LOGIN", "UPSTREAM_BROKEN", "TIMEOUT", "RATE_LIMITED", "PLATFORM_BLOCKED", "BUSY", "NOT_FOUND", "BAD_INPUT"];
      for (const code of codigos) {
        const conHint = leerSobre(JSON.stringify({ ok: false, items: [], error: { code, hint: "pista" } }));
        expect(conHint.error?.code).toBe(code);
        expect(conHint.error?.hint).toBe("pista");

        const sinHint = leerSobre(JSON.stringify({ ok: false, error: { code } }));
        expect(sinHint.error?.code).toBe(code);
        expect(sinHint.error?.hint.length).toBeGreaterThan(10);
      }
    });
  });

  describe("interpretarRespuestaProxy (cliente) traduce HTTP + JSON a IntegrationResult", () => {
    it("HTTP 200 + ok:true → ok:true con content e items", () => {
      const r = interpretarRespuestaProxy(200, { ok: true, content: "# X", items: [{ title: "X", url: "https://x", text: "..." }] });
      expect(r.ok).toBe(true);
      expect(r.data?.content).toBe("# X");
      expect(r.data?.items).toHaveLength(1);
    });

    it("HTTP 200 + ok:false → ok:false con error, codigo, hint, motivo", () => {
      const r = interpretarRespuestaProxy(200, { ok: false, error: "Falló", codigo: "TIMEOUT", hint: "reintenta", motivo: "UPSTREAM" });
      expect(r.ok).toBe(false);
      expect(r.error).toBe("Falló");
      expect(r.data?.code).toBe("TIMEOUT");
      expect(r.data?.hint).toBe("reintenta");
      expect(r.data?.motivo).toBe("UPSTREAM");
    });

    it("HTTP 403 + NEED_LOGIN_BLOQUEADO → fallo normal (no lanza)", () => {
      const r = interpretarRespuestaProxy(403, { ok: false, error: "R1", motivo: "NEED_LOGIN_BLOQUEADO" });
      expect(r.ok).toBe(false);
      expect(r.error).toContain("R1");
      expect(r.data?.motivo).toBe("NEED_LOGIN_BLOQUEADO");
    });

    it("HTTP 200 + error binario ausente → hint de instalación", () => {
      const r = interpretarRespuestaProxy(200, { ok: false, error: "no está instalado", hint: "uv tool install..." });
      expect(r.ok).toBe(false);
      expect(r.data?.hint).toContain("uv tool install");
    });

    it("cuerpo no JSON → degrada con HTTP, nunca lanza", () => {
      expect(interpretarRespuestaProxy(502, null).ok).toBe(false);
      expect(interpretarRespuestaProxy(502, [1,2,3]).ok).toBe(false);
    });
  });

  describe("interpretarSalud (cliente) valida respuesta de /health", () => {
    it("ok:true + service + version → ok:true", () => {
      const r = interpretarSalud({ ok: true, service: "starseed-agent-reach-proxy", version: "1.6.0" });
      expect(r.ok).toBe(true);
      expect(r.data?.version).toBe("1.6.0");
    });

    it("null, ok:false, version:null → ok:false", () => {
      expect(interpretarSalud(null).ok).toBe(false);
      expect(interpretarSalud({ ok: false, version: null }).ok).toBe(false);
    });
  });

  describe("HINT_INSTALACION apunta a uv tool install (no pip/npx)", () => {
    it("contiene uv tool install con URL de GitHub releases", () => {
      expect(HINT_INSTALACION).toContain("uv tool install https://github.com/Panniantong/Agent-Reach/releases/latest/download/agent-reach.zip");
    });
    it("advierte que PyPI agent-reach NO es este proyecto", () => {
      expect(HINT_INSTALACION).toContain("PyPI");
      expect(HINT_INSTALACION).toContain("NO es este proyecto");
    });
    it("NO menciona pip install agent-reach ni npx agent-reach", () => {
      expect(HINT_INSTALACION).not.toContain("pip install agent-reach");
      expect(HINT_INSTALACION).not.toContain("npx agent-reach");
    });
  });
});