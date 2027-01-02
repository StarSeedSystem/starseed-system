import { describe, expect, it } from "vitest";
import {
  modoPrecalentarVoz,
  tocaPrecalentarTrasArranque,
  PRECALENTAR_TRAS_S,
} from "../../../native/astraura-voice/lib.mjs";

/** MAC0101A (01-01-2027): en la Mac de 8 GB la voz de Astraura no se carga al encender, sino tras el arranque. */
const GB = 1024 ** 3;

describe("cuándo se precalienta la voz (MAC0101A)", () => {
  it("en una máquina de 8 GB, tras el arranque", () => {
    expect(modoPrecalentarVoz({}, 8 * GB)).toBe("tras-arranque");
  });
  it("en máquinas grandes, al arrancar como antes", () => {
    expect(modoPrecalentarVoz({}, 16 * GB)).toBe("ya");
  });
  it("la variable de entorno manda en los dos sentidos", () => {
    expect(modoPrecalentarVoz({ STARSEED_VOZ_PRECALENTAR: "1" }, 8 * GB)).toBe("ya");
    expect(modoPrecalentarVoz({ STARSEED_VOZ_PRECALENTAR: "0" }, 64 * GB)).toBe("no");
  });
  it("sin medida de memoria, tras el arranque", () => {
    expect(modoPrecalentarVoz({}, Number.NaN)).toBe("tras-arranque");
  });
});

describe("cuándo toca tras el arranque (MAC0101A)", () => {
  it("recién encendida, todavía no", () => {
    expect(tocaPrecalentarTrasArranque(120, 1, 8)).toBe(false);
  });
  it("encendida hace rato pero con la carga alta, todavía no", () => {
    expect(tocaPrecalentarTrasArranque(PRECALENTAR_TRAS_S + 60, 150, 8)).toBe(false);
  });
  it("encendida hace rato y tranquila, sí", () => {
    expect(tocaPrecalentarTrasArranque(PRECALENTAR_TRAS_S + 60, 12, 8)).toBe(true);
  });
});
