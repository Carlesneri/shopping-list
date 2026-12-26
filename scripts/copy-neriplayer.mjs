import { spawnSync } from "node:child_process"
import { existsSync } from "node:fs"
import { copyFile, mkdir, readdir, rm } from "node:fs/promises"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const neriRoot = join(root, "..", "neriplayer")
const distDir = join(neriRoot, "dist")
const outDir = join(root, "public", "neriplayer")

if (!existsSync(join(distDir, "neriplayer.js"))) {
  console.log("[copy-neriplayer] building ../neriplayer ...")
  const result = spawnSync("npm", ["run", "build"], {
    cwd: neriRoot,
    stdio: "inherit",
  })
  if (result.status !== 0 || !existsSync(join(distDir, "neriplayer.js"))) {
    console.error(
      "[copy-neriplayer] Could not build ../neriplayer. Install its dependencies with `npm --prefix ../neriplayer ci` and try again.",
    )
    process.exit(1)
  }
}

const entries = await readdir(distDir)
const assets = [
  "neriplayer.js",
  "neriplayer.js.LEGAL.txt",
  "THIRD_PARTY_LICENSES",
  ...entries.filter((name) => name.startsWith("neriplayer-codec-")),
]

await rm(outDir, { recursive: true, force: true })
await mkdir(outDir, { recursive: true })
for (const name of assets) {
  await copyFile(join(distDir, name), join(outDir, name))
  console.log(`[copy-neriplayer] ${name} -> public/neriplayer/${name}`)
}
