import { existsSync } from "node:fs"
import { copyFile, mkdir, readdir, rm } from "node:fs/promises"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const distDir = join(root, "..", "neriplayer", "dist")
const outDir = join(root, "public", "neriplayer")

// Deployments don't have the sibling neriplayer repository; they use the
// copy that is committed in public/neriplayer.
if (!existsSync(join(distDir, "neriplayer.js"))) {
  if (existsSync(join(outDir, "neriplayer.js"))) {
    console.log(
      "[copy-neriplayer] ../neriplayer/dist not found, using existing public/neriplayer",
    )
    process.exit(0)
  }
  console.error(
    "[copy-neriplayer] ../neriplayer/dist/neriplayer.js not found. Build neriplayer with `npm --prefix ../neriplayer run build`.",
  )
  process.exit(1)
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
