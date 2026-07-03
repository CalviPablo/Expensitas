import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        ink: "#17201b",
        muted: "#66716b",
        paper: "#f7f4ed",
        line: "#ddd7ca",
        moss: "#2f5d50",
        teal: "#0f766e",
        amber: "#b7791f",
        rose: "#be123c"
      },
      boxShadow: {
        soft: "0 18px 50px rgba(23, 32, 27, 0.08)",
      },
    },
  },
  plugins: [],
};

export default config;
