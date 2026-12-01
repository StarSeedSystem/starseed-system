# Agent Reach · uso en StarSeed OS

> Skill de **solo lectura** para que el enjambre y Astraura lean contenido externo
> (web, YouTube, GitHub) sin iniciar sesión y sin gastar créditos. Copia de
> Panniantong/Agent-Reach v1.6.0 (MIT, ver `LICENSE`). Las instrucciones completas
> del programa están en `SKILL.md`; este README explica **cómo lo usa StarSeed**.

## Qué hace y qué no

- **Hace:** buscar en la web, leer una página, sacar la transcripción de un video de
  YouTube y leer repos o archivos públicos de GitHub. Lo mecánico va a la flota
  gratuita; Agent Reach no consume cuotas de modelos.
- **No hace:** publicar, comentar, dar "me gusta", enviar mensajes ni iniciar sesión
  por nadie. Un fallo de red no significa «la plataforma pide login».

## Regla de oro: canales sin sesión (R1)

En StarSeed solo se activan los canales **públicos**. Reddit, X/Twitter, LinkedIn,
Facebook, Instagram, Xiaohongshu, Boss y Xueqiu quedan **apagados** aunque el
programa los ofrezca: un canal con sesión devuelve `NEED_LOGIN_BLOQUEADO` y el
agente sigue con la web pública. Nunca se piden contraseñas, cookies ni tokens.

## Capacidades que usa el enjambre

| id del proxy | orden del CLI | entrada |
|---|---|---|
| `web-search` | `agent-reach web search <q> --limit <n>` | texto `q` |
| `read-web` | `agent-reach read <url>` | URL `http(s)` pública |
| `youtube-transcript` | `agent-reach youtube subtitle <url>` | URL de YouTube |
| `github-read` | `agent-reach github read <dueño/repo>` | referencia o URL |
| `health` | `agent-reach version` | — |

La fuente única de los ids y de la validación es
`src/lib/integrations/agent-reach-comandos.ts`; el cliente es
`src/lib/integrations/clients/agent-reach.ts`; la ruta que ejecuta el CLI es
`src/app/api/agent-reach/[capability]/route.ts`.

## Cómo lo usa el enjambre (no llames al CLI desde el navegador)

### 1. Cliente tipado (navegador / Astraura)

```ts
import { web_search, read_web, read_youtube, read_github } from "@/lib/integrations/clients/agent-reach";

const busqueda = await web_search({ id: "agent-reach", nombre: "Agent Reach", activa: true } as never,
  { q: "geometría sagrada φ", limit: 5 });
const pagina = await read_web({} as never, { url: "https://ejemplo.org/articulo" });
```

El cliente habla siempre con `/api/agent-reach/<capacidad>`; si el binario no está
en la neurona, degrada con `{ ok: false }` y **nunca lanza**.

### 2. Proxy local (depuración con `STARSEED_LOCAL=1`)

```bash
curl -s -X POST http://localhost:9002/api/agent-reach/web-search \
  -H "Content-Type: application/json" \
  -d '{"q":"flor de la vida","limit":3}'
```

`/api/mando/*` y estas rutas de neurona son **solo locales**: en producción
responden 404 y jamás devuelven claves ni rutas del disco.

### 3. CLI directo (solo en la neurona, para diagnóstico)

```bash
agent-reach web search "solido platónico" --limit 3
agent-reach youtube subtitle "https://www.youtube.com/watch?v=…"
agent-reach github read "Panniantong/Agent-Reach"
```

## Ejemplo completo: investigar una fuente

1. Pegas una URL de YouTube. El agente pide `youtube-transcript`.
2. Si llega `ok: true`, lee `content` y cita la fuente (`url` de cada `item`).
3. Si llega `NEED_SETUP`, instala con la pista de `HINT_INSTALACION`.
4. Si llega `UPSTREAM_BROKEN`, `RATE_LIMITED` o `TIMEOUT`, releva a otra fuente
   gratuita; no reintentes en bucle ni cambies de cuenta.

## Errores y relevo

| código | qué hace el enjambre |
|---|---|
| `NEED_SETUP` | muestra la orden de `uv tool install` (nunca pip ni npx) |
| `NEED_LOGIN` | conserva lo leído y avisa; no inicia sesión |
| `UPSTREAM_BROKEN` / `TIMEOUT` | releva a otra fuente, sin bucle |
| `RATE_LIMITED` | espera `retry_after_seconds` |
| `PLATFORM_BLOCKED` | para y deja que la persona resuelva en la web oficial |
| `NOT_FOUND` / `BAD_INPUT` | corrige el enlace o los argumentos |

## Instalación (una vez por neurona)

```bash
uv tool install https://github.com/Panniantong/Agent-Reach/releases/latest/download/agent-reach.zip
agent-reach version
```

Queda en `~/.local/bin/agent-reach`. El paquete «agent-reach» de PyPI **no** es este
proyecto: no uses `pip` ni `npx`. La ruta del binario se puede forzar con
`STARSEED_AGENT_REACH_BIN` (solo el nombre de la variable, nunca la clave).

## Seguridad

- Solo lectura: nunca se publica, comenta ni se inicia sesión por otra persona.
- Nada de claves, cookies ni rutas del disco en respuestas, informes ni logs.
- Se rechazan URLs `file:`, con credenciales y hosts locales, privados o de
  metadatos (bloqueo de SSRF en `agent-reach-comandos.ts`).
- Los ids llegan del cliente y se validan contra una tabla cerrada; una capacidad
  desconocida es `DESCONOCIDA` y no lanza ningún proceso.

## Archivos de la skill

- `SKILL.md` — instrucciones completas del programa (v1.6.0).
- `references/` — sesiones, capacidades y mantenimiento.
- `README.md` — este contrato de uso para StarSeed OS.
- `LICENSE` — MIT de Agent Eyes.
