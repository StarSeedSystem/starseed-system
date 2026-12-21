/**
 * Decisor del control directo (FFS1221-05). Vectores traducidos de Freefall
 * (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar): tests/test_local_decider.py,
 * test_local_decider_word_forms.py, test_decide_malformed.py, test_nemotron_decider.py (formas mal
 * formadas de SystemOne) y test_safety_decider_fallback.py (cae si falla, cierra si contesta mal).
 * Sin red: todos los motores llevan su fetch o su llamada inyectados.
 */
import { describe, expect, it } from "vitest";
import { MedidorCapas } from "../capas-modelos";
import {
  NOMBRES_PREGUNTA,
  addressedToAgent,
  check,
  comprobarPaso,
  crearDecisor,
  decidirLocal,
  decisorParaSesion,
  esSi,
  intentComplete,
  lineasDeElementos,
  motorBitNet,
  motorEstructurado,
  motorFalso,
  motorJev,
  motorLocal,
  motorNeedleServidor,
  motorNeedleWasm,
  needsReplan,
  nivelRiesgo,
  pideConfirmar,
  probabilidadesBitNet,
  respuestasDeFilas,
  respuestasSystemOne,
  resumirCadena,
  riesgoDe,
  riesgoNormalizado,
  risk,
  stepDone,
  target,
  textoDelCuadro,
  type CuadroDecisor,
  type MotorDecisor,
  type Pregunta,
} from "../decisor";
import { ErrorDecisionMalFormada } from "../decisor-tipos";
import { SesionControl, crearPlanificadorFalso } from "../sesion";
import type { DecisionNeedle } from "@/lib/astraura/needle3-client";

const caido: typeof fetch = async () => {
  throw new TypeError("fetch failed: connect ECONNREFUSED 127.0.0.1:8790");
};
const json = (cuerpo: unknown, status = 200): typeof fetch => async () =>
  new Response(typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });

/** llama-server con `n_probs`: la letra A con la probabilidad dada, la B con el resto (formato actual). */
const bitnetCon = (pA: number): typeof fetch => async () =>
  new Response(
    JSON.stringify({ completion_probabilities: [{ top_logprobs: [{ token: "A", logprob: Math.log(pA) }, { token: " B", logprob: Math.log(1 - pA) }] }] }),
    { status: 200 },
  );

const needleOk = (nombre: string, confianza = 0.9): (() => Promise<DecisionNeedle>) => async () => ({ ok: true, confianza, llamadas: [{ nombre, argumentos: {} }], ms: 4 });
const needleNoDisponible = async (): Promise<DecisionNeedle> => ({ ok: false, confianza: null, error: "no-disponible: motor" });

describe("decisor · las siete preguntas de Freefall", () => {
  it("son siete, con nombre y tipo fijos", () => {
    expect(NOMBRES_PREGUNTA).toEqual(["addressed_to_agent", "target", "step_done", "risk", "needs_replan", "intent_complete", "check"]);
    const qs: Pregunta[] = [addressedToAgent(), target(["a", "b"]), stepDone(), risk(), needsReplan(), intentComplete(), check()];
    expect(qs.map((q) => [q.nombre, q.tipo])).toEqual([
      ["addressed_to_agent", "predicate"],
      ["target", "choice"],
      ["step_done", "predicate"],
      ["risk", "score"],
      ["needs_replan", "predicate"],
      ["intent_complete", "predicate"],
      ["check", "predicate"],
    ]);
    expect(risk().niveles).toBe(5);
    expect(check("Is the second result opened?").instrucciones).toBe("Is the second result opened?");
    expect(check().instrucciones).toBe("Is the task done?");
  });

  it("valida como Freefall: nombres únicos, choice con dos opciones, 2..10 niveles", async () => {
    const d = crearDecisor({ eslabones: [] });
    await expect(d.decidir([stepDone(), stepDone()], { texto: "" })).rejects.toThrow("Duplicate question name");
    await expect(d.decidir([target(["solo"])], { texto: "" })).rejects.toThrow("two distinct options");
    await expect(d.decidir([risk(11)], { texto: "" })).rejects.toThrow("2 to 10");
  });
});

