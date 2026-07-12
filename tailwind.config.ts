import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // DevX Doctrine tokens (§4A)
        ink: "#0A0A0A",
        accent: "#1E6FFF",
        ok: "#0A7C53",
        warn: "#C0392B",
        muted: "#5C6066",
        rule: "#E5E5E5",
        paper: "#FAFAF8",
        "paper-2": "#F2F2EF",
        // GE conversational surface (§4B)
        "ge-blue": "#1a73e8",
      },
      fontFamily: {
        display: ["var(--font-inter-tight)", "Inter Tight", "system-ui", "sans-serif"],
        mono: ["var(--font-jetbrains)", "JetBrains Mono", "ui-monospace", "monospace"],
        serif: ["var(--font-source-serif)", "Source Serif 4", "Georgia", "serif"],
        ge: ["'Google Sans'", "'Product Sans'", "Roboto", "system-ui", "sans-serif"],
      },
      borderColor: {
        DEFAULT: "#E5E5E5",
      },
      borderRadius: {
        none: "0",
        pill: "999px",
      },
    },
  },
  plugins: [],
};
export default config;
