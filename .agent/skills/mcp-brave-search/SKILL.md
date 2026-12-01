---
name: mcp-brave-search
description: >
  Configura y prueba la conexión MCP brave-search de StarSeed OS y busca en la web desde una tarea.
  Úsala cuando una tarea necesite resultados de búsqueda web actuales (noticias, documentación, referencias)
  por MCP, cuando haya que registrar `starseed-director` en un IDE o agente, o cuando la búsqueda no
  responda, devuelva 401/429 o se sospeche que falta la clave. Es solo lectura: nunca escribe ni publica.
version: 1.0.0
---

# MCP brave-search · StarSeed OS

El servidor `scripts/puente/mcp_director.py` habla JSON-RPC 2.0 por stdio, sin dependencias.
Junto al Chat Director, a la dirección de producción, sqlite y postgres, expone tres
herramientas brave-search de **solo lectura**. Se registra en los clientes con el nombre
`starseed-director`.

La conexión se define UNA vez, como el **nombre** de una variable de entorno; este documento
solo la referencia por su nombre. Nunca escribas la clave, ni un valor, en el repo, el chat, un
log ni un prompt.

## 1. Configurar

1. La clave se toma de la primera variable definida entre, en este orden:

   1. `BRAVE_API_KEY`
   2. `BRAVE_SEARCH_API_KEY`

2. El endpoint se puede cambiar con la variable `STARSEED_BRAVE_URL` (útil para pruebas con un
   servidor local). Sin ella se usa el endpoint público de Brave.
3. Registro en los clientes (sin `--aplicar` solo muestra lo que cambiaría):

   ```bash
   python3 scripts/puente/instalar_director.py            # vista previa
   python3 scripts/puente/instalar_director.py --aplicar   # Claude Code, Codex, Hermes; muestra JSON para Antigravity y Cursor
   ```

4. Define la clave en el entorno del cliente MCP. En `opencode.json` la variable se escribe
   literal como `{env:BRAVE_API_KEY}`; nunca pegues el valor en la config. Reinicia el cliente
   después de registrar el servidor.

## 2. Probar

```bash
# Sin credenciales: levanta un Brave falso en localhost y recorre todo el cableado.
python3 .agent/skills/mcp-brave-search/scripts/probar.py --simular

# Con la clave real en el entorno: busca de verdad.
python3 .agent/skills/mcp-brave-search/scripts/probar.py
python3 .agent/skills/mcp-brave-search/scripts/probar.py --q "documentación de Next.js 15"

# Las pruebas de la propia skill (incluyen la reparación SUP1124):
python3 .agent/skills/mcp-brave-search/scripts/test_skill.py
```

El probe lanza el servidor real por stdio e imprime:

- `initialize` y `tools/list` (comprueba que existen `brave_estado`, `brave_probar` y `brave_buscar`).
- `brave_estado` (dice el NOMBRE de la variable, nunca su valor).
- `brave_buscar` (una búsqueda con tope de resultados).
- `brave_probar` (`Conexión OK con <NOMBRE>…`).

Con `--simular` sale con código 0 aunque no haya clave: sirve cuando no hay credenciales a mano.
Sin esa opción, sale con código 0 solo si Brave responde de verdad. La clave se tacha (`***`) de
la salida y de los errores.

La prueba manual es la misma por JSON-RPC 2.0 sobre stdio:

```bash
printf '%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18"}}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"brave_estado","arguments":{}}}' \
  '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"brave_buscar","arguments":{"q":"StarSeed OS","limite":3}}}' \
  | python3 scripts/puente/mcp_director.py
```

## 3. Herramientas

| Herramienta | Argumentos | Devuelve |
|---|---|---|
| `brave_estado` | ninguno | `configurada`, `variable` (nombre), `endpoint`, `modo`, `variables_aceptadas` |
| `brave_probar` | ninguno | `Conexión OK con <NOMBRE>: N resultado(s)…` o un error claro |
| `brave_buscar` | `q` obligatoria (≤400), `limite` (1-20, por defecto 5), `pais` ISO de dos letras | lista de `{titulo, url, descripcion}` sin etiquetas HTML |

`brave_estado` responde siempre, incluso sin clave: entonces `configurada` es `false` y
`variable` es `null`. Las otras dos fallan nombrando la variable que falta.

## 4. Uso en una tarea

1. Llama a `brave_estado`. Si `configurada` es `false`, revisa la variable y el registro del
   cliente antes de seguir; no des la tarea por terminada.
2. Busca con `brave_buscar`, con `q` concreta, `limite` bajo y `pais` solo si regionaliza de
   verdad. Para documentación técnica no hace falta `pais`.
3. Contrasta: la búsqueda devuelve candidatos, no verdad. Abre la fuente antes de citar datos.
4. Cierra el informe con la consulta usada, cuántos resultados leíste y las URLs elegidas.
   Si una tarea necesita escribir o publicar, no es este MCP: aquí no hay herramientas de escritura.

## Reglas

- Solo lectura: nada de publicar, comentar, enviar ni escribir. Para eso hay otros medios.
- La clave solo vive en el entorno; se manda en la cabecera `X-Subscription-Token`, nunca en la
  URL, en `argv` ni en un log. La salida y los errores tachan su valor.
- Nada de sondeos en bucle: una búsqueda puntual por tarea. Ante `429` (sin cuota) se espera o se
  usa otra fuente; ante `401`/`403` se revisa la variable, no se reintenta.
- No pegues datos personales del resultado en el chat: quédate con título, URL y recuentos.
- Si no hay red o el endpoint no responde, se informa del fallo; no se reintenta en bucle.

## Reparación SUP1124 · la carpeta debe viajar en la rama

La carpeta `.agent/skills/mcp-brave-search/` la ignoraba `.gitignore` (`.agent/`) y la nube
volvía «sin_cambios». El generador se arregla en SUP1124F; la regla que lo destapa es
`!.agent/skills/`, que vuelve a verse en este repo. Para comprobar que los archivos de la skill
viajan de verdad en la rama (debe salir sin líneas, código 1 = no ignorado):

```bash
git check-ignore -q .agent/skills/mcp-brave-search/SKILL.md; echo "rc=$?"
git check-ignore -q .agent/skills/mcp-brave-search/scripts/probar.py; echo "rc=$?"
```

Las pruebas de `scripts/test_skill.py` fijan esta reparación punto por punto.
