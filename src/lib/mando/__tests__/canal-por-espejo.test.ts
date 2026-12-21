import { describe, it, expect } from "vitest";
import {
    CANALES_ESPEJO,
    FUENTES_ESPEJO_POR_CANAL,
    fuenteEspejoDeCanal,
    canalDeFuenteEspejo,
    archivoJsonlDeCanal,
    espejoDisponible,
    espejoMacCaida,
    MAX_VISTOS_CANAL,
} from "../canal-por-espejo";
import type { IdCanalEspecializado } from "../canales-especializados";

describe("canal-por-espejo - mapeo de canal a fuente del espejo", () => {
    it("define los tres canales de espejo con sus archivos y fuentes", () => {
        expect(CANALES_ESPEJO).toHaveLength(3);
        const ids = CANALES_ESPEJO.map((c) => c.id);
        expect(ids).toEqual(["general", "audiovisual", "contactos"]);

        const general = CANALES_ESPEJO.find((c) => c.id === "general");
        expect(general?.archivo).toEqual(["mando", "director", "general.jsonl"]);
        expect(general?.fuente).toBe("puente:hermes-avisos");

        const audiovisual = CANALES_ESPEJO.find((c) => c.id === "audiovisual");
        expect(audiovisual?.archivo).toEqual(["mando", "director", "audiovisual.jsonl"]);
        expect(audiovisual?.fuente).toBe("direccion:audiovisual");

        const contactos = CANALES_ESPEJO.find((c) => c.id === "contactos");
        expect(contactos?.archivo).toEqual(["mando", "director", "contactos.jsonl"]);
        expect(contactos?.fuente).toBe("direccion:contactos");
    });

    it("FUENTES_ESPEJO_POR_CANAL mapea cada canal a su fuente", () => {
        expect(FUENTES_ESPEJO_POR_CANAL.principal).toBe("direccion");
        expect(FUENTES_ESPEJO_POR_CANAL.general).toBe("puente:hermes-avisos");
        expect(FUENTES_ESPEJO_POR_CANAL.audiovisual).toBe("direccion:audiovisual");
        expect(FUENTES_ESPEJO_POR_CANAL.contactos).toBe("direccion:contactos");
    });

    it("fuenteEspejoDeCanal devuelve la fuente correcta para cada canal", () => {
        expect(fuenteEspejoDeCanal("principal")).toBe("direccion");
        expect(fuenteEspejoDeCanal("general")).toBe("puente:hermes-avisos");
        expect(fuenteEspejoDeCanal("audiovisual")).toBe("direccion:audiovisual");
        expect(fuenteEspejoDeCanal("contactos")).toBe("direccion:contactos");
    });

    it("canalDeFuenteEspejo devuelve el canal correcto para cada fuente", () => {
        expect(canalDeFuenteEspejo("direccion")).toBe("principal");
        expect(canalDeFuenteEspejo("puente:hermes-avisos")).toBe("general");
        expect(canalDeFuenteEspejo("direccion:audiovisual")).toBe("audiovisual");
        expect(canalDeFuenteEspejo("direccion:contactos")).toBe("contactos");
    });

    it("canalDeFuenteEspejo devuelve null para fuente desconocida", () => {
        expect(canalDeFuenteEspejo("fuente:desconocida" as never)).toBeNull();
    });

    it("archivoJsonlDeCanal construye la ruta correcta", () => {
        const raiz = "/tmp/starseed_memory_root";
        expect(archivoJsonlDeCanal("general", raiz)).toBe("/tmp/starseed_memory_root/mando/director/general.jsonl");
        expect(archivoJsonlDeCanal("audiovisual", raiz)).toBe("/tmp/starseed_memory_root/mando/director/audiovisual.jsonl");
        expect(archivoJsonlDeCanal("contactos", raiz)).toBe("/tmp/starseed_memory_root/mando/director/contactos.jsonl");
    });

    it("archivoJsonlDeCanal lanza error para canal desconocido", () => {
        expect(() => archivoJsonlDeCanal("desconocido" as IdCanalEspecializado, "/tmp")).toThrow("Canal de espejo desconocido");
    });

    it("identifica correctamente los estados de conexión del espejo", () => {
        expect(espejoDisponible()).toBe(true);
        expect(espejoMacCaida()).toBe(false);
    });
});