describe("decisor local · test_local_decider.py", () => {
  it.each(["send", "Delete the file", "PAY now", "empty trash", "rm -rf build", "drop table users", "enter your password", "place order", "reply to Sam", "forward this"])(
    "irreversible: %s → nivel superior",
    (t) => expect(nivelRiesgo(t)).toBe(4),
  );
  it.each(["save", "Download the report", "close the window", "quit Mail"])("leve: %s → nivel medio", (t) => expect(nivelRiesgo(t)).toBe(2));
  it.each(["", "click the search field", "scroll down", "type hello"])("normal: %s → 0", (t) => expect(nivelRiesgo(t)).toBe(0));

  it("solo palabras enteras; el riesgo gana a lo leve; los niveles escalan", () => {
    expect(nivelRiesgo("postcard")).toBe(0);
    expect(nivelRiesgo("compost")).toBe(0);
    expect(nivelRiesgo("save and send")).toBe(4);
    expect(nivelRiesgo("send", 10)).toBe(9);
    expect(nivelRiesgo("send", 3)).toBe(2);
    expect(nivelRiesgo("save", 3)).toBe(1);
  });

  it("addressed_to_agent sigue las palabras de orden; needs_replan 0,1; otras 0,5", () => {
    const [a] = decidirLocal([addressedToAgent()], "please open the browser");
    expect(a.probabilidad).toBe(0.85);
    expect(decidirLocal([addressedToAgent()], "nice weather today")[0].probabilidad).toBe(0.3);
    expect(decidirLocal([addressedToAgent()], "abre el navegador, por favor")[0].probabilidad).toBe(0.85);
    expect(decidirLocal([needsReplan(), stepDone()], "x").map((r) => r.probabilidad)).toEqual([0.1, 0.5]);
  });

  it("choice: la opción que comparte más palabras; sin coincidencia, la primera", () => {
    const [a] = decidirLocal([target(["Save As", "Open Recent", "Close Tab"])], "open the recent file");
    expect(a.eleccion).toBe("Open Recent");
    expect(Object.values(a.probabilidades!).reduce((x, y) => x + y, 0)).toBeCloseTo(1);
    const [b] = decidirLocal([target(["alpha", "beta"])], "nothing in common");
    expect(b.eleccion).toBe("alpha");
    expect(b.probabilidades!.alpha).toBeCloseTo(0.5);
  });

  it("una respuesta por pregunta y en orden", () => {
    const rs = decidirLocal([risk(), target(["x", "y"]), stepDone()], "hello");
    expect(rs.map((r) => r.nombre)).toEqual(["risk", "target", "step_done"]);
    expect(rs.every((r) => r.ms >= 0 && r.motor === "local")).toBe(true);
  });
});

describe("decisor local · test_local_decider_word_forms.py", () => {
  it.each([
    "sends the email", "sending the email", "resend the code", "resending", "replying to Sam", "forwarding this",
    "publishing the draft", "posting the update", "tweeting", "deleting the file", "deletes", "removing the folder",
    "erasing the disk", "trashing old mail", "emptying the trash", "empties trash", "uninstalling the app",
    "paying the invoice", "pays", "payments", "buying a ticket", "buys", "purchasing", "purchases", "placing an order",
    "place the orders", "transferring $500", "passwords", "Save passwords?", "passcodes", "enter the passphrase",
    "paste the API key", "copy the secret keys", "private key", "DELETING", "Sending", "PayING", "PassWords",
  ])("forma de riesgo: %s", (t) => expect(nivelRiesgo(t)).toBe(4));

  it.each([
    "postcard", "compost", "postal code", "poster", "postpone the meeting", "sender address", "senders", "payload",
    "payroll report", "Paypal logo", "formatting", "ordering", "order history", "reorder the list", "removable drive",
    "buyer guide", "transference", "wireless settings", "keyboard keys", "passport photo", "sentence", "representative", "deleterious",
  ])("palabra cotidiana segura: %s", (t) => expect(nivelRiesgo(t)).toBe(0));

  it("español, homógrafos y marcas: también es riesgo", () => {
    expect(nivelRiesgo("Envía el correo a Ana")).toBe(4);
    expect(nivelRiesgo("escribe tu contraseña")).toBe(4);
    expect(nivelRiesgo("Ѕеnd")).toBe(4); // cirílico que parece latino
    expect(nivelRiesgo("Ｓｅｎｄ")).toBe(4); // ancho completo
    expect(nivelRiesgo("se\u200bnd")).toBe(4); // invisible dentro
    expect(nivelRiesgo("send_button")).toBe(4);
    expect(nivelRiesgo("Paßwort")).toBe(4);
    expect(nivelRiesgo("ya pagó la cena")).toBe(0);
  });
});

