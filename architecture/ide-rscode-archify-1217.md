# Plan: RSCode y Archify en StarSeed OS (IDE1217P)

## Contexto

Maggasukha pidió integrar dos herramientas en StarSeed OS:
1. **RSCode** (https://github.com/rokartur/rscode) — "Visual Studio Code, rebuilt in Rust", Apache-2.0, apps de escritorio macOS/Linux/Windows, usa ajustes y extensiones de VS Code
2. **Archify** (https://github.com/tt-a1i/archify) — habilidad de agentes, Apache-2.0: convierte ideas, planes o código en diagramas interactivos HTML

Ambas deben venir **preinstaladas en la Biblioteca** del OS.

---

## Qué se integra y cómo

### RSCode — IDE profesional de MetaGenesis

| Aspecto | Decisión |
|---------|----------|
| **Forma de integración** | App nativa de escritorio que se abre desde StarSeed OS en macOS/Linux/Windows. En web/Android: un editor compatible con ajustes de VS Code (Monaco-based o CodeMirror) que sincroniza settings.json y keybindings.json. |
| **Licencia** | Apache-2.0 — compatible, permite uso comercial, modificación, distribución. |
| **Tamaño estimado** | ~150-200 MB por plataforma (binario Rust + runtime). No se incluye en el bundle web. |
| **Distribución** | Se descarga bajo demanda desde la Biblioteca (kind: "app", comingSoon: false en desktop, true en web con editor web alternativo). |
| **Qué NO se puede** | RSCode **no corre dentro de una web** (es binario nativo Rust). No se puede empaquetar en el build de Next.js. En web/Android se ofrece un editor web compatible (Monaco/CodeMirror) que lee/escribe la misma configuración VS Code. |
| **Punto de entrada en el OS** | OmniDock + App Launcher + Biblioteca instalable. Al instalar, se registra el binario en `~/.starseed/ides/rscode/` y se crea alias `rscode` en PATH. |
| **Configuración compartida** | Lee `~/.config/Code/User/settings.json` y `keybindings.json` (o `~/.vscode/`). Extensiones VS Code compatibles (las que no usan APIs nativas de Electron). |
| **Integración con Genesis** | Desde Genesis se puede lanzar RSCode en el worktree actual de una tarea. |
| **Capas** | Disponible en neuronas de escritorio (macOS/Linux/Windows). No en neuronas móviles/web. |

### Archify — Diagramas interactivos para agentes y Biblioteca

| Aspecto | Decisión |
|---------|----------|
| **Forma de integración** | Habilidad preinstalada de los agentes (skill `archify`) + vista de diagramas en la Biblioteca (`/library?view=archify`) + mapas de MetaGenesis. |
| **Licencia** | Apache-2.0 — compatible. |
| **Tamaño estimado** | ~2-5 MB (JS/TS library). Se incluye en el bundle web. |
| **Distribución** | Parte del bundle de la Biblioteca. Skill instalada por defecto en `src/lib/agents/skills/archify.ts`. |
| **Qué hace** | Convierte Markdown/mermaid/plantuml/código en diagramas HTML interactivos (SVG/Canvas/WebGL). Exporta a PNG/SVG/HTML standalone. |
| **Puntos de uso** | 1. Agentes: `skill: archify` en sus capacidades → generan diagramas como artefactos. 2. Biblioteca: pestaña "Diagramas" / vista `archify` para cualquier archivo (código, specs, notas). 3. MetaGenesis: mapas de arquitectura generados desde `architecture/*.md`. |
| **Integración con Genesis** | Desde Genesis se puede pedir "diagrama de esta ola" → agente usa skill archify → resultado en Biblioteca. |

---

## Archivos del repo que se tocan (plan de tareas)

### Para RSCode (app nativa + editor web fallback)

1. `src/lib/library/packages.ts` — añadir entrada `kind: "app"` para RSCode (desktop) + `kind: "editor"` para editor web compatible VS Code settings
2. `src/components/library/package-store.tsx` — icono y ficha RSCode (comingSoon en web, instalable en desktop)
3. `src/lib/ides/rscode.ts` — módulo puro: detección de binario, lanzamiento, sync de settings VS Code, health check
4. `src/components/ides/rscode-launcher.tsx` — botón "Abrir en RSCode" en Genesis / Library / App Launcher
5. `src/app/(app)/library/components/editor-web.tsx` — editor web (Monaco) que lee/escribe settings.json/keybindings.json VS Code
6. `src/components/layout/dock-config.ts` — añadir RSCode a DOCK_PRESETS (solo desktop)
7. `src/components/dashboard/apps/app-catalog.ts` — añadir RSCode a APP_CATALOG

### Para Archify (skill + vista Biblioteca + mapas)

1. `src/lib/agents/skills/archify.ts` — skill puro: `convertToDiagram(input, format) → DiagramResult`
2. `src/lib/library/archify-viewer.tsx` — componente visor de diagramas interactivos (HTML/Canvas/SVG)
3. `src/app/(app)/library/components/archify-tab.tsx` — pestaña "Diagramas" en Biblioteca
4. `src/lib/metagenesis/archify-maps.ts` — genera mapas de MetaGenesis desde `architecture/*.md`
5. `src/components/genesis/archify-maps-panel.tsx` — panel en Genesis para ver mapas de la ola actual

---

## Cola de seguimiento (tareas pequeñas, ≤3 archivos, ≤120 líneas c/u)

Ver `starseed_memory_root/olas/cola-ide-rscode-archify-1217.json`.

---

## Riesgos y limitaciones honestas

| Riesgo | Mitigación |
|--------|------------|
| RSCode binario no está en npm/gestor de paquetes | Descarga directa desde GitHub Releases (script en `rscode.ts`), verificación SHA256 |
| Extensiones VS Code que usan Node/Electron no funcionan | Documentar compatibilidad; solo extensiones "web-compatible" o nativas Rust |
| Tamaño de descarga en móviles | `comingSoon: true` en mobile/web con mensaje "Solo en escritorio"; editor web como alternativa |
| Archify genera HTML pesado | Opción `lightweight: true` → SVG simple; lazy-load del visor |
| Sync de settings VS Code entre web y desktop | Settings.json compartido en `~/.starseed/vscode-settings/` (sync por Supabase opcional) |

---

## Verificación

- `bash scripts/enjambre/tsc-turno.sh` — 0 errores
- `npx vitest run src/lib/ides/__tests__/rscode.test.ts` — pasa
- `npx vitest run src/lib/agents/skills/__tests__/archify.test.ts` — pasa
- `npx vitest run src/lib/library/__tests__/archify-viewer.test.tsx` — pasa
- `npx vitest run src/lib/metagenesis/__tests__/archify-maps.test.ts` — pasa
- Build: `next build` (solo cuando el enjambre esté parado, lo hace la dirección)