/**
 * Requisitos por neurona de la tanda 1213 y catálogo de la Protomolécula (LIB1213F).
 *
 * Contrato: `architecture/repos-libreria-1213.md` §5 + datos `config/repos-libreria-1213.json`.
 * Aquí van SOLO las fichas de grupo `ia-local` y `audiovisual` con `kind` `ai-source` o `tool`
 * (168). Cada ficha anota requisitos honestos —RAM, VRAM, GPU, arquitecturas, SO— leídos del
 * README de GitHub (13-12-2026, con `gh api`), y `corre_en(ficha, neurona)` decide con las
 * mismas reglas de `src/lib/recursos-ia/compatibilidad.ts` (SO y arquitectura bloquean, la
 * VRAM solo cuenta si hay GPU con memoria propia, la RAM es total del equipo).
 *
 * Honestidad: lo que el README no dice queda `sin dato` (ramGb/vramGb/gpu = "sin dato" o
 * null) y `corre_en` devuelve `{ si: null }` con motivo «sin dato…». Nunca un sí inventado.
 *
 * Módulo PURO: sin `node:*`, sin red, sin disco. Lo importa el cliente y el servidor.
 */
import type { Arquitectura, Acelerador } from "../recursos-ia/tipos";
import { familiaSo } from "../recursos-ia/compatibilidad";

/** Neurona donde una ficha de la tanda podría correr. */
export type IdNeurona1213 = "mac" | "a1" | "maggabox" | "colab";

/** Requisitos honestos de una ficha: `null` en un campo = el README no lo declara. */
export interface RequisitosFicha1213 {
    /** id de la ficha en config/repos-libreria-1213.json (p. ej. "lib-ggml-org-llama-cpp"). */
    id: string;
    /** Repositorio canónico owner/repo. */
    repo: string;
    grupo: "ia-local" | "audiovisual";
    kind: "ai-source" | "tool";
    /** RAM mínima del equipo en GB; null = sin dato. */
    ramGb: number | null;
    /** VRAM mínima en GB (GPU con memoria propia); null = sin dato o no aplica. */
    vramGb: number | null;
    /** GPU/acelerador que exige; "sin dato" si el README no lo dice. */
    gpu: Acelerador | "cpu" | "sin dato";
    arquitecturas?: Arquitectura[];
    /** Familias de SO aceptadas ("macos", "linux", "windows"…); vacío = cualquiera. */
    so?: string[];
    /** De dónde sale cada dato y qué no se sabe (frase honesta para la Librería). */
    nota: string;
}

/** Capacidades de una neurona del sistema para decidir `corre_en`. */
export interface Neurona1213 {
    id: IdNeurona1213;
    nombre: string;
    ramGb: number;
    vramGb?: number;
    /** "metal" = Apple Silicon con memoria unificada; "ninguna" = solo CPU. */
    gpu: Acelerador | "ninguna";
    memoriaUnificada?: boolean;
    arquitectura: Arquitectura;
    so: string;
    /** Disco libre orientativo en GB (Maggabox = almacén). */
    discoGb?: number;
}

/** Las cuatro neuronas del sistema según el contrato §5 y arquitectura/almacenamiento-distribuido.md. */
export const NEURONAS_1213: Record<IdNeurona1213, Neurona1213> = {
    mac: {
        id: "mac", nombre: "Mac (M1, 8 GB)", ramGb: 8, gpu: "metal", memoriaUnificada: true,
        arquitectura: "arm64", so: "macOS",
    },
    a1: {
        id: "a1", nombre: "A1 (ARM, 12 GB, sin GPU)", ramGb: 12, gpu: "ninguna",
        arquitectura: "arm64", so: "Linux",
    },
    maggabox: {
        id: "maggabox", nombre: "Maggabox (almacén, ~3 GB RAM)", ramGb: 3, gpu: "ninguna",
        arquitectura: "x86_64", so: "Linux", discoGb: 324,
    },
    colab: {
        id: "colab", nombre: "Colab (T4, 16 GB de VRAM)", ramGb: 12, vramGb: 16, gpu: "cuda",
        arquitectura: "x86_64", so: "Linux",
    },
};

/** Veredicto de `corre_en`: `si` true/false, o null cuando falta dato para decidir. */
export interface Veredicto1213 {
    si: boolean | null;
    motivo: string;
}

/** Busca la ficha en el catálogo por id (o por repo si no hay id). */
export function requisitoDe1213(ref: { id?: string; repo?: string }): RequisitosFicha1213 | undefined {
    return REQUISITOS_1213.find((r) => (ref.id && r.id === ref.id) || (ref.repo && r.repo === ref.repo));
}

/*
 * Catálogo 1213 — requisitos leídos de cada README en GitHub (13-12-2026, `gh api repos/<r>/readme`).
 * Lista, en el orden de `config/repos-libreria-1213.json`: primero los `ai-source` (los que
 * cargan pesos de un modelo) y luego las `tool`. Cuando el README no declara un mínimo, el
 * campo va null/"sin dato" y la nota lo dice; no se copiaron cifras de blogs ni de memoria.
 */
