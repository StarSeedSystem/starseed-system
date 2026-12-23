# Protocolo de sesión del control directo (FFS1221-21) · actualización 1222

Contrato de mensajes para web, app nativa, otras neuronas y MCP: tipos cerrados,
versión, `leerMensaje(v)` que sanea y nunca lanza, `escribirMensaje`,
resultados y errores con código.

**Decisión tomada:** no se copia el protocolo v1 de Freefall byte a byte; el canal
entre neuronas sigue siendo el control remoto firmado de StarSeed y este contrato
viaja dentro.

**Atribución:** Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar).

---

## 1. Versión y principios

| Campo | Valor |
|-------|-------|
| `PROTOCOLO_VERSION` | 1 |
| `PROTOCOLO_VERSION_MAX` | 1 |
| Transporte | WebSocket (canal remoto firmado de StarSeed) / loopback (misma neurona) / stdio (MCP) |
| Codificación | JSON (UTF-8) |
| Límite de payload | 1 MB |
| Límite de texto en `input.text.append` | 100 000 caracteres |
| Límite de órdenes en `computer.commands` | 200 por lote |

**Reglas de validación:**
- Versión desconocida → `unknown_version`
- Tipo desconocido → `unknown_type`
- Campo extra en la raíz → `extra_field`
- Payload demasiado grande → `payload_too_large`
- Payload inválido para el tipo → `invalid_payload`
- Prueba de propietario faltante → `owner_proof_missing`
- Prueba de propietario inválida → `owner_proof_invalid`

---

## 2. Cabecera común

Todos los mensajes llevan:

```json
{
  "v": 1,
  "tipo": "session.create",
  "id": "msg-<timestamp>-<random>",
  "sesion": "sesion-123",
  "ts": 1700000000000,
  "propietario": { "algoritmo": "hmac-sha256", "firma": "...", "nonce": "...", "ts": 1700000000000 },
  "payload": { ... }
}
```

- `v`: versión del protocolo (entero).
- `tipo`: uno de los tipos cerrados (ver §3).
- `id`: identificador único del mensaje (para deduplicación y trazas).
- `sesion`: id de la sesión de control (opcional, según tipo).
- `ts`: timestamp en ms (epoch).
- `propietario`: prueba HMAC opcional (ver §5).
- `payload`: cuerpo tipado según `tipo`.

---

## 3. Tipos de mensaje (cerrados)

| Tipo | Dirección | Descripción |
|------|-----------|-------------|
| `session.create` | cliente → cerebro | Abre una sesión de control. |
| `session.created` | cerebro → cliente | Confirma sesión creada y capacidades. |
| `input.text.append` | cliente → cerebro | Añade texto (teclado, voz, pegado, instantánea). |
| `computer.commands` | cerebro → cliente | Lote de órdenes del planificador. |
| `computer.command.results` | cliente → cerebro | Resultados de ejecución de órdenes. |
| `client.state` | cliente → cerebro | Estado del cliente (foco, app, cuadro). |
| `media.frame.meta` | cliente → cerebro | Metadatos de cuadro de captura. |
| `safety.started` | cerebro → cliente | Inicio de revisión de seguridad. |
| `safety.finished` | cerebro → cliente | Fin de revisión de seguridad. |
| `error` | ambos | Error del protocolo con código. |
| `wire.gate` | cerebro → cliente | Desafío HMAC (equivalente a WireGate). |
| `wire.sink` | cliente → cerebro | Respuesta HMAC (equivalente a WireSink). |
| `stop` | quien dirige → neurona | Para la sesión. Sin compuerta, sin permiso y sin rechazo por su payload. |
| `set_mode` | quien dirige → neurona | Cambia el modo. Conducir exige el `permiso` de la persona. |
| `observe` | quien dirige → neurona | Pide el estado; se contesta con `client.state`. |
| `task_status` | quien dirige → neurona | Estado de una tarea (sin `tareaId`, la que esté en curso). |
| `tasks` | quien dirige → neurona | Lista de tareas. |
| `point` | quien dirige → neurona | Señala sin pulsar, por descripción o por coordenadas. |
| `decide` | quien dirige → neurona | Pregunta al decisor de riesgo de la neurona. |
| `control.result` | neurona → quien dirige | Respuesta a los mensajes de control sin respuesta propia. |

---

## 4. Payloads por tipo

### 4.1 `session.create`

```json
{
  "modo": "ensayo" | "guia" | "fondo" | "conducir",
  "nivelDestino": "observar" | "controlar" | "pleno",
  "destino": "os" | "neurona-propia" | "otra-neurona",
  "neuronaDestino": "neurona-abc",
  "dispositivoId": "device-xyz",
  "cuadro": { "ancho": 1280, "alto": 800 },
  "espacio": "pixels" | "norm1000",
  "plataforma": "web",
  "app": "StarSeed OS",
  "idioma": "es",
  "limites": { "turnos": 6, "segundos": 120, "tokens": 4800 }
}
```

