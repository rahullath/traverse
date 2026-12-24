/** @type {import('tailwindcss').Config} */
export default {
  content: ["./src/**/*.{astro,html,js,jsx,md,mdx,svelte,ts,tsx,vue}", "!./src/test/**"],
  theme: {
    extend: {
      colors: {
        /* — tv design system — */
        paper:         "var(--paper)",
        "paper-deep":  "var(--paper-deep)",
        ink:           "var(--ink)",
        "ink-soft":    "var(--ink-soft)",
        "ink-mute":    "var(--ink-mute)",
        "ink-trace":   "var(--ink-trace)",
        rule:          "var(--rule)",
        "rule-strong": "var(--rule-strong)",
        "tv-accent":   "var(--accent)",
        "tv-warn":     "var(--warn)",
        /* — legacy messy entries — */
        background: "rgb(var(--background) / <alpha-value>)",
        surface: "rgb(var(--surface) / <alpha-value>)",
        "surface-hover": "rgb(var(--surface-hover) / <alpha-value>)",
        border: "rgb(var(--border) / <alpha-value>)",
        "border-focus": "rgb(var(--border-focus) / <alpha-value>)",
        "text-primary": "rgb(var(--text-primary) / <alpha-value>)",
        "text-secondary": "rgb(var(--text-secondary) / <alpha-value>)",
        "text-muted": "rgb(var(--text-muted) / <alpha-value>)",
        "accent-primary": "rgb(var(--accent-primary) / <alpha-value>)",
        "accent-success": "rgb(var(--accent-success) / <alpha-value>)",
        "accent-warning": "rgb(var(--accent-warning) / <alpha-value>)",
        "accent-error": "rgb(var(--accent-error) / <alpha-value>)",
        "accent-purple": "rgb(var(--accent-purple) / <alpha-value>)",
      },
      fontFamily: {
        sans:  ["Instrument Sans", "system-ui", "sans-serif"],
        serif: ["Newsreader", "Georgia", "serif"],
        mono:  ["JetBrains Mono", "ui-monospace", "monospace"],
      },
      animation: {
        "fade-in": "fadeIn 0.5s ease-in-out",
        "slide-up": "slideUp 0.3s ease-out",
      },
      keyframes: {
        fadeIn: {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
        slideUp: {
          "0%": { transform: "translateY(10px)", opacity: "0" },
          "100%": { transform: "translateY(0)", opacity: "1" },
        },
      },
    },
  },
  plugins: [require("@tailwindcss/forms"), require("@tailwindcss/typography")],
};
