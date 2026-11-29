# Análisis y solución para procesos `genkit mcp` huérfanos (MNT1128A)

## Hallazgo
- **13 procesos `genkit mcp`** detectados, **9 huérfanos** (padre PID 1, adoptados por `init`/`launchd`)
- Antigüedad: **>20 horas**
- Lanzados desde: `/tmp/npm-cache-7f7cfae3/_npx/...` (caché de `npx`/`npm exec`)

## ¿Quién los lanza?

### 1. Scripts de desarrollo (`package.json`)
```json
"genkit:dev": "genkit start -- tsx src/ai/dev.ts",
"genkit:watch": "genkit start -- tsx --watch src/ai/dev.ts",
```
- `genkit start` arranca el **servidor MCP de Genkit** (para la UI de desarrollo de flujos IA)
- `genkit-cli` (v1.14.1) instala el binario `genkit` en `node_modules/.bin/`
- Al ejecutarse via `npm run genkit:dev` o `npx genkit start`, **`npx` usa su caché en `/tmp/npm-cache-*/_npx/`**

### 2. Antigravity IDE (sesiones de desarrollo)
- Antigravity (CLI `agy`) puede lanzar servidores MCP para herramientas de IA
- La configuración MCP mínima (`.agent/skills/...` o `antigravity_flota.py`) incluye servidores que `genkit` provee
- Si una sesión de Antigravity muere sin limpiar, sus subprocesos `genkit mcp` quedan huérfanos (PID 1)

### 3. Servicios systemd/launchd (si se configuran)
- No hay servicios `com.starseed.*` que lancen `genkit` directamente en el repo actual
- Pero `.genkit/` está en `.gitignore`, indicando uso local de desarrollo

## Por qué quedan huérfanos
1. **`npx`/`npm exec`** crea procesos intermedios en su caché temporal
2. **`genkit start`** lanza subprocesos (servidor MCP, telemetría, etc.)
3. **Sin gestión de ciclo de vida**: no hay `atexit`, `signal handlers` ni `trap` que maten el árbol al salir
4. **Antigravity/IDE**: si la sesión se cierra abruptamente (crash, kill -9, timeout), el shell padre muere y `init` adopta los hijos

## Solución propuesta (segura, solo StarSeed)

### A. Wrapper con limpieza garantizada (`scripts/puente/genkit_wrapper.py`)
```python
#!/usr/bin/env python3
"""Wrapper para `genkit start` que:
- Usa TMPDIR propia (raíz temporal por sesión, como `raiz_pruebas.py`)
- Registra PIDs y mata el árbol al salir (éxito, fallo, Ctrl-C, SIGTERM)
- Limpia su TMPDIR al terminar
"""
import subprocess, signal, tempfile, os, atexit, sys
from raiz_pruebas import abrir, cerrar  # reusa la infraestructura TMP1113B

def main():
    raiz = abrir()  # pone TMPDIR en <tmp>/ssp-<pid>-<hex>, se limpia solo
    env = dict(os.environ, TMPDIR=raiz)
    # genkit y npx respetan TMPDIR → su caché cae en nuestra raíz
    cmd = ["npx", "genkit", "start", "--", "tsx", "src/ai/dev.ts"] + sys.argv[1:]
    p = subprocess.Popen(cmd, env=env, start_new_session=True)
    def _matar():
        try: os.killpg(p.pid, signal.SIGTERM)
        except: pass
    atexit.register(_matar)
    return p.wait()
```

### B. Integración en `antigravity_flota.py` (ya tiene `limpiar_go_builds()`)
Añadir limpieza de procesos `genkit mcp` huérfanos de StarSeed:
```python
def limpiar_genkit_mcp_huerfanos() -> int:
    """Mata solo procesos `genkit mcp` cuyo árbol pertenece a StarSeed."""
    # 1. ps -eo pid,ppid,args → filtrar "genkit mcp"
    # 2. Subir por ppid hasta root: si algún ancestro es opencode/agy/agente StarSeed → matar
    # 3. NO tocar si el ancestro es codegraph-daemon, launchd service, u otro servicio ajeno
```

### C. Regla en `agentes_huerfanos.py` (ya detecta codegraph, vitest, tsc)
Extender `FIRMAS` o añadir `es_genkit_mcp(args)` para detectar y limpiar en la higiene del vigilante.

### D. Uso en desarrollo (para Alex y Antigravity)
- **En lugar de `npm run genkit:dev`**: `python3 scripts/puente/genkit_wrapper.py`
- **En Antigravity MCP config**: apuntar al wrapper, no al binario crudo

## Qué NO hacer
- ❌ `pkill -f genkit` (mata todo, incluso codegraph-daemon, servicios ajenos)
- ❌ Borrar `/tmp/npm-cache-*` entero (rompe otras herramientas: Desktop Commander, etc.)
- ❌ Asumir que todo `genkit mcp` con ppid=1 es basura (el daemon compartido codegraph también queda ppid=1 por diseño)

## Próximos pasos (tareas separadas)
1. Crear `scripts/puente/genkit_wrapper.py` (usando `raiz_pruebas.py`)
2. Añadir `es_genkit_mcp()` a `agentes_huerfanos.py`
3. Añadir limpieza genkit a `antigravity_flota.py limpiar-go-build` (renombrar a `limpiar-temporales`)
4. Documentar en `CONTRIBUTING.md`: usar wrapper para genkit