### 4.2 `session.created`

```json
{
  "sesion": "sesion-123",
  "capacidades": {
    "plataforma": "web",
    "captura": true,
    "puertaNativa": false,
    "audio": true,
    "tinta": true,
    "multiPantalla": false,
    "modoConducir": true,
    "versionProtocolo": 1
  },
  "advertencias": ["puerta nativa no disponible"]
}
```

### 4.3 `input.text.append`

```json
{
  "texto": "baja un poco",
  "fuente": "voz",
  "timestamp": 1700000001000
}
```

### 4.4 `computer.commands`

```json
{
  "ordenes": [
    { "id": "ord-1", "verbo": "scroll", "args": { "x": 500, "y": 300, "dx": 0, "dy": -400 }, "raw": "scroll 500 300 0 -400" },
    { "id": "ord-2", "verbo": "done", "args": { "text": "listo" }, "raw": "done \"listo\"" }
  ],
  "turno": 1
}
```

### 4.5 `computer.command.results`

```json
{
  "resultados": [
    { "id": "ord-1", "ok": true, "via": "dom-click", "tiempos": { "observacion": 2, "transporte": 1, "inferencia": 45, "envio": 0, "respuesta": 3, "retorno": 12 } },
    { "id": "ord-2", "ok": true, "via": "none" }
  ],
  "turno": 1
}
```

### 4.6 `client.state`

```json
{
  "foco": { "role": "AXTextField", "x": 100, "y": 200, "value": "hola" },
  "app": "StarSeed OS",
  "cuadro": { "ancho": 1280, "alto": 800 },
  "elementos": 42,
  "recortada": false
}
```

### 4.7 `media.frame.meta`

```json
{
  "ancho": 1280,
  "alto": 800,
  "formato": "jpeg",
  "calidad": 70,
  "ts": 1700000002000,
  "privacidad": "completa"
}
```

### 4.8 `safety.started`

```json
{
  "ordenId": "ord-5",
  "verbo": "type",
  "riesgo": 0.85
}
```

### 4.9 `safety.finished`

```json
{
  "ordenId": "ord-5",
  "veredicto": "confirmar",
  "motivo": "Escribe en un campo de texto; riesgo 0.85 ≥ umbral 0.6"
}
```

### 4.10 `error`

```json
{
  "codigo": "unknown_version",
  "mensaje": "Versión de protocolo no soportada: 2",
  "detalle": { "versionRecibida": 2, "versionMaxima": 1 }
}
```

### 4.11 `wire.gate`

```json
{
  "desafio": "challenge-random-123"
}
```

### 4.12 `wire.sink`

```json
{
  "respuesta": "hmac-sha256-firma-hex"
}
```

### 4.13 Mensajes de control (FFM1222A)

Los usa el servidor MCP (`scripts/puente/mcp_control_directo.py`). «Quien dirige» es el lado que pide; la neurona
decide con su compuerta y su sesión de siempre.

| Tipo | Payload | Se contesta con |
|------|---------|-----------------|
| `stop` | `{ "razon"?: "…" }` (se recorta a 200) | `control.result` |
| `set_mode` | `{ "modo": "ensayo" \| "guia" \| "fondo" \| "conducir", "permiso"?: "<id>" }` | `control.result` |
| `observe` | `{}` | `client.state` |
| `task_status` | `{ "tareaId"?: "…" }` | `control.result` |
| `tasks` | `{ "filtro"?: "activas" \| "completadas" \| "todas" }` | `control.result` |
| `point` | `{ "instruccion": "…" }` o `{ "x": 10, "y": 20 }`, nunca las dos cosas | `control.result` |
| `decide` | `{ "texto": "…", "niveles"?: 2..10 }` | `control.result` |

`control.result`: `{ "respondeA": "<id del mensaje>", "ok": true, "motivo"?: "…", "datos"?: { … } }`.

- **Parar siempre funciona:** un `stop` sin payload, o con uno mal formado, se lee como `{}`. No pasa por la compuerta.
- **Conducir:** sin `permiso` se rechaza con `permission_required`. `permiso` es el id del permiso que la persona dio en su
  neurona. La neurona lo comprueba contra los suyos: que el campo venga lleno no basta.
- **Quién lo pide:** el servidor MCP nunca acepta ese permiso como argumento de quien le llama. Lo lee del puente.
- **`act`** viaja como `computer.commands` con una sola orden y se contesta con `computer.command.results`.
- **`run_task`** abre con `session.create` y manda la petición con `input.text.append`; la neurona la acusa con `control.result`.

---

## 5. Prueba de propietario (HMAC)

Equivalente a `WireGate` / `WireSink` de Freefall v1.

