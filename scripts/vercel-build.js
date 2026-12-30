import { copyFileSync, mkdirSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

function copyFiles(dir, pattern, recursive = false) {
  const output = join('public', dir)
  mkdirSync(output, { recursive: true })
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const source = join(dir, entry.name)
    if (recursive && entry.isDirectory()) {
      copyFiles(source, pattern, true)
    } else if (entry.isFile() && pattern.test(entry.name)) {
      copyFileSync(source, join(output, entry.name))
    }
  }
}

copyFiles('.', /^(?:index\.html|admin\.html|(?:app|admin|assistant|data|snow.*)\.js|[^.].*\.css)$/)
copyFiles('services', /^[^.].*\.js$/)
copyFiles('assets', /\.(?:glb|jpe?g|png|webp|svg|avif|ico|woff2?|js|css)$/i, true)
