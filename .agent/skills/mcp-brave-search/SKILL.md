---
name: mcp-brave-search
description: >
  Configura y prueba la conexión MCP brave-search de StarSeed OS y busca en la web desde una tarea.
  Úsala cuando una tarea necesite resultados web (título, url y descripción), cuando haya que
  comprobar que la clave de Brave está configurada, o cuando brave-search no responda. Es solo
  lectura: no publica, no escribe y nunca revela la clave.
version: 1.0.0
---

# MCP brave-search · StarSeed OS

El servidor `scripts/puente/mcp_director.py` habla JSON-RPC 2.0 por stdio, sin dependencias.
Junto al Chat Director y a la dirección de producción, expone tres herramientas brave-search de
**solo lectura**. Se registra en los clientes con el nombre `starseed-director` (el mismo servidor
que ya trae sqlite y postgres).

## 1. La conexión es una sola entidad

La clave se define UNA vez, en una variable de entorno; aquí solo se referencia por su nombre.
Nunca escribas la clave en el repo, el chat, un log ni un prompt. Nombres aceptados, en orden de
preferencia:

1. `BRAVE_API_KEY`
2. `BRAVE_SEARCH_API_KEY`

El código vive en `scripts/puente/mcp_director.py` (parte 1, CAP1119); este documento no duplica su
lógica. El endpoint se puede inyectar con `STARSEED_BRAVE_URL` y solo se usa para probar con un
servidor local; en producción se habla con `https://api.search.brave.com/res/v1/web/search`.

## 2. Configurar

1. Define **una sola** de las variables de la lista anterior en el entorno del cliente MCP. En
   `opencode.json` (u otra config del IDE) se escribe literal como `{env:BRAVE_API_KEY}`; jamás
   pegues el valor.
2. Registra el servidor con el instalador de siempre (sin `--aplicar` solo muestra lo que
   cambiaría):

   ```bash
   python3 scripts/puente/instalar_director.py            # vista previa
   python3 scripts/puente/instalar_director.py --aplicar   # Claude Code, Codex, Hermes
   ```

3. Reinicia el cliente MCP. Sin clave, `brave_estado` responde `"configurada": false` y nombra las
   variables que faltan; las demás herramientas fallan con un error claro, nunca con un trace.

## 3. Probar

La prueba rápida recorre el protocolo completo (`initialize` → `tools/list` → `brave_estado` →
`brave_probar` → opcionalmente `brave_buscar`) desde la raíz del repo:

```bash
python3 .agent/skills/mcp-brave-search/scripts/probar.py
python3 .agent/skills/mcp-brave-search/scripts/probar.py --q 'StarSeed OS'
python3 .agent/skills/mcp-brave-search/scripts/probar.py --simular --q 'StarSeed OS'
```

`--simular` levanta un Brave falso en localhost y usa una clave inventada: comprueba el cableado
completo cuando no hay credenciales a mano, pero **no sustituye** a la prueba real con la variable
definida. El script sale con código 0 solo si el MCP responde, las tres herramientas existen,
`brave_estado` ve la clave y `brave_probar` contesta `Conexión OK`. La salida tacha cualquier
aparición de la clave.

La prueba automática de esta skill revisa además que la carpeta viaje en la rama:

```bash
python3 -m pytest -q .agent/skills/mcp-brave-search/scripts/test_probar.py
```

`test_probar.py` comprueba dos cosas. Una, que `git check-ignore` NO ignore `SKILL.md`,
`scripts/probar.py` ni el propio test: la regla antigua `.agent/` los ocultaba y la nube devolvía
«sin_cambios» (SUP1124); ahora `.gitignore` usa `.agent/*` + `!.agent/skills/`. Dos, que el probe
conecta, busca y no filtra la clave, con el Brave falso de `--simular`.

## 4. Herramientas

| Herramienta | Argumentos | Devuelve |
|---|---|---|
| `brave_estado` | ninguno | `configurada`, `variable`, `variables_aceptadas`, `endpoint`, `modo` |
| `brave_probar` | ninguno | `Conexión OK con <VARIABLE>: N resultado(s)` |
| `brave_buscar` | `q` obligatoria (≤400), `limite` (1-20, por defecto 5), `pais` (ISO de dos letras) | JSON con `titulo`, `url` y `descripcion` por resultado |

La clave viaja solo en la cabecera `X-Subscription-Token`; nunca se escribe en la URL, en argv ni
en un mensaje. Las descripciones se devuelven sin etiquetas HTML.

## 5. Uso en una tarea

1. Llama a `brave_estado`. Si `configurada` es `false`, no busques: revisa la variable y el
   registro del cliente, y dí en el canal qué falta (nunca su valor).
2. Llama a `brave_buscar` con una `q` concreta y un `limite` pequeño. Si no hay `LIMIT`, el tope lo
   pone el MCP.
3. Cita las `url` devueltas y contrasta antes de escribir; no inventes enlaces. Un 401/403 pide
   revisar la clave, un 429 pide esperar o usar otra fuente: no reintentes en bucle.

## 6. Reglas

- Solo lectura: no publica, no escribe ni modifica nada.
- Un evento grueso por tarea: como mucho una búsqueda puntual; nada de sondeos en bucle.
- No pegues resultados con datos personales en el chat: trae solo lo necesario.
- `STARSEED_BRAVE_URL` es solo para pruebas locales; no lo fijes en la config de producción.
- La prueba real necesita la clave en el entorno; el skill y el repo solo llevan su NOMBRE.
