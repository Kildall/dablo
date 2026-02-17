import { copyFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

import { defineConfig } from "vite";

// https://vitejs.dev/config
export default defineConfig({
  plugins: [
    {
      name: "copy-selector",
      writeBundle(options) {
        const outDir = options.dir ?? join(__dirname, ".vite", "build");
        mkdirSync(join(outDir, "selector"), { recursive: true });
        copyFileSync(
          join(__dirname, "src", "selector", "index.html"),
          join(outDir, "selector", "index.html"),
        );
      },
    },
  ],
});