- Algoritmo: `hmac-sha256`.
- El cerebro envía `wire.gate` con un `desafio` (nonce aleatorio).
- El cliente responde con `wire.sink` que contiene `HMAC(secreto, nonce|ts|desafio)`.
- El secreto se deriva de la sesión de la cuenta (clave compartida, nunca viaja por red).
- `ts` protege contra replay (ventana de 60 s).
- Si falla: la sesión se cierra con `error` (`owner_proof_invalid`).

---

## 6. Tabla de equivalencias con Freefall v1

| Mensaje Freefall v1 | Equivalente en StarSeed | Estado | Motivo / Notas |
|---------------------|------------------------|--------|----------------|
| `session.create` | `session.create` | **igual** | Mismos campos semánticos; añadidos `limites`, `plataforma`, `app`, `idioma`. |
| `session.created` | `session.created` | **igual** | Añadido `capacidades` (estructura rica) y `advertencias`. |
| `input.text.append` | `input.text.append` | **igual** | Añadido `fuente` (teclado/voz/pegado/instantánea) y `timestamp`. |
| `computer.commands` | `computer.commands` | **igual** | Órdenes con `id` para deduplicación; `raw` para traza. |
| `computer.command.results` | `computer.command.results` | **igual** | Añadido `via` (Freefall: `observed-via`), `tiempos` (seis relojes), `codigo`/`motivo` tipados. |
| `client.state` | `client.state` | **igual** | Campos equivalentes; `foco` tipado, `elementos` como contador. |
| `media.frame.meta` | `media.frame.meta` | **igual** | Añadido `privacidad` (completa/apps-excluidas/solo-app/con-companero). |
| `safety.started` | `safety.started` | **igual** | Mismos campos; `riesgo` en 0..1. |
| `safety.finished` | `safety.finished` | **igual** | `veredicto` con valores de la compuerta de StarSeed (`permitir`/`confirmar`/`denegar`/`parar`/`pausar`). |
| `error` | `error` | **igual** | Códigos propios de StarSeed (ver §1); `detalle` opcional para depuración. |
| `wire.gate` | `wire.gate` | **igual** | Mismo propósito (desafío HMAC); campo `desafio` en lugar de `challenge`. |
| `wire.sink` | `wire.sink` | **igual** | Mismo propósito (respuesta HMAC); campo `respuesta` en lugar de `response`. |
| `session.close` | — | **no aplica** | En StarSeed la sesión termina por estado final (`done`, `stopped`, `error`…); no hay mensaje explícito de cierre. |
| `heartbeat` / `ping` | — | **no aplica** | El transporte (WebSocket firmado) lleva su propio keep-alive; el protocolo no define ping. |
| `capabilities` / `client.capabilities` | `session.created.capacidades` | **fusionado** | Las capacidades se envían una vez en `session.created`, no como mensaje aparte. |
| `media.frame` (binario) | — | **no aplica** | El cuadro viaja por canal binario aparte (WebSocket binary / datachannel); este protocolo solo lleva metadatos (`media.frame.meta`). |
| `input.audio` (binario) | — | **no aplica** | Audio viaja por canal binario; `input.text.append` con `fuente: "voz"` lleva la transcripción. |
| `computer.command` (singular) | `computer.commands` (lote) | **agrupado** | Freefall v1 envía órdenes sueltas; StarSeed agrupa en lotes por turno para atomicidad y deduplicación. |
| `computer.command.result` (singular) | `computer.command.results` (lote) | **agrupado** | Mismo motivo: lote por turno. |
| `session.reconnect` | — | **no aplica** | La reconexión la gestiona el transporte (WebSocket firmado con reintentos 0,5/1/2/4/8 s); el protocolo no define mensaje. |
| `session.resume` | — | **no aplica** | La reanudación tras pausa es interna a la sesión (`reanudar()` en `SesionControl`); no hay mensaje de red. |
| `config.update` | — | **no aplica** | Los ajustes viajan por `settings-sync` (Supabase Realtime), no por este protocolo. |
| `auth.challenge` / `auth.response` | `wire.gate` / `wire.sink` | **renombrado** | Freefall usa `auth.*`; StarSeed usa `wire.*` para evitar confusión con auth de Supabase. |
| `metrics` / `telemetry` | — | **no aplica** | Telemetría local (JSONL cifrado) no sale por este canal; `registro.ts` la gestiona. |

---

## 7. Flujo típico

