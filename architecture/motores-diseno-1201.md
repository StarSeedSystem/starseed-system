# Antigravity, Gemini y Codex en la dirección y producción del canal de diseño (AGY1201 · 01-12-2026)

Contrato de la dirección (Claude). Pedido de Maggasukha (chat de producción, 01-12 18:46 y 18:50): «asegura que el
proveedor Antigravity y los modelos de Gemini de Google estén siendo utilizados en la dirección y producción principal del
canal de diseño en todos los medios, para cada proceso directivo y multiagéntico, con su selección de modelos y
autoenrutamiento inteligente adecuado para cada caso […] junto con los demás proveedores y modelos de IA de los agentes y
bots de todo tipo» y «también de Codex de ChatGPT si es que tiene crédito disponible».

## 1. Diagnóstico (01-12 18:50)

- Los talleres del director (`tipo: analisis`, `modo: libre`) los atiende `analista._analisis_libre` con la flota HTTP.
  Gemini por API solo da `gemini-3.5-flash-lite` (informe de pasarelas): `_RAPIDO` lo deja fuera de la flota capaz.
- Antigravity (`agy` 1.5.21, cuenta de Google de Maggasukha: Gemini 4 Neon, Carbon, Hydrogen y Orchestrator) solo
  escribía código (`escritor_agy`, rotación tras Codex). `llamar_llm` no tiene proveedor `antigravity` y `_CAPAZ` no
  reconoce `gemini-4-*`: ningún taller de diseño usaba Gemini ni Antigravity.
- Codex (`codex exec`, suscripción de ChatGPT): solo escritura de código; **sin cuota hasta el 22-12 20:12**
  (`cupo_codex`).
- El orquestador vivo importa `analista` al arrancar (sin recarga): lo de §3 vale cuando arranque el siguiente.

## 2. Hecho por la dirección (DAV1201G, `director_audiovisual.py`, vale ya: launchd lo relanza cada 5 min)

Enrutado por paso (`ruta_paso`), con trabajadores propios en su sesión (`--agy-trabajo`), salida en el mismo JSON del
paso y vuelta a la flota si un motor falla:

| Paso | 1.º | 2.º | 3.º |
|---|---|---|---|
| INV (investigación y síntesis larga) | Antigravity Gemini 4 Neon High | Codex (con crédito) | flota capaz |
| 00, Próximos pasos, pedidos (planificación) | Gemini 4 Hydrogen High | Codex | flota |
| VAR, FIN, FIN2 (creación) | Gemini 4 Neon High | Codex | flota |
| CRI, CRI2 (crítica) | otra familia que la autora (Gemini ↔ Codex ↔ flota) | | |

- Si la crítica cruzada puntúa a Gemini más de 8/100 por debajo del mejor de la flota (≥ 3 notas), la flota va primero
  en la creación: el canal aprende quién crea mejor.
- Cupos: 3 llamadas de Antigravity y 1 de Codex a la vez; cuota de Antigravity con `escritor_agy` (pausa por cuota) y
  `antigravity_flota` (uso y reserva del 20 %); Codex solo si `cupo_codex.puede_escribir()`.
- Claude por Antigravity no se usa en la dirección (Claude apagado en los directores hasta el 05-12).

## 3. Tareas del enjambre

### AGY1201A · Antigravity y Codex como proveedores de texto de toda la flota de análisis (prioridad 98)
- `llamar_llm` (starseed-enjambre.py): proveedor `antigravity` (`agy -p … --model … --mode plan --sandbox
  --output-format json` en carpeta vacía; texto de `response`) y `codex` (`codex exec -s read-only --ephemeral
  --skip-git-repo-check -C <vacía> -o <archivo>`), con sus cupos (`escritor_agy`, `antigravity_flota`, `cupo_codex`);
  cuota agotada → sin cupo hasta la hora que diga la CLI.
- `flota_desde`/`flota_libre` (analista.py): entran `antigravity/gemini-4-neon-high`, `gemini-4-hydrogen-high` y
  `gemini-4-carbon-medium` (y Codex con crédito); `_CAPAZ` reconoce `gemini-4-(neon|hydrogen)` y `carbon-high`.
- La tarea manda: si trae `ruta` (la pone el director: `["agy:<modelo>", "codex:<modelo>", "enjambre"]`), ese orden va
  delante; en CRI/CRI2 se evita la familia de la autora. Pruebas sin red ni binarios reales.

### AGY1201B · El bot del canal y los agentes de alcance con Gemini y Antigravity (prioridad 96)
- `peticiones_telegram.llm` → `llm_con_fallback`: en los medios con `agy` (Mac; A1 si `antigravity_a1` lo da por listo)
  Gemini 4 por Antigravity entra en el enrutado por tipo de mensaje (respuesta breve → Carbon Low; análisis o propuesta →
  Neon), con la flota de siempre detrás; con la API de Gemini, el mejor modelo gratuito vivo. Sin credenciales nuevas
  entre nodos. Pruebas sin red.

### AGY1201C · Los mejores modelos gratuitos de la API de Gemini en la flota (prioridad 95)
- El renovador de pasarelas consulta `models` de la API de Gemini con la clave del nodo, elige los mejores gratuitos
  (flash antes que flash-lite; pro si es gratuito) y los publica en `modelos_extra` de la pasarela `google`, para que
  la flota capaz los use. Nunca modelos de pago. Pruebas sin red.

## 4. Reglas

Pruebas sin red; nada de credenciales en el repo, logs o Telegram; Claude por Antigravity no entra en la dirección hasta
el 05-12; Codex solo con crédito; ningún motor puede dejar un paso sin salida (si falla, vuelve a la flota).
