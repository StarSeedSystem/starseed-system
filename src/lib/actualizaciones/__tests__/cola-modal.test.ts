// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { ATRIBUTO_PROPIO, decidirMuestra, hayOtroModal } from "../cola-modal";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("decidirMuestra", () => {
  it("con otro modal abierto espera; sin él, muestra", () => {
    expect(decidirMuestra({ hayOtroModal: true, yaMostrada: false })).toBe("esperar");
    expect(decidirMuestra({ hayOtroModal: false, yaMostrada: false })).toBe("mostrar");
  });
  it("una vez mostrada no se retira aunque aparezca otro modal", () => {
    expect(decidirMuestra({ hayOtroModal: true, yaMostrada: true })).toBe("mostrar");
  });
});

describe("hayOtroModal", () => {
  it("sin diálogos: no", () => expect(hayOtroModal(document)).toBe(false));
  it("role=dialog abierto (la bienvenida): sí", () => {
    document.body.innerHTML = `<div role="dialog" data-state="open">Bienvenida</div>`;
    expect(hayOtroModal(document)).toBe(true);
  });
  it("aria-modal y data-ss-modal-content también cuentan", () => {
    document.body.innerHTML = `<div aria-modal="true"></div>`;
    expect(hayOtroModal(document)).toBe(true);
    document.body.innerHTML = `<div data-ss-modal-content=""></div>`;
    expect(hayOtroModal(document)).toBe(true);
  });
  it("uno cerrándose u oculto no cuenta", () => {
    document.body.innerHTML = `<div role="dialog" data-state="closed"></div><div role="dialog" aria-hidden="true"></div>`;
    expect(hayOtroModal(document)).toBe(false);
  });
  it("la propia ventana de versión no cuenta", () => {
    document.body.innerHTML = `<div role="dialog" ${ATRIBUTO_PROPIO}=""><div role="dialog"></div></div>`;
    expect(hayOtroModal(document)).toBe(false);
  });
  it("sin documento: no", () => expect(hayOtroModal(null)).toBe(false));
});