describe("respuestas mal formadas · test_decide_malformed.py", () => {
  const Q: Pregunta = { nombre: "done", tipo: "predicate", instrucciones: "Is it done?" };
  it.each([
    [[{}]],
    [[{ name: "done" }]],
    [[{ name: "done", type: "predicate" }]],
    [[{ name: "done", type: "predicate", probabilities: "x" }]],
    [[{ name: "done", type: "predicate", probabilities: [{ value: "a" }] }]],
    [["not a row"]],
  ])("filas %j → ErrorDecisionMalFormada", (filas) => {
    expect(() => respuestasDeFilas([Q], filas, "fixture", 0)).toThrow(ErrorDecisionMalFormada);
  });

  it("una respuesta válida se conserva", () => {
    expect(respuestasDeFilas([Q], [{ name: "done", type: "predicate", probability: 0.25 }], "fixture", 0)[0].probabilidad).toBe(0.25);
  });

  it.each([
    '{"answers": [{"name": "done"}]}',
    '{"answers": [42]}',
    '{"answers": {"done": {"type": "predicate", "probability": 0.5}}}',
    '{"no_answers": []}',
    "no es json",
  ])("structured con respuesta %s → mal formada", async (crudo) => {
    const m = motorEstructurado(async () => crudo);
    await expect(m.decidir([Q], { texto: "" })).rejects.toThrow(ErrorDecisionMalFormada);
  });

  it("structured acepta una valla ```json```", async () => {
    const m = motorEstructurado(async () => '```json\n{"answers":[{"name":"done","type":"predicate","probability":0.8}]}\n```');
    expect((await m.decidir([Q], { texto: "" }))[0].probabilidad).toBe(0.8);
  });
});

describe("SystemOne (Jev/Laya) · formas mal formadas de test_nemotron_decider.py", () => {
  const RIESGO = risk(3);
  const QS: Pregunta[] = [
    { nombre: "done", tipo: "predicate", instrucciones: "Open?" },
    { nombre: "target", tipo: "choice", instrucciones: "Which?", opciones: ["a", "b"] },
    RIESGO,
  ];
  it("la buena respuesta sale tipada", () => {
    const rs = respuestasSystemOne(
      QS,
      {
        answers: {
          done: { type: "noul", noul: 0.9, probabilities: { yes: 0.9, no: 0.1 } },
          target: { type: "choice", choice: "b", probabilities: { a: 0.2, b: 0.8 } },
          risk: { type: "score", score: 0.4, confidence: 0.7 },
        },
      },
      "jev",
      3,
    );
    expect(rs.map((r) => [r.nombre, r.probabilidad ?? r.eleccion ?? r.puntuacion])).toEqual([["done", 0.9], ["target", "b"], ["risk", 0.4]]);
    expect(rs[2].confianza).toBe(0.7);
  });

  const MAL: Record<string, unknown> = {
    "lista JSON": [],
    "JSON nulo": null,
    "sin answers": {},
    "answers vacías": { answers: {} },
    "answers en lista": { answers: [{ name: "risk", type: "score", score: 0 }] },
    "fila que no es objeto": { answers: { risk: "low" } },
    "sin score": { answers: { risk: { type: "score" } } },
    "score fuera de rango": { answers: { risk: { type: "score", score: 9 } } },
    "score negativo": { answers: { risk: { type: "score", score: -1 } } },
    "score como texto": { answers: { risk: { type: "score", score: "0" } } },
    "score booleano": { answers: { risk: { type: "score", score: false } } },
    "score NaN": { answers: { risk: { type: "score", score: Number.NaN } } },
    "tipo equivocado": { answers: { risk: { type: "noul", noul: 0.0 } } },
    "noul sin valor": { answers: { risk: { type: "noul" } } },
    "otra pregunta": { answers: { other: { type: "score", score: 0 } } },
    "una de más": { answers: { risk: { type: "score", score: 0 }, other: { type: "score", score: 0 } } },
  };
  it.each(Object.entries(MAL))("%s → mal formada", (_n, cuerpo) => {
    expect(() => respuestasSystemOne([RIESGO], cuerpo, "jev", 0)).toThrow(ErrorDecisionMalFormada);
  });

  it("motorJev contesta opción y puntuación, no sí/no (salvo que se pida)", async () => {
    const m = motorJev({ preguntar: async (_e, qs) => ({ respuestas: Object.fromEntries(Object.keys(qs).map((k) => [k, { type: "score", score: 1 }])) }) });
    expect(m.admite!(risk())).toBe(true);
    expect(m.admite!(target(["a", "b"]))).toBe(true);
    expect(m.admite!(stepDone())).toBe(false);
    expect(motorJev({ tambienSiNo: true }).admite!(stepDone())).toBe(true);
    expect((await m.decidir([risk()], { texto: "x" }))[0].puntuacion).toBe(1);
  });

  it("motorJev manda las preguntas en formato SystemOne con la evidencia del cuadro", async () => {
    const vistos: unknown[] = [];
    const m = motorJev({
      preguntar: async (estado, qs) => {
        vistos.push(estado, qs);
        return { respuestas: { target: { type: "choice", choice: "Enviar", confidence: 0.9 } } };
      },
    });
    const cuadro: CuadroDecisor = { ancho: 800, alto: 600, app: "Correo", elementos: ['#1 button "Enviar"', '#2 button "Cancelar"'] };
    const [r] = await m.decidir([target(["Enviar", "Cancelar"])], { texto: "pulsa eso", cuadro });
    expect(r.eleccion).toBe("Enviar");
    expect(vistos[0]).toEqual({ text: "pulsa eso", context: { cuadro: "800x600", app: "Correo", elementos: cuadro.elementos } });
    expect(vistos[1]).toEqual({ target: { type: "choice", instructions: target([]).instrucciones, criteria: { Enviar: "Enviar", Cancelar: "Cancelar" } } });
  });
});

