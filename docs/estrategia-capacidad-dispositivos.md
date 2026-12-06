# Estrategia de capacidad por dispositivo · modelos Bonsai

> capacidad-1002 · DOC1202 · 2026-12-06
> Contrato de capas: `architecture/capas-autoadaptables.md` · Catálogo firmado: `config/capas-astraura.json`
> Comprobación: `scripts/validar-modelos.py` (CAP1002) · Informe por aparato: `scripts/pruebas/bonsai-disponibilidad.py` (AG1002)

---

## 1. Qué decide este documento

Los modelos Bonsai (PrismML: ternario 1,58 bits y 1 bit puro) son **capas** que cada
neurona guarda solo si caben. La distribución no se decide por gusto: se decide por la
**RAM libre medida** y por el **disco**. Este documento fija los tamaños por defecto de
cada aparato y las reglas que los mueven.

Reglas que no se saltan (contrato de capas §11):

- **1,58 bits primero**: Ternary Bonsai antes que cualquier modelo de más bits.
- **Una capa solo se usa si su SHA-256 está en `config/capas-astraura.json`**. Sin SHA
  en el catálogo firmado, no se usa, aunque quepa.
- **Lo privado nunca sale** a un servidor público ni a una API externa: solo a
  dispositivos de la misma cuenta o a servidores propios.
- **LoRa nunca lleva pesos**: por Meshtastic viajan anuncios (`capa@versión#sha8`,
  ≤ 200 B), no el modelo.
- **Sin conexión, solo lo local**. En 2.º plano, solo el reflejo.

---

## 2. Tabla de tamaños por defecto

| Dispositivo | Modelo | Tamaño (GB) | RAM libre (GB) | Capa que cubre |
|---|---|---|---|---|
| A1 servidor | Ternary Bonsai 2 9B | 2,56 | 4,0 | palabra y razón para la malla |
| Mac | Ternary Bonsai 8B | 1,75 | 8,0 | razón local y contexto largo |
| Maggabox | Ternary Bonsai 2 27B | 5,93 | 16,0 | profunda (almacén y espejo) |
| Teléfono | Bonsai 1-bit 1.7B | 0,25 | 1,0 | palabra en la app nativa (teléfono y tableta) |
| Web/PWA | Ternary Bonsai 4B | 0,86 | 1,5 | palabra por WebGPU (ONNX) |

Esta tabla reproduce `TABLA_POR_DEFECTO` de `scripts/pruebas/bonsai-disponibilidad.py`;
sus cuatro primeras columnas son las que lee `analizar_tabla()`, así que el mismo
formato sirve para una persona y para el script. «Teléfono» cubre teléfono y tableta;
«Web/PWA» cubre la visita de navegador y la PWA instalada.

---

## 3. Cómo se comprueba que un modelo cabe

1. **Peso en disco**: el `.gguf` real; `disco_mb` del catálogo.
2. **RAM mínima**: `ram_min_mb = ceil((disco_mb × 1,5 + 1024) / 512) × 512`
   (`scripts/validar-modelos.py`; el catálogo aplica la misma fórmula a las entradas
   del banco).
3. **Encaje**: el modelo es apto si su RAM mínima cabe en la del aparato. En el
   planificador, una capa local solo es candidata cuando
   `ramMinMb ≤ mín(ram del perfil, presupuesto del medio)`
   (`src/lib/astraura/capas/planificador.ts`).

| Modelo | Disco (GB) | RAM mínima (GB) |
|---|---:|---:|
| Bonsai 1-bit 1,7B | 0,25 | 1,5 |
| Ternary Bonsai 1,7B | 0,37 | 2,0 |
| Ternary Bonsai 4B (Q2_0) | 0,86 | 3,0 |
| Ternary Bonsai 2 9B (PTQ1_0) | 2,0 | 4,0 |
| Ternary Bonsai 8B | 1,75 | 6,0 |
| Ternary Bonsai 2.5 27B | 5,93 | 8,0 |
| Bonsai 27B 1-bit | 3,90 | 12,0 |

El 9B de la tabla de reparto es la variante **Q2_0** que sirve el A1 (2,56 GB); en el
catálogo, la variante **PTQ1_0** del banco ocupa 1 997 MB. El tamaño que cuenta es el
del archivo real, no el del nombre.

**Veredicto** (`src/ai/astraura/model-fit.ts`): «no cabe» si el requisito supera lo
disponible; «justo» si el margen es menor de ×1,2; «bueno» a partir de ×1,2; y
«perfecto» solo con GPU y presupuesto cómodo. Con CPU (A1, Maggabox) nunca es
«perfecto»: el reparto entre RAM y CPU tiene un coste de velocidad real.

