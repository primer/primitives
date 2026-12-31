# Token Authoring

Guide for creating and modifying design tokens.

## Token File Format

Tokens are defined in JSON5 files in `src/tokens/`:

```json5
{
  tokenName: {
    $value: '{reference.to.other.token}', // or literal like '16px'
    $type: 'color', // color, dimension, shadow, duration, etc.
    $description: 'Human-readable description',
    $extensions: {
      'org.primer.figma': {
        /* Figma export config */
      },
      'org.primer.overrides': {
        /* Theme-specific values */
      },
      'org.primer.llm': {
        /* LLM guidelines metadata */
      },
    },
  },
}
```

## Token References

Use curly brace syntax to reference other tokens:

```json5
{
  bgColor: {
    accent: {
      $value: '{base.color.blue.5}',
      $type: 'color',
    },
  },
}
```

## Theme Overrides

Override values for specific themes in `org.primer.overrides`:

```json5
{
  $value: '{base.color.neutral.0}',
  $type: 'color',
  $extensions: {
    'org.primer.overrides': {
      dark: '{base.color.neutral.9}',
      'dark-high-contrast': '{base.color.neutral.10}',
    },
  },
}
```

## Color changes and contrast checks

Choose a reference by its role, not by its current color. Prefer a `borderColor` token for a border or focus outline. Don't use a `fgColor` token just because its value matches.

If the usual reference fails contrast in one theme, keep the exception on the canonical token. For example, `focus.outline-color` normally uses `{borderColor.accent.emphasis}`. Its `dark-dimmed` override uses `#478be6` to meet 3:1 without changing other accent borders. Document the reason beside a literal override. Keep deprecated names as aliases of the canonical token. Components should use the token, not copy its hex value.

Add required color pairs to [`scripts/colorContrast.config.ts`](../../scripts/colorContrast.config.ts), not to a separate integration test. Make sure `allThemeNames` in [`scripts/colorContrast.ts`](../../scripts/colorContrast.ts) includes the theme. Regular `dark_dimmed` checks both focus outline names against the default, muted, and inset backgrounds. Passing those six checks establishes 3:1 for the focus outline, not for the whole theme. See [Running contrast checks](build-system.md#running-contrast-checks).

### ANSI neutral colors

ANSI neutral names describe relative lightness, not literal black and white. Keep `ansi.black` darker than `ansi.blackBright`, then `ansi.white`, then `ansi.whiteBright` in every theme. Shift the range toward lighter grays on dark backgrounds and darker grays on light backgrounds.

The contrast checker requires all four neutral text colors and secondary `ansi.gray` to meet 4.5:1 against `bgColor.default`, or 7:1 in high-contrast themes. This does not guarantee contrast on arbitrary ANSI backgrounds. Keep theme exceptions on canonical `ansi` tokens; deprecated `color.ansi` names remain aliases. The dimmed base white is not the lightest neutral, so do not assume the highest neutral scale index is always brightest.

## LLM Metadata

Add `org.primer.llm` to include tokens in `DESIGN_TOKENS_SPEC.md`:

```json5
'org.primer.llm': {
  usage: ['button-background', 'interactive-element'],  // Max 3 items
  rules: 'Use for primary interactive backgrounds. Pair with fgColor.onEmphasis for text.',
}
```

### Guidelines for LLM Metadata

- **usage**: List 1-3 concrete use cases
- **rules**: Include MUST/SHOULD/Do NOT guidance when applicable
- Only add to tokens that benefit from explicit documentation

## Deprecating and Renaming Tokens

When renaming a token, keep the old name as a deprecated alias:

```json5
{
  // New canonical token
  ansi: {
    red: {
      $value: '{base.color.red.5}',
      $type: 'color',
      $description: 'ANSI red for errors and alerts in terminal output',
      $extensions: {
        /* figma, overrides, etc. */
      },
    },
  },
  // Deprecated alias pointing to new token
  color: {
    ansi: {
      red: {
        $value: '{ansi.red}',
        $type: 'color',
        $deprecated: '{ansi.red}',
        $description: 'Deprecated. Use ansi.red instead.',
        $extensions: {
          'org.primer.figma': {
            /* keep for Figma backward compat */
          },
        },
      },
    },
  },
}
```

Key rules for deprecated aliases:

- `$value` references the new canonical token
- `$deprecated` contains the new token path (same as `$value`)
- `$description` says "Deprecated. Use {new.path} instead."
- Keep `org.primer.figma` on aliases for Figma backward compatibility
- Do NOT add `org.primer.overrides` on aliases (overrides live on canonical tokens only)
- Do NOT add `org.primer.llm` on aliases

## Naming Conventions

Functional color token groups use domain-specific prefixes:

| Group                   | CSS pattern               | Example                         |
| ----------------------- | ------------------------- | ------------------------------- |
| `bgColor.*`             | `--bgColor-*`             | `--bgColor-accent-emphasis`     |
| `fgColor.*`             | `--fgColor-*`             | `--fgColor-danger`              |
| `borderColor.*`         | `--borderColor-*`         | `--borderColor-default`         |
| `ansi.*`                | `--ansi-*`                | `--ansi-red`                    |
| `prettylights.syntax.*` | `--prettylights-syntax-*` | `--prettylights-syntax-keyword` |

**Deprecated prefixes** (still emitted as `var()` aliases):

- `--color-ansi-*` → use `--ansi-*` instead
- `--color-prettylights-syntax-*` → use `--prettylights-syntax-*` instead

## Adding a New Token

1. Add to the appropriate file in `src/tokens/`:
   - `base/` - Primitive values (raw colors, sizes)
   - `functional/` - Semantic tokens (bgColor, fgColor, etc.)
   - `component/` - Component-specific tokens

2. Include required fields: `$value`, `$type`

3. Add `$description` for non-obvious tokens

4. Add `org.primer.llm` if it should appear in LLM guidelines

5. Run: `npm run lint && npm run test && npm run build`

## Removing or Renaming Tokens

When you remove or rename tokens in `src/tokens/`, you **must** document them in `src/tokens/removed.json`.

### File format

`src/tokens/removed.json` is a flat JSON object. Each key is the source token path (dot-separated, matching the nested key structure in the JSON5 source files). The value is either:

- `null` — token was fully deleted with no replacement
- `"new.token.path"` — token was renamed/replaced (points to the new name)

### Example

If you removed `fgColor.onInverse` and renamed `bgColor.accent` → `bgColor.accent.default`, add:

```json
{
  "fgColor.onInverse": null,
  "bgColor.accent": "bgColor.accent.default"
}
```

### How to derive the token path

Token paths come from the nested keys in the JSON5 source files, joined with `.`. For example, this token in `src/tokens/functional/color/fgColor.json5`:

```json5
{fgColor: {muted: {$value: '...', $type: 'color'}}}
```

has the path `fgColor.muted`. The file name/location does not matter — only the nested object keys matter.

### Rules

1. Add your entries to `src/tokens/removed.json` (don't overwrite existing entries)
2. Every token path you delete or rename must have an entry
3. Use `null` for deletions, use the new token path string for renames
