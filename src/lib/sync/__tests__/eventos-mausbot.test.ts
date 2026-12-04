// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { eventsForKey } from "@/lib/sync/realtime-sync";
import { EVENTO_MAUSBOT } from "@/lib/mausbot/config";

describe("EVENT_BY_KEY · Mausbot", () => {
    it("starseed.mausbot.v1 tiene el evento correcto (mismo que EVENTO_MAUSBOT)", () => {
        const eventos = eventsForKey("starseed.mausbot.v1");
        expect(eventos).toContain(EVENTO_MAUSBOT);
        expect(eventos).toContain("starseed:mausbot");
    });

    it("starseed.mausbot.disenos.v1 (clave real de SYNCED_KEYS) tiene el evento correcto", () => {
        const eventos = eventsForKey("starseed.mausbot.disenos.v1");
        expect(eventos).toContain(EVENTO_MAUSBOT);
        expect(eventos).toContain("starseed:mausbot");
    });

    it("la clave de EVENT_BY_KEY coincide exactamente con la de SYNCED_KEYS (sin erratas)", () => {
        // Regresión: main tenía «disenes» en EVENT_BY_KEY y «disenos» en SYNCED_KEYS,
        // así que los diseños que llegaban de otro dispositivo no sonaban su evento.
        expect(EVENT_BY_KEY_MAUSBOT_KEYS).toContain("starseed.mausbot.disenos.v1");
        expect(EVENT_BY_KEY_MAUSBOT_KEYS).not.toContain("starseed.mausbot.disenes.v1");
    });
});