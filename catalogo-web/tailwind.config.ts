import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        tinta: "#151f2b",
        gris: "#5b6673",
        borde: "#dbe1e6",
        // Azul del logo de AMISE, más oscuro para que se lea.
        azul: { DEFAULT: "#0a7099", oscuro: "#075a7c", suave: "#e2f5fd" },
      },
      fontFamily: {
        sans: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
      },
    },
  },
  plugins: [],
} satisfies Config;
