import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Relative base so the build works from any GitHub Pages path
// (https://<user>.github.io/<repo>/). Routing uses the URL hash,
// so deep links never 404 on Pages.
export default defineConfig({
  base: "./",
  plugins: [react()],
});
