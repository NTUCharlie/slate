# Slate

A lightweight, local desktop session manager for **Claude Code**—run multiple concurrent sessions in one window with per-session layout persistence, one-click sandboxed HTML report previews, read-only File & Git inspection, and local CLI/VS Code history resume.

## Download for Windows

Grab the latest Windows `x64` builds from [GitHub Releases](https://github.com/NTUCharlie/slate/releases/latest):

- **`Slate-*-x64.msi`** — Windows MSI installer (recommended for corporate/managed Windows environments)
- **`Slate-*-Setup-x64.exe`** — Standard NSIS installer (Start Menu & Desktop shortcuts)
- **`Slate-*-Portable-x64.exe`** — Zero-install portable executable

> **Unsigned build note:** Until code signing is enabled (see [Code Signing with SignPath](#code-signing-with-signpath) below), Windows SmartScreen or enterprise EDR may warn or block unsigned binaries. On managed PCs with Node.js/Git access, you can also run Slate directly from source (`npm install && npm run rebuild && npm run build && npm start`).

## Features

- **Multi-Session Sidebar:** Run multiple independent Claude Code tasks side by side—even in the same working directory—with one-click switching, inline rename, full-path tooltips, honest status indicators (`Running`, `Needs Attention`, `Idle`, `Ended`, `Error`, `Unknown`), and safe close confirmation.
- **Per-Session Layout Persistence & Auto-Resume:** Session state (including `claudeSessionId`, working directory, pane widths, and tabs) is saved to `~/.slate/sessions.json` (`C:\Users\<username>\.slate\sessions.json` on Windows). Reopening Slate restores all previous sessions and automatically resumes them—falling back cleanly to a fresh Claude Code session in the same directory if a saved conversation can no longer be resumed.
- **One-Click Sandboxed HTML Reports:** Click relative, absolute, `file://`, wrapped, space-containing, or Chinese-character `.html`/`.htm` paths in terminal output to preview interactive charts in the right pane. Powered by an isolated `<webview>` partition (`cw-report://`) that blocks external network requests by default and auto-refreshes when the HTML file or its local scripts/styles/images update.
- **Global Read-Only File, Image & Git Views:** Inspect source files (CodeMirror 6 read-only), preview images (`.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.svg`, `.bmp`, `.ico`, `.avif` with zoom/rotate & live refresh), branch commit history, commit diffs, and live working-tree diffs (`Staged`, `Unstaged`, `Untracked`) without modifying the repository.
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

## Packaging & Code Signing for Windows

On Windows (or via the included `.github/workflows/build-windows.yml` GitHub Actions workflow):

```bash
npm run rebuild
npm run dist:win       # Produces MSI, NSIS installer, and portable .exe in dist/
```

### Code Signing with SignPath

`.github/workflows/build-windows.yml` includes built-in support for free open-source Authenticode signing via [SignPath Foundation](https://signpath.org/). Once approved, add these repository settings in GitHub (**Settings → Secrets and variables → Actions**):

- **Secret:** `SIGNPATH_API_TOKEN`
- **Variables:** `SIGNPATH_ORGANIZATION_ID` (required), plus optional overrides `SIGNPATH_PROJECT_SLUG` (default `slate`), `SIGNPATH_SIGNING_POLICY_SLUG` (default `release-signing`), and `SIGNPATH_ARTIFACT_CONFIG_SLUG` (default `zip-installer`).

When configured, tag pushes (`v*`) automatically sign both `.msi` and `.exe` installers before publishing to GitHub Releases.

## License

[MIT](./LICENSE)
