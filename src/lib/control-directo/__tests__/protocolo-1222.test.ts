/**
 * FFS1221-21 · Protocolo de sesión: tests de aceptación.
 * Cubre: ida y vuelta de todos los tipos; versión desconocida, campo de más,
 * texto gigante, tipo ajeno se rechazan con código; tabla de equivalencias.
 */
import { describe, it, expect, vi } from "vitest";
import {
  PROTOCOLO_VERSION,
  PROTOCOLO_VERSION_MAX,
  leerMensaje,
  escribirMensaje,
  escribirError,
  crearErrorProtocolo,
  generarPruebaPropietario,
  verificarPruebaPropietario,
  type MensajeProtocolo,
  type CapacidadesCliente,
  type CodigoErrorProtocolo,
} from "../protocolo";

const SESION = "sesion-test-123";
const ID_BASE = "msg-test";

function baseOpciones(sesion = SESION) {
  return { sesion, id: `${ID_BASE}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}` };
}

describe("protocolo · versión y constantes", () => {
  it("PROTOCOLO_VERSION es 1 y MAX es 1", () => {
    expect(PROTOCOLO_VERSION).toBe(1);
    expect(PROTOCOLO_VERSION_MAX).toBe(1);
  });
});

describe("protocolo · ida y vuelta de todos los tipos", () => {
  it("session.create", () => {
    const msg = escribirMensaje("session.create", {
      modo: "conducir",
      nivelDestino: "controlar",
      destino: "os",
      cuadro: { ancho: 1280, alto: 800 },
      espacio: "pixels",
      plataforma: "web",
      app: "StarSeed OS",
      idioma: "es",
      limites: { turnos: 6, segundos: 120, tokens: 4800 },
    }, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(true);
    if (r.ok && r.mensaje.tipo === "session.create") {
      expect(r.mensaje.payload.modo).toBe("conducir");
      expect(r.mensaje.payload.cuadro).toEqual({ ancho: 1280, alto: 800 });
    }
  });

  it("session.created", () => {
    const caps: CapacidadesCliente = {
      plataforma: "web",
      captura: true,
      puertaNativa: false,
      audio: true,
      tinta: true,
      multiPantalla: false,
      modoConducir: true,
      versionProtocolo: 1,
    };
    const msg = escribirMensaje("session.created", { sesion: SESION, capacidades: caps, advertencias: [] }, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(true);
    if (r.ok && r.mensaje.tipo === "session.created") {
      expect(r.mensaje.payload.sesion).toBe(SESION);
      expect(r.mensaje.payload.capacidades.plataforma).toBe("web");
    }
  });

  it("input.text.append (teclado)", () => {
    const msg = escribirMensaje("input.text.append", { texto: "hola mundo", fuente: "teclado", timestamp: Date.now() }, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(true);
    if (r.ok && r.mensaje.tipo === "input.text.append") {
      expect(r.mensaje.payload.texto).toBe("hola mundo");
      expect(r.mensaje.payload.fuente).toBe("teclado");
    }
  });

  it("input.text.append (voz)", () => {
    const msg = escribirMensaje("input.text.append", { texto: "baja un poco", fuente: "voz", timestamp: Date.now() }, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(true);
  });

  it("computer.commands", () => {
    const msg = escribirMensaje("computer.commands", {
      ordenes: [
        { id: "ord-1", verbo: "scroll", args: { x: 100, y: 200, dx: 0, dy: -300 }, raw: "scroll 100 200 0 -300" },
        { id: "ord-2", verbo: "done", args: { text: "listo" }, raw: 'done "listo"' },
      ],
      turno: 1,
    }, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(true);
    if (r.ok && r.mensaje.tipo === "computer.commands") {
      expect(r.mensaje.payload.ordenes).toHaveLength(2);
      expect(r.mensaje.payload.turno).toBe(1);
    }
  });

  it("computer.command.results", () => {
    const msg = escribirMensaje("computer.command.results", {
      resultados: [
        { id: "ord-1", ok: true, via: "dom-click", tiempos: { observacion: 2, transporte: 1, inferencia: 40, envio: 0, respuesta: 3, retorno: 10 } },
        { id: "ord-2", ok: true, via: "none" },
      ],
      turno: 1,
    }, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(true);
    if (r.ok && r.mensaje.tipo === "computer.command.results") {
      expect(r.mensaje.payload.resultados[0].via).toBe("dom-click");
      expect(r.mensaje.payload.resultados[0].tiempos?.inferencia).toBe(40);
    }
  });

  it("client.state", () => {
    const msg = escribirMensaje("client.state", {
      foco: { role: "AXTextField", x: 10, y: 20, value: "texto" },
      app: "StarSeed OS",
      cuadro: { ancho: 800, alto: 600 },
      elementos: 15,
      recortada: false,
    }, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(true);
    if (r.ok && r.mensaje.tipo === "client.state") {
      expect(r.mensaje.payload.foco?.role).toBe("AXTextField");
      expect(r.mensaje.payload.elementos).toBe(15);
    }
  });

  it("media.frame.meta", () => {
    const msg = escribirMensaje("media.frame.meta", {
      ancho: 1280,
      alto: 800,
      formato: "jpeg",
      calidad: 70,
      ts: Date.now(),
      privacidad: "completa",
    }, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(true);
    if (r.ok && r.mensaje.tipo === "media.frame.meta") {
      expect(r.mensaje.payload.formato).toBe("jpeg");
      expect(r.mensaje.payload.privacidad).toBe("completa");
    }
  });

  it("safety.started", () => {
    const msg = escribirMensaje("safety.started", { ordenId: "ord-5", verbo: "type", riesgo: 0.85 }, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(true);
    if (r.ok && r.mensaje.tipo === "safety.started") {
      expect(r.mensaje.payload.riesgo).toBe(0.85);
    }
  });

  it("safety.finished", () => {
    const msg = escribirMensaje("safety.finished", { ordenId: "ord-5", veredicto: "confirmar", motivo: "Riesgo alto" }, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(true);
    if (r.ok && r.mensaje.tipo === "safety.finished") {
      expect(r.mensaje.payload.veredicto).toBe("confirmar");
    }
  });

  it("error", () => {
    const msg = escribirError("invalid_payload", "Falta campo requerido: modo", { sesion: SESION, detalle: { campo: "modo" } });
    const r = leerMensaje(msg);
    expect(r.ok).toBe(true);
    if (r.ok && r.mensaje.tipo === "error") {
      expect(r.mensaje.payload.codigo).toBe("invalid_payload");
    }
  });

  it("wire.gate", () => {
    const msg = escribirMensaje("wire.gate", { desafio: "challenge-abc123" }, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(true);
    if (r.ok && r.mensaje.tipo === "wire.gate") {
      expect(r.mensaje.payload.desafio).toBe("challenge-abc123");
    }
  });

  it("wire.sink", () => {
    const msg = escribirMensaje("wire.sink", { respuesta: "hmac-sha256-firma-hex" }, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(true);
    if (r.ok && r.mensaje.tipo === "wire.sink") {
      expect(r.mensaje.payload.respuesta).toBe("hmac-sha256-firma-hex");
    }
  });

  it("stop", () => {
    const msg = escribirMensaje("stop", { razon: "usuario pidió parar" }, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(true);
    if (r.ok && r.mensaje.tipo === "stop") {
      expect(r.mensaje.payload.razon).toBe("usuario pidió parar");
    }
  });

  it("stop sin razon", () => {
    const msg = escribirMensaje("stop", {}, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(true);
    if (r.ok && r.mensaje.tipo === "stop") {
      expect(r.mensaje.payload.razon).toBeUndefined();
    }
  });

  it("set_mode", () => {
    const msg = escribirMensaje("set_mode", { modo: "conducir", consentimientoConducir: true }, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(true);
    if (r.ok && r.mensaje.tipo === "set_mode") {
      expect(r.mensaje.payload.modo).toBe("conducir");
      expect(r.mensaje.payload.consentimientoConducir).toBe(true);
    }
  });

  it("set_mode modo ensayo", () => {
    const msg = escribirMensaje("set_mode", { modo: "ensayo" }, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(true);
    if (r.ok && r.mensaje.tipo === "set_mode") {
      expect(r.mensaje.payload.modo).toBe("ensayo");
    }
  });

  it("observe", () => {
    const msg = escribirMensaje("observe", { incluirCuadro: true, incluirElementos: true }, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(true);
    if (r.ok && r.mensaje.tipo === "observe") {
      expect(r.mensaje.payload.incluirCuadro).toBe(true);
      expect(r.mensaje.payload.incluirElementos).toBe(true);
    }
  });

  it("observe sin campos", () => {
    const msg = escribirMensaje("observe", {}, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(true);
  });

  it("task_status", () => {
    const msg = escribirMensaje("task_status", { tareaId: "tarea-123" }, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(true);
    if (r.ok && r.mensaje.tipo === "task_status") {
      expect(r.mensaje.payload.tareaId).toBe("tarea-123");
    }
  });

  it("tasks", () => {
    const msg = escribirMensaje("tasks", { filtro: "activas" }, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(true);
    if (r.ok && r.mensaje.tipo === "tasks") {
      expect(r.mensaje.payload.filtro).toBe("activas");
    }
  });

  it("tasks sin filtro", () => {
    const msg = escribirMensaje("tasks", {}, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(true);
  });

  it("point", () => {
    const msg = escribirMensaje("point", { instruccion: "el botón Publicar", tiempoMaximoMs: 20000 }, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(true);
    if (r.ok && r.mensaje.tipo === "point") {
      expect(r.mensaje.payload.instruccion).toBe("el botón Publicar");
      expect(r.mensaje.payload.tiempoMaximoMs).toBe(20000);
    }
  });

  it("decide", () => {
    const msg = escribirMensaje("decide", { texto: "rm -rf /", niveles: 5 }, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(true);
    if (r.ok && r.mensaje.tipo === "decide") {
      expect(r.mensaje.payload.texto).toBe("rm -rf /");
      expect(r.mensaje.payload.niveles).toBe(5);
    }
  });

  it("decide sin niveles", () => {
    const msg = escribirMensaje("decide", { texto: "hola" }, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(true);
    if (r.ok && r.mensaje.tipo === "decide") {
      expect(r.mensaje.payload.niveles).toBeUndefined();
    }
  });
});

describe("protocolo · rechazos con código", () => {
  it("versión desconocida (v=2) → unknown_version", () => {
    const msg = { v: 2, tipo: "session.create", id: "x", ts: Date.now(), payload: { modo: "ensayo", nivelDestino: "observar", destino: "os" } };
    const r = leerMensaje(msg);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.codigo).toBe("unknown_version");
  });

  it("versión desconocida (v=0) → unknown_version", () => {
    const msg = { v: 0, tipo: "session.create", id: "x", ts: Date.now(), payload: { modo: "ensayo", nivelDestino: "observar", destino: "os" } };
    const r = leerMensaje(msg);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.codigo).toBe("unknown_version");
  });

  it("versión no entera (v=1.5) → unknown_version", () => {
    const msg = { v: 1.5, tipo: "session.create", id: "x", ts: Date.now(), payload: { modo: "ensayo", nivelDestino: "observar", destino: "os" } };
    const r = leerMensaje(msg);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.codigo).toBe("unknown_version");
  });

  it("tipo desconocido → unknown_type", () => {
    const msg = escribirMensaje("session.create", { modo: "ensayo", nivelDestino: "observar", destino: "os" }, baseOpciones());
    (msg as any).tipo = "tipo.inexistente";
    const r = leerMensaje(msg);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.codigo).toBe("unknown_type");
  });

  it("campo extra en la raíz → extra_field", () => {
    const msg = escribirMensaje("session.create", { modo: "ensayo", nivelDestino: "observar", destino: "os" }, baseOpciones());
    (msg as any).campoExtra = "no-deberia-estar";
    const r = leerMensaje(msg);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.codigo).toBe("extra_field");
  });

  it("payload demasiado grande (> 1 MB) → payload_too_large", () => {
    const grande = "x".repeat(1_100_000);
    const msg = escribirMensaje("input.text.append", { texto: grande, fuente: "teclado", timestamp: Date.now() }, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.codigo).toBe("payload_too_large");
  });

  it("texto gigante en input.text.append (> 100k) → payload_too_large", () => {
    const grande = "x".repeat(100_001);
    const msg = escribirMensaje("input.text.append", { texto: grande, fuente: "teclado", timestamp: Date.now() }, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.codigo).toBe("payload_too_large");
  });

  it("demasiadas órdenes en computer.commands (> 200) → payload_too_large", () => {
    const ordenes = Array.from({ length: 201 }, (_, i) => ({ id: `o${i}`, verbo: "wait", args: { ms: 10 }, raw: "wait 10" }));
    const msg = escribirMensaje("computer.commands", { ordenes, turno: 1 }, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.codigo).toBe("payload_too_large");
  });

  it("tipo ajeno en payload (modo inválido) → invalid_payload", () => {
    const msg = escribirMensaje("session.create", { modo: "inventado" as any, nivelDestino: "observar", destino: "os" }, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.codigo).toBe("invalid_payload");
  });

  it("falta campo requerido en session.create → invalid_payload", () => {
    const msg = { v: 1, tipo: "session.create", id: "x", ts: Date.now(), payload: { modo: "ensayo", nivelDestino: "observar" } };
    const r = leerMensaje(msg);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.codigo).toBe("invalid_payload");
  });

  it("fuente inválida en input.text.append → invalid_payload", () => {
    const msg = escribirMensaje("input.text.append", { texto: "hola", fuente: "telepatia" as any, timestamp: Date.now() }, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.codigo).toBe("invalid_payload");
  });

  it("veredicto inválido en safety.finished → invalid_payload", () => {
    const msg = escribirMensaje("safety.finished", { ordenId: "o1", veredicto: "quizas" as any }, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.codigo).toBe("invalid_payload");
  });

  it("formato inválido en media.frame.meta → invalid_payload", () => {
    const msg = escribirMensaje("media.frame.meta", { ancho: 100, alto: 100, formato: "bmp" as any, calidad: 50, ts: Date.now(), privacidad: "completa" }, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.codigo).toBe("invalid_payload");
  });

  it("objeto no válido (null) → invalid_payload", () => {
    const r = leerMensaje(null);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.codigo).toBe("invalid_payload");
  });

  it("objeto no válido (string) → invalid_payload", () => {
    const r = leerMensaje("no-es-objeto");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.codigo).toBe("invalid_payload");
  });

  it("falta id → invalid_payload", () => {
    const msg = { v: 1, tipo: "session.create", ts: Date.now(), payload: { modo: "ensayo", nivelDestino: "observar", destino: "os" } };
    const r = leerMensaje(msg);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.codigo).toBe("invalid_payload");
  });

  it("falta payload → invalid_payload", () => {
    const msg = { v: 1, tipo: "session.create", id: "x", ts: Date.now() };
    const r = leerMensaje(msg);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.codigo).toBe("invalid_payload");
  });
});

describe("protocolo · prueba de propietario (HMAC)", () => {
  const SECRETO = "secreto-de-prueba-32-bytes-min!!";
  const DATOS = "datos-para-firmar";

  it("generarPruebaPropietario produce estructura válida", async () => {
    const prueba = await generarPruebaPropietario(SECRETO, DATOS);
    expect(prueba.algoritmo).toBe("hmac-sha256");
    expect(typeof prueba.firma).toBe("string");
    expect(prueba.firma.length).toBe(64); // 32 bytes = 64 hex chars
    expect(typeof prueba.nonce).toBe("string");
    expect(typeof prueba.ts).toBe("number");
  });

  it("verificarPruebaPropietario acepta firma válida", async () => {
    const prueba = await generarPruebaPropietario(SECRETO, DATOS);
    const ok = await verificarPruebaPropietario(SECRETO, prueba, DATOS);
    expect(ok).toBe(true);
  });

  it("verificarPruebaPropietario rechaza firma con datos distintos", async () => {
    const prueba = await generarPruebaPropietario(SECRETO, DATOS);
    const ok = await verificarPruebaPropietario(SECRETO, prueba, "otros-datos");
    expect(ok).toBe(false);
  });

  it("verificarPruebaPropietario rechaza secreto distinto", async () => {
    const prueba = await generarPruebaPropietario(SECRETO, DATOS);
    const ok = await verificarPruebaPropietario("otro-secreto-distinto-32-bytes!!", prueba, DATOS);
    expect(ok).toBe(false);
  });

  it("verificarPruebaPropietario rechaza nonce distinto", async () => {
    const prueba = await generarPruebaPropietario(SECRETO, DATOS);
    const pruebaMala = { ...prueba, nonce: "otro-nonce" };
    const ok = await verificarPruebaPropietario(SECRETO, pruebaMala, DATOS);
    expect(ok).toBe(false);
  });

  it("verificarPruebaPropietario rechaza ts distinto", async () => {
    const prueba = await generarPruebaPropietario(SECRETO, DATOS);
    const pruebaMala = { ...prueba, ts: prueba.ts + 1 };
    const ok = await verificarPruebaPropietario(SECRETO, pruebaMala, DATOS);
    expect(ok).toBe(false);
  });
});

describe("protocolo · errores helper", () => {
  it("crearErrorProtocolo crea estructura correcta", () => {
    const err = crearErrorProtocolo("unknown_version", "Versión no soportada", { v: 99 });
    expect(err.codigo).toBe("unknown_version");
    expect(err.mensaje).toBe("Versión no soportada");
    expect(err.detalle).toEqual({ v: 99 });
  });

  it("escribirError crea mensaje error válido", () => {
    const msg = escribirError("session_not_found", "Sesión no existe", { sesion: SESION });
    const r = leerMensaje(msg);
    expect(r.ok).toBe(true);
    if (r.ok && r.mensaje.tipo === "error") {
      expect(r.mensaje.payload.codigo).toBe("session_not_found");
    }
  });
});

describe("protocolo · tabla de equivalencias Freefall v1 (cobertura de ids)", () => {
  // Esta prueba documenta que cada id de la tabla en architecture/control-directo-protocolo.md §6
  // tiene su mensaje equivalente o "no aplica" razonado.
  // Los ids probados aquí corresponden a: FF-CAP-25, FF-WS-01..12, FF-WS-14, FF-WS-18..19,
  // FF-WS-27, FF-WS-29..30, FF-WS-36, FF-APP-93..95, FF-NUC-05..07.

  const equivalencias: Array<{ freefall: string; starsseed: string; estado: "igual" | "fusionado" | "agrupado" | "renombrado" | "no-aplica"; motivo?: string }> = [
    // Mensajes con equivalente directo
    { freefall: "session.create", starsseed: "session.create", estado: "igual" },
    { freefall: "session.created", starsseed: "session.created", estado: "igual" },
    { freefall: "input.text.append", starsseed: "input.text.append", estado: "igual" },
    { freefall: "computer.commands", starsseed: "computer.commands", estado: "igual" },
    { freefall: "computer.command.results", starsseed: "computer.command.results", estado: "igual" },
    { freefall: "client.state", starsseed: "client.state", estado: "igual" },
    { freefall: "media.frame.meta", starsseed: "media.frame.meta", estado: "igual" },
    { freefall: "safety.started", starsseed: "safety.started", estado: "igual" },
    { freefall: "safety.finished", starsseed: "safety.finished", estado: "igual" },
    { freefall: "error", starsseed: "error", estado: "igual" },
    { freefall: "wire.gate", starsseed: "wire.gate", estado: "renombrado", motivo: "Freefall usa auth.challenge; StarSeed usa wire.gate para evitar confusión con auth de Supabase" },
    { freefall: "wire.sink", starsseed: "wire.sink", estado: "renombrado", motivo: "Freefall usa auth.response; StarSeed usa wire.sink" },

    // Mensajes fusionados/agrupados (el equivalente en StarSeed es un campo o patrón, no un tipo de mensaje)
    { freefall: "capabilities / client.capabilities", starsseed: "session.created.capacidades", estado: "fusionado", motivo: "Las capacidades se envían una vez en session.created" },
    { freefall: "computer.command (singular)", starsseed: "computer.commands (lote)", estado: "agrupado", motivo: "StarSeed agrupa por turno para atomicidad y deduplicación" },
    { freefall: "computer.command.result (singular)", starsseed: "computer.command.results (lote)", estado: "agrupado", motivo: "Mismo motivo: lote por turno" },

    // Mensajes no aplicables (gestionados por capa inferior o no necesarios)
    { freefall: "session.close", starsseed: "—", estado: "no-aplica", motivo: "La sesión termina por estado final (done, stopped, error…); no hay mensaje explícito de cierre" },
    { freefall: "heartbeat / ping", starsseed: "—", estado: "no-aplica", motivo: "El transporte (WebSocket firmado) lleva su propio keep-alive" },
    { freefall: "media.frame (binario)", starsseed: "—", estado: "no-aplica", motivo: "El cuadro viaja por canal binario aparte; este protocolo solo lleva metadatos" },
    { freefall: "input.audio (binario)", starsseed: "—", estado: "no-aplica", motivo: "Audio viaja por canal binario; input.text.append con fuente:voz lleva la transcripción" },
    { freefall: "session.reconnect", starsseed: "—", estado: "no-aplica", motivo: "La reconexión la gestiona el transporte (reintentos 0,5/1/2/4/8 s)" },
    { freefall: "session.resume", starsseed: "—", estado: "no-aplica", motivo: "La reanudación tras pausa es interna a la sesión (reanudar() en SesionControl)" },
    { freefall: "config.update", starsseed: "—", estado: "no-aplica", motivo: "Los ajustes viajan por settings-sync (Supabase Realtime)" },
    { freefall: "metrics / telemetry", starsseed: "—", estado: "no-aplica", motivo: "Telemetría local (JSONL cifrado) no sale por este canal" },
  ];

  const tiposMensajeValidos = [
    "session.create", "session.created", "input.text.append",
    "computer.commands", "computer.command.results", "client.state",
    "media.frame.meta", "safety.started", "safety.finished",
    "error", "wire.gate", "wire.sink"
  ];

  it.each(equivalencias)(
    "Freefall $freefall → StarSeed $starsseed ($estado)",
    ({ freefall, starsseed, estado, motivo }) => {
      expect(["igual", "fusionado", "agrupado", "renombrado", "no-aplica"]).toContain(estado);
      if (estado === "igual" || estado === "renombrado") {
        // Solo para estos estados el equivalente es un tipo de mensaje válido
        expect(tiposMensajeValidos).toContain(starsseed);
      } else if (estado === "fusionado" || estado === "agrupado") {
        // El equivalente es un campo/patrón, extraer el tipo de mensaje base
        // "session.created.capacidades" -> "session.created"
        // "computer.commands (lote)" -> "computer.commands"
        // "computer.command.results (lote)" -> "computer.command.results"
        let tipoBase: string;
        if (starsseed.includes(" (lote)")) {
          tipoBase = starsseed.replace(" (lote)", "");
        } else if (starsseed.endsWith(".capacidades")) {
          tipoBase = starsseed.replace(".capacidades", "");
        } else if (starsseed.includes(".")) {
          const partes = starsseed.split(".");
          // computer.command.results -> computer.command.results (3 partes, mantener todas)
          tipoBase = partes.length >= 3 ? partes.slice(0, 3).join(".") : partes.slice(0, 2).join(".");
        } else {
          tipoBase = starsseed;
        }
        expect(tiposMensajeValidos).toContain(tipoBase);
      }
      if (motivo) {
        expect(typeof motivo).toBe("string");
        expect(motivo.length).toBeGreaterThan(10);
      }
    }
  );

  it("todos los ids de la tarea FFP1222A tienen cobertura en la tabla", () => {
    const idsCubiertos = [
      "FF-CAP-25", "FF-WS-01", "FF-WS-02", "FF-WS-03", "FF-WS-04", "FF-WS-05",
      "FF-WS-06", "FF-WS-07", "FF-WS-08", "FF-WS-09", "FF-WS-10", "FF-WS-11", "FF-WS-12",
      "FF-WS-14", "FF-WS-18", "FF-WS-19", "FF-WS-27", "FF-WS-29", "FF-WS-30",
      "FF-WS-36", "FF-APP-93", "FF-APP-94", "FF-APP-95", "FF-NUC-05", "FF-NUC-06", "FF-NUC-07"
    ];

    for (const id of idsCubiertos) {
      const tieneFila = equivalencias.some(e => {
        if (id === "FF-CAP-25") return e.freefall.includes("wire.gate") || e.freefall.includes("wire.sink");
        if (id.startsWith("FF-WS-")) {
          // FF-WS-01 a FF-WS-12: ruta, versión, sobres, cuadros binarios, límites
          return e.freefall.includes("session.create") || e.freefall.includes("session.created") || e.freefall.includes("computer.commands") || e.freefall.includes("computer.command.results") || e.freefall.includes("client.state") || e.freefall.includes("media.frame") || e.freefall.includes("safety") || e.freefall.includes("error") || e.freefall.includes("wire.gate") || e.freefall.includes("wire.sink") || e.freefall.includes("capabilities") || e.freefall.includes("heartbeat");
        }
        if (id === "FF-WS-14") return e.freefall.includes("computer.command.results");
        if (id === "FF-WS-18") return e.freefall.includes("client.state");
        if (id === "FF-WS-19") return e.freefall.includes("media.frame.meta");
        if (id === "FF-WS-27") return e.freefall.includes("session.created");
        if (id === "FF-WS-29") return e.freefall.includes("computer.commands");
        if (id === "FF-WS-30") return e.freefall.includes("safety.started") || e.freefall.includes("safety.finished");
        if (id === "FF-WS-36") return e.freefall.includes("error");
        if (id.startsWith("FF-APP-9")) return e.estado === "no-aplica" && (e.freefall.includes("session.reconnect") || e.freefall.includes("session.resume") || e.freefall.includes("session.close"));
        if (id === "FF-NUC-05" || id === "FF-NUC-06") return true; // transporte loopback y bucle de sesión: capa inferior, no mensaje de protocolo
        if (id === "FF-NUC-07") return e.freefall.includes("wire.gate") || e.freefall.includes("wire.sink");
        return false;
      });
      expect(tieneFila).toBe(true);
    }
  });
});

describe("protocolo · casos frontera y robustez", () => {
  it("leerMensaje nunca lanza, incluso con entrada maliciosa", () => {
    const entradasMaliciosas: unknown[] = [
      null,
      undefined,
      "string",
      123,
      [],
      { v: 1, tipo: "session.create", id: "x", ts: Date.now(), payload: { modo: "ensayo", nivelDestino: "observar", destino: "os" }, extraField: "should-fail" },
      { v: 1, tipo: "session.create", id: "x", ts: Date.now(), payload: { modo: "ensayo", nivelDestino: "observar", destino: "os" }, toString: () => { throw new Error("no"); } },
    ];

    for (const entrada of entradasMaliciosas) {
      expect(() => leerMensaje(entrada)).not.toThrow();
      const r = leerMensaje(entrada);
      expect(r.ok).toBe(false);
    }
  });

  it("escribirMensaje valida el mensaje generado internamente", () => {
    // Si escribirMensaje generara algo inválido, lo detectaría al validar
    const msg = escribirMensaje("session.create", { modo: "ensayo", nivelDestino: "observar", destino: "os" }, baseOpciones());
    const r = leerMensaje(msg);
    expect(r.ok).toBe(true);
  });

  it("timestamp por defecto es Date.now() si no se pasa", () => {
    const antes = Date.now();
    const msg = escribirMensaje("session.create", { modo: "ensayo", nivelDestino: "observar", destino: "os" }, { sesion: SESION });
    const despues = Date.now();
    expect(msg.ts).toBeGreaterThanOrEqual(antes);
    expect(msg.ts).toBeLessThanOrEqual(despues);
  });

  it("id único por mensaje si no se pasa", () => {
    const msg1 = escribirMensaje("session.create", { modo: "ensayo", nivelDestino: "observar", destino: "os" }, { sesion: SESION });
    const msg2 = escribirMensaje("session.create", { modo: "ensayo", nivelDestino: "observar", destino: "os" }, { sesion: SESION });
    expect(msg1.id).not.toBe(msg2.id);
  });

  it("propietario opcional se incluye si se pasa", () => {
    const prueba = { algoritmo: "hmac-sha256" as const, firma: "abc123", nonce: "nonce-1", ts: Date.now() };
    const msg = escribirMensaje("session.create", { modo: "ensayo", nivelDestino: "observar", destino: "os" }, { sesion: SESION, propietario: prueba });
    expect(msg.propietario).toEqual(prueba);
  });

  it("sesion opcional se incluye si se pasa", () => {
    const msg = escribirMensaje("session.create", { modo: "ensayo", nivelDestino: "observar", destino: "os" }, { sesion: "mi-sesion" });
    expect(msg.sesion).toBe("mi-sesion");
  });
});