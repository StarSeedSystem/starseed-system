// ════════════════════════════════════════════════════════════════════════════
// StarSeed OS — Biblioteca · Tanda 1213 · ids de siembra (módulo pequeño y estático)
// ------------------------------------------------------------------------------
// La tanda 1213 trae 354 fichas en `config/repos-libreria-1213.json` (~500 KB):
// ese JSON NO se importa de forma estática desde ningún módulo del layout raíz
// (se carga perezoso con `import()` dinámico en `repos-1213.ts`). Este módulo
// es la excepción pequeña: solo la lista de ids que la siembra instala por
// defecto (`preinstalar: "siempre"`, 63 fichas ligeras con licencia libre:
// habilidades de agentes y catálogos de referencia) y el contrato de la tanda.
// Lo cablea LIB1213C. Contrato: architecture/repos-libreria-1213.md.
// ════════════════════════════════════════════════════════════════════════════

/** Contrato final de la tanda (se lee antes de tocar cualquiera de estas fichas). */
export const CONTRATO_1213 = "architecture/repos-libreria-1213.md";

/** Ids que la siembra instala por defecto (`preinstalar: "siempre"` en el JSON, 63). */
export const IDS_SIEMBRA_1213: readonly string[] = [
    "lib-adguardteam-adguardhome",
    "lib-affaan-m-ecc",
    "lib-sickn33-agentic-awesome-skills",
    "lib-apache-cloudberry",
    "lib-arjun988-blender-skills",
    "lib-omacom-omarchy",
    "lib-binwiederhier-ntfy",
    "lib-bytedance-deer-flow",
    "lib-openmontageinc-openmontage",
    "lib-career-ops-hq-career-ops",
    "lib-cathrynlavery-diagram-design",
    "lib-dair-ai-prompt-engineering-guide",
    "lib-librechat-ai-librechat",
    "lib-davila7-claude-code-templates",
    "lib-digitalplatdev-freedomain",
    "lib-docusealco-docuseal",
    "lib-duongductrong-snapzy",
    "lib-every-app-open-seo",
    "lib-fujiwarachoki-moneyprinter",
    "lib-github-gitignore",
    "lib-google-skills",
    "lib-hcengineering-platform",
    "lib-huggingface-agents-course",
    "lib-iflytek-astron-rpa",
    "lib-imbue-bit-alphagpt",
    "lib-iv-org-invidious",
    "lib-jinketomy-masheldia-uphone",
    "lib-khazp-vibe-coding-prompt-template",
    "lib-louis-e-arnis",
    "lib-lurkar-just-add-z",
    "lib-mattpocock-skills",
    "lib-microsoft-ai-agents-for-beginners",
    "lib-microsoft-generative-ai-for-beginners",
    "lib-microsoft-skillopt",
    "lib-mlabonne-llm-course",
    "lib-mvanhorn-last30days-skill",
    "lib-nateherkai-scroll-craft",
    "lib-nautechsystems-nautilus-trader",
    "lib-nutlope-hallmark",
    "lib-obra-superpowers",
    "lib-onekb-openuu",
    "lib-openobserve-openobserve",
    "lib-p0deje-maccy",
    "lib-paving-base-apk-installer",
    "lib-phuryn-pm-skills",
    "lib-practical-tutorials-project-based-learning",
    "lib-shubhamsaboo-awesome-llm-apps",
    "lib-sindresorhus-awesome",
    "lib-tiann-idroid",
    "lib-trekhleb-javascript-algorithms",
    "lib-tw93-mole",
    "lib-ubicloud-ubicloud",
    "lib-usagi-org-ai-goofish-monitor",
    "lib-voideditor-void",
    "lib-volcengine-openviking",
    "lib-vorssaint-vorssaint-utils",
    "lib-wasp-lang-open-saas",
    "lib-webadderallorg-recordly",
    "lib-wshobson-agents",
    "lib-xiamuceer-j-mumuainovel",
    "lib-yangshun-tech-interview-handbook",
    "lib-yihui-dev-awesome-opus5-5-videos",
    "lib-zackriya-solutions-meetily",
];
