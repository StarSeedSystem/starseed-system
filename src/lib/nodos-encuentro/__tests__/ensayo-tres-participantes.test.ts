/** Ensayo completo (POT1223J): tres personas en una llamada por el nodo de encuentro real, con el cliente real y sin dobles. */
import { afterEach, describe, expect, it } from "vitest";
import type { SenalLlamada } from "@/lib/llamadas/tipos";
import { crearInvitacionNodo, pedirPase, type InvitacionNodo, type NodoEncuentro } from "../nodos";
import { abrirSobre } from "../sobre";
import { cerrarTodo, entrar, hasta, intentos, montarNodoReal, type Participante } from "./ayuda-nodo-real";

afterEach(async () => {
  expect(await cerrarTodo()).toEqual({ temporizadores: 0, socketsAbiertos: 0, puertosAbiertos: 0 });
});

const SDP = "v=0 candidato-secreto";
const oferta = (de: string, para: string): SenalLlamada => ({ tipo: "senal", de, para, desc: { type: "offer", sdp: `${SDP} ${de}-${para}` } });
const texto = (de: string, t: string): SenalLlamada => ({ tipo: "texto", de, texto: t, en: 1 });

async function invitar(nodo: NodoEncuentro): Promise<InvitacionNodo> {
  const r = await crearInvitacionNodo(nodo, { modo: "solo-nodo" });
  if (!r.ok) throw new Error(r.motivo);
  return r.invitacion;
}

const seVen = (trio: Participante[]) =>
  hasta(() => trio.forEach((p) => expect([p.canal.estado(), p.ids()]).toEqual(["dentro", ["a", "b", "c"]])));

async function entrarTres(invitacion: InvitacionNodo) {
  const trio = ["a", "b", "c"].map((id, i) => entrar(invitacion, id, i));
  await seVen(trio);
  return trio;
}

/** Cada uno manda una oferta a cada otro y un texto a todos; cada cual recibe lo suyo, en orden y nada más. */
async function conversar(trio: Participante[], frase: string) {
  for (const p of trio) p.senales.length = 0;
  for (const p of trio) {
    for (const otro of trio) if (otro !== p) p.canal.enviar(oferta(p.id, otro.id));
    p.canal.enviar(texto(p.id, frase));
  }
  await hasta(() => trio.forEach((p) => expect(p.senales).toHaveLength(4)));
  for (const p of trio) {
    for (const otro of trio.filter((x) => x !== p)) {
      expect(p.senales.filter((s) => s.de === otro.id)).toEqual([oferta(otro.id, p.id), texto(otro.id, frase)]);
    }
  }
}

describe("tres personas por un nodo privado", () => {
  it("se ven, se intercambian señales y el nodo solo ve sobres cifrados", async () => {
    const nodo = await montarNodoReal();
    const invitacion = await invitar(nodo.ficha);
    await conversar(await entrarTres(invitacion), "hola a todos");

    const tramas = nodo.llegado.map((t) => JSON.parse(t) as Record<string, unknown>);
    const sobres = tramas.filter((t) => t.t !== "hola");
    expect(tramas.length - sobres.length).toBe(3);
    for (const s of sobres) expect([s.t, Object.keys(s)]).toEqual(["sob", ["t", "c"]]);
    const claros = ["Persona", "candidato-secreto", "hola a todos", "llc."];
    for (const oculto of [...claros, invitacion.k, nodo.token]) expect(nodo.llegado.join("\n")).not.toContain(oculto);
    // Con la clave de la invitación sí se leen: lo buscado pasó de verdad por el nodo.
    const leido = (await Promise.all(sobres.map((s) => abrirSobre(invitacion.k, invitacion.s, s.c)))).join("\n");
    for (const claro of claros) expect(leido).toContain(claro);
  });

  it("un pase de otra sala y un pase caducado se quedan fuera sin molestar a los tres", async () => {
    const nodo = await montarNodoReal();
    const invitacion = await invitar(nodo.ficha);
    const corto = await pedirPase(nodo.ficha, invitacion.s, 60);
    if (!corto.ok) throw new Error(corto.motivo);
    const trio = await entrarTres(invitacion);
    // El pase corto vale antes de caducar: lo que lo deja fuera después es la hora.
    const puntual = entrar({ ...invitacion, p: corto.pase }, "puntual", 8);
    await hasta(() => expect(puntual.canal.estado()).toBe("dentro"));
    puntual.canal.soltar();
    await seVen(trio);
    const { p: deOtraSala } = await invitar(nodo.ficha);
    nodo.adelantar(62_000);
    for (const pase of [deOtraSala, corto.pase]) {
      const antes = intentos();
      const intrusa = entrar({ ...invitacion, p: pase }, "intrusa", 9);
      await hasta(() => expect(intrusa.canal.estado()).toBe("denegado"));
      await conversar(trio, "seguimos");
      expect([intrusa.ids(), intrusa.senales, intentos() - antes]).toEqual([["intrusa"], [], 1]);
      await seVen(trio);
    }
  });

  it("si el nodo se cae y vuelve, los tres se reconectan y siguen hablando", async () => {
    const nodo = await montarNodoReal();
    const trio = await entrarTres(await invitar(nodo.ficha));
    await nodo.caer();
    await hasta(() => trio.forEach((p) => expect(p.canal.estado()).toBe("reconectando")));
    trio[1].canal.publicar({ ...trio[1].meta, camara: true }); // solo se sabrá si vuelve a presentarse
    await hasta(() => expect(intentos()).toBe(6)); // cada uno ya probó una vez con el nodo apagado
    await nodo.volver();
    await seVen(trio);
    await hasta(() => trio.forEach((p) => expect(p.canal.presencia()[1].camara).toBe(true)));
    await conversar(trio, "ya volvimos");
  });
});

describe("tres personas por un nodo público", () => {
  it("el pase se pide sin token; en uno privado, un token que no es el suyo no sirve", async () => {
    const publico = await montarNodoReal("publico");
    expect(publico.ficha.token).toBeUndefined();
    await conversar(await entrarTres(await invitar(publico.ficha)), "abierto");
    const { ficha, token } = await montarNodoReal();
    await expect(invitar({ ...ficha, token: `${token}x` })).rejects.toThrow("El nodo no aceptó el token.");
  });

  it("si se reinicia, los pases viejos mueren (contrato §2): hace falta una invitación nueva", async () => {
    const nodo = await montarNodoReal("publico");
    const trio = await entrarTres(await invitar(nodo.ficha));
    await nodo.caer();
    await nodo.volver();
    await hasta(() => trio.forEach((p) => expect(p.canal.estado()).toBe("denegado")));
    await conversar(await entrarTres(await invitar(nodo.ficha)), "de nuevo");
  });
});
