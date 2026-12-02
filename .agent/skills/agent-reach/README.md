# Agent Reach · skill del enjambre

Acceso de **solo lectura** a contenido público de la web para los agentes de StarSeed OS.
La skill viene de [Panniantong/Agent-Reach](https://github.com/Panniantong/Agent-Reach)
(v1.6.0, MIT). El contrato que lee el modelo está en [`SKILL.md`](SKILL.md); este README
explica cómo la usa el enjambre dentro del OS y trae un ejemplo listo para copiar.

## Qué es y qué no es

- **Sí:** buscar en la web, leer una página, leer un repo público de GitHub, sacar los
  subtítulos de un vídeo de YouTube y buscar en Bilibili. Devuelve un objeto JSON con
  `ok`, `items` y, si falla, `error.code` + `error.hint`.
- **No:** publicar, comentar, dar «me gusta», mandar mensajes ni iniciar sesión por nadie.
- **Nunca** pide, imprime ni guarda claves, cookies o contraseñas. Si un canal necesita
  sesión, se apaga (regla R1) y el agente sigue con las fuentes públicas.

## Instalación en la neurona

```bash
uv tool install https://github.com/Panniantong/Agent-Reach/releases/latest/download/agent-reach.zip
agent-reach setup
agent-reach channels
```

El binario se resuelve sin adivinar: `STARSEED_AGENT_REACH_BIN`, `~/.local/bin/agent-reach`,
`/usr/local/bin/agent-reach` o `which agent-reach`. **No** instales el paquete `agent-reach`
de PyPI (es otro proyecto) y no uses `pip install` ni `npx`.

## Cómo lo usa el enjambre

Hay dos caminos, y el agente elige el primero que tenga:

1. **Proxy local del OS** — `POST /api/agent-reach/<capacidad>`. Exige sesión de Supabase o
   `STARSEED_LOCAL=1` en la neurona, resuelve el binario y ejecuta el CLI sin shell. Si el
   binario no está, degrada con `ok:false` y la pista de instalación; en Vercel no rompe.
2. **CLI directo** — solo en la neurona, para pruebas manuales. El navegador nunca llama al
   CLI externo: siempre pasa por el proxy propio.

Capacidades que acepta el proxy (ids exactos en
[`agent-reach-comandos.ts`](../../../src/lib/integrations/agent-reach-comandos.ts)):

| capacidad | entrada | ejemplo de cuerpo |
|---|---|---|
| `web-search` | `q`, `limit` 1–20 | `{"q":"arquitectura hexagonal","limit":5}` |
| `read-web` | `url` pública | `{"url":"https://example.org/a"}` |
| `youtube-transcript` | `url` de YouTube | `{"url":"https://youtu.be/x"}` |
| `github-read` | `url` o `repo` | `{"repo":"Panniantong/Agent-Reach"}` |
| `bilibili` | `q` | `{"q":"música"}` |
| `health` | — (GET) | — |

Los canales con sesión (`reddit`, `twitter`, `linkedin`, `facebook`, `instagram`,
`xiaohongshu`, `boss`, `xueqiu`) devuelven `NEED_LOGIN_BLOQUEADO` salvo que se encienda
`STARSEED_AGENT_REACH_LOGIN=1`. **Los agentes de alcance no los encienden nunca.**

## Ejemplo de uso

Buscar en la web desde un agente que ya tiene sesión (o `STARSEED_LOCAL=1` en la neurona):

```bash
curl -sS -X POST http://localhost:9002/api/agent-reach/web-search \
  -H "Authorization: Bearer $STARSEED_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"q":"geometría sagrada en interfaces","limit":5}'
```

La respuesta trae `ok`, `content` en Markdown y `items` con `title`, `url`, `author`,
`published_at` y `text`. El agente cita siempre la `url` de cada fuente.

El mismo trabajo con el CLI, útil para comprobar la neurona a mano:

```bash
agent-reach web search "geometría sagrada en interfaces" --limit 5
agent-reach read https://example.org/articulo
agent-reach youtube subtitle https://youtu.be/VIDEO
agent-reach github read Panniantong/Agent-Reach
```

Desde código de Astraura no se llama al CLI: se usa el cliente tipado, que pasa por el proxy.

```ts
import { webSearch, readWeb } from "@/ai/astraura/integrations/agent-reach";

const busqueda = await webSearch("patrones armónicos", 5);
if (busqueda.ok) console.log(busqueda.content);

const pagina = await readWeb("https://example.org/articulo");
```

## Errores y relevo

| `error.code` | Qué hace el agente |
|---|---|
| `NEED_SETUP` | Pide instalar/actualizar Agent Reach; no inventa resultados |
| `NEED_LOGIN` / `NEED_LOGIN_BLOQUEADO` | Deja lo público ya leído y sigue sin sesión (R1) |
| `RATE_LIMITED` | Espera `retry_after_seconds`; no cambia de backend ni reintenta en bucle |
| `PLATFORM_BLOCKED` | Se detiene; la persona resuelve la verificación en la página oficial |
| `TIMEOUT` / `BUSY` | Releva a otra fuente o lo intenta más tarde, sin abrir ventanas |
| `UPSTREAM_BROKEN` | Dice qué plataforma falla y por qué, sin nombrar herramientas internas |
| `NOT_FOUND` / `BAD_INPUT` | Revisa el enlace o los argumentos antes de repetir |

Un `429` del proxy significa demasiadas lecturas seguidas (límite 30 por minuto): el agente
espera y releva. Un `401` significa que falta la sesión.

## Seguridad

- Solo `http` y `https`; se rechazan `localhost`, rangos privados, metadatos de nube,
  credenciales en la URL y argumentos que empiezan por guion (bloqueo de SSRF).
- Las claves viven solo en archivos de entorno (`~/.starseed/env`, `~/.hermes/.env`); aquí
  se nombran variables, nunca valores. Este documento no contiene secretos.
- Las rutas `/api/mando/*` son locales (404 en producción); este proxy tampoco devuelve
  claves ni rutas del disco.

## Verificación

```bash
npx vitest run src/lib/integrations/__tests__/agent-reach-skill-doc.test.ts
```

Mantenimiento, sesiones y alcance por canal: [`references/`](references/).
