/**
 * /api/starseed/chat — Tests del endpoint de chat con formato mensajes estructurados.
 * ─────────────────────────────────────────────────────────────────────────────
 * Verifica validación de entrada, formato SSE y manejo de errores.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "../route";

const URL_RUTA = "http://localhost:9002/api/starseed/chat";

const mockFetch = vi.fn();
const originalFetch = global.fetch;

beforeEach(() => {
    global.fetch = mockFetch;
    vi.resetAllMocks();
    vi.stubEnv("ASTRAURA_BITNET_URL", "http://127.0.0.1:8790");
    vi.stubEnv("GROQ_API_KEY", undefined);
    vi.stubEnv("FREELLMAPI_KEY", undefined);
    vi.stubEnv("OPENROUTER_API_KEY", undefined);
    vi.stubEnv("STARSEED_LOCAL", "1");
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("STARSEED_PUBLICO", "");
});

afterEach(() => {
    global.fetch = originalFetch;
    vi.unstubAllEnvs();
});

function crearPeticion(cuerpo: unknown) {
    return new Request(URL_RUTA, {
        method: "POST",
        headers: { "content-type": "application/json", host: "localhost:9002" },
        body: JSON.stringify(cuerpo),
    });
}

describe("/api/starseed/chat", () => {
    it("rechaza peticiones sin messages[]", async () => {
        const r = await POST(crearPeticion({}));
        expect(r.status).toBe(400);
        const j = await r.json();
        expect(j.error).toBe("Falta messages[].");
    });

    it("rechaza messages[] vacío", async () => {
        const r = await POST(crearPeticion({ messages: [] }));
        expect(r.status).toBe(400);
        const j = await r.json();
        expect(j.error).toBe("Falta messages[].");
    });

    it("rechaza JSON inválido", async () => {
        const r = await POST(new Request(URL_RUTA, { method: "POST", body: "no es json" }));
        expect(r.status).toBe(400);
        const j = await r.json();
        expect(j.error).toBe("Cuerpo JSON inválido.");
    });

    it("devuelve 404 en despliegue no local", async () => {
        vi.stubEnv("VERCEL", "1");
        vi.stubEnv("STARSEED_LOCAL", "");
        const r = await POST(crearPeticion({ messages: [{ role: "user", content: "hola" }] }));
        expect(r.status).toBe(404);
    });

    it("transforma messages[] a formato OpenAI con system prompt", async () => {
        const streamResponse = new ReadableStream({
            start(controller) {
                controller.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"Hola"}}]}\n\n'));
                controller.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
                controller.close();
            },
        });
        mockFetch.mockResolvedValue({
            ok: true,
            body: streamResponse,
            headers: new Headers({ "content-type": "text/event-stream" }),
        });

        const r = await POST(crearPeticion({
            messages: [
                { role: "system", content: "Eres Astraura" },
                { role: "user", content: "hola" },
            ],
            system_prompt: "Prompt del sistema",
        }));

        expect(r.status).toBe(200);
        expect(r.headers.get("content-type")).toContain("text/event-stream");
        expect(mockFetch).toHaveBeenCalled();
        const llamada = mockFetch.mock.calls[0];
        const body = JSON.parse(llamada[1]?.body as string);
        expect(body.messages[0].role).toBe("system");
        expect(body.messages[0].content).toBe("Prompt del sistema");
        expect(body.messages[1].role).toBe("user");
        expect(body.messages[1].content).toBe("hola");
    });

    it("usa persona_id para el nombre", async () => {
        const streamResponse = new ReadableStream({
            start(controller) {
                controller.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"Hola"}}]}\n\n'));
                controller.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
                controller.close();
            },
        });
        mockFetch.mockResolvedValue({
            ok: true,
            body: streamResponse,
            headers: new Headers({ "content-type": "text/event-stream" }),
        });

        const r = await POST(crearPeticion({
            messages: [{ role: "user", content: "hola" }],
            persona_id: "hermes",
        }));

        expect(r.status).toBe(200);
    });

    it("maneja error del motor local y prueba la nube", async () => {
        let llamada = 0;
        mockFetch.mockImplementation(async () => {
            llamada++;
            if (llamada === 1) {
                return { ok: false, status: 500 };
            }
            const streamResponse = new ReadableStream({
                start(controller) {
                    controller.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"Respuesta nube"}}]}\n\n'));
                    controller.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
                    controller.close();
                },
            });
            return { ok: true, body: streamResponse, headers: new Headers({ "content-type": "text/event-stream" }) };
        });

        vi.stubEnv("GROQ_API_KEY", "test-key");

        const r = await POST(crearPeticion({ messages: [{ role: "user", content: "hola" }] }));
        expect(r.status).toBe(200);
        // Consumir el stream para que complete la lógica de carrera (incluye calentarLocal)
        const reader = r.body?.getReader();
        if (reader) {
            while (true) {
                const { done } = await reader.read();
                if (done) break;
            }
        }
        // 1: local (falla) + 1: nube (éxito) + 1: calentarLocal
        expect(llamada).toBe(3);
    });

    it("emite evento de error si todos los motores fallan", async () => {
        mockFetch.mockResolvedValue({ ok: false, status: 500 });

        const r = await POST(crearPeticion({ messages: [{ role: "user", content: "hola" }] }));
        expect(r.status).toBe(200);
        expect(r.headers.get("content-type")).toContain("text/event-stream");

        const reader = r.body?.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        if (reader) {
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                buffer += decoder.decode(value, { stream: true });
            }
        }
        expect(buffer).toContain('"t":"error"');
        expect(buffer).toContain("ningún motor respondió");
    });
});