# Slate Enhanced UI Mod

Session-scoped, display-only UI mod loaded via `--plugin-dir` when Enhanced mode is selected for a session in Slate.

This mod registers only display-related `ui.render` hooks to visually separate user turns, assistant replies, and tool call rows while preserving all native keybindings, expand/collapse controls, permission confirmations, and input flows. It never modifies global settings, intercepts approvals, or executes tools.