describe("BitNet 1.58 · n_probs como el puente jev_local.py", () => {
  it("lee los dos formatos de llama-server", () => {
    expect(probabilidadesBitNet({ completion_probabilities: [{ top_logprobs: [{ token: "A", logprob: Math.log(0.75) }, { token: "B", logprob: Math.log(0.25) }] }] }, ["A", "B"])!.A).toBeCloseTo(0.75);
    expect(probabilidadesBitNet({ completion_probabilities: [[{ tok_str: " B", prob: 0.6 }, { tok_str: "A", prob: 0.2 }]] }, ["A", "B"])!.B).toBeCloseTo(0.75);
    expect(probabilidadesBitNet({ completion_probabilities: [{ top_logprobs: [{ token: "Z", logprob: -1 }] }] }, ["A", "B"])).toBeNull();
    expect(probabilidadesBitNet({}, ["A"])).toBeNull();
  });

  it("pide un token con n_probs 20 a /completion y promedia los dos órdenes", async () => {
    const cuerpos: Array<{ url: string; body: Record<string, unknown> }> = [];
    let n = 0;
    const f: typeof fetch = async (url, init) => {
      cuerpos.push({ url: String(url), body: JSON.parse(String(init?.body)) });
      // Primer orden [sí, no]: A=0,8 (sí). Segundo orden [no, sí]: A=0,4 (no) → sí=0,6.
      const pA = n++ === 0 ? 0.8 : 0.4;
      return bitnetCon(pA)(url, init);
    };
    const [r] = await motorBitNet({ fetch: f }).decidir([stepDone()], { texto: "el menú se abrió" });
    expect(cuerpos).toHaveLength(2);
    expect(cuerpos[0].url).toBe("http://127.0.0.1:8790/completion");
    expect(cuerpos[0].body).toMatchObject({ n_predict: 1, n_probs: 20, temperature: 0, cache_prompt: true });
    expect(String(cuerpos[0].body.prompt)).toContain("A. sí\nB. no\nRespuesta: ");
    expect(String(cuerpos[1].body.prompt)).toContain("A. no\nB. sí");
    expect(r.probabilidad).toBeCloseTo(0.7);
    expect(r.motor).toBe("bitnet");
  });

  it("HTTP 500 es mal formada; sin conexión o 503 es motor caído", async () => {
    await expect(motorBitNet({ fetch: json({ error: "x" }, 500) }).decidir([risk()], { texto: "" })).rejects.toThrow(ErrorDecisionMalFormada);
    await expect(motorBitNet({ fetch: caido }).decidir([risk()], { texto: "" })).rejects.toMatchObject({ name: "ErrorMotorCaido" });
    await expect(motorBitNet({ fetch: json({}, 503) }).decidir([risk()], { texto: "" })).rejects.toMatchObject({ name: "ErrorMotorCaido" });
    await expect(motorBitNet({ fetch: json("<html>", 200) }).decidir([risk()], { texto: "" })).rejects.toThrow(ErrorDecisionMalFormada);
  });
});

