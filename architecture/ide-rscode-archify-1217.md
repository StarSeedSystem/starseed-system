# Plan IDE1217P — RSCode y Archify en StarSeed OS

**Maggasukha (17-12):** instalar RSCode (editor VS Code en Rust, Apache-2.0) y
Archify (habilidad de agentes para diagramas HTML, Apache-2.0) preinstalados
en la Biblioteca de StarSeed OS. Plan honesto: qué se integra, cómo, qué no
se puede. Sin cola JSON: solo fases y tareas propuestas.

---

## 1 · RSCode (rokartur/rscode) — editor de código, Apache-2.0

**Qué es:** «Visual Studio Code, rebuilt in Rust». Aplicación de escritorio nativa
(macOS Apple Silicon/Intel, Linux AppImage/.deb/.rpm, Windows MSI) en Rust +
Tauri, con LSP, Git, terminal integrada y extensiones/ajustes de VS Code.
**Licencia:** Apache-2.0 (verificada 2026-12-17). **Tamaño:** binarios
~100–200 MB; sin dependencias de nube.

**Integración en StarSeed OS:**

- **Escritorio (macOS/Linux/Windows):** RSCode como app nativa que se abre
  desde el OmniDock / App Launcher de StarSeed. La Biblioteca ya registra la
  ficha `lib-rokartur-rscode` (preinstalada: cero descarga, cero ejecución; registra
  el enlace y abre el binario local).

- **Web / Android:** RSCode **no corre dentro del navegador**. Allí se ofrece
  un editor web compatible con los ajustes y extensiones de VS Code (no es RSCode)
  para editar lienzos, Astraura, Protomolécula y cualquier capa pública o
  privada desde el código.

**Propósito en el IDE de MetaGenesis:** RSCode provee el editor de código
oficial reescrito en Rust, usado para editar capas de Astraura, protomoléculas,
archivos de configuración del OS y cualquier activo de Genesis. Se integra con
el OmniDock como aplicación de Desarrollo.

---

## 2 · Archify (tt-a1i/archify) — habilidad de agentes y diagramas, Apache-2.0

**Qué es:** convierte ideas, planes o código en diagramas interactivos HTML
(C4, secuencia, flujo, despliegue) desde lenguaje natural. Python 3.10+,
funciona como skill de agente sin servidor.
**Licencia:** Apache-2.0 (verificada 2026-12-17). **Tamaño:** módulo ligero,
sin dependencias de nube.

**Integración en StarSeed OS:**

- **Skill preinstalada de Aurora y del enjambre** (`lib-tt-a1i-archify`,
  `corre_aqui: true`, `claude: skill`). Disponible como habilidad del agente
  de IA para generar diagramas a partir de descripciones textuales.

- **Vista de diagramas en la Biblioteca:** cualquier archivo de StarSeed OS
  puede tener un diagrama Archify asociado, visible en el explorador de la
  Biblioteca. Los diagramas aparecen también en los mapas de MetaGenesis:
  canvas, flujo de dependencias, topología de capas.

- **Generación desde el IDE:** al editar un archivo en RSCode, el usuario puede
  invocar a Archify (desde la paleta de comandos o un atajo) para obtener un
  diagrama HTML C4 que representa la estructura del código o del sistema.

**Propósito en el IDE de MetaGenesis:** Archify sirve como puente entre el
código/texto y la representación visual, permitiendo a agentes y usuarios
generar rápidamente diagramas C4 (Context, Containers, Components, Code)
de cualquier módulo de StarSeed OS, de los flujos de Astraura, o de la
Protomolécula.

---

## 3 · Qué NO se puede (honestidad radical)

- RSCode no corre dentro de una web ni del navegador del OS: solo app nativa
  de escritorio. No hay versión "web app" de RSCode dentro de StarSeed.

- Instalar en la Biblioteca solo registra la ficha y el enlace; la instalación
  real (binario de RSCode, skill de Python de Archify) la hace cada nodo de
  MetaGenesis según su plataforma y sistema operativo.

- Archify genera diagramas HTML estáticos; no es un editor interactivo ni
  mantiene estado vivo con el código vivo. Es una herramienta de visualización
  y documentación, no de ejecución.

- RSCode no se usa como motor de renderizado o compilador dentro del OS; es
  la herramienta de edición elegida por desarrolladores que trabajan localmente.

---

## 4 · Fases y tareas propuestas

### Fase 1 · Registro e instalación base

- [ ] **T1:** Registrar fichas de RSCode y Archify en la catálogo de la Biblioteca
  (`src/lib/library/packages.ts`) con `kind: "app"` y `kind: "skill"` respectivamente.
- [ ] **T2:** Añadir enlaces de lanzamiento en `src/components/layout/dock-config.ts`
  para RSCode en `DOCK_PRESETS` (solo escritorio).
- [ ] **T3:** Verificar que la skill de Archify está cargable desde el enjambre
  (`scripts/puente/antigravity_flota.py`) sin dependencias de red.

### Fase 2 · Integración en superficies de MetaGenesis

- [ ] **T4:** Crear componente de vista de diagrama en la Biblioteca que muestre
  la salida de Archify (HTML renderizado) para cualquier archivo seleccionado.
- [ ] **T5:** Añadir acción de paleta de comandos en RSCode (`Cmd/Ctrl+K`) para
  invocar a Archify y generar un diagrama del archivo abierto.
- [ ] **T6:** Integrar diagramas Archify en el panel de propiedades de la Protomolécula,
  mostrando estructura de capas o dependencias.

### Fase 3 · Canvas y navegación

- [ ] **T7:** Añadir soporte para incrustar diagramas Archify HTML en el Lienzo
  de Genesis (áreas de visión múltiple, superposición informativa).
- [ ] **T8:** Permitir que diagramas de Archify aparezcan como vistas rápidas
  (`quick-options-grid.tsx`) al pasar el cursor sobre referencias de código en
  cualquier superficie de MetaGenesis.
- [ ] **T9:** Documentar atajos y flujos de trabajo: `RSCode → Archify → diagrama`
  como secuencia estándar para documentación de capas.

### Fase 4 · Validación y entrega

- [ ] **T10:** Probar que RSCode se abre correctamente desde OmniDock en las tres
  plataformas (macOS, Linux, Windows) mediante lanzamientos automatizados.
- [ ] **T11:** Probar que Archify genera diagramas HTMLválidos a partir de
  descripciones de módulos de Astraura, Protomolécula y código del OS.
- [ ] **T12:** Revisar que no se introducen rutas absolutas de disco (`/Users/alex/...`)
  ni claves de API en ningún archivo de la integración.
- [ ] **T13:** Confirmar que ambas herramientas son autoporteables: RSCode por
  binarios nativos, Archify por módulo Python sin dependencias de nube.

---

**Nota final:** Este documento describe el plan de integración de RSCode y Archify
como herramientas nativas y habilidades de agentes respectivamente, dentro del IDE
de MetaGenesis, su superficie de Genesis y el lienzo del sistema. No incluye
colas JSON, rutas de aplicación específicas ni paquetes de la Biblioteca: solo
fases y tareas como lista para ejecución ordered. La integración real la realiza
cada nodo de MetaGenesis según su plataforma, tal como está definido en las secciones
anteriores.

*Fin del documento IDE1217P.*