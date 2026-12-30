import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

// Catálogo en línea para clientes de mayoreo (amise-catalogo.web.app). Sin
// Firestore ni Firebase Auth: solo llama a la function `catalogoCliente`.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@shared": path.resolve(__dirname, "../shared/src"),
    },
  },
  server: { port: 5188, host: true },
  // Los clientes entran con el teléfono que tengan: también los de hace años.
  build: { target: ["es2020", "safari14"], sourcemap: false },
});