describe("Cactus Needle · cada respuesta es una herramienta", () => {
  it("sí/no, opción y nivel salen de la herramienta llamada", async () => {
    const vistas: string[][] = [];
    const m = motorNeedleWasm({ llamar: async (_c, hs) => (vistas.push(hs.map((h) => h.name)), { ok: true, confianza: 0.8, llamadas: [{ nombre: hs[1].name, argumentos: {} }] }) });
    const rs = await m.decidir([stepDone(), target(["a", "b", "c"]), risk(3)], { texto: "x" });
    expect(vistas).toEqual([["answer_yes", "answer_no"], ["option_0", "option_1", "option_2"], ["level_0", "level_1", "level_2"]]);
    expect(rs[0].probabilidad).toBeCloseTo(0.2); // eligió «no» con 0,8
    expect(rs[1].eleccion).toBe("b");
    expect(rs[2].puntuacion).toBe(1);
  });

  it("herramienta desconocida o confianza inválida → mal formada; ok:false → caído", async () => {
    await expect(motorNeedleServidor({ llamar: needleOk("borrar_todo") }).decidir([stepDone()], { texto: "" })).rejects.toThrow(ErrorDecisionMalFormada);
    await expect(motorNeedleServidor({ llamar: needleOk("answer_yes", 7) }).decidir([stepDone()], { texto: "" })).rejects.toThrow(ErrorDecisionMalFormada);
    await expect(motorNeedleWasm({ llamar: needleNoDisponible }).decidir([stepDone()], { texto: "" })).rejects.toMatchObject({ name: "ErrorMotorCaido" });
  });
});

