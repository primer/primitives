/**
 * Tests @primer/primitives the way consumers install and import it.
 *
 * Usage:
 *   npm run build && npm run test:exports          test a tarball packed from this checkout
 *   npm run test:exports -- --package <npm-spec>   test a published version, e.g. @primer/primitives@next
 *   npm run test:exports -- --keep                 keep the temporary consumer projects for debugging
 *
 * Two consumer projects are created in a temporary directory:
 * - css-consumer installs only @primer/primitives, like a project that imports the CSS or JSON files.
 * - build-consumer also installs the optional peer dependencies, like a project that uses PrimerStyleDictionary.
 */
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import * as esbuild from 'esbuild'

const PACKAGE_NAME = '@primer/primitives'
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const repoRequire = createRequire(import.meta.url)

const args = process.argv.slice(2)
const keep = args.includes('--keep')
const packageIndex = args.indexOf('--package')
const packageArg = packageIndex === -1 ? undefined : args[packageIndex + 1]
if (packageIndex !== -1 && !packageArg) {
  throw new Error('--package needs an npm spec, e.g. --package @primer/primitives@next')
}

type Manifest = {
  version: string
  dependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
}

type Resolution = {
  specifier: string
  require?: string
  requireError?: string
  import?: string
  importError?: string
}

const results: {name: string; error?: string}[] = []

async function check(name: string, fn: () => unknown) {
  try {
    await fn()
    results.push({name})
    console.log(`✓ ${name}`)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    results.push({name, error: message})
    console.log(`✗ ${name}\n    ${message.split('\n').join('\n    ')}`)
  }
}

function run(command: string, commandArgs: string[], cwd: string): string {
  return execFileSync(command, commandArgs, {cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']})
}

function runNode(cwd: string, file: string, content: string, scriptArgs: string[] = []): string {
  fs.writeFileSync(path.join(cwd, file), content)
  return run(process.execPath, [file, ...scriptArgs], cwd)
}

function packLocalCheckout(destination: string): string {
  assert.ok(
    fs.existsSync(path.join(repoRoot, 'dist/build/primerStyleDictionary.js')),
    'dist/ is missing. Run `npm run build` first.',
  )
  // --ignore-scripts packs the existing build instead of rebuilding through `prepack`
  const output = run('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', destination], repoRoot)
  const [{filename}] = JSON.parse(output) as {filename: string}[]
  return path.join(destination, filename)
}

function createConsumer(parent: string, name: string, specs: string[]): string {
  const dir = path.join(parent, name)
  fs.mkdirSync(dir)
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({name, private: true, type: 'module'}, null, 2))
  run('npm', ['install', '--no-audit', '--no-fund', '--ignore-scripts', ...specs], dir)
  return dir
}

function listFiles(dir: string): string[] {
  return fs
    .readdirSync(dir, {recursive: true, withFileTypes: true})
    .filter(entry => entry.isFile())
    .map(entry => path.join(entry.parentPath, entry.name))
}

function resolveInConsumer(consumerDir: string, specifiers: string[]): Map<string, Resolution> {
  const input = path.join(consumerDir, 'specifiers.json')
  fs.writeFileSync(input, JSON.stringify(specifiers))
  const output = runNode(
    consumerDir,
    'resolve.mjs',
    `import fs from 'node:fs'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
const require = createRequire(import.meta.url)
const results = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')).map(specifier => {
  const result = {specifier}
  try { result.require = require.resolve(specifier) } catch (error) { result.requireError = error.code }
  try { result.import = fileURLToPath(import.meta.resolve(specifier)) } catch (error) { result.importError = error.code }
  return result
})
console.log(JSON.stringify(results))`,
    [input],
  )
  const resolutions = JSON.parse(output) as Resolution[]
  return new Map(resolutions.map(resolution => [resolution.specifier, resolution]))
}

