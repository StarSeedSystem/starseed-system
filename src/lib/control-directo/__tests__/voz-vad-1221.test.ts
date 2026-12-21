/* Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar) */
import { describe, it, expect } from "vitest";
import { crearDetectorHabla } from "@/lib/control-directo/voz-vad";

describe("Detector de Habla VAD - Freefall 1221", () => {
  it("1. un bloque de ceros es silencio y no abre habla", () => {
    const detector = crearDetectorHabla();
    const muestras = new Float32Array(480); // 30 ms a 16 kHz
    muestras.fill(0);
    const veredicto = detector.procesarBloque(muestras, 16000);
    expect(veredicto.hablando).toBe(false);
    expect(veredicto.inicioDetectado).toBe(false);
    expect(veredicto.nivelDb).toBe(-100);
  });

  it("2. un seno de -20 dBFS durante 300 ms abre habla y 600 ms de silencio la cierran", () => {
    const detector = crearDetectorHabla({
      bloqueMs: 30,
      bloquesInicioHabla: 2,
      bloquesSilencioConsecutivos: 2, // 60 ms para test rápido
    });

    // Amplitud para aprox -20 dBFS (20 * log10(amp) approx -20 => amp approx 0.1)
    const muestrasSeno = new Float32Array(480);
    for (let i = 0; i < muestrasSeno.length; i++) {
      muestrasSeno[i] = 0.1 * Math.sin((2 * Math.PI * 1000 * i) / 16000);
    }

    // Bloque 1
    const v1 = detector.procesarBloque(muestrasSeno, 16000);
    expect(v1.hablando).toBe(false);

    // Bloque 2 (abre habla)
    const v2 = detector.procesarBloque(muestrasSeno, 16000);
    expect(v2.hablando).toBe(true);
    expect(v2.inicioDetectado).toBe(true);

    // Bloques de silencio (0s)
    const muestrasSilencio = new Float32Array(480);
    muestrasSilencio.fill(0);

    const v3 = detector.procesarBloque(muestrasSilencio, 16000);
    expect(v3.hablando).toBe(true);

    const v4 = detector.procesarBloque(muestrasSilencio, 16000);
    expect(v4.hablando).toBe(false);
    expect(v4.finDetectado).toBe(true);
    expect(v4.motivoFin).toBe("silencio");
  });

  it("3. pasar 120 s de habla cierra con motivo tope", () => {
    const detector = crearDetectorHabla({
      bloqueMs: 1000, // 1 s por bloque
      bloquesInicioHabla: 1,
      topeMs: 3000, // 3 s tope para test rápido
    });

    const muestrasSeno = new Float32Array(16000);
    for (let i = 0; i < muestrasSeno.length; i++) {
      muestrasSeno[i] = 0.2 * Math.sin((2 * Math.PI * 1000 * i) / 16000);
    }

    // 1s
    const v1 = detector.procesarBloque(muestrasSeno, 16000);
    expect(v1.hablando).toBe(true);

    // 2s
    const v2 = detector.procesarBloque(muestrasSeno, 16000);
    expect(v2.hablando).toBe(true);

    // 3s (alcanza el tope)
    const v3 = detector.procesarBloque(muestrasSeno, 16000);
    expect(v3.hablando).toBe(false);
    expect(v3.finDetectado).toBe(true);
    expect(v3.motivoFin).toBe("tope");
  });

  it("4. 48 000 muestras a 48 kHz se convierten en 16 000 a 16 kHz", () => {
    const detector = crearDetectorHabla();
    const muestras48k = new Float32Array(48000);
    for (let i = 0; i < muestras48k.length; i++) {
      muestras48k[i] = Math.sin((2 * Math.PI * 440 * i) / 48000);
    }
    const resultado = detector.prepararMuestras(muestras48k, 48000);
    expect(resultado).toBeInstanceOf(Int16Array);
    expect(resultado.length).toBe(16000);
  });
});
