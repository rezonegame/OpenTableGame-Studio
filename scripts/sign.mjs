import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import {
  createPrivateKey,
  createPublicKey,
  createHash,
  sign,
  verify,
} from "node:crypto";
const key = createPrivateKey({
  key: Buffer.from(process.env.STUDIO_RELEASE_KEY.trim(), "base64"),
  type: "pkcs8",
  format: "der",
});
const pub = createPublicKey(key);
if (
  pub.export({ type: "spki", format: "der" }).subarray(-32).toString("hex") !==
  readFileSync("src-tauri/update.pub", "utf8").trim()
)
  throw Error("Wrong publisher key");
const channel = process.env.STUDIO_CHANNEL,
  build = Number(process.env.STUDIO_BUILD);
if (
  !["stable", "beta", "nightly"].includes(channel) ||
  !Number.isSafeInteger(build) ||
  build < 1
)
  throw Error("Invalid release configuration");
const { version } = JSON.parse(readFileSync(existsSync(".github/release/distribution.json") ? ".github/release/distribution.json" : "package.json"));
mkdirSync("publish", { recursive: true });
for (const target of ["windows-x86_64"]) {
  const data = readFileSync("payload/" + target);
  const meta = Buffer.from(
    JSON.stringify({
      version,
      build,
      channel,
      target,
      size: data.length,
      sha256: createHash("sha256").update(data).digest("hex"),
      schema: 1,
      notes: readFileSync("RELEASE.md", "utf8").trim(),
    }),
  );
  const signature = sign(null, meta, key);
  if (meta.length > 16000 || !verify(null, meta, pub, signature))
    throw Error("invalid signature");
  const h = Buffer.concat([Buffer.from(signature.toString("hex")), meta]);
  writeFileSync("publish/" + target + ".signed", h);
  writeFileSync(
    "publish/" + target + ".otgs",
    Buffer.concat([h, Buffer.from("\n"), data]),
  );
}
