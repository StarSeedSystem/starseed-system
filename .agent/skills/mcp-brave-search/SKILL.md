---
name: mcp-brave-search
description: Configurar y probar la conexión MCP brave-search de StarSeed OS y buscar en la web desde una tarea. Úsala cuando una tarea necesite hacer búsquedas web por MCP, cuando haya que registrar `starseed-director` en un IDE o agente, o cuando la conexión brave-search no responda o se sospeche que está sin conectar. Es solo lectura: nunca escribe en la API.
version: 1.0.0
---

# MCP brave-search · StarSeed OS

El servidor `scripts/puente/mcp_director.py` habla JSON-RPC 2.0 por stdio, sin dependencias.
Junto al Chat Director y a la dirección de producción, expone tres herramientas brave-search de
**solo lectura**. Se registra en los clientes con el nombre `starseed-director`.

## 1. Configurar

1. La clave se elige con `BRAVE_API_KEY` o `BRAVE_SEARCH_API_KEY` (por ese orden de preferencia)
   y debe estar definida en el entorno de la sesión. El endpoint se puede inyectar con
   `STARSEED_BRAVE_URL` (útil para probar con un servidor local).
2. Registro en los clientes (sin `--aplicar` solo muestra lo que cambiaría):

   ```bash
   python3 scripts/puente/instalar_director.py            # vista previa
   python3 scripts/puente/instalar_director.py --aplicar   # Claude Code, Codex, Hermes; muestra JSON para Antigravity y Cursor
   ```

3. El servidor lee la variable de entorno del cliente MCP. En `opencode.json` la
   variable se escribe literal como `{env:BRAVE_API_KEY}`; nunca pegues en la config
   claves, tokens ni rutas de otros equipos. Reinicia el cliente después de registrar el servidor.

## 2. Probar

```bash
python3 .agent/skills/mcp-brave-search/scripts/probar.py
python3 .agent/skills/mcp-brave-search/scripts/probar.py --simular
python3 -m unittest scripts.puente.test_mcp_director.PruebasBrave -q
```

`--simular` comprueba el cableado con una respuesta falsa de Brave: sirve cuando no hay
credenciales a mano, pero **no sustituye** a la prueba real con la variable definida. El script sale
con código 0 solo si el MCP responde, las tres herramientas existen y la conexión contesta.

La prueba manual es la misma por JSON-RPC 2.0 sobre stdio:

```bash
printf '%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18"}}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"brave_estado","arguments":{}}}' \
  '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"brave_probar","arguments":{}}}' \
  | python3 scripts/puente/mcp_director.py
```

`brave_estado` debe responder `"configurada": true` y un nombre de variable; `brave_probar`
debe responder `Conexión OK con <NOMBRE>: N resultado(s) para «...»`. Si no hay variable, el error
dice cuál definir: copia la clave de tu gestor de secretos local al entorno, nunca a un archivo
del repo.

## 3. Herramientas

| Herramienta | Argumentos | Devuelve |
|---|---|---|
| `brave_estado` | ninguno (usa la variable de entorno) | `configurada`, `variable`, `endpoint`, `modo` |
| `brave_probar` | ninguno | texto: `Conexión OK con <VARIABLE>: N resultado(s) para «consulta»` |
| `brave_buscar` | `q` (obligatorio, ≤400), `limite` (1-20, por defecto 5), `pais` (ISO-2 opcional) | JSON: `[{"titulo", "url", "descripcion"}, ...]` |

## 4. Uso en una tarea

1. Llama a `brave_estado`. Si `configurada` es `false`, revisa la variable y el
   registro del cliente antes de seguir; no des la tarea por terminada.
2. Ejecuta `brave_probar` para confirmar que la API responde.
3. Busca con `brave_buscar`, valores siempre en los argumentos (`q`, `limite`, `pais`).
4. Cierra el informe con la consulta ejecutada, el país si se usó, y el número de resultados.
   No imprimas la clave en el informe: quédate con columnas y recuentos.

## Reglas

- Solo lectura: la API de Brave Search solo se consulta, no se modifica nada.
- La clave viaja **solo** en la cabecera `X-Subscription-Token`; nunca en la URL, en argv,
  en un log ni en la respuesta.
- Nunca interpoles la clave en la URL: usa el parámetro `q` y la cabecera.
- Si la API devuelve 401/403, la clave es inválida; si devuelve 429, se agotó la cuota.
- No imprimas la clave ni filas sensibles en el informe: quédate con títulos, URLs y recuentos.
- Si `configurada: false`, comprueba que la variable exista en el entorno del cliente MCP;
  no intentes repararlo desde la tarea ni matando procesos con `pkill -f`.