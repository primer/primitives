---
'@primer/primitives': major
---

Add an `exports` map to `package.json` and declare the packages that `PrimerStyleDictionary` needs as optional peer dependencies.

These import paths still work:

- `@primer/primitives/dist/*` (CSS, JSON, SCSS, Figma, fallbacks, and `dist/build/*`)
- `@primer/primitives/src/tokens/*`
- `@primer/primitives/package.json`, `@primer/primitives/DESIGN_TOKENS_GUIDE.md`, `@primer/primitives/DESIGN_TOKENS_SPEC.md`

New: `import {PrimerStyleDictionary} from '@primer/primitives'` now works. Before this change, the package root did not resolve.

Breaking changes:

- Other files in the package, like `README.md`, can no longer be imported.
- Imports must use the full file name. For example, change `@primer/primitives/dist/build/primerStyleDictionary` to `@primer/primitives/dist/build/primerStyleDictionary.js`.
- To use `PrimerStyleDictionary`, install its peer dependencies: `npm install style-dictionary@^5 prettier@^3 color2k colorjs.io`. If you only import the CSS or JSON files, you do not need to install anything else.