async function testCssConsumer(consumerDir: string, packageDir: string, manifest: Manifest) {
  await check('installs without runtime dependencies', () => {
    assert.deepEqual(manifest.dependencies ?? {}, {}, 'package.json must not declare dependencies')
    const installed = fs.readdirSync(path.join(consumerDir, 'node_modules')).filter(name => !name.startsWith('.'))
    assert.deepEqual(installed, ['@primer'], `unexpected packages in node_modules: ${installed.join(', ')}`)
  })

  const publishedFiles = [
    ...listFiles(path.join(packageDir, 'dist')),
    ...listFiles(path.join(packageDir, 'src/tokens')),
    ...['package.json', 'DESIGN_TOKENS_GUIDE.md', 'DESIGN_TOKENS_SPEC.md'].map(file => path.join(packageDir, file)),
  ]
  const fileSpecifiers = new Map(
    publishedFiles.map(file => [`${PACKAGE_NAME}/${path.relative(packageDir, file).split(path.sep).join('/')}`, file]),
  )
  const readme = fs.readFileSync(path.join(packageDir, 'README.md'), 'utf8')
  const readmeCssImports = [...readme.matchAll(/@import '(@primer\/primitives\/[^']+)'/g)].map(match => match[1])
  // npm always publishes README.md, but it is not in "exports"
  const privateSpecifiers = [`${PACKAGE_NAME}/README.md`]
  const resolutions = resolveInConsumer(consumerDir, [
    ...fileSpecifiers.keys(),
    ...readmeCssImports,
    ...privateSpecifiers,
  ])

  const expectResolves = (specifier: string, expectedFile?: string) => {
    const resolution = resolutions.get(specifier)
    assert.ok(resolution, `${specifier} was not resolved`)
    const problems = [
      resolution.requireError && `require.resolve: ${resolution.requireError}`,
      resolution.importError && `import.meta.resolve: ${resolution.importError}`,
    ].filter(Boolean)
    assert.equal(problems.length, 0, `${specifier} -> ${problems.join(', ')}`)
    if (expectedFile) {
      const expected = fs.realpathSync(expectedFile)
      assert.equal(resolution.require, expected, `${specifier} -> ${resolution.require}`)
      assert.equal(resolution.import, expected, `${specifier} -> ${resolution.import}`)
    }
  }

  await check(`every published file resolves through "exports" (${fileSpecifiers.size} files)`, () => {
    const failures: string[] = []
    for (const [specifier, file] of fileSpecifiers) {
      try {
        expectResolves(specifier, file)
      } catch (error) {
        failures.push((error as Error).message)
      }
    }
    assert.equal(failures.length, 0, failures.join('\n'))
  })

  await check(`README CSS imports resolve and are not empty (${readmeCssImports.length} imports)`, () => {
    assert.ok(readmeCssImports.length > 0, 'no @import examples found in README.md')
    for (const specifier of readmeCssImports) {
      expectResolves(specifier)
      const file = resolutions.get(specifier)?.require as string
      assert.ok(fs.statSync(file).size > 0, `${specifier} is empty`)
    }
  })

  await check('files outside "exports" are not importable', () => {
    for (const specifier of privateSpecifiers) {
      const resolution = resolutions.get(specifier)
      assert.ok(resolution, `${specifier} was not resolved`)
      assert.equal(resolution.requireError, 'ERR_PACKAGE_PATH_NOT_EXPORTED', `require.resolve(${specifier})`)
      assert.equal(resolution.importError, 'ERR_PACKAGE_PATH_NOT_EXPORTED', `import.meta.resolve(${specifier})`)
    }
  })

  await check('a bundler resolves CSS @import through "exports" (esbuild)', async () => {
    const entry = path.join(consumerDir, 'entry.css')
    fs.writeFileSync(entry, readmeCssImports.map(specifier => `@import '${specifier}';`).join('\n'))
    const result = await esbuild.build({
      entryPoints: [entry],
      absWorkingDir: consumerDir,
      bundle: true,
      write: false,
      logLevel: 'silent',
    })
    const css = result.outputFiles[0].text
    assert.ok(!css.includes('@import'), 'bundle still contains @import')
    assert.match(css, /--fgColor-default:/)
    assert.match(css, /--base-size-4:/)
  })

  await check('JSON files import with import attributes', () => {
    const docs = [...fileSpecifiers.keys()].filter(
      specifier => specifier.startsWith(`${PACKAGE_NAME}/dist/docs/`) && specifier.endsWith('.json'),
    )
    assert.ok(docs.length > 0, 'no JSON files found in dist/docs')
    const output = runNode(
      consumerDir,
      'import-json.mjs',
      `const specifiers = ${JSON.stringify(docs)}
for (const specifier of specifiers) {
  const {default: data} = await import(specifier, {with: {type: 'json'}})
  if (typeof data !== 'object' || data === null) throw new Error(specifier + ' is not a JSON object')
}
console.log(specifiers.length)`,
    )
    assert.equal(Number(output.trim()), docs.length)
  })
}

