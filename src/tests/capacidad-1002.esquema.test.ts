import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const CONFIG_PATH = path.join(__dirname, "..", "config", "capacidad-1002.json");

describe("Configuración capacidad-1002", () => {
    it("debe leer el archivo JSON de configuración", () => {
        const contenido = fs.readFileSync(CONFIG_PATH, "utf8");
        expect(contenido).not.toBe("");
    });

    it("debe tener campo nombre", () => {
        const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
        expect(config).toHaveProperty("nombre");
        expect(typeof config.nombre).toBe("string");
    });

    it("debe tener campo versión", () => {
        const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
        expect(config).toHaveProperty("version");
        expect(typeof config.version).toBe("string");
    });

    it("debe tener campo parámetros por defecto", () => {
        const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
        expect(config).toHaveProperty("parametrosPorDefecto");
        expect(typeof config.parametrosPorDefecto).toBe("object");
    });

    it("debe tener campo reglas de validación", () => {
        const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
        expect(config).toHaveProperty("reglasValidacion");
        expect(typeof config.reglasValidacion).toBe("object");
    });

    it("debe tener parámetros por defecto con valores esperados", () => {
        const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
        const params = config.parametrosPorDefecto;
        expect(params).toHaveProperty("maxAgentes");
        expect(params).toHaveProperty("memoriaMaximaMB");
        expect(params).toHaveProperty("tiempoLatidoSegundos");
        expect(params).toHaveProperty("habilitarHistorial");
        expect(params).toHaveProperty("consumoSupabaseLIMITE_DIA");
    });

    it("debe tener reglas de validación con todas las reglas esperadas", () => {
        const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
        const reglas = config.reglasValidacion;
        expect(reglas).toHaveProperty("maxAgentesDebeSerEnteroPositivo");
        expect(reglas).toHaveProperty("memoriaMaximaDebeSerMultipleDe100");
        expect(reglas).toHaveProperty("tiempoLatidoRangoValido");
        expect(reglas).toHaveProperty("habilitarHistorialBooleano");
        expect(reglas).toHaveProperty("consumoSupabaseLIMITE_DIAEnteroPositivo");
    });
});