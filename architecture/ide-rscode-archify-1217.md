# Plan honesto: RSCode y Archify en StarSeed OS (IDE1217P)

> **Fecha:** 2026-12-19 · **Estado:** borrador para revisión de Maggasukha.
> **Fuentes:** https://github.com/rokartur/rscode (Apache-2.0) · https://github.com/tt-a1i/archify (Apache-2.0)

---

## 1. Qué se integra y cómo

### 1.1 RSCode — IDE profesional de MetaGenesis

| Capa | Qué hace | Cómo se integra en StarSeed OS |
|------|----------|--------------------------------|
| **Escritorio (macOS/Linux/Windows)** | App nativa Rust, usa ajustes y extensiones de VS Code | Se preinstala en la **Biblioteca** del OS como app de tipo `native`. Desde Genesis/escritorios se lanza con `native-access.ts` (Adenda 99c) → abre el binario del SO. No corre dentro del navegador. |
| **Web / Android** | No existe build WASM ni web | En web/Android se ofrece **editor compatible con ajustes VS Code** ya presente en el OS (`/editor` basado en Monaco/CodeMirror, ya cableado a la cuenta). RSCode **no** corre en web; la ficha en la Biblioteca lo deja claro (`comingSoon: "Solo escritorio"`). |
| **Configuración compartida** | `settings.json`, `keybindings.json`, extensiones (`.vscode/extensions`) | La Biblioteca sincroniza la carpeta de configuración (`~/.config/rscode` ↔ `~/.vscode`) vía `memory-sync/manifest.ts` y `gdrive-brain-sync.ts`. El usuario abre RSCode y ya tiene sus temas, atajos y extensiones. |
| **Capas del OS** | Acceso a código en cualquier capa (pública/privada) | RSCode ve el repo clonado en la neurona (`~/Documents/starseed-os-main`) y los worktrees del enjambre. No toca Supabase ni claves: es un editor local. |

**Tamaño estimado:** ~120–180 MB comprimido (binario + runtime Rust). Se descarga bajo demanda desde la Biblioteca (GitHub Releases), no se empaqueta en el build de Next.js.

**Licencia:** Apache-2.0 → compatible, se puede redistribuir y modificar. Se añade aviso `NOTICE` en la ficha de la Biblioteca.

**Qué NO se puede:**
- RSCode **no corre en el navegador** (ni PWA, ni WebAssembly). En web/Android el OS usa su editor Monaco actual.
- No hay terminal integrada remota: la terminal de RSCode es la del SO anfitrión.
- Extensiones que necesiten Node.js nativo (algunas de VS Code) pueden no funcionar; se documenta en la ficha.

---

### 1.2 Archify — Diagramas interactivos para agentes y Biblioteca

| Capa | Qué hace | Cómo se integra en StarSeed OS |
|------|----------|--------------------------------|
| **Habilidad de agente** (preinstalada) | Convierte ideas/planes/código → diagramas HTML interactivos (Mermaid, PlantUML, GraphViz, D2) | Se registra en `src/lib/agents/skills.ts` como `archify-diagram` (tipo `skill`). Los agentes del enjambre y de la Biblioteca la invocan vía `tool: archify-diagram`. |
| **Vista en Biblioteca** | Renderiza diagramas `.archify.html` o `.mmd`/` .puml` / `.gv` / `.d2` | Nueva pestaña/visor en `/library` y en la ficha de cualquier archivo (`LibraryItem.kind === "diagram"`). Usa el renderer que Archify genera (HTML standalone, sin servidor). |
| **Mapas de MetaGenesis** | Diagramas de arquitectura, flujos de enjambre, topologías de red | Los archivos `.archify` se guardan en la Biblioteca (`kind: "diagram"`) y se enlazan desde `architecture/` y `memory/`. La vista muestra zoom, pan, capas, exportación PNG/SVG. |
| **Generación desde código** | `archify --input src/**/*.ts --output docs/arch/` | Tarea de enjambre programada (no bloqueante) que regenera diagramas de dependencias (`gitnexus` + Archify) y los sube a la Biblioteca. |

**Tamaño estimado:** ~15–25 MB (binario Go/Node + plantillas). Se preinstala en la Biblioteca como `tool` (no app), descargado bajo demanda.

**Licencia:** Apache-2.0 → compatible. Igual que RSCode: aviso `NOTICE` en la ficha.

**Qué NO se puede:**
- Archify **no es un editor de diagramas** (no se arrastra/nodos): genera desde texto. Para editar, el usuario toca el fuente (`.mmd`, `.d2`) en RSCode/Monaco y regenera.
- No renderiza en el navegador sin el HTML generado (no hay WASM). La vista de la Biblioteca carga el HTML estático.
- Diagramas muy grandes (>500 nodos) pueden lentificar la vista; se paginan/colapsan.

---

## 2. Dónde vive cada cosa en el repo

