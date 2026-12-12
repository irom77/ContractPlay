import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import clientPackage from "./package.json" with { type: "json" };

const bridgeDdsNodeImport = {
  name: "bridge-dds-node-only-import",
  enforce: "pre" as const,
  transform(code: string, id: string) {
    const filePath = id.split("?")[0] ?? id;
    if (!filePath.endsWith("/bridge-dds/dist/lib/dds.js")) return null;
    return code.replace(
      'if(ENVIRONMENT_IS_NODE){const{createRequire}=await import("module");',
      'if(ENVIRONMENT_IS_NODE){const nodeModuleName="module";const{createRequire}=await import(/* @vite-ignore */ nodeModuleName);'
    );
  }
};

export default defineConfig({
  base: "./",
  plugins: [bridgeDdsNodeImport, react(), {
    name: "release-version",
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify(clientPackage.version) });
    }
  }],
  define: { __CONTRACTPLAY_VERSION__: JSON.stringify(clientPackage.version) },
  worker: { plugins: () => [bridgeDdsNodeImport] },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("/node_modules/react/") || id.includes("/node_modules/react-dom/") || id.includes("/node_modules/scheduler/")) {
            return "react-vendor";
          }
        }
      }
    }
  }
});
