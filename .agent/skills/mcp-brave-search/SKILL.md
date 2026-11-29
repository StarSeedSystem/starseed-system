---
name: mcp-brave-search
description: >
  Configura y prueba la conexión MCP brave-search del Chat Director de StarSeed OS y busca en la web
  desde una tarea. Úsala cuando una tarea necesite resultados web (título, url y descripción) por MCP,
  cuando haya que registrar `starseed-director` en un IDE o agente, o cuando la conexión brave-search
  no responda. Es de solo lectura: nunca escribe fuera del propio entorno.
version: 1.0.0
---

# MCP brave-search · StarSeed OS

El servidor `scripts/puente/mcp_director.py` habla JSON-RPC 2.0 por stdio, sin dependencias.
Junto al Chat Director y a la dirección de producción, expone tres herramientas brave-search de
**solo lectura** (CAP1119). Se registra en los clientes con el nombre `starseed-director`.

## 1. Configurar

1. La clave se define UNA vez en una variable de entorno; aquí solo se referencia por su nombre.
   El MCP acepta, en orden de preferencia: `BRAVE_API_KEY` y `BRAVE_SEARCH_API_KEY`.
2. El endpoint por defecto es `https://api.search.brave.com/res/v1/web/search`. En pruebas se puede
   inyectar otro con `STARSEED_BRAVE_URL` (por ejemplo, un servidor local). Nunca pongas la clave en
   `mcp.json`, en un archivo del repo, en un argumento de línea de comandos ni en un log.
3. Registro en los clientes (sin `--aplicar` solo muestra lo que cambiaría):

   ```bash
   python3 scripts/puente/instalar_director.py            # vista previa
   python3 scripts/puente/instalar_director.py --aplicar   # Claude Code, Codex, Hermes; muestra JSON para Antigravity y Cursor
   ```

4. El servidor lee las variables del entorno del cliente MCP. En `opencode.json` la variable se
   escribe literal como `{env:BRAVE_API_KEY}`. Reinicia el cliente después de registrar el servidor.

## 2. Probar

```bash
python3 .agent/skills/mcp-brave-search/scripts/probar.py
python3 .agent/skills/mcp-brave-search/scripts/probar.py --q "StarSeed OS"
python3 .agent/skills/mcp-brave-search/scripts/test_skill.py
```

- `test_skill.py` levanta un Brave falso en `127.0.0.1` y comprueba el cableado completo sin
  gastar cuota ni necesitar clave real. **No sustituye** a la prueba real con la variable definida;
  también verifica que la carpeta de la skill no vuelve a quedar ignorada por git (SUP1124).
- `probar.py` prueba la conexión configurada de verdad. Con `--q` lanza además una búsqueda concreta.
- El probe lanza el servidor real por stdio e imprime un JSON con `ok` y los pasos `initialize`,
  `tools/list`, `brave_estado`, `brave_probar` y, si se pidió, `brave_buscar`. Sale con código 0
  solo si todo responde; con `ok: false`, `detalle` dice qué paso falló.

## 3. Herramientas

| Herramienta | Argumentos | Devuelve |
|---|---|---|
| `brave_estado` | ninguno | `configurada`, `variable`, `variables_aceptadas`, `endpoint`, `modo` |
| `brave_probar` | ninguno | texto «Conexión OK con <variable>: N resultado(s)…» |
| `brave_buscar` | `q` obligatoria, `limite` (1-20, por defecto 5), `pais` (ISO de dos letras) | lista de `titulo`, `url`, `descripcion` |

## 4. Uso en una tarea

1. Llama a `brave_estado`. Si `configurada` es `false`, revisa la variable y el registro del cliente
   antes de seguir; no des la tarea por terminada.
2. Busca con `brave_buscar`, `q` concreta y `limite` bajo (3-5). Usa `pais` solo si la región importa.
3. Contrasta el resultado: brave-search devuelve candidatos, no verdad. Abre las URLs que cites.
4. Cierra el informe con la consulta, cuántos resultados usaste y sus URLs. Si no hubo resultados
   útiles, dilo; no inventes fuentes.

## Reglas

- Solo lectura: no hay herramientas que escriban en disco, base ni servicios externos.
- La clave nunca sale del entorno: `brave_estado` devuelve el NOMBRE de la variable, jamás su valor,
  y las respuestas se limpian antes de imprimirse.
- No interpoles la clave en URLs ni en cabeceras escritas a mano: la añade el MCP.
- Si `brave_probar` responde 401/403, la clave es inválida; si responde 429, no hay cuota ahora.
  En ambos casos se releva a otra fuente (NIM, OpenRouter `:free`, Hermes) sin insistir.
- (SUP1124) Esta carpeta se versiona a propósito: el `.gitignore` la excluye de `.agent/` para que
  la nube y Genesis la vean. No la vuelvas a meter en una regla que la ignore.
