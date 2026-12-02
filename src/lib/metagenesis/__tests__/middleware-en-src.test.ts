import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { config, middleware } from "../../../middleware";

// (2026-12-01) Con src/app, Next solo compila src/middleware.ts: el de la raíz nunca corrió y la
// app nativa de la Mac veía «La Mac está apagada» porque /api/mando no tenía CORS.
const RAIZ = join(__dirname, "..", "..", "..", "..");

describe("middleware de MetaGenesis en src/", () => {
    it("vive en src/ y no queda uno muerto en la raíz", () => {
        expect(existsSync(join(RAIZ, "src", "middleware.ts"))).toBe(true);
        expect(existsSync(join(RAIZ, "middleware.ts"))).toBe(false);
    });

    it("solo se aplica a /api/mando", () => {
        expect(config.matcher).toEqual(["/api/mando/:path*"]);
    });

    it("responde la pregunta previa de la app nativa con su origen", async () => {
        const req = new Request("http://127.0.0.1:9002/api/mando/latido", {
            method: "OPTIONS",
            headers: { Origin: "http://127.0.0.1:47610", "Access-Control-Request-Method": "GET" },
        });
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const res = middleware(req as any);
        expect(res.status).toBe(204);
        expect(res.headers.get("access-control-allow-origin")).toBe("http://127.0.0.1:47610");
    });
});
