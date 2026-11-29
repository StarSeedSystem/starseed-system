import type { Config } from 'tailwindcss';

/**
 * (2026-09-26) Escala de opacidad COMPLETA (0–100 y 00–09). Tailwind 3 solo genera los
 * modificadores de su escala (múltiplos de 5): `border-white/12`, `bg-white/3`,
 * `bg-[#0d1220]/97`… no existían y ~350 usos del OS se quedaban sin borde o sin fondo —
 * p. ej. la hoja de secciones en el móvil y «Configurar Neurona» se veían transparentes,
 * con la página asomando por detrás. Con JIT solo se generan las clases que se usan.
 */
const OPACIDAD_COMPLETA: Record<string, string> = Object.fromEntries([
  ...Array.from({ length: 101 }, (_, i) => [String(i), String(i / 100)]),
  ...Array.from({ length: 10 }, (_, i) => [`0${i}`, String(i / 100)]),
]);

export default {
  darkMode: ['class'],
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    // FON1129: hay clases escritas en src/lib (p. ej. los acentos `from-trinity-*`); sin esto no se generaban.
    './src/lib/**/*.{ts,tsx}',
  ],
  theme: {
    container: {
      center: true,
      padding: '2rem',
      screens: {
        '2xl': '1400px',
      },
    },
    extend: {
      opacity: OPACIDAD_COMPLETA,
      fontFamily: {
        sans: ['var(--font-body)', 'sans-serif'],
        body: ['var(--font-body)', 'sans-serif'],
        headline: ['var(--font-headline)', 'sans-serif'],
        code: ['var(--font-code)', 'monospace'],
      },
      colors: {
        border: 'hsl(var(--border-hsl))',
        input: 'hsl(var(--input-hsl))',
        ring: 'hsl(var(--ring-hsl))',
        background: 'hsl(var(--background-hsl))',
        foreground: 'hsl(var(--foreground-hsl))',
        primary: {
          DEFAULT: 'hsl(var(--primary-hsl))',
          foreground: 'hsl(var(--primary-foreground-hsl))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary-hsl))',
          foreground: 'hsl(var(--secondary-foreground-hsl))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive-hsl))',
          foreground: 'hsl(var(--destructive-foreground-hsl))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted-hsl))',
          foreground: 'hsl(var(--muted-foreground-hsl))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent-hsl))',
          foreground: 'hsl(var(--accent-foreground-hsl))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover-hsl))',
          foreground: 'hsl(var(--popover-foreground-hsl))',
        },
        card: {
          DEFAULT: 'hsl(var(--card-hsl))',
          foreground: 'hsl(var(--card-foreground-hsl))',
        },
        chart: {
          '1': 'hsl(var(--chart-1))',
          '2': 'hsl(var(--chart-2))',
          '3': 'hsl(var(--chart-3))',
          '4': 'hsl(var(--chart-4))',
          '5': 'hsl(var(--chart-5))',
        },
        "electric-azure": "#007FFF",
        "emerald-green": "#10B981",
        "solar-amber": "#FFBF00",
        "background-light": "#f8f6f6",
        "background-dark": "#000510",
        trinity: {
          azure: 'hsl(var(--trinity-azure-hsl) / <alpha-value>)',
          lime: 'hsl(var(--trinity-lime-hsl) / <alpha-value>)',
          emerald: 'hsl(var(--trinity-emerald-hsl) / <alpha-value>)',
          amber: 'hsl(var(--trinity-amber-hsl) / <alpha-value>)',
          crimson: 'hsl(var(--trinity-crimson-hsl) / <alpha-value>)',
          cyan: 'hsl(var(--trinity-cyan-hsl) / <alpha-value>)',
          magenta: 'hsl(var(--trinity-magenta-hsl) / <alpha-value>)',
          violet: 'hsl(var(--trinity-violet-hsl) / <alpha-value>)',
          rose: 'hsl(var(--trinity-rose-hsl) / <alpha-value>)',
          indigo: 'hsl(var(--trinity-indigo-hsl) / <alpha-value>)',
        },
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      spacing: {
        'fib-1': 'var(--fib-1)',
        'fib-2': 'var(--fib-2)',
        'fib-3': 'var(--fib-3)',
        'fib-4': 'var(--fib-4)',
        'fib-5': 'var(--fib-5)',
        'fib-6': 'var(--fib-6)',
        'fib-7': 'var(--fib-7)',
        'fib-8': 'var(--fib-8)',
        'fib-9': 'var(--fib-9)',
        'fib-10': 'var(--fib-10)',
      },
      fontSize: {
        'phi--2': 'var(--fs-phi--2)',
        'phi--1': 'var(--fs-phi--1)',
        'phi-0': 'var(--fs-phi-0)',
        'phi-1': 'var(--fs-phi-1)',
        'phi-2': 'var(--fs-phi-2)',
        'phi-3': 'var(--fs-phi-3)',
        'phi-4': 'var(--fs-phi-4)',
      },
      keyframes: {
        'accordion-down': {
          from: {
            height: '0',
          },
          to: {
            height: 'var(--radix-accordion-content-height)',
          },
        },
        'accordion-up': {
          from: {
            height: 'var(--radix-accordion-content-height)',
          },
          to: {
            height: '0',
          },
        },
        'background-pan': {
          '0%': { backgroundPosition: '0% 50%' },
          '50%': { backgroundPosition: '100% 50%' },
          '100%': { backgroundPosition: '0% 50%' },
        },
        "organic-morph": {
          "0%, 100%": { borderRadius: "60% 40% 30% 70% / 60% 30% 70% 40%" },
          "50%": { borderRadius: "30% 60% 70% 40% / 50% 60% 30% 60%" },
        },
        "organic-morph-reverse": {
          "0%, 100%": { borderRadius: "60% 40% 30% 70% / 60% 30% 70% 40%", transform: "rotate(0deg)" },
          "50%": { borderRadius: "30% 60% 70% 40% / 50% 60% 30% 60%", transform: "rotate(-5deg)" },
        },
        float: {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-10px)" },
        },
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
        'background-pan': 'background-pan 30s linear infinite',
        'float': "float 6s ease-in-out infinite",
        "pulse-slow": "pulse 4s cubic-bezier(0.4, 0, 0.6, 1) infinite",
        "organic-morph": "organic-morph 20s ease-in-out infinite",
        "organic-morph-reverse": "organic-morph-reverse 25s ease-in-out infinite",
      },
    },
  },
  plugins: [require('tailwindcss-animate'), require('@tailwindcss/typography'), require('@tailwindcss/container-queries')],
} satisfies Config;
