import { describe, it, expect } from "vitest";
import {
    CANALES_ESPEJO,
    FUENTES_ESPEJO_POR_CANAL,
    fuenteEspejoDeCanal,
    canalDeFuenteEspejo,
    archivoJsonlDeCanal,
    MAX_VISTOS_CANAL,
    fuenteEspejoParaLectura,
    espejoAMensajes,
    avisoEspejo,
    avisoDosMedios,
} from "../canal-por-espejo";
import type { IdCanalEspecializado } from "../canales-especializados";
import type { RegistroEspejo } from "@/lib/chats-genesis/tipos";
import type { MensajeDirector } from "../chat-director-tipos";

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

<<<<<<< HEAD
    it("MAX_VISTOS_CANAL es 600", () => {
        expect(MAX_VISTOS_CANAL).toBe(600);
=======
    it("identifica correctamente los estados de conexión del espejo", () => {
        expect(espejoDisponible()).toBe(true);
        expect(espejoMacCaida()).toBe(false);
        expect(espejoMacCaida(null)).toBe(false);
        expect(espejoMacCaida(true)).toBe(false);
        expect(espejoMacCaida(false)).toBe(true);
    });

    it("fuenteEspejoParaLectura devuelve la fuente del canal", () => {
        expect(fuenteEspejoParaLectura("principal")).toBe("direccion");
        expect(fuenteEspejoParaLectura("general")).toBe("puente:hermes-avisos");
        expect(fuenteEspejoParaLectura("audiovisual")).toBe("direccion:audiovisual");
        expect(fuenteEspejoParaLectura("contactos")).toBe("direccion:contactos");
    });

    it("espejoAMensajes convierte, quita repetidos y deja lo reciente al final", () => {
        const registro = (id: string, t: string, texto: string): RegistroEspejo => ({
            id, t, de: "director", rol: "director", tipo: "mensaje", texto, canal: "mando",
            fuente: "direccion", cursor: 1,
        });
        const yaLlegaron: MensajeDirector[] = [
            { id: "m2", t: "2026-10-04T10:02:00Z", de: "director", rol: "director", tipo: "mensaje", texto: "repetido", canal: "mando" },
        ];
        const convertidos = espejoAMensajes([
            registro("m3", "2026-10-04T10:03:00Z", "tercero"),
            registro("m1", "2026-10-04T10:01:00Z", "primero"),
            registro("m2", "2026-10-04T10:02:00Z", "repetido"),
            registro("m4", "2026-10-04T10:02:00Z", "repetido"),
        ], yaLlegaron);
        expect(convertidos.map((m) => m.id)).toEqual(["m1", "m3"]);
        expect(convertidos.map((m) => m.texto)).toEqual(["primero", "tercero"]);
        expect("fuente" in convertidos[0]).toBe(false);
        expect("cursor" in convertidos[0]).toBe(false);
    });

    it("los avisos nombran la Mac caída o los dos medios probados", () => {
        expect(avisoEspejo(null)).toContain("Mensajes por el A1 (espejo)");
        expect(avisoEspejo(new Date(Date.now() - 120_000).toISOString())).toContain("La Mac no responde");
        const dos = avisoDosMedios(new Date(Date.now() - 120_000).toISOString(), new Date(Date.now() - 60_000).toISOString());
        expect(dos).toContain("Ni la Mac ni el A1 responden");
        expect(dos).toContain("Mac");
        expect(dos).toContain("A1");
>>>>>>> 48086a18eb (1220 · Reparar bloqueadas: el sistema que fabrica atascos y el trabajo que sigue haciendo falta · BLQ1220Q: Chats de MetaGenesis por el espejo del A1 cuando la Mac no responde, con las pruebas de «Mac caída»)
    });
});