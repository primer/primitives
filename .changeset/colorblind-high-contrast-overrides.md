---
'@primer/primitives': patch
---

Add missing overrides to high-contrast colorblind and tritanopia themes. These themes fall back to `light` or `dark`, not to their colorblind or tritanopia theme, so a missing override brought back a color the rest of the theme replaces.

- `bgColor.severe.muted` in dark tritanopia high contrast is now red, like its text and border.
- `bgColor.danger.muted` in dark protanopia & deuteranopia high contrast is now orange, like its text and border. Deleted lines in diffs also become orange, matching their line numbers and changed words.
- `bgColor.closed.muted` in dark tritanopia high contrast is now neutral, like the other colorblind and tritanopia themes.
- `borderColor.severe.muted` in light protanopia & deuteranopia high contrast is now solid, like the other high-contrast themes.
- `borderColor.severe.emphasis` in dark tritanopia high contrast is now red, like `bgColor.severe.emphasis`.