```mermaid
sequenceDiagram
    participant Cliente
    participant Cerebro
    Cliente->>Cerebro: session.create { modo, destino, ... }
    Cerebro->>Cliente: wire.gate { desafio }
    Cliente->>Cerebro: wire.sink { respuesta }
    Cerebro->>Cliente: session.created { sesion, capacidades }
    loop Turnos
        Cliente->>Cerebro: input.text.append { texto, fuente }
        Cerebro->>Cliente: safety.started { ordenId, riesgo }
        Cerebro->>Cliente: safety.finished { veredicto }
        Cerebro->>Cliente: computer.commands { ordenes[], turno }
        Cliente->>Cerebro: computer.command.results { resultados[], turno }
        Cliente->>Cerebro: client.state { foco, app, ... }
        Cliente->>Cerebro: media.frame.meta { ancho, alto, ... }
    end
    Cerebro->>Cliente: error { codigo: "done", ... }  (o stopped, asked, etc.)
```

---

## 8. API exportada (`src/lib/control-directo/protocolo.ts`)

| Exportación | Tipo | Descripción |
|-------------|------|-------------|
| `PROTOCOLO_VERSION` | `number` | Versión actual (1). |
| `PROTOCOLO_VERSION_MAX` | `number` | Versión máxima soportada (1). |
| `TipoMensajeProtocolo` | `type` | Unión de todos los tipos válidos. |
| `CodigoErrorProtocolo` | `type` | Unión de todos los códigos de error. |
| `ErrorProtocolo` | `interface` | Estructura de error con código, mensaje, detalle. |
| `MensajeProtocolo` | `type` | Unión discriminada de todos los mensajes. |
| `CapacidadesCliente` | `interface` | Capacidades que declara el cliente. |
| `ResultadoLectura` | `type` | `{ ok: true, mensaje } \| { ok: false, error }`. |
| `leerMensaje(dato)` | `function` | Sanea, valida y tipa; **nunca lanza**. |
| `escribirMensaje(tipo, payload, opciones?)` | `function` | Construye mensaje válido con cabecera. |
| `crearErrorProtocolo(codigo, mensaje, detalle?)` | `function` | Crea `ErrorProtocolo`. |
| `escribirError(codigo, mensaje, opciones?)` | `function` | Crea mensaje `error` listo para enviar. |
| `generarPruebaPropietario(secreto, datos)` | `async function` | Genera HMAC (Web Crypto API). |
| `verificarPruebaPropietario(secreto, prueba, datos)` | `async function` | Verifica HMAC. |

---

## 9. Tests de aceptación (vitest)

Archivo: `src/lib/control-directo/__tests__/protocolo-1222.test.ts`

Cubren:
- Ida y vuelta de todos los tipos (`leerMensaje(escribirMensaje(...))`).
- Versión desconocida → `unknown_version`.
- Tipo desconocido → `unknown_type`.
- Campo extra en raíz → `extra_field`.
- Texto gigante en `input.text.append` → `payload_too_large`.
- Tipo ajeno en payload → `invalid_payload`.
- Prueba de propietario faltante/inválida → `owner_proof_missing` / `owner_proof_invalid`.
- Tabla de equivalencias: cada id de Freefall v1 tiene su fila en §6.
- Mensajes de control (§4.13): ida y vuelta, `stop` que no se pierde y conducir sin permiso → `permission_required`.

---

## 10. Vectores portados y omitidos

| Vector Freefall | Estado | Motivo |
|-----------------|--------|--------|
| `clients/brain/lines/tests/fixtures/lines_cases.json` (gramática) | Portado | Ya en `gramatica-1221.test.ts` vía `paridad-freefall-1221.json`. |
| `brain/loop.py` (bucle) | Portado | Ya en `SesionControl`. |
| `safety/gate.py` (compuerta) | Portado | Ya en `compuerta.ts` y familia. |
| `protocol/v1/*.py` (mensajes) | **Portado parcialmente** | Tipos y validaciones en `protocolo.ts`; transporte binario y reconexión **omitidos** (gestionados por capa inferior). |
| `protocol/v1/wire.py` (WireGate/WireSink) | Portado | `wire.gate` / `wire.sink` con HMAC SHA-256. |
| `protocol/v1/transport.py` (WebSocket, loopback) | **No aplica** | StarSeed usa su propio canal remoto firmado (Supabase Realtime / WebRTC / WebSocket firmado). |
| `protocol/v1/reconnect.py` | **No aplica** | Reintentos en la capa de transporte, no en el protocolo. |
| `protocol/v1/heartbeat.py` | **No aplica** | Keep-alive en la capa de transporte. |

---

## 11. Queda pendiente (fuera de esta tarea)

- Implementación del transporte WebSocket firmado que lleve este protocolo (`destinos.ts` + `ejecutor.ts` canal remoto).
- MCP: el servidor por stdio ya habla este contrato, pero su puente a una neurona real no existe. Hasta que se inyecte
  contesta «sin neurona conectada». El servidor HTTP (`mcp_control_directo_http.py`) aún no usa esta lógica.
- Pruebas de aparato (AP) con dos neuronas reales (Mac + Maggabox).
- `wire.gate` / `wire.sink` con rotación de secreto por sesión.