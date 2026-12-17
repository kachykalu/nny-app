// Builds the Claude artifact version: same screens, data kept in the artifact.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

export default defineConfig({
  plugins: [react()],
  base: "./",
  define: { "import.meta.env.VITE_TARGET": JSON.stringify("artifact") },
  resolve: {
    alias: [{ find: /^\.\.?\/(\.\.\/)?api$/, replacement: fileURLToPath(new URL("./src/api.artifact.ts", import.meta.url)) }],
  },
  build: {
    outDir: "dist-artifact",
    emptyOutDir: true,
    assetsDir: "assets",
    rolldownOptions: { input: "artifact.html" },
  },
});
