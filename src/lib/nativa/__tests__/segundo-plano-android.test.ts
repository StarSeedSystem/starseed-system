/** @vitest-environment jsdom */
/** PSP0102C · el guion que Kotlin inyecta con la app detrás: el motor la tiene por visible y la página se cree oculta. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

const KT = readFileSync(join(process.cwd(), "native/src-tauri/android/ServicioAntenas.kt"), "utf8");
const expr = KT.slice(KT.indexOf("const val MASCARA = ") + 20, KT.indexOf("private val latido"));
const guion = [...expr.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]).join("");
// eslint-disable-next-line no-eval
const mascara = (si: boolean) => (0, eval)(`${guion}(${si})`);

describe("segundo plano en Android (PSP0102C)", () => {
  it("oculta la página a sus propios ojos, calla el «visible» del motor y avisa al volver", async () => {
    let real: "visible" | "hidden" = "hidden";
    Object.defineProperty(Document.prototype, "visibilityState", { configurable: true, get: () => real });
    Object.defineProperty(Document.prototype, "hidden", { configurable: true, get: () => real === "hidden" });
    const vistos: string[] = [];
    document.addEventListener("visibilitychange", () => vistos.push(document.visibilityState));
    const delMotor = () => document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));

    mascara(false); // sin haberla puesto, no toca nada
    expect("__ssDetras" in window).toBe(false);

    mascara(true); // ya estaba oculta: nada que avisar
    mascara(true);
    real = "visible";
    delMotor();
    expect(document.hidden).toBe(true);
    expect(document.visibilityState).toBe("hidden");
    expect(vistos).toEqual([]);

    const pinta = vi.fn();
    const anulada = vi.fn();
    window.requestAnimationFrame(pinta);
    const id = window.requestAnimationFrame(anulada);
    await new Promise((r) => setTimeout(r, 60));
    window.cancelAnimationFrame(id);
    expect(pinta).not.toHaveBeenCalled();

    mascara(false);
    expect(document.hidden).toBe(false);
    expect(vistos).toEqual(["visible"]);
    await new Promise((r) => setTimeout(r, 60));
    expect(pinta).toHaveBeenCalledTimes(1);
    expect(anulada).not.toHaveBeenCalled();

    real = "hidden";
    delMotor(); // sin máscara, el aviso de verdad pasa
    expect(vistos).toEqual(["visible", "hidden"]);
  });

  it("si la página se recargó estando detrás, se entera de que está oculta", () => {
    // Página nueva: ni máscara ni propiedades propias del documento.
    for (const k of ["visibilityState", "hidden"]) Reflect.deleteProperty(document, k);
    Reflect.deleteProperty(window, "__ssDetras");
    const vistos: string[] = [];
    Object.defineProperty(Document.prototype, "visibilityState", { configurable: true, get: () => "visible" });
    document.addEventListener("visibilitychange", () => vistos.push(document.visibilityState));
    mascara(true);
    expect(vistos).toEqual(["hidden"]);
    mascara(false);
  });

  it("la ventana solo se da por visible con la actividad parada y después de la máscara", () => {
    const o = KT.slice(KT.indexOf("object PuertaSegundoPlano"), KT.indexOf("object CompartirDespierto"));
    const reanudar = o.slice(o.indexOf("private fun reanudar()"), o.indexOf("override fun onActivityCreated"));
    expect(reanudar.indexOf("if (!detras) return")).toBeLessThan(reanudar.indexOf("$MASCARA(true)"));
    expect(reanudar.indexOf("$MASCARA(true)")).toBeLessThan(reanudar.indexOf("dispatchWindowVisibilityChanged(View.VISIBLE)"));
    expect(o.match(/dispatchWindowVisibilityChanged\(View\.VISIBLE\)/g)).toHaveLength(1);
  });
});
