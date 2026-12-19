# SOP — RSCode y Archify en StarSeed OS (IDE1217P)

> **Fecha:** 2026-12-19 · **Estado:** plan honesto para decisión de Maggasukha.
> Petición: instalar RSCode (VS Code en Rust) como IDE profesional de MetaGenesis y Archify (diagramas interactivos) como habilidad de agentes y vista en Biblioteca/Mapas.

---

## 1. Qué es cada cosa

| | RSCode | Archify |
|---|---|---|
| **Repo** | `rokartur/rscode` | `tt-a1i/archify` |
| **Licencia** | Apache-2.0 | Apache-2.0 |
| **Qué hace** | VS Code reconstruido en Rust; apps nativas macOS/Linux/Windows; usa ajustes y extensiones de VS Code | Convierte ideas/planes/código en diagramas HTML interactivos; habilidad de agente |
| **Tamaño** | ~150-200 MB por binario nativo (Rust + dependencias) | ~5-10 MB (WASM/JS bundle) |
| **Ejecución** | Solo nativo (no corre en navegador) | Navegador (WASM) + CLI |
| **Estado** | Activo, releases regulares | Activo, usado por agentes |

---

## 2. Plan honesto de integración

### 2.1 RSCode — IDE nativo de escritorio

**Lo que SÍ se integra:**
- RSCode como **app nativa preinstalada** en la Biblioteca del OS (`kind: "app"`, `payload: { route: "/ide/rscode" }` o esquema `starseed://ide/rscode`).
- Entrada en el **OmniDock** y **App Launcher** para lanzarlo desde Genesis/Escritorios en macOS/Linux/Windows.
- En web/Android: **editor compatible con ajustes de VS Code** (p. ej. `monaco-editor` + `vscode-settings` sync) — NO es RSCode, es un editor web que respeta `settings.json`, `keybindings.json` y extensiones declarativas.
- Asociación de archivos de código (`.ts`, `.rs`, `.py`, etc.) para abrirlos en RSCode desde la Biblioteca/Explorer.
- Configuración compartida: la Biblioteca sincroniza `settings.json`/`keybindings.json` del usuario (Supabase `user_settings.prefs.vscode`) para que RSCode y el editor web arranquen iguales.

**Lo que NO se puede:**
- **RSCode no corre dentro de una web**. Es binario Rust nativo; no hay puerto WebAssembly ni servidor incrustado que sirva la UI.
- No se puede «embeber» RSCode en `/agent`, `/crear` ni en iframes.
- No se puede instalar extensiones de VS Code que requieran Node.js nativo desde la web (solo las que son puras WASM/JS).

**Licencia:** Apache-2.0 → compatible, se puede distribuir y modificar. El binario se firma y se distribuye desde nuestros releases (GitHub Releases del OS) o se compila en CI.

**Tamaño en repo:** Los binarios NO van en el repo. Se descargan en la instalación de la app nativa (Tauri/Electron wrapper o instalador propio) o se incluyen en el bundle de la app de escritorio del OS (si la hay).

### 2.2 Archify — Habilidad de agente + Vista de diagramas

**Lo que SÍ se integra:**
- **Habilidad preinstalada** en la Biblioteca de agentes (`kind: "skill"`, `id: "archify"`). El agente la invoca para generar diagramas desde código/planes.
- **Vista de diagramas en la Biblioteca** (`/library?view=archify` o pestaña «Diagramas»): renderiza el HTML interactivo que produce Archify.
- **Mapas de MetaGenesis** (`/genesis/mapas` o pestaña en Genesis): Archify renderiza la topología de agentes, neuronas, flujos de datos, etc.
- CLI `archify` disponible en la neurona (instalado vía `cargo install archify` o binario precompilado) para que los agentes de fondo lo usen.
- Exportación a Mermaid/PlantUML/SVG/PNG desde la vista.

**Lo que NO se puede:**
- No es un editor de diagramas tipo draw.io: genera a partir de código/texto, no se edita a mano el grafo (salvo re-generando).
- Requiere WASM en navegador (funciona en todos los targets del OS: web, PWA, Android, TV).

**Licencia:** Apache-2.0 → compatible, se puede embeber el bundle WASM/JS en el OS.