async function testBuildConsumer(consumerDir: string) {
  await check('ESM import of PrimerStyleDictionary builds tokens with every peer dependency', () => {
    runNode(
      consumerDir,
      'build.mjs',
      `import {PrimerStyleDictionary} from '${PACKAGE_NAME}'
const dictionary = await PrimerStyleDictionary.extend({
  log: {verbosity: 'silent'},
  tokens: {
    fgColor: {default: {$type: 'color', $value: '#1f2328'}},
    accent: {$type: 'color', $value: {colorSpace: 'display-p3', components: [0, 0.4, 1]}},
    size: {small: {$type: 'dimension', $value: {value: 8, unit: 'px'}}},
  },
  platforms: {
    css: {
      transforms: ['name/pathToKebabCase', 'color/hex', 'dimension/rem'],
      buildPath: 'build/',
      files: [{destination: 'tokens.css', format: 'css/advanced'}],
    },
  },
})
await dictionary.buildAllPlatforms()`,
    )
    const css = fs.readFileSync(path.join(consumerDir, 'build/tokens.css'), 'utf8')
    assert.match(css, /--fgColor-default: #1f2328;/)
    assert.match(css, /--accent: #[0-9a-f]{6};/)
    assert.match(css, /--size-small: 0\.5rem;/)
  })

  await check('CommonJS require() loads PrimerStyleDictionary', () => {
    const output = runNode(
      consumerDir,
      'require.cjs',
      `const {PrimerStyleDictionary} = require('${PACKAGE_NAME}')
console.log(typeof PrimerStyleDictionary.extend)`,
    )
    assert.equal(output.trim(), 'function')
  })

  const tsc = repoRequire.resolve('typescript/bin/tsc')
  fs.writeFileSync(
    path.join(consumerDir, 'index.ts'),
    `import {PrimerStyleDictionary} from '${PACKAGE_NAME}'
export const extend: typeof PrimerStyleDictionary.extend = PrimerStyleDictionary.extend.bind(PrimerStyleDictionary)
`,
  )
  const resolutionModes = [
    {moduleResolution: 'bundler', module: 'esnext'},
    {moduleResolution: 'nodenext', module: 'nodenext'},
    {moduleResolution: 'node10', module: 'esnext'},
  ]
  for (const {moduleResolution, module} of resolutionModes) {
    await check(`TypeScript resolves the root types (moduleResolution: ${moduleResolution})`, () => {
      const tsconfig = path.join(consumerDir, `tsconfig.${moduleResolution}.json`)
      fs.writeFileSync(
        tsconfig,
        JSON.stringify({
          // skipLibCheck: style-dictionary's own dependencies ship types that fail strict checks
          compilerOptions: {strict: true, noEmit: true, skipLibCheck: true, module, moduleResolution},
          files: ['index.ts'],
        }),
      )
      try {
        run(process.execPath, [tsc, '-p', tsconfig], consumerDir)
      } catch (error) {
        throw new Error((error as {stdout?: string}).stdout || (error as Error).message)
      }
    })
  }
}

function writeStepSummary(packageSpec: string, version: string) {
  if (!process.env.GITHUB_STEP_SUMMARY) return
  const rows = results.map(({name, error}) => `| ${error ? '❌' : '✅'} | ${name.replaceAll('|', '&#124;')} |`)
  fs.appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    [
      `### Package exports: ${PACKAGE_NAME}@${version}`,
      '',
      `Source: \`${path.basename(packageSpec)}\``,
      '',
      '| | Check |',
      '|---|---|',
      ...rows,
      '',
    ].join('\n'),
  )
}

const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'primitives-exports-'))
try {
  const packageSpec = packageArg ?? packLocalCheckout(workDir)
  console.log(`Testing ${packageSpec}\n`)

  const cssConsumer = createConsumer(workDir, 'css-consumer', [packageSpec])
  const packageDir = path.join(cssConsumer, 'node_modules', PACKAGE_NAME)
  const manifest = JSON.parse(fs.readFileSync(path.join(packageDir, 'package.json'), 'utf8')) as Manifest
  await testCssConsumer(cssConsumer, packageDir, manifest)

  const peers = Object.entries(manifest.peerDependencies ?? {}).map(([name, range]) => `${name}@${range}`)
  const consumers: {build?: string} = {}
  await check(`installs with the optional peer dependencies (${peers.join(', ')})`, () => {
    consumers.build = createConsumer(workDir, 'build-consumer', [packageSpec, ...peers])
  })
  if (consumers.build) await testBuildConsumer(consumers.build)

  const failed = results.filter(result => result.error)
  console.log(`\n${results.length - failed.length}/${results.length} checks passed for ${manifest.version}`)
  writeStepSummary(packageSpec, manifest.version)
  if (failed.length > 0) process.exitCode = 1
} finally {
  if (keep) {
    console.log(`Kept consumer projects in ${workDir}`)
  } else {
    fs.rmSync(workDir, {recursive: true, force: true})
  }
}
