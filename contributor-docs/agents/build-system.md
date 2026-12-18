# Build System

Guide for understanding and modifying the token build pipeline.

## Build Commands

```bash
npm run build           # Full build (all outputs)
npm run build:tokens    # CSS, JSON, docs outputs
npm run build:fallbacks # Fallback theme files
npm run build:figma     # Figma-specific outputs
npm run build:types     # TypeScript definitions
npm run build:llm       # LLM guidelines (DESIGN_TOKENS_SPEC.md)
```

## Other Commands

```bash
npm run lint:fix          # Auto-fix linting issues
npm run format            # Auto-fix formatting
npm run check:contrast    # Check color contrast ratios
npm run test:exports      # Test the packed package like a consumer (run after npm run build)
```

## Testing package exports

The `exports` field in `package.json` controls which files consumers can import. `npm run test:exports` packs the current build and installs it in temporary projects. Then it checks that every published file in `dist/` and `src/tokens/` resolves, and that `PrimerStyleDictionary` builds tokens with its optional peer dependencies installed.

Run it after you change `exports`, `files`, `peerDependencies`, or the output paths in `dist/`. To test a published version, run `npm run test:exports -- --package @primer/primitives@next`.

If `PrimerStyleDictionary` imports a new package at runtime, add the package to `peerDependencies` and `peerDependenciesMeta` (as optional) and to `devDependencies`.

## Running contrast checks

Build the tokens first. The checker reads the generated theme values, not the token source files.

```bash
npm run build:tokens
npm run check:contrast -- --themes=dark_dimmed  # Only the configured dark dimmed pairs
npm run check:contrast                         # All configured themes and pairs
```

Each run writes `color-contrast-check.json`. Check that the report includes the expected theme and pairs, and that each theme has `failingContrast: 0`. The checker can exit zero even when a pair fails.

In CI, [`hasChanged.yml`](../../.github/workflows/hasChanged.yml) includes both `scripts/colorContrast.config.ts` and `scripts/colorContrast.ts` in its `tokens` filter. Keep those paths in sync if either file moves. [`a11y-contrast.yml`](../../.github/workflows/a11y-contrast.yml) sums `failingContrast` across the report. Its failure job exits with status 1 when the total is greater than zero.

## Build Architecture

This repo uses [Style Dictionary](https://styledictionary.com/) with custom extensions:

| Directory            | Purpose                                   |
| -------------------- | ----------------------------------------- |
| `src/platforms/`     | Output platform configs (CSS, JSON, etc.) |
| `src/formats/`       | Custom output formatters                  |
| `src/transformers/`  | Value transformations                     |
| `src/filters/`       | Token filtering logic                     |
| `src/preprocessors/` | Pre-build token processing                |
| `src/parsers/`       | Token file parsing                        |

## Key Files

| File                           | Purpose                                 |
| ------------------------------ | --------------------------------------- |
| `scripts/buildTokens.ts`       | Main build orchestration                |
| `scripts/buildLlm.ts`          | LLM guidelines build + shared constants |
| `src/primerStyleDictionary.ts` | Style Dictionary configuration          |
| `src/schemas/`                 | Zod schemas for token validation        |

## Modifying Build Output

### Add a new output format

1. Create formatter in `src/formats/`
2. Register in `src/primerStyleDictionary.ts`
3. Add platform config in `src/platforms/`
4. Update build script if needed

### Modify token transformation

1. Check existing transformers in `src/transformers/`
2. Create or modify transformer
3. Register in platform config

### Filter tokens from output

1. Check existing filters in `src/filters/`
2. Create or modify filter
3. Apply in platform config's `files[].filter`