**Tamaño en repo:** Bundle WASM/JS (~2-5 MB) se sirve desde `public/archify/` o CDN; no pesa en el bundle de Next.js.

---

## 3. Arquitectura de integración

### 3.1 Biblioteca (Library) — punto único de distribución

`src/lib/library/packages.ts` recibe dos entradas nuevas:

```ts
// RSCode (solo escritorio)
{
  id: "rscode",
  kind: "app",
  label: "RSCode",
  iconKey: "rscode",
  payload: { route: "/ide/rscode", schema: "starseed://ide/rscode" },
  platforms: ["macos", "linux", "windows"],
  comingSoon: { web: true, android: true, reason: "RSCode es nativo; en web usa editor compatible" },
  metadata: { license: "Apache-2.0", upstream: "https://github.com/rokartur/rscode" }
}

// Archify (habilidad + vista)
{
  id: "archify",
  kind: "skill",
  label: "Archify",
  iconKey: "archify",
  payload: { wasmUrl: "/archify/archify.wasm", jsUrl: "/archify/archify.js" },
  platforms: ["web", "pwa", "android", "desktop", "tv"],
  metadata: { license: "Apache-2.0", upstream: "https://github.com/tt-a1i/archify" }
}
```

### 3.2 Editor web compatible (para web/Android)

Nueva ruta `/ide/web` (o `/editor`) con:
- `monaco-editor` + `@vscode/settings-sync` (o implementación propia ligera).
- Lee `user_settings.prefs.vscode` (Supabase) → aplica `settings.json`, `keybindings.json`.
- Extensiones: solo las declarativas (JSON) + WASM; las nativas se marcan `desktop-only`.

### 3.3 Genesis / MetaGenesis Maps

- Pestaña «Mapas» en Genesis (`/genesis?tab=mapas`) usa Archify para renderizar:
  - Topología de neuronas (malla P2P, WebRTC, estado).
  - Grafo de agentes del enjambre (quién escribe qué, dependencias).
  - Flujo de datos (Supabase Realtime, mesh, synaptic, neuronas).
- Archify se invoca como skill desde los agentes del enjambre para generar diagramas de arquitectura en las tareas.

### 3.4 App nativa de escritorio (si existe / Tauri)

Si el OS tiene app Tauri (`src-tauri/`), RSCode se puede:
- Incluir como sidecar binary (compilado en CI) → se lanza con `Command::new("rscode")`.
- O instalar vía `cargo install rscode` en el setup del usuario (más ligero).

---

## 4. Qué NO se hace (límites honestos)

| Tema | Qué no se hace |
|---|---|
| RSCode en web | No hay WASM, no hay servidor embebido. El editor web es **otra cosa** (Monaco + settings sync). |
| Extensiones nativas en web | No corren; se marcan `desktop-only` en el catálogo de extensiones. |
| Binarios en repo | Nunca. Se descargan en install-time o vienen en app Tauri. |
| Archify como editor visual | No es draw.io; genera a partir de texto/código. |
| Fork propio de RSCode | Se usa upstream; solo se empaqueta/distribuye. Si hace falta patch, se hace upstream. |

---

## 5. Tareas de seguimiento (colas pequeñas, ≤3 archivos, ≤120 líneas)

Ver `starseed_memory_root/olas/cola-ide-rscode-archify-1217.json`.

---

## 6. Verificación

- `tsc --noEmit` limpio.
- `vitest` de los módulos nuevos (`library/packages.ts` extensiones, skill Archify, editor web settings-sync).
- `next build` solo cuando el enjambre esté parado (regla de la Mac 8 GB).
- Comprobación visual en Genesis (Mac localhost:9002) y en web (starseed-os.vercel.app).

---

## 7. Decisión pendiente de Maggasukha

1. ¿RSCode se distribuye como sidecar en app Tauri del OS, o como instalador independiente que la Biblioteca lanza?
2. ¿El editor web compatible (`/ide/web`) vive en este repo o en uno aparte (`StarSeedSystem/starseed-ide-web`)?
3. ¿Archify WASM se sirve desde `public/archify/` (este repo) o CDN externo?