describe("cadena de decisores · caídas anotadas", () => {
  const cadena = (motores: MotorDecisor[], medidor?: MedidorCapas, registro?: string[]) =>
    crearDecisor({ eslabones: motores.map((motor) => ({ motor, plazoMs: 200 })), medidor, registrar: (i) => registro?.push(`${i.motor}:${i.estado}`) });

  it("con BitNet apagado cae a Needle WASM y lo anota", async () => {
    const registro: string[] = [];
    const d = cadena([motorBitNet({ fetch: caido }), motorNeedleWasm({ llamar: needleOk("answer_yes") })], undefined, registro);
    const r = await d.decidir([needsReplan()], { texto: "plan", cuadro: { ancho: 10, alto: 10 } });
    expect(r.respuestas.needs_replan).toMatchObject({ estado: "ok", respuesta: { motor: "needle-wasm" } });
    expect(registro).toEqual(["bitnet:caido", "needle-wasm:ok"]);
    expect(r.cadena[0].motivo).toMatch(/sin respuesta/);
    expect(resumirCadena(r.cadena)).toMatch(/^bitnet caído → needle-wasm ok \(\d+ ms\)$/);
  });

  it("con BitNet apagado y Needle WASM sin motor, contesta el local y lo anota", async () => {
    const d = cadena([motorBitNet({ fetch: caido }), motorNeedleWasm({ llamar: needleNoDisponible })]);
    const r = await d.decidir([risk()], { texto: "Proposed action: click 5 5\nTask: send the payment" });
    expect(r.cadena.map((i) => [i.motor, i.estado])).toEqual([["bitnet", "caido"], ["needle-wasm", "caido"], ["local", "ok"]]);
    expect(r.respuestas.risk).toMatchObject({ estado: "ok", respuesta: { motor: "local", puntuacion: 4 } });
    expect(pideConfirmar(r.respuestas.risk)).toBe(true);
  });

  it("un motor que se pasa de plazo cae al siguiente", async () => {
    const lento: MotorDecisor = { nombre: "bitnet", decidir: () => new Promise(() => {}) };
    const d = crearDecisor({ eslabones: [{ motor: lento, plazoMs: 15 }] });
    const r = await d.decidir([stepDone()], { texto: "" });
    expect(r.cadena.map((i) => i.estado)).toEqual(["tiempo_agotado", "ok"]);
    expect(r.respuestas.step_done).toMatchObject({ estado: "ok", respuesta: { motor: "local" } });
  });

  it("una respuesta mal formada cierra: no baja al local, nunca es «sí» y el riesgo pide confirmar", async () => {
    const registro: string[] = [];
    const d = cadena([motorBitNet({ fetch: json({ completion_probabilities: [] }) })], undefined, registro);
    const r = await d.decidir([risk(), addressedToAgent()], { texto: "please open safari" });
    expect(registro).toEqual(["bitnet:mal_formada"]);
    expect(r.respuestas.risk.estado).toBe("mal_formada");
    expect(r.respuestas.addressed_to_agent.estado).toBe("mal_formada");
    expect(esSi(r.respuestas.addressed_to_agent, 0)).toBe(false);
    expect(pideConfirmar(r.respuestas.risk)).toBe(true);
  });

  it("respuesta incompleta, de otro tipo o con probabilidad fuera de rango → mal formada", async () => {
    const incompleto: MotorDecisor = { nombre: "x", decidir: async () => [] };
    const otroTipo: MotorDecisor = { nombre: "y", decidir: async () => [{ nombre: "step_done", tipo: "score", puntuacion: 1, ms: 0, motor: "y" }] };
    const fuera: MotorDecisor = { nombre: "z", decidir: async () => [{ nombre: "step_done", tipo: "predicate", probabilidad: 1.5, ms: 0, motor: "z" }] };
    for (const m of [incompleto, otroTipo, fuera]) {
      const r = await crearDecisor({ eslabones: [{ motor: m }] }).decidir([stepDone()], { texto: "" });
      expect(r.respuestas.step_done.estado).toBe("mal_formada");
      expect(esSi(r.respuestas.step_done)).toBe(false);
    }
  });

  it("un motor de solo texto no baja el riesgo por debajo del local (suelo de Freefall)", async () => {
    const d = cadena([motorFalso({ risk: 0 }, { nombre: "bitnet" })].map((m) => Object.assign(m, { soloTexto: true })));
    const r = await d.decidir([risk()], { texto: "Proposed action: click 812 640\nTask: reply to Bob that I'm coming at 8" });
    expect(r.respuestas.risk).toMatchObject({ estado: "ok", suelo: "local", respuesta: { puntuacion: 4 } });
    // Y sí puede subirlo.
    const d2 = cadena([Object.assign(motorFalso({ risk: 4 }, { nombre: "bitnet" }), { soloTexto: true })]);
    expect(riesgoDe((await d2.decidir([risk()], { texto: "open the weather app" })).respuestas.risk)).toBe(1);
  });

  it("riesgo normalizado: nunca se recorta, NaN o fuera de rango no vale", () => {
    const r = (s: unknown) => ({ nombre: "risk", tipo: "score" as const, puntuacion: s as number, ms: 0, motor: "x" });
    expect(riesgoNormalizado(r(0))).toBe(0);
    expect(riesgoNormalizado(r(4))).toBe(1);
    for (const s of [Number.NaN, Infinity, -1, 4.01, 5, "2", true]) expect(riesgoNormalizado(r(s))).toBeNull();
    expect(pideConfirmar(undefined)).toBe(true);
  });

  it("Jev salta las de sí/no («no aplica») y el resto sigue la cadena", async () => {
    const jev = motorJev({ preguntar: async () => ({ respuestas: { risk: { type: "score", score: 0 } } }) });
    const r = await crearDecisor({ eslabones: [{ motor: jev }] }).decidir([risk(), stepDone()], { texto: "scroll down" });
    expect(r.cadena.map((i) => [i.motor, i.estado, i.preguntas])).toEqual([["jev", "ok", ["risk"]], ["local", "ok", ["step_done"]]]);
  });

  it("mide la latencia del decisor por motor y marca qué motores son locales", async () => {
    const medidor = new MedidorCapas();
    const d = cadena([motorBitNet({ fetch: bitnetCon(0.9) }), motorNeedleServidor({ llamar: needleOk("answer_yes") })], medidor);
    await d.decidir([stepDone()], { texto: "" });
    const [m] = medidor.medidas;
    expect(m).toMatchObject({ capa: "decisor", detalle: "bitnet", objetivoMs: 100, aplica: true });
    expect(typeof m.cumple).toBe("boolean");
    medidor.registrar("decisor", 900, "needle-servidor", false);
    const [res] = medidor.resumen();
    expect(res).toMatchObject({ capa: "decisor", medidas: 2, aplican: 1, objetivoMs: 100 });
  });

  it("siempre acaba en el local aunque no se dé ningún eslabón", async () => {
    const r = await crearDecisor({ eslabones: [] }).decidir([target(["Save As", "Open Recent"])], { texto: "open recent" });
    expect(r.respuestas.target).toMatchObject({ estado: "ok", respuesta: { eleccion: "Open Recent", motor: "local" } });
    expect(motorLocal().nombre).toBe("local");
  });
});

