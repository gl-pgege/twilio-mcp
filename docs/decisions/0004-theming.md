# 0004: Theming

`styles/theme.css` holds raw ramps (`--brand-*`, `--neutral-*`) and semantic tokens (background, card, primary, secondary, muted, accent, destructive, success, warning, info, border, input, ring, chart, sidebar) for light and dark. `styles/globals.css` maps tokens to Tailwind colors. Components use semantic tokens only. To rebrand, change the hue in the brand ramp. The `dark` class on `<html>` is controlled by `ThemeProvider` and persisted in `localStorage`.
