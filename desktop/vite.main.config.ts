import { copyFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

import { defineConfig } from "vite";

// https://vitejs.dev/config
export default defineConfig({
  plugins: [
    {
      name: "copy-selector",
      closeBundle() {
        mkdirSync(join(__dirname, ".vite", "build", "selector"), {
          recursive: true,
        });
        copyFileSync(
          join(__dirname, "src", "selector", "index.html"),
          join(__dirname, ".vite", "build", "selector", "index.html"),
        );
      },
    },
  ],
});