export const REQUISITOS_1213: readonly RequisitosFicha1213[] = [
    // ── ai-source: motores y modelos ──────────────────────────────────────────
    { id: "lib-black-forest-labs-flux", repo: "black-forest-labs/flux", grupo: "audiovisual", kind: "ai-source", ramGb: null, vramGb: null, gpu: "cuda",
      nota: "README (13-12): inferencia FLUX.1 con PyTorch/CUDA; sin VRAM declarada → sin dato de VRAM, sí GPU NVIDIA." },
    { id: "lib-cactus-compute-needle", repo: "cactus-compute/needle", grupo: "ia-local", kind: "ai-source", ramGb: null, vramGb: null, gpu: "cpu",
      nota: "README: modelo fundacional de 45M parámetros en binario de 14 MB, offline para extracción y tool calling en dispositivos → CPU, sin GPU." },
    { id: "lib-fermionresearch-phonon", repo: "fermionresearch/phonon", grupo: "audiovisual", kind: "ai-source", ramGb: null, vramGb: null, gpu: "cpu",
      nota: "README: reconocimiento de voz en CPU (Linux x86-64 y ARM, Windows, macOS) y en NVIDIA por la imagen CUDA; modelo inglés de 164 MB." },
    { id: "lib-heartmula-heartlib", repo: "HeartMuLa/heartlib", grupo: "audiovisual", kind: "ai-source", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "README sin requisitos de hardware en local (insiste en la vía online sin GPU) → sin dato de RAM/VRAM/GPU." },
    { id: "lib-kyutai-labs-pocket-tts", repo: "kyutai-labs/pocket-tts", grupo: "audiovisual", kind: "ai-source", ramGb: null, vramGb: null, gpu: "cpu",
      nota: "README: TTS de 100M parámetros en CPU, «sin GPU» (PyTorch CPU basta); clonación de voz incluida." },
    { id: "lib-lightricks-ltx-2", repo: "Lightricks/LTX-2", grupo: "audiovisual", kind: "ai-source", ramGb: null, vramGb: null, gpu: "cuda",
      nota: "README: vídeo+audio sincronizado en local; pipelines de mayor calidad «con más VRAM», sin cifra → sin dato de VRAM." },
    { id: "lib-microsoft-trellis-2", repo: "microsoft/TRELLIS.2", grupo: "audiovisual", kind: "ai-source", ramGb: null, vramGb: 24, gpu: "cuda",
      nota: "README: «An NVIDIA GPU with at least 24GB of memory is necessary» (verificado en A100/H100); 4B parámetros imagen→3D." },
    { id: "lib-misolabsai-misotts", repo: "MisoLabsAI/MisoTTS", grupo: "audiovisual", kind: "ai-source", ramGb: 20, vramGb: null, gpu: "cpu",
      nota: "README: TTS grande (~8B) «high-VRAM GPU» para interactivo; en CPU pide ~20 GB de RAM en bfloat16 → GPU preferida, CPU solo con 20 GB." },
    { id: "lib-nvidia-personaplex", repo: "NVIDIA/personaplex", grupo: "audiovisual", kind: "ai-source", ramGb: null, vramGb: null, gpu: "cuda",
      nota: "README: conversación de voz en tiempo real (NVIDIA); menciona GPUs Blackwell, sin VRAM declarada → sin dato de VRAM." },
    { id: "lib-nvlabs-motionbricks", repo: "NVlabs/motionbricks", grupo: "audiovisual", kind: "ai-source", ramGb: null, vramGb: null, gpu: "cuda",
      nota: "README: el runtime usa TensorRT y «requires an NVIDIA GPU» (probado en RTX 4090); sin VRAM mínima declarada." },
    { id: "lib-nvlabs-sana", repo: "NVlabs/Sana", grupo: "audiovisual", kind: "ai-source", ramGb: null, vramGb: null, gpu: "cuda",
      nota: "README de la familia SANA (imagen/vídeo eficiente): sin mínimo de VRAM en el README principal → sin dato." },
    { id: "lib-openai-whisper", repo: "openai/whisper", grupo: "audiovisual", kind: "ai-source", ramGb: null, vramGb: null, gpu: "cpu",
      nota: "README: transcripción con PyTorch; corre en CPU (más lento) o GPU si la hay; sin mínimos declarados." },
    { id: "lib-qwenlm-qwen3-tts", repo: "QwenLM/Qwen3-TTS", grupo: "audiovisual", kind: "ai-source", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "README: instalación con `qwen-tts` (Python 3.12), sin requisitos de hardware declarados → sin dato." },
    { id: "lib-resemble-ai-chatterbox", repo: "resemble-ai/chatterbox", grupo: "audiovisual", kind: "ai-source", ramGb: null, vramGb: null, gpu: "cpu",
      nota: "README: Chatterbox-Nano (110M) pensado para CPU en el dispositivo; Turbo (350M) con menos VRAM que la versión grande. Sin cifras." },
    { id: "lib-robbyant-lingbot-map", repo: "Robbyant/lingbot-map", grupo: "audiovisual", kind: "ai-source", ramGb: null, vramGb: null, gpu: "cuda",
      nota: "README: reconstrucción 3D en streaming; remite a una implementación para RTX 4060 8 GB, sin mínimo oficial → GPU, VRAM sin dato." },
    { id: "lib-supertone-oss-archive-supertonic", repo: "supertone-oss-archive/supertonic", grupo: "audiovisual", kind: "ai-source", ramGb: null, vramGb: null, gpu: "cpu",
      nota: "README: TTS «edge-device ready», sin GPU, incluso en navegador y Raspberry Pi." },
    { id: "lib-tencent-hunyuan-auk", repo: "Tencent-Hunyuan/AuK", grupo: "audiovisual", kind: "ai-source", ramGb: null, vramGb: null, gpu: "cuda",
      nota: "README: VRAM medida en A800 80 GB (tabla) y rama MLX en Apple Silicon; sin mínimo declarado → sin dato de VRAM." },
    { id: "lib-tencent-hunyuan-hunyuanvideo", repo: "Tencent-Hunyuan/HunyuanVideo", grupo: "audiovisual", kind: "ai-source", ramGb: null, vramGb: 45, gpu: "cuda",
      nota: "README: «Minimum: 60GB for 720px… and 45G for 544px960px129f» con GPU NVIDIA CUDA → 45 GB de VRAM como mínimo honesto." },
    { id: "lib-wan-video-wan2-1", repo: "Wan-Video/Wan2.1", grupo: "audiovisual", kind: "ai-source", ramGb: null, vramGb: 8.19, gpu: "cuda",
      nota: "README: «The T2V-1.3B model requires only 8.19 GB VRAM» (las variantes 14B piden mucho más; se anota la pequeña)." },
    // ── tool: motores que sí corren en local (el resto: ver nota) ─────────────
    { id: "lib-ggml-org-llama-cpp", repo: "ggml-org/llama.cpp", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "cpu",
      nota: "README: inferencia LLM en C/C++ en hardware de consumo, CPU por defecto con aceleración opcional; sin mínimos (depende del modelo)." },
    { id: "lib-ggml-org-whisper-cpp", repo: "ggml-org/whisper.cpp", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "cpu",
      nota: "README: «Apple Silicon first-class» con NEON/Metal/Core ML y «zero memory allocations»; modelos tiny/base en CPU ligera." },
    { id: "lib-systran-faster-whisper", repo: "SYSTRAN/faster-whisper", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "cpu",
      nota: "README: CTranslate2, «less memory» que openai/whisper y cuantización 8-bit en CPU/GPU; benchmarks en RTX 3070 Ti 8 GB, sin mínimo." },
    { id: "lib-ollama-ollama", repo: "ollama/ollama", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "cpu",
      nota: "README: instalador para Linux/macOS/Windows; corre modelos en CPU y usa la GPU si la hay. Sin mínimos (depende del modelo)." },
    { id: "lib-mudler-localai", repo: "mudler/LocalAI", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "cpu",
      nota: "README: «No GPU needed, though a GPU makes it faster» (CPU, NVIDIA, AMD, Apple Silicon, Vulkan, Jetson). Sin mínimos." },
    { id: "lib-vllm-project-vllm", repo: "vllm-project/vllm", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "cuda",
      nota: "README:serving con PagedAttention y CUDA graphs; soporte NVIDIA/AMD/Intel y CPU x86/ARM. Sin VRAM mínima declarada → sin dato." },
    { id: "lib-drumih-turbo-fieldfare", repo: "drumih/turbo-fieldfare", grupo: "ia-local", kind: "tool", ramGb: 8, vramGb: null, gpu: "metal", arquitecturas: ["arm64"], so: ["macos"],
      nota: "README: runtime Swift/Metal solo para Mac Apple Silicon; objetivo validado «an 8 GB M2 MacBook Air» con streaming desde SSD." },
    { id: "lib-apple-container", repo: "apple/container", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "metal", arquitecturas: ["arm64"], so: ["macos"],
      nota: "README: contenedores Linux en Mac «You need a Mac with Apple silicon». Solo macOS ARM64." },
    { id: "lib-lllyasviel-fooocus", repo: "lllyasviel/Fooocus", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: 4, gpu: "cuda",
      nota: "README: «Minimal GPU memory requirement is 4GB (Nvidia)» sobre SDXL. Solo imágenes; LTS en mantenimiento." },
    { id: "lib-jamiepine-voicebox", repo: "jamiepine/voicebox", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "cpu",
      nota: "README: estudio de voz local; LuxTTS ~1 GB de VRAM y rápido en CPU, MLX en Apple Silicon, CUDA/ROCm/DirectML opcionales. App de escritorio." },
    { id: "lib-debpalash-voicestudio", repo: "debpalash/VoiceStudio", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "cpu",
      nota: "README: «No GPU? The app is fully usable on the CPU, just slower»; GGUF con Vulkan opcional por motor. Sin mínimos declarados." },
    { id: "lib-cjpais-handy", repo: "cjpais/Handy", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "cpu",
      nota: "README (ficha): dictado por voz offline en cualquier app; sin requisitos de hardware declarados. Nota en la ficha, sin más dato." },
    { id: "lib-blender-blender", repo: "blender/blender", grupo: "audiovisual", kind: "tool", ramGb: 4, vramGb: null, gpu: "cpu",
      nota: "Manual oficial de Blender: 4 GB de RAM mínimos (8+ recomendados) y GPU opcional para Cycles. En la Maggabox corre por CPU (render)." },
    { id: "lib-flashml-org-freetoken", repo: "FlashML-org/FreeToken", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "cuda",
      nota: "README (ficha): ejecuta MoE enormes «en la GPU propia» (PC gaming); pensado para GPU dedicada, sin cifra de VRAM → sin dato." },
    { id: "lib-cmu-perceptual-computing-lab-openpose", repo: "CMU-Perceptual-Computing-Lab/openpose", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "cuda",
      nota: "README clásico de OpenPose: Caffe/CUDA para tiempo real en GPU; sin mínimo de VRAM en el README → sin dato de VRAM." },
    { id: "lib-11cafe-jaaz", repo: "11cafe/jaaz", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Lienzo infinito de IA para generar imágenes, vídeo, storyboards y transferencia de estilo," },
    { id: "lib-academa-labs-manimgx", repo: "academa-labs/manimgx", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Motor de animación open source en Rust+wgpu compatible con Manim CE para renderizar vídeos" },
    { id: "lib-adrianhajdin-roomify", repo: "adrianhajdin/roomify", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: App con IA que convierte planos 2D en renders 3D fotorrealistas comparables lado a lado." },
    { id: "lib-agent0ai-agent-zero", repo: "agent0ai/agent-zero", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Agente de IA generalista con escritorio Linux, navegador y herramientas de código." },
    { id: "lib-aider-ai-aider", repo: "Aider-AI/aider", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Asistente de IA en terminal para programar en pareja." },
    { id: "lib-alexsjones-llmfit", repo: "AlexsJones/llmfit", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Escanea RAM, CPU y GPU y puntúa qué modelos de IA corren en tu hardware antes de descargar" },
    { id: "lib-arjun988-blender-skills", repo: "arjun988/blender-skills", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: 94 skills especializadas para que agentes de código ejecuten flujos de producción 3D en Bl" },
    { id: "lib-arvinlovegood-go-stock", repo: "ArvinLovegood/go-stock", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Análisis bursátil local con IA escrito en Go." },
    { id: "lib-bingreeky-jit", repo: "bingreeky/JIT", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Sistema que genera un harness de agente a medida para cada tarea (memoria, planificación," },
    { id: "lib-blockrunai-clawrouter", repo: "BlockRunAI/ClawRouter", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Enrutador de LLM que elige el modelo más barato capaz para recortar gasto de API." },
    { id: "lib-bradautomates-claude-video", repo: "bradautomates/claude-video", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Plugin de Claude Code que mira vídeos leyendo frames y transcripción con timestamps." },
    { id: "lib-browserbase-stagehand", repo: "browserbase/stagehand", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Framework de automatización de navegador para agentes de IA." },
    { id: "lib-budtmo-docker-android", repo: "budtmo/docker-android", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Ejecuta un emulador Android completo dentro de Docker con ADB y aceleración KVM/GPU." },
    { id: "lib-bytedance-deer-flow", repo: "bytedance/deer-flow", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Harness de superagente open source de largo horizonte que investiga, programa y crea con s" },
    { id: "lib-openmontageinc-openmontage", repo: "OpenMontageInc/OpenMontage", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Framework que convierte un agente de código en estudio de producción de vídeo con IA." },
    { id: "lib-cathrynlavery-diagram-design", repo: "cathrynlavery/diagram-design", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Skill de Claude Code que renderiza 39 tipos de diagramas editoriales adaptados a tu marca." },
    { id: "lib-chartdb-chartdb", repo: "chartdb/chartdb", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Herramienta para diseñar bases de datos visualmente y exportar el SQL." },
    { id: "lib-headroomlabs-ai-headroom", repo: "headroomlabs-ai/headroom", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Comprime la entrada antes del LLM para reducir tokens entre 60-95%." },
    { id: "lib-cline-cline", repo: "cline/cline", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Agente de código open source para terminal e IDE que funciona con cualquier modelo de IA." },
    { id: "lib-cordiverse-cordis", repo: "cordiverse/cordis", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Meta-framework TypeScript de composabilidad espaciotemporal." },
    { id: "lib-crosstalk-solutions-project-nomad", repo: "Crosstalk-Solutions/project-nomad", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Servidor open source que convierte un ordenador Debian en estación de conocimiento offline" },
    { id: "lib-d4vinci-scrapling", repo: "D4Vinci/Scrapling", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Framework adaptativo de scraping web que se autorrepara cuando un sitio cambia." },
    { id: "lib-danielmiessler-fabric", repo: "danielmiessler/Fabric", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: framework modular de prompts de IA reutilizables." },
    { id: "lib-librechat-ai-librechat", repo: "LibreChat-AI/LibreChat", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Interfaz autoalojable que unifica ChatGPT, Claude, Gemini y otros modelos." },
    { id: "lib-darkrock-studios-hammer-editor", repo: "Darkrock-Studios/hammer-editor", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Editor de escritura de novelas organizado por escenas y enciclopedia." },
    { id: "lib-dataants-ai-cutscript", repo: "DataAnts-AI/CutScript", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Editor de vídeo open source basado en transcripción, alternativa a Descript." },
    { id: "lib-decolua-9router", repo: "decolua/9router", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Proxy local compatible con OpenAI que enruta entre más de 40 proveedores de IA." },
    { id: "lib-diolinux-photogimp", repo: "Diolinux/PhotoGIMP", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Parche gratuito que hace que GIMP se parezca a Photoshop en interfaz y atajos." },
    { id: "lib-dioxuslabs-dioxus", repo: "DioxusLabs/dioxus", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Framework Rust para crear apps web, desktop y móviles desde un mismo codebase." },
    { id: "lib-dlp3d-ai-dlp3d-ai", repo: "dlp3d-ai/dlp3d.ai", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Proyecto open source que convierte cualquier LLM en un personaje 3D que habla y reacciona" },
    { id: "lib-duixcom-duix-avatar", repo: "duixcom/Duix-Avatar", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: HeyGem: avatar parlante open source que clona cara y voz y funciona offline." },
    { id: "lib-dyad-sh-dyad", repo: "dyad-sh/dyad", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Constructor local de apps con IA, agnóstico de modelo, en React/TypeScript." },
    { id: "lib-earendil-works-pi", repo: "earendil-works/pi", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Kit compacto para crear y ejecutar agentes de IA propios, con API LLM unificada y CLI de c" },
    { id: "lib-earthtojake-text-to-cad", repo: "earthtojake/text-to-cad", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Da a los agentes de IA capacidades de CAD a partir de texto." },
    { id: "lib-facebookresearch-videopose3d", repo: "facebookresearch/VideoPose3D", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Convierte poses 2D en movimiento 3D a partir de trayectorias de keypoints en vídeo." },
    { id: "lib-fastrepl-anarlog", repo: "fastrepl/anarlog", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Notas de reuniones local-first, alternativa open source a Granola." },
    { id: "lib-federicodeponte-opendraft", repo: "federicodeponte/opendraft", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Usa 19 agentes de IA para investigar, escribir, citar y exportar artículos académicos." },
    { id: "lib-firecrawl-firecrawl", repo: "firecrawl/firecrawl", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Convierte sitios web en Markdown limpio para LLM." },
    { id: "lib-flowiseai-flowise", repo: "FlowiseAI/Flowise", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Constructor visual sin código de agentes de IA arrastrando nodos en un lienzo." },
    { id: "lib-foundationagents-metagpt", repo: "FoundationAgents/MetaGPT", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Framework multiagente que simula una empresa de software." },
    { id: "lib-foundationagents-openmanus", repo: "FoundationAgents/OpenManus", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Alternativa open source a Manus: agente autónomo por terminal con navegador y herramientas" },
    { id: "lib-freecodecamp-freecodecamp", repo: "freeCodeCamp/freeCodeCamp", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Plataforma gratuita para aprender a programar." },
    { id: "lib-ghostty-org-ghostty", repo: "ghostty-org/ghostty", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Emulador de terminal multiplataforma rápido con aceleración GPU." },
    { id: "lib-twigpine-openclaude", repo: "Twigpine/openclaude", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Claude Code abierto a cualquier modelo, incluso modelos locales gratuitos." },
    { id: "lib-gvclab-personalive", repo: "GVCLab/PersonaLive", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Animación de retratos en tiempo real para directos con avatar." },
    { id: "lib-hismax-redink", repo: "HisMax/RedInk", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Generador de publicaciones de texto e imagen para Xiaohongshu." },
    { id: "lib-hkuds-cli-anything", repo: "HKUDS/CLI-Anything", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Convierte apps de escritorio como GIMP o Blender en herramientas CLI que un agente puede m" },
    { id: "lib-home-assistant-core", repo: "home-assistant/core", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Plataforma de automatización del hogar con panel de control local." },
    { id: "lib-honojs-hono", repo: "honojs/hono", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Framework web pequeño y ultrarrápido basado en Web Standards." },
    { id: "lib-hsr88-mouzi", repo: "hsr88/mouzi", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Utilidad offline en bandeja del sistema que organiza automáticamente la carpeta Descargas." },
    { id: "lib-i7t5-edmund", repo: "I7T5/Edmund", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Editor Markdown nativo para macOS, minimalista y basado en archivos, con vista previa en v" },
    { id: "lib-iamlukethedev-hermes3d", repo: "iamlukethedev/Hermes3D", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Motor 3D open source que convierte tus agentes de IA en una oficina virtual transitable." },
    { id: "lib-imbad0202-academic-research-skills", repo: "Imbad0202/academic-research-skills", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Busca referencias, formatea citas y revisa la lógica para investigación académica." },
    { id: "lib-jackwener-opencli", repo: "jackwener/OpenCLI", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Convierte sitios web en herramientas CLI usando la sesión del navegador ya iniciada." },
    { id: "lib-jetbrains-thinkrail", repo: "JetBrains/thinkrail", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: IDE open source de JetBrains donde cada tarea de agente tiene su propia copia del código." },
    { id: "lib-jina-ai-reader", repo: "jina-ai/reader", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Convierte una URL en texto limpio listo para un LLM." },
    { id: "lib-jingyaogong-minimind", repo: "jingyaogong/minimind", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Entrena tu propio modelo de IA desde cero en unas 2 horas por menos de 50 céntimos." },
    { id: "lib-johannesjo-parallel-code", repo: "johannesjo/parallel-code", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Despacha diez agentes de código en paralelo, cada uno en su worktree." },
    { id: "lib-joye61-pic-smaller", repo: "joye61/pic-smaller", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Compresor de imágenes por lotes en el navegador que procesa todo en local." },
    { id: "lib-karpathy-nanochat", repo: "karpathy/nanochat", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Implementación mínima y completa de un chatbot tipo ChatGPT para aprender." },
    { id: "lib-karpathy-nanogpt", repo: "karpathy/nanoGPT", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Implementación mínima y didáctica para entrenar GPT." },
    { id: "lib-langchain-ai-langchain", repo: "langchain-ai/langchain", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: framework para construir aplicaciones y agentes con LLMs." },
    { id: "lib-languagetool-org-languagetool", repo: "languagetool-org/languagetool", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Corrector gramatical open source, alternativa a Grammarly Premium." },
    { id: "lib-lightningpixel-modly", repo: "lightningpixel/modly", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: App de escritorio que convierte fotos en mallas 3D con IA local en tu GPU." },
    { id: "lib-liketrek-trek", repo: "liketrek/TREK", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Planificador de viajes autoalojado con mapas, itinerarios, presupuestos y listas de equipa" },
    { id: "lib-lobehub-lobehub", repo: "lobehub/lobehub", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Interfaz de chat open source para LLMs (Lobe Chat)." },
    { id: "lib-localai-org-kimodo-cpp", repo: "localai-org/kimodo.cpp", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Port comunitario en C++ del modelo Kimodo de NVIDIA que genera animación 3D desde texto en" },
    { id: "lib-lurkar-just-add-z", repo: "lurkar/just-add-z", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Plugin de Claude Code que convierte una imagen plana en un personaje 3D con rig y animacio" },
    { id: "lib-makazhanalpamys-soup", repo: "MakazhanAlpamys/Soup", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Herramienta que afina un modelo de IA en un portátil con GPU de 4 GB con un solo comando." },
    { id: "lib-markdoc-markdoc", repo: "markdoc/markdoc", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Framework de autoría basado en Markdown para documentación rica, usado por Stripe." },
    { id: "lib-microsoft-autogen", repo: "microsoft/autogen", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Framework de Microsoft para sistemas multiagente." },
    { id: "lib-microsoft-markitdown", repo: "microsoft/markitdown", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Herramienta de Microsoft para convertir PDF, Office y otros archivos a Markdown." },
    { id: "lib-microsoft-omniparser", repo: "microsoft/OmniParser", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Herramienta de Microsoft que parsea capturas de pantalla en elementos de UI etiquetados pa" },
    { id: "lib-microsoft-skillopt", repo: "microsoft/SkillOpt", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Optimizador que entrena y reescribe las instrucciones/skills de agentes de IA validándolas" },
    { id: "lib-microsoft-vibevoice", repo: "microsoft/VibeVoice", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: IA de voz open source de Microsoft: transcripción larga con diarización (VibeVoice-ASR) y" },
    { id: "lib-midudev-itsfree-ai", repo: "midudev/itsfree.ai", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Directorio open source de APIs y modelos de IA gratuitos con límites y variedad de proveed" },
    { id: "lib-mintplex-labs-anything-llm", repo: "Mintplex-Labs/anything-llm", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: App de escritorio privada de IA local (AnythingLLM)." },
    { id: "lib-moeru-ai-airi", repo: "moeru-ai/airi", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Avatar de IA open source con conversación de voz en tiempo real, memoria persistente e inf" },
    { id: "lib-msitarzewski-agency-agents", repo: "msitarzewski/agency-agents", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Colección de más de 200 agentes especializados para código, diseño, marketing y más." },
    { id: "lib-nandhakishorm-laya", repo: "NandhaKishorM/laya", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Sistema de clasificación de decisiones tipadas (sí/no, scoring, elección) ligero y open so" },
    { id: "lib-nano-collective-nanocoder", repo: "Nano-Collective/nanocoder", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Agente de código para terminal que usa cualquier modelo y mantiene el código en local." },
    { id: "lib-nexu-io-open-design", repo: "nexu-io/open-design", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: OpenDesign Motion: alternativa gratuita a Claude Motion para vídeos de motion design." },
    { id: "lib-niko1221-strata", repo: "Niko1221/Strata", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Motor de inferencia local open source que ejecuta un modelo de 125B en tu propia GPU." },
    { id: "lib-nousresearch-hermes-agent", repo: "NousResearch/hermes-agent", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Framework de agente con memoria integrada que aprende el flujo de trabajo y mejora con el" },
    { id: "lib-nullclaw-nullclaw", repo: "nullclaw/nullclaw", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Binario de 678 KB que gestiona agentes autónomos de IA con ~1 MB de RAM, alternativa liger" },
    { id: "lib-nutlope-hallmark", repo: "Nutlope/hallmark", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Skill de diseño para Claude Code, Codex y Cursor que evita que los sitios hechos con IA pa" },
    { id: "lib-nvidia-nemo-speech", repo: "NVIDIA-NeMo/Speech", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Framework NeMo Speech de NVIDIA que incluye MagpieTTS, síntesis de voz multilingüe con clo" },
    { id: "lib-nvidia-nemo-switchyard", repo: "NVIDIA-NeMo/Switchyard", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Proxy en Rust de NVIDIA que enruta llamadas fáciles a modelos baratos para recortar el cos" },
    { id: "lib-cheaper-inference-omniroute", repo: "cheaper-inference/OmniRoute", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Un único endpoint API para cientos de proveedores de IA, incluidos modelos gratuitos, con" },
    { id: "lib-open-dev-society-openstock", repo: "Open-Dev-Society/OpenStock", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Plataforma open source de seguimiento y datos del mercado bursátil." },
    { id: "lib-open-jarvis-openjarvis", repo: "open-jarvis/OpenJarvis", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Asistente personal de IA local y open source de Stanford que resume Gmail y calendario cad" },
    { id: "lib-open-llm-vtuber-open-llm-vtuber", repo: "Open-LLM-VTuber/Open-LLM-VTuber", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Compañero de IA local con avatar Live2D que conversa por voz con sincronización labial, of" },
    { id: "lib-open-mmlab-mmpose", repo: "open-mmlab/mmpose", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Toolbox de estimación de pose (incluye RTMPose) para crear trackers de pose personalizados" },
    { id: "lib-openbmb-voxcpm", repo: "OpenBMB/VoxCPM", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: TTS multilingüe sin tokenizador (VoxCPM2) que clona voces y crea voces nuevas desde texto," },
    { id: "lib-openclaw-openclaw", repo: "openclaw/openclaw", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Framework open source para que agentes de IA operen como trabajadores autónomos en un orde" },
    { id: "lib-opencut-app-opencut", repo: "OpenCut-app/OpenCut", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Editor de vídeo open source, alternativa a CapCut, en TypeScript." },
    { id: "lib-perplexityai-bumblebee", repo: "perplexityai/bumblebee", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Escáner de amenazas de cadena de suministro en paquetes y extensiones." },
    { id: "lib-phuryn-pm-skills", repo: "phuryn/pm-skills", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Copiloto open source con skills y frameworks para product managers." },
    { id: "lib-pipecat-ai-pipecat", repo: "pipecat-ai/pipecat", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Framework open source para agentes de voz de IA en tiempo real." },
    { id: "lib-pmndrs-react-three-fiber", repo: "pmndrs/react-three-fiber", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Renderer de React para Three.js para crear escenas 3D interactivas en webs." },
    { id: "lib-remotion-dev-remotion", repo: "remotion-dev/remotion", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Framework para crear vídeos programáticamente con React." },
    { id: "lib-ripienaar-free-for-dev", repo: "ripienaar/free-for-dev", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Colección masiva de herramientas y servicios para desarrolladores con tiers gratuitos perm" },
    { id: "lib-robbietilton-compositor", repo: "robbietilton/Compositor", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Editor de imágenes open source de 12 MB estilo Photoshop con capas, máscaras y relleno seg" },
    { id: "lib-robbietilton-editroom", repo: "robbietilton/Editroom", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Editor de vídeo ligero de 23 MB, manual o controlado por agentes de IA (Claude/ChatGPT) ví" },
    { id: "lib-rtk-ai-rtk", repo: "rtk-ai/rtk", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Proxy CLI que reduce el consumo de tokens de un LLM al comprimir salidas de comandos." },
    { id: "lib-run-llama-llama-index", repo: "run-llama/llama_index", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Framework de datos para conectar LLM con fuentes externas (RAG)." },
    { id: "lib-ruucm-shadergradient", repo: "ruucm/shadergradient", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Efectos de gradientes 3D animados personalizables para webs." },
    { id: "lib-semantica-agi-semantica", repo: "semantica-agi/semantica", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Grafo auditable tipo Palantir open source que convierte cada decisión de IA en un nodo con" },
    { id: "lib-shubham-goel-4d-humans", repo: "shubham-goel/4D-Humans", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Convierte vídeo en modelos humanos 3D reconstruibles y trackeables." },
    { id: "lib-shubhamsaboo-awesome-llm-apps", repo: "Shubhamsaboo/awesome-llm-apps", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Colección de más de 100 agentes de IA y apps RAG listas para usar con código completo." },
    { id: "lib-skalesapp-skales", repo: "skalesapp/skales", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Agente de IA privado de escritorio que trabaja en local: código, web y archivos." },
    { id: "lib-stanfordnlp-dspy", repo: "stanfordnlp/dspy", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Framework de Stanford NLP para programar y optimizar sistemas de IA sin ajustar prompts a" },
    { id: "lib-startrail-org-pixelrag", repo: "StarTrail-org/PixelRAG", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: RAG que lee capturas de pantalla completas de webs en lugar de parsear HTML, preservando t" },
    { id: "lib-sugarcanedefender-z-waif", repo: "SugarcaneDefender/z-waif", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Compañera de IA tipo waifu que corre en local con memoria a largo plazo e integración con" },
    { id: "lib-tashfeenahmed-freellmapi", repo: "tashfeenahmed/freellmapi", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Gateway open source que reúne los tiers gratuitos de decenas de proveedores LLM tras una s" },
    { id: "lib-tensorflow-tfjs-models", repo: "tensorflow/tfjs-models", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Colección de modelos TensorFlow.js que incluye MoveNet, tracking corporal ligero con 17 ke" },
    { id: "lib-tinyhumansai-openhuman", repo: "tinyhumansai/openhuman", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Agente personal open source local con memoria, herramientas y flujos repetibles para brief" },
    { id: "lib-tooljet-tooljet", repo: "ToolJet/ToolJet", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Plataforma open source para crear herramientas internas, dashboards y agentes de IA." },
    { id: "lib-toyxyz-toyxyz-rgbmocap", repo: "toyxyz/toyxyz_RGBMocap", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Convierte vídeo normal en animación 3D de personajes editable en tu propio Windows." },
    { id: "lib-trimstray-the-book-of-secret-knowledge", repo: "trimstray/the-book-of-secret-knowledge", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Colección técnica de herramientas, comandos y recursos (Book of Secret Knowledge)." },
    { id: "lib-tirth8205-code-review-graph", repo: "tirth8205/code-review-graph", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Mapa estructural local del código para que la IA lea solo lo relevante y gaste menos token" },
    { id: "lib-unclecode-crawl4ai", repo: "unclecode/crawl4ai", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: crawler web open source pensado para alimentar LLMs." },
    { id: "lib-vitali87-code-graph-rag", repo: "vitali87/code-graph-rag", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Grafo de conocimiento que parsea 13 lenguajes para consultar y editar el codebase vía parc" },
    { id: "lib-webadderallorg-recordly", repo: "webadderallorg/Recordly", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Grabador de pantalla open source con auto-zoom para demos y vídeos de producto." },
    { id: "lib-wonderwhy-er-desktopcommandermcp", repo: "wonderwhy-er/DesktopCommanderMCP", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Servidor MCP que da al agente acceso a terminal y archivos, con permiso antes de cada paso" },
    { id: "lib-worldplay2-worldplay2", repo: "WorldPlay2/WorldPlay2", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Genera mundos de vídeo interactivos y jugables que controlas en tiempo real con el teclado" },
    { id: "lib-wusimpl-antigravityquotawatcher", repo: "wusimpl/AntigravityQuotaWatcher", grupo: "ia-local", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Monitoriza la cuota restante de modelos de IA en Antigravity." },
    { id: "lib-wyattblue-auto-editor", repo: "WyattBlue/auto-editor", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Editor de vídeo/audio por línea de comandos que elimina automáticamente silencios." },
    { id: "lib-xai-org-grok-build", repo: "xai-org/grok-build", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Agente de código en terminal de SpaceXAI, TUI completa que edita archivos y ejecuta shell." },
    { id: "lib-yihui-dev-awesome-opus5-5-videos", repo: "yihui-dev/awesome-opus5-5-videos", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Colección de 703 prompts y animaciones hechas con Claude Opus 5.5, 418 con remakes en vivo" },
    { id: "lib-yohanshin-wham", repo: "yohanshin/WHAM", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Recupera movimiento humano 3D en coordenadas del mundo desde vídeo." },
    { id: "lib-yt-dlp-yt-dlp", repo: "yt-dlp/yt-dlp", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Descargador por línea de comandos de vídeo y audio de YouTube y más de 1000 sitios." },
    { id: "lib-zhouxiaoka-autoclip-mvp", repo: "zhouxiaoka/autoclip_mvp", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Herramienta que extrae clips destacados de vídeos largos automáticamente." },
    { id: "lib-zju3dv-easymocap", repo: "zju3dv/EasyMocap", grupo: "audiovisual", kind: "tool", ramGb: null, vramGb: null, gpu: "sin dato",
      nota: "Sin requisitos declarados en el README a fecha 13-12-2026 → sin dato de GPU/RAM/VRAM. Ficha: Captura de movimiento 3D sin marcadores desde vídeo monocular o multivista." },
];

/** SO en el que la neurona puede correr fichas sin `so` declarado: todas, salvo restricción explícita. */
function soDecidido(req: RequisitosFicha1213, neurona: Neurona1213): boolean {
    if (!req.so || req.so.length === 0) return true;
    const familia = familiaSo(neurona.so);
    return req.so.some((s) => familiaSo(s) === familia);
}

/**
 * ¿Corre esta ficha en esta neurona? Reglas de `compatibilidad.ts`, simplificadas a fichas:
 * SO y arquitectura bloquean; un requisito de GPU CUDA/Metal sin esa GPU bloquea (la memoria
 * unificada de Apple NO sirve para VRAM CUDA); VRAM/RAM declaradas bloquean si no caben.
 * Lo que no consta (RAM/VRAM sin declarar, GPU «sin dato») ⇒ `si: null` + motivo «sin dato…».
 */
export function corre_en(ref: { id?: string; repo?: string }, neurona: Neurona1213): Veredicto1213 {
    const r = requisitoDe1213(ref);
    if (!r) {
        return { si: null, motivo: `sin dato: «${ref.id ?? ref.repo ?? "ficha"}» no está en el catálogo de requisitos 1213.` };
    }
    if (!soDecidido(r, neurona)) {
        return { si: false, motivo: `${r.repo} solo corre en ${(r.so ?? []).join(", ")} y ${neurona.nombre} es ${neurona.so}.` };
    }
    if (r.arquitecturas && r.arquitecturas.length > 0 && !r.arquitecturas.includes(neurona.arquitectura)) {
        return { si: false, motivo: `${r.repo} es para ${r.arquitecturas.join(", ")} y ${neurona.nombre} es ${neurona.arquitectura}.` };
    }
    if (r.gpu === "cuda" && neurona.gpu !== "cuda") {
        return { si: false, motivo: `${r.repo} necesita GPU NVIDIA (CUDA) y ${neurona.nombre} no tiene.` };
    }
    if (r.gpu === "metal" && neurona.gpu !== "metal") {
        return { si: false, motivo: `${r.repo} necesita Apple Silicon (Metal) y ${neurona.nombre} no lo es.` };
    }
    if (r.ramGb !== null && neurona.ramGb < r.ramGb) {
        return { si: false, motivo: `${r.repo} pide al menos ${r.ramGb} GB de RAM y ${neurona.nombre} tiene ${neurona.ramGb} GB.` };
    }
    if (r.vramGb !== null && r.gpu === "cuda") {
        if (typeof neurona.vramGb !== "number") {
            return { si: null, motivo: `sin dato: no consta la VRAM de ${neurona.nombre} para ${r.repo} (pide ${r.vramGb} GB).` };
        }
        if (neurona.vramGb + 0.3 < r.vramGb) {
            return { si: false, motivo: `${r.repo} pide ${r.vramGb} GB de VRAM y ${neurona.nombre} tiene ${neurona.vramGb} GB.` };
        }
    }
    // Sin dato solo donde falta el dato que decide: la GPU (o su VRAM en CUDA). Una ficha
    // CPU/Metal sin RAM mínima declarada corre (depende del modelo o es ligera por diseño, y
    // su nota lo dice); inventar un mínimo ahí sería falsear el catálogo al revés.
    if (r.gpu === "sin dato" || (r.gpu === "cuda" && r.vramGb === null)) {
        const que = r.gpu === "sin dato" ? "GPU/RAM/VRAM" : "la VRAM";
        return { si: null, motivo: `sin dato: el README de ${r.repo} no declara ${que}; comprobado en ${neurona.nombre} solo el resto (SO, arquitectura y GPU). ${r.nota}` };
    }
    return { si: true, motivo: `Sí en ${neurona.nombre}: ${r.nota}` };
}