**Estado en el catálogo**: 1,7B, 4B y 8B están «recomendados»; el 1-bit de 1,7B y el
27B de 1 bit, «respaldo»; el 2.5 27B, «sugerido» (sustituye al 2 27B); y los 2B, 4B y
9B de Bonsai 2, «en banco» — no se usan hasta que `capas_banco.py` valida su SHA.

---

## 4. Reparto por medio: cuánto guarda cada uno

| Medio | Disco | RAM (presupuesto) |
|---|---|---|
| Web (visita) | 12 MB | 0; 1,5 GB solo con WebGPU y ≥ 4 GB de RAM |
| PWA instalada | ≤ 1 GB | 30 % de la memoria del aparato |
| App nativa (Tauri, Android, iOS) | 15 % del disco libre, tope 8 GB | 40 % de la memoria |
| Servidor (A1, propios) | lo que haya | 70 % de la RAM |

| Medio | Capas guardables | Qué carga |
|---|---|---|
| Web | reflejo | Needle de 2 a 6 capas (≤ 12 MB en caché) |
| PWA | reflejo, memoria, palabra | palabra 1,7B bajo demanda |
| Nativa | reflejo, memoria, palabra, razón | la profunda, en el servidor |
| Servidor | todas | 27B si cabe en RAM |

Fuente: `src/lib/astraura/capas/perfil-medio.ts`, que implementa el §4 del contrato de
capas. En 2.º plano (pestaña oculta, batería < 20 % o `saveData`) el presupuesto de RAM
baja a 0 y solo corre el reflejo.

**Web y PWA**: en el navegador la variante es la **ONNX (WebGPU)**, cuyo mínimo
declarado en el catálogo es 4 GB. El presupuesto de 1,5 GB del medio web es el margen
de ejecución, no el mínimo del modelo: por eso la palabra en web pide WebGPU, ≥ 4 GB
de RAM y el consentimiento de la persona, y por eso el planificador solo admite hoy
en la web la capa de reflejo.

---

## 5. Cada aparato, con su número

| Aparato | RAM | Papel en el reparto |
|---|---|---|
| Mac (M1, 8 GB) | 8 GB | 8B local para razón; nodo de la malla por WebRTC |
| A1 (Oracle, 2 OCPU, 12 GB, sin GPU) | 12 GB totales; ≈ 1,4 GB libres con el plan completo [estimado]; 4 GB reservados al servicio Bonsai | 9B servido en `127.0.0.1:8791` con `llama-server` en CPU (`MemoryMax` 3,5 GB); arranca con ≥ 3,5 GB libres |
| Maggabox (Debian 13, 4 núcleos, 3 GB, 405 GB libres) | 3 GB | nodo y almacén: guarda los pesados y los reparte; en RAM solo 1,7B y 4B |
| Teléfono / tableta | la del aparato | palabra con 1-bit 1,7B; 15 % del disco libre |
| Navegador / PWA | la del equipo | 4B ONNX por WebGPU; sin WebGPU, solo reflejo |

**Honestidad con la fila de la Maggabox**: la línea de la tabla por defecto (5,93 GB y
16 GB de RAM libre) describe el **almacén**, no la RAM de la caja. El 27B vive en su
disco (`~/StarSeed-almacen/modelos/bonsai-2.5-27b`) y el A1 lo sirve desde ahí; con
3 GB de RAM la Maggabox no lo carga. `scripts/validar-modelos.py` marca el 9B como no
apto para la Maggabox y el 1,7B y el 4B como aptos.

**Qué capa usa qué modelo** (`planificador.ts`, de mejor a más ligero):

| Capa | Candidatos |
|---|---|
| palabra | Ternary Bonsai 4B → Ternary 1,7B → Bonsai 1-bit 1,7B |
| razón | Ternary Bonsai 8B → BitNet b1.58 2B4T → Ternary 4B |
| profunda | Ternary Bonsai 2 27B → Bonsai 27B 1-bit → Ternary 8B |
| reflejo | Needle 3 (2 a 20 capas) |
| memoria | BitNet-embedding 0.6B → 270M → Needle 3 |

---

## 6. Cómo viaja el peso

Orden de fuentes (contrato de capas §6), y en este orden se pide la capa:

1. un dispositivo propio (WebRTC);
2. un par de la malla que anuncie el mismo SHA;
3. el espejo StarSeed en Oracle;
4. un servidor propio;
5. la fuente oficial (Hugging Face).

La descarga va por trozos binarios con SHA-256 por trozo y del archivo entero, y es
reanudable. **Una capa solo se usa si su SHA está en el catálogo firmado**, venga de
donde venga. Por Meshtastic (LoRa) solo viajan anuncios y respuestas cortas del
reflejo: los pesos, nunca.

