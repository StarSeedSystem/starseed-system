# Auditoría de medios de MetaGenesis (AUD1217A)

Ventana: **48 h, del 20-12 07:55 UTC al 22-12 07:55 UTC**. Hecha desde el carril de la nube de Claude.

## Qué se pudo medir y qué no

Se midió con la API de GitHub de este repositorio (ejecuciones, pasos, registros de jobs y ramas), con `git log`
y leyendo el código. **No se pudo medir** lo que solo vive en la Mac: `~/.starseed/`, los registros de
`/tmp`, `room-cli`, y las sesiones de Colab, Antigravity, Hermes, Codex y NotebookLM. «Sin medir» **no** significa
«sin uso». La tarea AUD1217B-U1 de la cola crea el parte que lo mide allí.

## Resumen por medio

| Medio | ¿Se usó en 48 h? | Cuánto | Qué lo frena | Qué cablear |
|---|---|---|---|---|
| GitHub Actions · enjambre | Sí | 145 runs, 5101 min | La mayoría acaba sin entregar (abajo) | B2 |
| GitHub Actions · comprobar | Sí | 184 runs, 1027 min (90 verdes, 91 rojos, 1 en marcha) | Rojos sin clasificar aquí | — |
| GitHub Actions · CI web | Sí | 74 runs, 2006 min (38 verdes, 17 rojos, 17 cancelados) | — | — |
| Flota gratuita | Sí | 25 commits «Enjambre libre v2»: 20 freellmapi, 4 NIM, 1 Claude | 429 de cupo diario en la nube | B2 |
| Claude en la nube | Sí | 4 commits en `main` | No auditado | — |
| Oracle A1 | Sí | 15 ramas `nube/a1-*` con fecha 20–22 | Sin código en hilos de Cloudroom (a propósito) | U1 |
| Cloudroom | **Sin entregas visibles** | 0 ramas `nube/cr-*` desde el 15-12; hilos sin medir | Ver abajo | U1, U2 |
| Maggabox | Sin medir | — | — | U1 |
| Google Colab | Sin medir | Ninguna rama ni archivo versionado | `colab_usos` no lo llama nadie | C1 |
| Antigravity (`agy`) | Sin medir | 0 commits firmados por él | Solo existe en la Mac (y el A1 para directores) | U1 |
| Codex | Sin medir | 0 commits firmados por él | Solo en la Mac; cupo semanal (`cupo_codex`) | U1 |
| Hermes | Sin medir | Sin rastro en git (es dirección, no escritor) | Solo en la Mac | O1 |
| NotebookLM | Sin medir | Sin rastro en git | La sesión es del A1 | O1 |

El clon de esta sesión es superficial y no ve commits de la Mac sin publicar.

## GitHub Actions: el gasto que no rinde

De los 145 runs de `enjambre-nube`: 36 verdes (34 dejaron rama `nube/<run>`), 108 rojos y 1 en marcha.
De los rojos:

- **84 son «cero commits»** y suman **2480 minutos** (casi la mitad de los 5101). GitHub los muestra bajo el paso
  «Validar cargo check en native/» porque el recuento de commits vive dentro de ese paso: el nombre engaña.
- Solo **1** es un fallo real de `cargo check`, y 1 de «Entregar».
- En **22** la API no señala ningún paso fallido: causa sin determinar.
- De los 84, **70** registros mencionan «cupo del día agotado (429)». Es presencia, no prueba de que sea la causa única.
- De los 84, **16** (622 min) sí dejaron rama `nube-ola/<run>`: hubo trabajo que no llegó a integrarse.
  `traer_nube.py` ya recupera esas ramas (48 h de ventana); aquí no se comprobó si las recuperó.

El remoto tiene **14 663 ramas** (11 940 `nube-ola/*`, 2456 `nube/*`) y el workflow descarga todo el
historial (`fetch-depth: 0`). No se borra nada en esta tarea: borrar ramas pide la regla de `metagenesis.md`.

**Para la dirección** (no va a la cola, el enjambre no toca `.github/`): separar en `enjambre-nube.yml` el recuento de
commits en su propio paso, «¿Entregó algo?».

## Cloudroom

No hay `room-cli` en este medio, así que hilos por máquina (Mac, Maggabox, A1, nube) y `room-cli usage` quedan
**sin medir**. Lo que sí se ve:

- Ramas `nube/cr-*`: 17 en total; 14 del 24-10, 1 del 25-10, 1 del 27-10 y la última del **15-12**. Los sueños no
  crean rama (son de solo lectura) y no puede descartarse que se haya borrado alguna ya integrada.
- Frenos que pone el código (no son fallos, son topes):
  - nube: `TOPE_DIA = 6` hilos al día, `MAX_VIVOS = 3` abiertos, 2 sueños de nube a la vez;
  - máquinas propias: 1 sueño por máquina; el A1 es «solo sueños» desde que se le llenó el disco (17-12);
  - créditos: 90 al día (`cloudroom_creditos_dia`);
  - el código solo recibe las tareas que la Mac cede.
- Quien lanza hilos en el código es «Buscar más capacidad» (`buscar_capacidad.py`, ~30 min). `director-nube.py`
  declara que no lanza Cloudroom.
- Nada deja historia de **por qué** una pasada lanzó 0. Sin eso, cada reclamo se investiga de cero.

## Herramientas abiertas sin uso

Sin ningún llamador fuera de sus propias pruebas y documentos (`git grep`, 22-12):

| Módulo | Qué hace | Propuesta |
|---|---|---|
| `colab_usos.py` | Elige qué trabajos van a Colab (GPU) | Cablear (C1) |
| `sesiones_medios.py` | Mide si cada medio tiene sesión y cupo | Cablear (O1) |
| `hermes_capacidades.py` | Mide lo que Hermes puede hacer | Cablear (O1) |
| `actividad_notebooklm.py` y `_web.py` | Novedades de los cuadernos | Cablear (O1) |
| `limpiar_medios.py` | Limpieza manual de `medios.json` | Dejar: es de uso a mano |

Alguno podría lanzarse a mano o desde fuera del repositorio; eso no se ve aquí.

## Orden propuesto

1. **U1** y **U2**: el parte de uso por medio, para dejar de discutir sin datos.
2. **B2**: frenar los jobs de GitHub cuando los últimos no entregan.
3. **C1** y **O1**: conectar lo que está escrito y nadie llama.

Cola: `starseed_memory_root/olas/cola-auditoria-medios-1217.json`.
