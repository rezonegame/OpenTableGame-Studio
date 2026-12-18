import vue from "@vitejs/plugin-vue";
import { viteSingleFile } from "vite-plugin-singlefile";
export default ({ mode }) => ({
  plugins: [vue(), ...(mode === "portable" ? [viteSingleFile()] : [])],
  base: "./",
  define: {
    "import.meta.env.VITE_APP_VERSION": JSON.stringify(
      process.env.npm_package_version,
    ),
    "import.meta.env.VITE_PORTABLE_BUILD": JSON.stringify(
      process.env.STUDIO_BUILD || "0",
    ),
    "import.meta.env.VITE_PORTABLE_CHANNEL": JSON.stringify(
      process.env.STUDIO_CHANNEL || "nightly",
    ),
  },
  build: {
    emptyOutDir: mode !== "portable",
    outDir: mode === "portable" ? "portable" : "dist",
  },
});
