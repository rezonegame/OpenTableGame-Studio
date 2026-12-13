import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const webPlatform = path.resolve(here, "src/platform/web");

/**
 * Web 版构建配置。
 *
 * 关键点只有一处：把上游对 Tauri 的依赖全部指向本地适配层。
 * 上游业务代码一行不改，因此功能与桌面版保持一致。
 */
export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      "@tauri-apps/api/core": path.resolve(webPlatform, "core.ts"),
      "@tauri-apps/api/event": path.resolve(webPlatform, "event.ts"),
      "@tauri-apps/api/path": path.resolve(webPlatform, "path.ts"),
      "@tauri-apps/api/window": path.resolve(webPlatform, "window.ts"),
      "@tauri-apps/plugin-fs": path.resolve(webPlatform, "fs.ts"),
      "@tauri-apps/plugin-dialog": path.resolve(webPlatform, "dialog.ts"),
      "@tauri-apps/plugin-store": path.resolve(webPlatform, "store.ts"),
      "@tauri-apps/plugin-updater": path.resolve(webPlatform, "updater.ts"),
      "@tauri-apps/plugin-process": path.resolve(webPlatform, "process.ts"),
    },
  },
  test: {
    environment: "jsdom",
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:1420",
        changeOrigin: false,
      },
    },
  },
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 4096,
  },
});