| Archivo / Carpeta | Qué contiene |
|-------------------|--------------|
| `src/lib/library/packages.ts` | Fichas `kind: "app"` (RSCode) y `kind: "tool"` (Archify) con `comingSoon`, `platforms`, `downloadUrl`, `license: "Apache-2.0"`. |
| `src/components/library/package-viewer.tsx` | Visor que detecta `kind: "diagram"` y renderiza el HTML de Archify en `<iframe sandbox>` o `<object>`. |
| `src/lib/agents/skills.ts` | Registro de `archify-diagram` como skill de agente (input: código/texto, output: archivo `.archify.html`). |
| `scripts/library/sync-rscode-archify.ts` | Script de CI (GitHub Actions) que baja releases de GitHub, verifica checksums y actualiza `packages.ts` con versiones nuevas. |
| `src/app/(app)/library/page.tsx` | Añade filtro "IDE / Diagramas" y tarjetas de RSCode/Archify. |
| `architecture/ide-rscode-archify-1217.md` | Este documento (fuente de verdad). |

---

## 3. Reglas de integración (mandan sobre el criterio)

1. **Nada en `node_modules` ni en el build de Next.js.** RSCode y Archify son binarios externos; la Biblioteca solo guarda metadatos y URLs de descarga.
2. **Sin claves en el código.** Las URLs de release usan variables de entorno (`RSCODE_RELEASE_URL`, `ARCHIFY_RELEASE_URL`) resueltas en CI.
3. **Honestidad radical:** fichas con `comingSoon: "Solo escritorio (macOS/Linux/Windows)"` para RSCode en web/Android; Archify muestra "Genera desde texto, no editor visual".
4. **Tareas ≤ 3 archivos, ≤ 120 líneas c/u.** Cada paso del plan es una tarea del enjambre.
5. **Puertas:** `tsc` (via `bash scripts/enjambre/tsc-turno.sh`) → `vitest` (solo lo tocado) → revisión → integración.
6. **Geometría sagrada en la UI:** tarjetas de la Biblioteca usan proporción φ (1.618:1), radios armónicos (`--radius-lg` 24px), espaciado Fibonacci (`fib-21`, `fib-34`), acento cian Astraura (`#00F0FF`) para RSCode, violeta (`#A855F7`) para Archify (ver `memory/diseno/armonia.md` y `identidades.md`).

---

## 4. Cola de seguimiento (tareas pequeñas)

Ver `starseed_memory_root/olas/cola-ide-rscode-archify-1217.json` — cada tarea tiene `id`, `ola`, `titulo`, `archivos` (≤3), `depende`, `prompt` (módulo puro ≤120 líneas).

### Resumen de tareas

| ID | Título | Archivos | Depende |
|----|--------|----------|---------|
| `IDE1217P-01` | Ficha RSCode en Biblioteca (app nativa) | `packages.ts`, `package-viewer.tsx` | — |
| `IDE1217P-02` | Ficha Archify en Biblioteca (tool + visor diagramas) | `packages.ts`, `package-viewer.tsx` | `IDE1217P-01` |
| `IDE1217P-03` | Skill `archify-diagram` para agentes | `skills.ts`, `archify-diagram.ts` | `IDE1217P-02` |
| `IDE1217P-04` | Script CI de sincronización de releases | `sync-rscode-archify.ts` | `IDE1217P-02` |
| `IDE1217P-05` | UI Biblioteca: filtros y tarjetas IDE/Diagramas | `library/page.tsx` | `IDE1217P-02` |
| `IDE1217P-06` | Tests unitarios (fichas, skill, visor) | `__tests__/packages-ide.test.ts`, `__tests__/archify-skill.test.ts` | `IDE1217P-03` |

---

## 5. Verificación de cierre

- `tsc --noEmit` limpio (via `bash scripts/enjambre/tsc-turno.sh`).
- `vitest run` de los archivos de test nuevos en verde.
- Fichas visibles en `/library` en móvil (360px), tablet (768px), escritorio (1920px), TV (3840px) — sin overflow horizontal, contraste ≥ 4.5:1, dianas ≥ 44px.
- RSCode se lanza desde la ficha en escritorio (macOS/Linux/Windows) y abre el repo clonado.
- Archify genera un diagrama desde código de prueba y se ve en el visor de la Biblioteca.
- Licencias Apache-2.0 con aviso `NOTICE` en ambas fichas.

---

## 6. Queda fuera de alcance (no se hace en esta ola)

- Compilar RSCode desde fuente ni mantener fork propio.
- Extensiones de VS Code que fallen en RSCode: se documenta, no se arregla.
- Editor web basado en RSCode (no existe upstream).
- Colaboración en tiempo real dentro de RSCode (el OS usa su propia sync Supabase).
- Archify como editor visual (drag-drop de nodos).
- Sincronización bidireccional de diagramas (diagrama → código).