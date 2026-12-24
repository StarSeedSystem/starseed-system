// Preguntas a la IA del nodo (servidor compatible con OpenAI en la propia máquina). Una a la vez: es un nodo pequeño.
import { randomUUID } from "node:crypto";
import { ErrorNodo } from "./error.mjs";

const letras = (m) => m.reduce((n, x) => n + (typeof x.content === "string" ? x.content.length : 0), 0);

export function crearIa({ url, modelos, medidor, tarifa, fetch: pedir = globalThis.fetch }) {
  let ocupada = false;
  return {
    modelos,
    async preguntar(cuenta, { modelo, mensajes, maximo = 512 }) {
      if (!url) throw new ErrorNodo(404, "este nodo no ofrece IA");
      if (!modelos.includes(modelo)) throw new ErrorNodo(400, "ese modelo no está en este nodo");
      if (!Array.isArray(mensajes) || !mensajes.length || mensajes.length > 100 || !mensajes.every((m) => ["system", "user", "assistant"].includes(m?.role) && typeof m.content === "string")) throw new ErrorNodo(400, "mensajes no válidos");
      if (letras(mensajes) > 24_000) throw new ErrorNodo(413, "la conversación es demasiado larga para este nodo");
      if (!Number.isInteger(maximo) || maximo < 1 || maximo > 2048) throw new ErrorNodo(400, "largo de respuesta no válido");
      if (ocupada) throw new ErrorNodo(429, "la IA del nodo está respondiendo a otra pregunta");
      ocupada = true;
      try {
        const t = tarifa().iaMilTokens / 1000;
        // Ningún idioma pasa de un token por letra: el máximo apartado siempre alcanza.
        return await medidor.suelto(cuenta, "ia", (letras(mensajes) + mensajes.length * 8 + maximo) * t, `ia:${randomUUID()}`, async () => {
          const r = await pedir(`${url}/v1/chat/completions`, {
            method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(300_000),
            body: JSON.stringify({ model: modelo, messages: mensajes.map(({ role, content }) => ({ role, content })), max_tokens: maximo, stream: false }),
          }).catch(() => null);
          if (!r?.ok) throw new ErrorNodo(502, "la IA del nodo no respondió; no se te cobró nada");
          const c = await r.json();
          const texto = c.choices?.[0]?.message?.content ?? "";
          const tokens = c.usage?.total_tokens ?? Math.ceil((letras(mensajes) + texto.length) / 4);
          return { texto, tokens, modelo: c.model ?? modelo, gasto: tokens * t };
        });
      } finally {
        ocupada = false;
      }
    },
  };
}