**El A1 como capa servidor**: `scripts/puente/a1_bonsai.py` sirve el 9B con
`llama-server` solo en `127.0.0.1:8791`, con 4 096 de contexto y sin GPU. Con ≥ 10 GB
libres **sugiere** —no cambia solo— pasar al 2.5 27B desde el almacén de la Maggabox.

---

## 7. Cuando el sitio se queda corto

- **El almacén expulsa por uso**: la capa menos usada (LRU) sale según el presupuesto
  del medio; «fijar» una capa la protege (`src/lib/astraura/capas/almacen.ts`).
- **Cada día se mira si hay modelo nuevo** (`scripts/puente/capas_renovar.py`): se
  descarga al espejo de Oracle, se calcula el SHA y se corre el banco (latencia,
  tokens/s y calidad, con Jev de juez). Solo entra como «recomendado» si gana o empata
  con menos coste; el anterior queda de «respaldo» 14 días. Los dispositivos se
  actualizan dentro de su presupuesto y sin datos móviles si `saveData`.
- **Nada se sustituye sin pasar el banco**, y ninguna capa se usa sin SHA en el
  catálogo.

---

## 8. Qué está medido y qué es estimado

- **Medido**: los tamaños reales de los `.gguf` del catálogo; la RAM de los aparatos
  (Mac 8 GB, Maggabox 3 GB, A1 con 12 GB de plan); la fórmula de RAM mínima; los
  presupuestos por medio, que salen del código.
- **Estimado**: la RAM libre del A1 con el plan completo de servicios (≈ 1,4 GB, en
  `architecture/repos-libraria-1025.md`); los tokens/s, que `model-fit.ts` estima por
  roofline y no mide en esta caja; la línea de la Maggabox en la tabla por defecto,
  que es presupuesto de almacén y no RAM medida.
- **Sin medir**: el banco de calidad de los 2B, 4B y 9B de Bonsai 2; están «en banco»
  hasta que se valide su SHA. El 2.5 27B es «sugerido», no «recomendado».
- **Discrepancias abiertas**: (a) el presupuesto del medio web (1,5 GB) es menor que
  el mínimo declarado de las variantes ONNX del catálogo (4 GB), así que en navegador
  solo entra el reflejo; (b) la línea de la Maggabox de la tabla por defecto pide
  16 GB de RAM libre y la caja tiene 3 GB. Las dos se resuelven midiendo y ajustando
  la tabla, no documentalmente.

---

## 9. Cómo se presenta y verifica este documento

- **La tabla de reparto tiene cinco columnas**: en 280–430 px se desplaza horizontalmente
  y los números no se parten; las unidades viven en la cabecera, no en cada celda.
- **Identidad**: cuando esta tabla se muestre dentro del OS, es Astraura (acento cian
  `#00F0FF`, superficies `--aw-shell` y `--aw-surface`, tintas `--aw-ink`, `--aw-text`
  y `--aw-muted`), porque habla de motores y de capacidad, no de navegación; Trinity
  es la identidad de navegación (`memory/diseno/identidades.md`).
- **Ritmo**: escala φ y espaciado Fibonacci de `memory/diseno/armonia.md`; un solo
  acento, sin emojis y con iconos Lucide si algún día se dibuja.
- **Verificación** (matriz de `armonia.md`): 280; 360×780; 430×932; 768×1024;
  1024×1366; 1280×800; 1920×1080; 3840×2160. Sin desbordamiento horizontal de la
  página (la tabla sí puede desplazarse), sin texto cortado y con contraste ≥ 4,5:1.
- **Regla de oro del formato**: las tablas secundarias tienen tres columnas o menos,
  para que el parser del plan siga leyendo solo la tabla de reparto.

---

## 10. Fuentes

- `architecture/capas-autoadaptables.md` — contrato de capas (§1 tamaños, §3 capas,
  §4 medios, §6 almacén y fuentes, §9 renovación, §11 prohibiciones).
- `config/capas-astraura.json` — catálogo firmado: `disco_mb`, `ram_min_mb` y estado.
- `scripts/validar-modelos.py` — fórmula de RAM mínima y compatibilidad por aparato.
- `scripts/pruebas/bonsai-disponibilidad.py` — tabla por defecto e informe por aparato.
- `scripts/puente/a1_bonsai.py` — servicio Bonsai del A1 y sugerencia del 27B.
- `src/lib/astraura/capas/planificador.ts` y `perfil-medio.ts` — capas por tarea y
  presupuestos por medio.
- `src/ai/astraura/model-fit.ts` — encaje y veredicto de memoria.
- `architecture/almacenamiento-distribuido.md` y `architecture/arsenal-audiovisual-1205.md`
  — disco y RAM reales de la Maggabox; `architecture/repos-libreria-1025.md` — RAM del A1.
