import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: "#F7F6F2",
        surface: "#FFFFFF",
        ink: "#1E2220",
        muted: "#616863",
        border: "#E3E1DA",
        emerald: {
          DEFAULT: "#0F7A5A",
          dark: "#0B5E45",
          soft: "#E6F4EE",
        },
        amber: {
          DEFAULT: "#C97A1A",
          soft: "#FDF3E6",
        },
        crimson: {
          DEFAULT: "#C0392B",
          soft: "#FCECEB",
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
    },
  },
  plugins: [],
};

export default config;
