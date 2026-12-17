import vue from "@vitejs/plugin-vue";
import { viteSingleFile } from "vite-plugin-singlefile";
export default ({ mode }) => ({
  plugins: [vue(), ...(mode === "portable" ? [viteSingleFile()] : [])],
  base: "./",
  build: { outDir: mode === "portable" ? "portable" : "dist" },
});
