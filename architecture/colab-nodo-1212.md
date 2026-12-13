# Google Colab como medio de proceso bajo demanda (contrato · 2026-12-12)

Colab NO es un trabajador permanente del enjambre. Es un medio para **trabajos sueltos** de proceso, lanzados por la
API oficial y cerrados siempre. Código: `scripts/puente/medio_colab.py`. Ejemplo: `deploy/colab/`.

## 1. Qué es
Google publicó el «Colab MCP Server» alojado en `https://colaboratory.googleapis.com/mcp` (referencia, actualizada el
20-11-2026: https://developers.google.com/colab/api/reference/mcp). Usamos 8 de sus 10 herramientas:
`get_subscription`, `list_runtime_specs`, `list_runtimes`, `create_runtime`, `create_session`, `execute_code`,
`delete_session`, `delete_runtime`. (Existe además el servidor local `googlecolab/colab-mcp`, que necesita un cuaderno
abierto en el navegador: no sirve para trabajo desatendido.)

## 2. Qué permite el plan gratis y qué no
Fuente: https://research.google.com/colaboratory/faq.html
- Prohibido en gratis: «remote control such as SSH shells, remote desktops», «bypassing the notebook UI to interact
  primarily via a web UI», «running distributed computing workers». Por eso: sin SSH, sin túnel, sin servidor web.
- Duración: «notebooks can run for at most 12 hours». Se apaga por inactividad («Runtimes will time out if you are idle»).
- GPU: «access to expensive resources like GPUs is heavily restricted»; «resources are not guaranteed».
- La FAQ no menciona la API ni el MCP: no documentado si el plan gratis los admite sin límite extra. En la prueba
  de un tercero, `get_subscription` devolvió `SUBSCRIPTION_TIER_FREE` y el MCP funcionó (dev.to, 12-2026).
- `execute_code` corta a los 600 s por llamada (referencia MCP). Una llamada «DEADLINE_EXCEEDED» se repite igual.
  Reanudar `execute_code` así: no documentado; el cliente lo hace y se comprobará en el primer trabajo real.

## 3. Cómo se autentica
- Cabeceras: `Authorization: Bearer <token>` y `x-goog-user-project: <proyecto>` (la segunda: ejemplo de un tercero,
  https://dev.to/gde/the-colab-mcp-endpoint-from-claude-code-set-it-up-test-it-run-a-notebook-on-a-tpu-4ck9).
  Sin proyecto de cuota la API responde 403 «requires a quota project».
- Credencial: token OAuth de usuario con el permiso `https://www.googleapis.com/auth/colaboratory`. Un token ADC normal
  sin ese permiso da `403 ACCESS_TOKEN_SCOPE_INSUFFICIENT`. Permisos que usa la CLI oficial de Colab para ADC:
  `openid, cloud-platform, userinfo.email, colaboratory` (https://github.com/googlecolab/google-colab-cli, AGENTS.md).
- Qué lee `medio_colab.py` (solo por nombre): `COLAB_ACCESS_TOKEN` (opcional) o el archivo ADC `authorized_user`
  (`$GOOGLE_APPLICATION_CREDENTIALS` o `~/.config/gcloud/application_default_credentials.json`), del que renueva el
  token; proyecto en `COLAB_QUOTA_PROJECT` o en `quota_project_id` del archivo. Nada se imprime ni se registra.
- Proyecto de Google Cloud: SÍ hace falta uno, con `colaboratory.googleapis.com` habilitada, solo como proyecto de cuota.
- Facturación: **no documentada para esta API**. La guía general de MCP de Google Cloud dice «Verify that billing is
  enabled» (https://docs.cloud.google.com/mcp/enable-disable-mcp-servers). Un puente de terceros dice que el uso se
  factura a la cuenta de Colab (gratis/Pro), no al proyecto. Riesgo: si `gcloud services enable` pide facturación,
  se para; la facturación de esta cuenta sigue DESACTIVADA. Alternativa sin proyecto: ninguna para trabajo desatendido.
- La renovación del token usa el mismo archivo ADC y caduca cada ~1 h (se vuelve a pedir en cada trabajo).

## 4. Qué devuelve cada herramienta (lo documentado; el resto: no documentado)
- `get_subscription`: nivel free, Pro o Pro+ (formato exacto no documentado; se busca «FREE/PRO/PLUS»).
- `list_runtime_specs`: especificaciones (variante, acelerador, forma) y si el usuario es elegible. Nombres de campos: no
  documentados; el cliente acepta `eligible/isEligible`. La elegibilidad no garantiza hueco: `create_runtime` puede dar
  `FAILED_PRECONDITION` (sin capacidad o cuota) o `RESOURCE_EXHAUSTED` (límite de ritmo).
- `create_runtime`: entrada `requestId` (UUID) y `runtime.runtimeSpec`; espera a que esté listo; devuelve el entorno.
- `create_session`: entrada entorno (`parent`) y `sessionId`; devuelve `runtimes/{id}/sessions/{id}`.
- `execute_code`: `session`, `code`, `executionId` (UUID). Devuelve `stdout, stderr, result, executionError,
  outputTruncated`. Solo texto, sin imágenes.
- `delete_session`: cierra la sesión (no borra el entorno). `delete_runtime`: borra el entorno (`name`, `allowMissing`).
- `list_runtimes`: entornos con su especificación y `connectionInfo`. La hora de creación: no documentada.

## 5. Reglas de MetaGenesis
Un trabajo = crear → sesión → ejecutar → recoger → cerrar (siempre, try/finally). Rechaza antes de tocar nada: código con
túneles o acceso remoto (ngrok, cloudflared, sshd, `ssh -R`, localtunnel) y, en gratis, topes mayores de 12 h.
Sin GPU elegible corre en CPU y lo dice (`--exigir-gpu` lo impide). Si no puede cerrar un entorno, lo dice en `motivo`.
Para el enjambre cuenta 0 agentes permanentes (`contenedores_nube.CATALOGO["colab"]`).

## 6. Paso único de Maggasukha (copiar y pegar; solo pide iniciar sesión en el navegador)
```
gcloud auth application-default login --scopes=openid,https://www.googleapis.com/auth/cloud-platform,https://www.googleapis.com/auth/userinfo.email,https://www.googleapis.com/auth/colaboratory && gcloud auth application-default set-quota-project "$(gcloud config get-value project)" && gcloud services enable colaboratory.googleapis.com
```
Luego: `python3 scripts/puente/medio_colab.py estado`. Dudas abiertas a comprobar en el primer uso real: facturación al
habilitar la API, campos de `list_runtime_specs`, nombre del argumento de `delete_session` y reanudación de `execute_code`.
