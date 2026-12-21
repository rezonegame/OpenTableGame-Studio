import { build } from "vite";
import { spawnSync } from "node:child_process";
import { cpSync, copyFileSync, globSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const out = join(root, "output", "1.1-preview");
const version = "1.1.0-dev.1";
const task = process.argv[2] || "all";
if (!["web", "windows", "all"].includes(task)) throw Error("Usage: node scripts/preview.mjs [web|windows|all]");
process.chdir(root);
mkdirSync(out, { recursive: true });

// Use the ordinary Vite pipeline, but never empty dist/ or portable/.
// Explicitly use the same development identity for both frontends.
if (task !== "windows") {
  for (const mode of ["production", "portable"]) {
    const outDir = join(out, mode === "portable" ? "portable" : "desktop");
    await build({
      mode,
      define: {
        "import.meta.env.VITE_STUDIO_PREVIEW": JSON.stringify(version),
        "import.meta.env.VITE_APP_VERSION": JSON.stringify(version),
      },
      build: { outDir, emptyOutDir: true },
    });
  }
  copyFileSync(join(out, "portable/index.html"), join(out, "Studio-1.1-preview.html"));
}

if (task !== "web") {
  if (process.platform !== "win32") throw Error("Windows Rust toolchain required. For frontends only, use web.");
  const entry = readFileSync(join(out, "desktop/index.html"), "utf8")
    .match(/src="\.\/(assets\/index-[\w-]+\.js)"/)?.[1];
  if (!entry || !readFileSync(join(out, "desktop", entry), "utf8").includes(version))
    throw Error("Build the matching isolated frontends first with node scripts/preview.mjs web");

  // Stage a separate Rust package: a local lockfile refresh, Tauri schema
  // generation and Cargo output must never alter the released RC1 package.
  const native = join(out, "native");
  mkdirSync(native, { recursive: true });
  for (const f of ["src", "icons", "build.rs", "Cargo.lock", "update.pub"]) {
    cpSync(join(root, "src-tauri", f), join(native, f), { recursive: true });
  }
  const manifest = readFileSync("src-tauri/Cargo.toml", "utf8")
    .replace(/^version = "[^"]+"/m, 'version = "' + version + '"');
  writeFileSync(join(native, "Cargo.toml"), manifest);
  const conf = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8"));
  conf.version = version;
  conf.productName = "OpenTableGame Studio 1.1 Preview";
  conf.identifier += ".preview11";
  conf.app.windows[0].title = conf.productName;
  conf.build = { frontendDist: "../desktop" };
  conf.bundle.active = false;
  writeFileSync(join(native, "tauri.conf.json"), JSON.stringify(conf, null, 2));

  const target = process.env.STUDIO_PREVIEW_TARGET || join(out, "target");
  const run = spawnSync("cargo", ["build", "--release", "--features", "tauri/custom-protocol"], {
    cwd: native,
    env: { ...process.env, STUDIO_PREVIEW: version, CARGO_TARGET_DIR: target },
    stdio: "inherit",
  });
  if (run.error) throw run.error;
  if (run.status !== 0) throw Error("Windows preview build failed");
  const release = join(target, "release");
  // The WebView2 crate links its loader statically on MSVC. The GNU build
  // needs the loader DLL from the exact Cargo dependency alongside the EXE.
  const rust = spawnSync(process.env.RUSTC || "rustc", ["-vV"], { encoding: "utf8" });
  if (rust.status !== 0) throw Error("Unable to identify the Rust toolchain");
  if (rust.stdout.includes("host: x86_64-pc-windows-gnu")) {
    const dir = join(release, "build");
    const loaders = globSync("webview2-com-sys*/**/out/x64/WebView2Loader.dll", { cwd: dir });
    if (loaders.length !== 1) throw Error("Expected a single x64 WebView2 runtime. Use a clean preview target.");
    copyFileSync(join(dir, loaders[0]), join(out, "WebView2Loader.dll"));
  }
  copyFileSync(join(release, "opentablegame-studio.exe"), join(out, "Studio-1.1-preview.exe"));
}