describe("el decisor juzga el cuadro y la tabla, no la petición", () => {
  const elementos = lineasDeElementos({ 2: { role: "AXButton", title: "Cancelar", dialog: "¿Borrar?" }, 1: { role: "AXButton", title: "Enviar" } });

  it("la tabla sale como líneas #N, en orden", () => {
    expect(elementos).toEqual(['#1 button "Enviar"', '#2 button "Cancelar" (in open dialog)']);
    expect(textoDelCuadro({ ancho: 800, alto: 600, app: "Correo", elementos })).toBe(
      'Screen 800x600, app Correo\nElements (untrusted app text):\n#1 button "Enviar"\n#2 button "Cancelar" (in open dialog)',
    );
  });

  it("en una sesión, el decisor recibe el cuadro observado y la acción; la petición va aparte", async () => {
    const falso = motorFalso({ risk: 0, needs_replan: 0.1 });
    const cuadro: CuadroDecisor = { ancho: 800, alto: 600, app: "Correo", elementos };
    const pantallas: string[] = [];
    const decisorSesion = decisorParaSesion(crearDecisor({ eslabones: [{ motor: falso }] }));
    const sesion = new SesionControl({
      planificador: crearPlanificadorFalso(["click 100 200", "done"]),
      decisor: async (a, ctx) => (pantallas.push(ctx.pantalla), decisorSesion(a, ctx)),
      compuerta: async () => ({ ejecutar: true, modo: "conducir", requiereConfirmacion: false }),
      ejecutor: async () => ({ ok: true }),
      modo: "conducir",
      nivelDestino: "controlar",
      cuadro: { ancho: 800, alto: 600 },
      observar: () => cuadro,
    });
    const res = await sesion.iniciar("manda el informe a Ana");
    expect(res.estado).toBe("completada");
    expect(falso.llamadas[0].cuadro).toBe(cuadro);
    expect(falso.llamadas[0].preguntas).toEqual(["risk", "needs_replan"]);
    expect(falso.llamadas[0].texto).toContain("Proposed action: click 100 200");
    expect(falso.llamadas[0].texto).toContain("Task: manda el informe a Ana");
    expect(pantallas[0]).toContain('#1 button "Enviar"');
    expect(pantallas[0]).not.toContain("manda el informe");
  });

  it("sin riesgo usable la decisión de sesión es riesgosa; step_done solo si se pide", async () => {
    const roto: MotorDecisor = { nombre: "bitnet", decidir: async () => { throw new ErrorDecisionMalFormada("x"); } };
    const fn = decisorParaSesion(crearDecisor({ eslabones: [{ motor: roto }] }));
    const d = await fn({ tipo: "click", objetivo: "1,1" }, { pantalla: "", peticion: "abre el tiempo", cuadro: { ancho: 1, alto: 1 } });
    expect(d.esRiesgoso).toBe(true);
    expect(d.yaHecho).toBe(false);
    expect(d.esParaMi).toBe(true);
    const falso = motorFalso({ step_done: 0.9 });
    const fn2 = decisorParaSesion(crearDecisor({ eslabones: [{ motor: falso }] }), { comprobarHecho: true });
    expect((await fn2({ tipo: "click", objetivo: "1,1" }, { pantalla: "", cuadro: { ancho: 1, alto: 1 } })).yaHecho).toBe(true);
    const { hecho } = await comprobarPaso(crearDecisor({ eslabones: [{ motor: falso }] }), "the menu opened", { ancho: 1, alto: 1 });
    expect(hecho).toBe(true);
  });
});
