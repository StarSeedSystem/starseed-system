/**
 * scripts/firma-puente-cliente.lib.mjs (PNT1222A · 2026-12-23)
 * ─────────────────────────────────────────────────────────────────────────────
 * Firma del puente local de una neurona, lado CLIENTE. El puente de la Mac es un `.mjs` y no
 * puede importar TypeScript: por eso el algoritmo de `src/lib/neurons/firma-puente.ts` se repite
 * aquí, y solo aquí. `src/lib/__tests__/firma-puente-cliente.test.ts` firma con este módulo y
 * verifica con el del servidor, para que no se separen nunca.
 *
 * Firma = HMAC-SHA256 hexadecimal de `${t}.${ruta}.${neuronId}.${sha256(cuerpo)}`, con `t` en
 * segundos enteros desde 1970. El servidor la acepta durante 300 s.
 *
 * Cómo se usa sin que el servidor la rechace:
 *  - El cuerpo que se firma es la MISMA cadena que viaja. Haz `JSON.stringify(x)` una sola vez,
 *    firma esa cadena y envía esa cadena. Sin cuerpo, firma la cadena vacía.
 *  - `ruta` es el pathname con sus parámetros tal como lo ve el servidor (`/api/x?y=1`), sin
 *    dominio ni `#`. Lo más seguro: `const u = new URL(destino)` y `u.pathname + u.search`.
 *
 *      const cuerpo = JSON.stringify(datos);
 *      const firma = cabecerasFirmaPuente({ neuronId, ruta: u.pathname + u.search, cuerpo, secreto });
 *      if (!firma) return; // sin clave o neurona no válida: no se envía
 *      await fetch(u, { method: "POST", headers: { "content-type": "application/json", ...firma }, body: cuerpo });
 *
 * Seguridad: módulo puro, sin red, disco ni registros. El secreto lo pasa quien llama (leído de
 * `process.env.SUPABASE_SERVICE_ROLE_KEY`), solo sirve para firmar y nunca sale en el resultado.
 */
import { createHash, createHmac } from "node:crypto";

/** Igual que en el servidor: sin puntos, porque el punto separa los campos que se firman. */
const NEURONA_VALIDA = /^[A-Za-z0-9_-]{1,128}$/;

/**
 * Cabeceras que firman una petición del puente, o `null` si no se puede firmar.
 *
 * @param {object} datos
 * @param {string} datos.neuronId — neurona que firma.
 * @param {string} datos.ruta — pathname con sus parámetros, sin dominio.
 * @param {string | Uint8Array} datos.cuerpo — cuerpo exacto que viaja; cadena vacía si no hay.
 * @param {string | null | undefined} datos.secreto — clave con la que se firma.
 * @param {number} [datos.ahoraMs] — instante actual en milisegundos; por defecto, ahora.
 * @returns {{ "x-starseed-neurona": string, "x-starseed-t": string, "x-starseed-firma": string } | null}
 */
export function cabecerasFirmaPuente({ neuronId, ruta, cuerpo, secreto, ahoraMs = Date.now() }) {
  if (!secreto || !NEURONA_VALIDA.test(neuronId)) return null;
  const t = Math.floor(ahoraMs / 1000);
  const huella = createHash("sha256").update(cuerpo).digest("hex");
  const firma = createHmac("sha256", secreto).update(`${t}.${ruta}.${neuronId}.${huella}`).digest("hex");
  return { "x-starseed-neurona": neuronId, "x-starseed-t": String(t), "x-starseed-firma": firma };
}
