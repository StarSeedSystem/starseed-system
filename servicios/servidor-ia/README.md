# Servidor propio de IA

Servidor Hono OpenAI-compatible que une los motores locales de una neurona (BitNet 1.58, TurboFieldfare, Ollama, LM Studio, Laya) para la topología `servidor-propio`.

## Arranque (macOS y Linux)

El servicio queda apagado por defecto. Para gestionarlo usa el guion del Puente.

```bash
bash scripts/puente/servidor_ia_servicio.sh encender
bash scripts/puente/servidor_ia_servicio.sh estado
bash scripts/puente/servidor_ia_servicio.sh apagar
```

En macOS usa launchd (`launchd/com.starseed.servidor-ia.plist`) y en Linux una unidad de usuario de systemd (`systemd/instalar.sh`).

## Puerto y seguridad

* Puerto por defecto: **4480**; si es de otro programa (Colibri), **4483**
* Sin `STARSEED_SERVIDOR_IA_TOKEN` el servidor solo escucha en `127.0.0.1`.
* Para exponerlo fuera de la máquina define `STARSEED_SERVIDOR_IA_TOKEN` y usa `STARSEED_SERVIDOR_IA_HOST` distinto de localhost. Las rutas `/v1/*` y `/motores` requieren Bearer.

Variables de entorno soportadas:
* `STARSEED_SERVIDOR_IA_PUERTO` (4480)
* `STARSEED_SERVIDOR_IA_HOST` (127.0.0.1)
* `STARSEED_SERVIDOR_IA_TOKEN`
* `STARSEED_SERVIDOR_IA_ORIGENES`
* `STARSEED_SERVIDOR_IA_PARES` (`~/.starseed/servidor-ia-pares.json`)
* `STARSEED_SERVIDOR_IA_VECINOS` (`0` para no buscar solo los nodos `starseed-*` de `~/.ssh/config`)

## Repartir solicitudes entre nodos

Los nodos `starseed-*` de `~/.ssh/config` entran solos por un túnel. Los demás se declaran como pares: cada par es el servidor de IA de otro nodo. Con pares, este servidor manda cada solicitud **entera** al nodo menos ocupado que tenga el modelo y, si no contesta, al siguiente.

```json
[{ "id": "maggabox", "nombre": "Maggabox", "base": "http://127.0.0.1:4481/v1", "tokenVar": "STARSEED_PAR_MAGGABOX_TOKEN" }]
```

* `starseed/auto`: el modelo más capaz que esté libre.
* `starseed/conjunto`: hasta tres modelos de familias distintas contestan a la vez y uno une las respuestas.
* `"publico": true` marca un nodo ajeno: solo recibe solicitudes con la cabecera `X-StarSeed-Ambito: publica`.

Los `.gguf` de `~/.starseed/motores-ia/modelos` se sirven solos. La puerta pública (apagada de fábrica) y sus límites, en el contrato.

Contrato: `architecture/reparto-modelos-malla-1222.md`.

Logs: `/tmp/starseed-servidor-ia.log`.

Ejecución manual:

```bash
node servicios/servidor-ia/bin/servidor-ia.mjs
```
