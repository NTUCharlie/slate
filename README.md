# Slate

A lightweight, local desktop session manager for **Claude Code**—run multiple concurrent sessions in one window with per-session layout persistence, one-click sandboxed HTML report previews, read-only File & Git inspection, and local CLI/VS Code history resume.

## Download for Windows

Grab the latest Windows `x64` builds from [GitHub Releases](https://github.com/NTUCharlie/slate/releases/latest):

- **`Slate-*-Setup-x64.exe`** — Standard Windows installer (Start Menu & Desktop shortcuts)
- **`Slate-*-Portable-x64.exe`** — Zero-install portable executable

> **Note:** Open-source builds are currently unsigned, so Windows SmartScreen may show a one-time warning on first launch (*More info → Run anyway*).

## Features

- **Multi-Session Sidebar:** Run multiple independent Claude Code tasks side by side—even in the same working directory—with one-click switching, inline rename, full-path tooltips, honest status indicators (`Running`, `Needs Attention`, `Idle`, `Ended`, `Error`, `Unknown`), and safe close confirmation.
- **Per-Session Layout Persistence:** Each session remembers its own sidebar width, center/right pane split ratio, collapsed/expanded state, display mode preference, tab order, and active tab across switches and restarts (without auto-restarting tasks on reboot).
- **One-Click Sandboxed HTML Reports:** Click relative, absolute, `file://`, wrapped, space-containing, or Chinese-character `.html`/`.htm` paths in terminal output to preview interactive charts in the right pane. Powered by an isolated `<webview>` partition (`cw-report://`) that blocks external network requests by default and auto-refreshes when the HTML file or its local scripts/styles/images update.
- **Global Read-Only File & Git Views:** Inspect source files (CodeMirror 6 read-only), branch commit history, commit diffs, and live working-tree diffs (`Staged`, `Unstaged`, `Untracked`) without modifying the repository.
- **Seamless Local History Resume:** Browse and resume local Claude Code conversations (shared with the official VS Code extension and standalone terminals) with directory filtering, duplicate-session focus protection, and clear error recovery.
- **Optional Enhanced UI Mode:** Loads a bundled display-only Claude Code UI mod (`resources/claude-ui-mod`) strictly per session via `--plugin-dir`, falling back gracefully to Native mode if unsupported or blocked by policy.

## Development (macOS / Windows)

```bash
npm install
npm run rebuild        # Rebuild native node-pty for Electron
npm run dev            # Launch Slate in dev mode
```

## Verification

```bash
npm test               # Run Vitest unit & integration tests
npm run typecheck      # TypeScript checks (Node + Renderer)
npm run build          # Production electron-vite bundle
```

## Packaging for Windows

On Windows (or via the included `.github/workflows/build-windows.yml` GitHub Actions workflow):

```bash
npm run rebuild
npm run dist:win       # Produces Windows NSIS installer and portable .exe in dist/
```

## License

[MIT](./LICENSE)
