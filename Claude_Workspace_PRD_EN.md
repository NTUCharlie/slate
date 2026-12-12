# Claude Workspace | Product Requirements Document

**V1.2 · First release** · Windows desktop · December 12, 2026

**Core experience** — Users can work on several Claude Code tasks in one window. A single click on a session in the sidebar restores its conversation, all its right-pane tabs, and the layout the user left behind. Each session retains its own view, even when two sessions share a working directory.

| First-release decision | User experience |
|---|---|
| Platform | The app runs locally on Windows. Users can choose a different directory for every new session or reuse the same directory. |
| Conversation | Native and Enhanced both use the original Claude Code terminal. Native is the default. The optional Enhanced mode changes how messages and tool calls appear. |
| Window layout | A fixed three-pane layout follows the Antigravity interaction model. Each session remembers pane widths, expanded or collapsed states, tab order, and the active tab. |
| Right-pane permissions | HTML reports are interactive. File and Git views are read-only. Git shows the shared state of the current repository and working directory. Agents handle commits and conflicts. |

## 01 · Window and sessions

**Each session in the sidebar is a project the user can switch to directly.** The working directory determines where Claude starts. Users can give separate names to tasks in the same directory and select them from the sidebar without navigating between directories.

| Area | What users see and do |
|---|---|
| Left sidebar · Sessions | **+ New Session** stays visible at the top. Each row shows the session name, a short directory name, and the current status. Users can inspect the full path and rename the session. The selected row is highlighted. |
| Center pane · Claude Code | The header shows the current directory and session title. Users enter tasks, read output, answer follow-up questions, respond to permission requests, and click report paths here. |
| Right pane · Tabs | The tab bar shows the current session’s tabs and a **+** button. Users can open an HTML report, a file, Git History, or Git Diff. When the pane is collapsed, users can still add a tab from the upper-right corner of the window. |

### Three sessions open at once

| Selected session | Working directory | Center pane | Restored right pane |
|---|---|---|---|
| A · Basket size comparison | `D:\Quant` | Compare backtests for baskets of 10 to 50 instruments | Wide pane with two HTML reports open and **Equity Curve** active |
| B · Trading cost review | `D:\Quant` | Review changes to trading fees | Narrow pane with a file and Git Diff open, with Git Diff active |
| C · Data quality review | `D:\Data` | Await confirmation of the data range | Right pane collapsed, conversation fills the remaining width |

Moving from A to B to C takes one sidebar click per switch. Returning to A immediately brings back the selected equity curve. If A and B open the same file, both see changes to the file on disk. Closing a tab, selecting a chart, or resizing a pane affects only the session where the user performed the action.

## 02 · Creating and resuming sessions

The **New Session** button in the upper-left corner opens two choices in the same window, **Start Fresh** and **Resume**. Canceling returns the user to the original session with its draft and tabs intact.

### Start Fresh

1. Choose a previously used working directory or browse for another one. The last directory can be reused, and the user can change it each time.
2. Confirm the directory and optionally name the task. If no name is supplied, show a temporary title that the user can rename in the sidebar.
3. Select the new row, open Claude Code in the chosen directory in the center pane, and collapse the right pane. Start with an empty set of tabs, even if another session uses the same directory.
4. Accept input immediately. Other sessions keep running. Users can start work without changing windows, switching branches, or creating extra working directories.

### Resume

1. List conversations that Claude Code can resume in the current local environment, including local history from the official VS Code extension and standalone terminals. Allow filtering by directory. Show the title or a summary of the first message, the original working directory, and the last activity time. Make the session ID available to distinguish records with identical titles.
2. Show the original directory when the user selects a conversation. Clicking **Resume** opens that conversation directly. Users do not need to copy an ID, locate a history file, or type a command.
3. Append new messages to the selected conversation. If the session is already running in Claude Workspace, focus the existing entry and avoid launching a duplicate. If the app knows another client is running the session, ask the user to end the interaction there first.
4. Restore the previous layout if Claude Workspace has opened the session before. On the first resume from another client, show the original conversation and start with an empty right pane. Recognizable report links in earlier output remain clickable.
5. If the original directory is unavailable, the history has been removed, or the resume attempt fails, explain the specific problem and offer **Retry** or **Back to List**. Never silently create a new conversation, substitute another directory, or open the most recent session.

**What Resume restores** — Claude Workspace reopens the conversation saved by Claude Code. Files reflect their current contents on disk. Tasks running in other clients, external window layouts, and previous snapshots of reports are outside the scope of Resume.

## 03 · Claude Code conversation pane

The center pane runs the user’s installed copy of Claude Code. Users can start Claude, type, copy and paste, scroll, use slash commands, review tool output, respond to permission requests and follow-up questions, and interrupt a task in the same window.

### Native and Enhanced

| Mode | Appearance | Effect on Claude Code |
|---|---|---|
| Native · Default | Original terminal output with consistent typography, line spacing, background, and visual cues for clickable paths. | Claude Workspace loads no additional plugins and preserves the user’s existing configuration. |
| Enhanced · Optional | Background colors and spacing distinguish user messages from Claude’s replies. Tool names, progress, and results stand out. Native expand and collapse controls remain available. | Claude Workspace loads a UI mod for this session only. The mod uses display-related rendering hooks only. Claude Code retains control of input, follow-up questions, authorization, tool execution, and model requests. |

Users can select a mode when starting or resuming a session. The app remembers the preference for each session and indicates which mode is actually active. A preference change during a running session takes effect the next time that session starts or resumes. The current task continues without interruption, and the app never launches a second instance of the same session.

If the installed version or organizational policy prevents Enhanced mode, explain why and use Native. If enhanced rendering fails, keep the underlying terminal content visible. Permission prompts and errors must remain visible. Both modes use the same conversation history, working directory, and right-pane layout. Changing modes triggers no Git operations.

### Display requirements for both modes

- **Preserve native interaction.** Display Claude Code’s output, progress, and prompts directly. Visual changes must preserve key bindings, text selection, copied text, and confirmation flows.
- **Support long reading sessions.** Use a dark background consistent with the window by default. Keep borders and repeated headings to a minimum. Choose a monospaced font that clearly distinguishes letters from digits. Keep tables, indentation, and the cursor aligned in mixed Chinese and English text. Choose comfortable font sizing and line spacing, and let users adjust the font size.
- **Make clickable paths recognizable.** Distinguish report paths from ordinary output. On hover, underline the path and show the full target with an **Open in Right Pane** hint. A click opens the report. Dragging selects text for copying. Long paths remain clickable when they wrap after a resize.

### Running and switching sessions

- Route input only to the focused session. Preserve unsent drafts across switches. When the user returns to a session awaiting approval, the original request still requires a user decision.
- Show **Running**, **Needs Attention**, **Idle**, **Ended**, or **Error** in the sidebar. Use **Unknown** when the app cannot reliably determine the status. Silence alone is insufficient evidence that a task has finished.
- If a session exits or fails to start, retain its sidebar entry, open reports, and error details. Offer retry or resume in the original directory. Other sessions continue running.
- Before closing a running session, explain the effect on its task. Closing a session entry leaves Claude’s history and files on disk intact. Resuming that conversation restores its layout.
- If the user switches to another saved conversation or starts a new one inside the terminal, save the previous layout first and then select the corresponding entry. If the app cannot identify the current session, ask the user to reconnect it to the correct entry so new reports stay with the right conversation.

## 04 · Opening HTML reports from the conversation

**One-click preview** — Claude prints a report path. The user clicks it once. The right pane expands, selects a new preview tab, and displays the interactive report. The entire flow stays in the current window without copying paths, holding modifier keys, manually starting a server, or opening an external browser.

This behavior applies to recognizable local `.html` and `.htm` files in conversation output. Printing a path leaves the active tab untouched until the user clicks. Inline HTML snippets remain as text.

| What the user sees | What happens on click |
|---|---|
| A relative path such as `reports/summary.html` | Resolve the path against the working directory of the session that produced the link and open the corresponding report. |
| An absolute path, file link, or text link to a local HTML file | Open the full target. Support unambiguous paths containing Chinese characters and spaces, including paths that wrap visually in the terminal. |
| A report already open in the current session | Activate its existing tab. Expand the right pane if collapsed and preserve the order of the other tabs. |
| Two files named `summary.html` in different directories | Distinguish the files by full path. Include the parent directory in each tab label and show the full path on hover. |
| A filename missing from the working directory, or an ambiguous target | Keep the user’s place in the conversation and offer to choose a file or retry. Never guess the target from a similarly named file in another session. |

### Rendering and refresh

- Render the report as a web page by default. Support local chart scripts, relative links to stylesheets and images, hover values, series toggles, and filters.
- Refresh a visible report automatically when the HTML file or any referenced local stylesheet, script, or image finishes updating. Keep the last successful view visible during a sequence of writes. If a refresh fails, label the displayed version as out of date and offer **Retry**.
- Updates to inactive tabs or background sessions leave the current selection unchanged. Load the latest version when the report becomes visible again. Switching sessions preserves filters and scroll position when the report has not changed.
- If a report moves or disappears, show its path and recovery options in the affected tab only. The conversation and other tabs remain usable.

## 05 · Right-pane tabs and layout

Click **+** to choose a tab type. The new tab opens in the current session and becomes active. Existing tabs stay open. Users can switch tabs, drag to reorder them, close an individual tab, or collapse the entire right pane. Collapsing preserves all tabs. Closing the last tab automatically collapses the pane.

| Tab type | Entry point under **+** | Available actions and information |
|---|---|---|
| HTML Preview | Select an HTML file | Apply the same preview, refresh, and duplicate-tab rules as a report opened from the conversation. |
| File | Choose a file from the current working directory | View text, source code, and configuration files in read-only mode. Scroll, select, and copy text. An HTML source tab can stay open alongside a rendered preview of the same file. |
| Git History | Open the repository containing the current working directory | Show commits on the current branch with author, time, and summary. Select a commit to inspect its changed files and corresponding diffs. |
| Git Diff | Open the current repository’s uncommitted changes | Separate staged and unstaged changes and list untracked files. Select a file to see added and removed lines. When opened from Git History, identify the selected commit and its comparison base. |

### Global read-only Git view

- **Shared Git data.** Sessions in the same working tree see the same commit history and uncommitted changes, with no filtering by session. Switching to a different repository shows that repository’s data. Outside a Git repository, show a notice that the Git view is unavailable.
- **Independent tabs.** Each session remembers its open Git tabs, selected commit, selected file, and reading position. Switching sessions restores the view and leaves the branch, files, and staging area unchanged.
- **Agents handle writes.** Each agent is responsible for reviewing and committing the changes for its task, preserving other tasks’ changes, and resolving conflicts. Claude Workspace displays Git’s current state. It does not attribute changes to sessions, intercept commits, or automatically create branches, worktrees, or file locks.

### Layout persistence

Users resize panes by dragging either divider. The app saves the active session’s settings when the user releases the divider. The right pane can be collapsed or expanded at any time. When the window narrows, keep the sidebar usable for switching sessions and the center pane usable for input. Temporary adjustments leave the user’s saved proportions intact.

| Scope | State to preserve |
|---|---|
| Window | Session list and last selected session. |
| Session | Preferred display mode, sidebar width, width ratio between the center and right panes, expanded or collapsed state of each collapsible pane, each tab’s type and target, tab order, and the active tab. |
| Tab | During the current app run, preserve reading position, selected commit or file, and the interactive state of any web page that has not reloaded. |
| App restart | Restore the session list and layouts. Load current file contents from disk. Let the user decide whether to resume a conversation. Never automatically resend instructions or rerun tasks. Temporary web page filters may reset. |

### Session switching rules

- **Switch the entire view together.** The sidebar highlight, title, conversation, and right pane must all refer to the same session. Hide the previous session’s content immediately. If part of the new view is still loading, show a loading state for the selected session in that area.
- **Keep background work running.** Leaving a session never stops its task, sends a message, grants permission, or clears a draft. A background task that finishes, fails, or needs input updates only its own sidebar entry and leaves focus in place.
- **Keep delayed results with their source.** If the user opens a large report in A and immediately switches to B, the report appears only in A when it finishes loading. After several rapid switches, the last selection determines the visible session.
- **Restore empty layouts too.** Switching from A with several tabs to an empty session expands the conversation to fill the available width. Returning to A restores all tabs in their previous positions.

## 06 · First-release scope and data handling

- **Respect the existing Claude Code environment.** Honor the project instructions, authentication, permissions, MCP servers, skills, and hooks that apply in the selected directory. Claude Workspace does not rewrite Claude settings, inject prompts, install extensions globally, or approve actions automatically. The Enhanced UI mod loads only for sessions where the user selected it.
- **Store interface state locally.** Persist only the session identifiers, names, paths, and layout information required to restore the interface. Claude Workspace keeps no additional copies of full conversations or reports and provides no telemetry, cloud sync, or extra uploads. Claude Code continues to use the user’s existing settings for model and tool communications.
- **Isolate report previews from the terminal.** Reports can run local scripts for interactive features. They cannot enter terminal input, grant approvals on the user’s behalf, or access other sessions. Restrict external network access by default. Show a visible notice when a report cannot render fully because it depends on online resources.
- **Defer additional features.** The first release does not require SSH directories, drag-and-drop split views in the right pane, a custom chat interface, general web browsing, file editing in the right pane, general plugin management, or automation scheduling.

## 07 · First-release acceptance checklist

Use sessions A, B, and C from Section 01. Prepare two interactive HTML reports, a local report whose path contains spaces and Chinese characters, a Git repository with uncommitted changes, and two resumable conversations from the same directory. Check each scenario against its pass criteria.

| ID | User action | Pass criteria |
|---|---|---|
| 01 | Create A, B, and C in sequence in one window. | Three separate entries appear in the sidebar. A and B have independent conversations in the same directory. C runs in a different directory. |
| 02 | Start a long task in A. Switch to B, send a message, and respond to a permission request. | A continues running. Only B receives the message and approval. Output from A leaves B uninterrupted. |
| 03 | In A, click a relative report path, then click a report link containing Chinese characters and spaces. | Two interactive preview tabs open in the right pane. Clicking the first link again activates its existing tab. No external browser opens. |
| 04 | Ask Claude to update the visible report and then a report in the background. | The visible report refreshes automatically. The background update leaves focus unchanged, and the latest version appears when selected. |
| 05 | Configure the example layouts and switch from A to B to C and back to A. | Each click restores the correct conversation, pane widths, expanded or collapsed states, full tab set, tab order, and active tab. No tabs from B remain visible in C. |
| 06 | Open the same file in A and B. Close its tab in B and adjust B’s layout. | A retains its tab and pane width. The file remains on disk. |
| 07 | In **Resume**, select the older of two VS Code conversations and send a new message. | The selected conversation continues in its original directory. The right pane is empty on first import. The new message is present on the next resume. The other conversation is unchanged, and no duplicate is created. |
| 08 | Select a conversation already open in the app, then try to resume an unavailable conversation. | The first action selects the existing session. The second reports the failure. Neither creates a blank session. |
| 09 | Open all four tab types from **+** and open a commit diff from Git History. | All four types can coexist. The source of each diff is clear, including historical and uncommitted changes. The selected commit and file survive session switching. |
| 10 | Open a slow-loading report in A, immediately switch to B, then switch to C. | The report opens only in A. The visible conversation, input target, and tabs all belong to C. |
| 11 | Delete an open report or try a Git view outside a repository. | Only the affected view reports the problem. The conversation, other sessions, and other tabs remain usable. |
| 12 | Quit normally, restart the app, and resume A and B. | Both layouts are restored. The app does not resubmit the previous tasks. |
| 13 | Narrow the center pane. Drag to select and copy a wrapped report path, then click it. | Chinese and English text remain legible and aligned. Dragging selects the path without opening it. Copying preserves the complete path. Clicking opens the preview. Native shortcuts and confirmations still work. |
| 14 | Inspect source code, commit history, and diffs in the right pane. Switch charts inside an HTML report. | File and Git views offer no write actions. The report remains interactive. Viewing it sends no automatic message to Claude. |
| 15 | Resume the same conversation first in Native and then in Enhanced. Test commands, follow-up questions, permission prompts, and report links in each mode. | Both modes use the same history and layout. Enhanced changes the appearance of messages and tool rows. Native interactions and link behavior remain consistent. |
| 16 | Select Enhanced in an environment that disallows the UI mod. | The app explains why and uses Native. It leaves global settings intact, respects organizational policy, and avoids launching a second instance. |
| 17 | Use the same directory for A and B. Inspect a past commit in A and uncommitted changes in B. Have B’s agent commit its changes, then return to A. | A retains its selected historical commit. Refreshing the commit list reveals B’s new commit. Both sessions’ uncommitted diffs reflect the current working tree. Claude Workspace does not intervene in the commit. |

---

**Session recovery references** — Anthropic’s [VS Code and CLI conversation history](https://code.claude.com/docs/en/vs-code-settings#vs-code-extension-vs-claude-code-cli) and [session management guide](https://code.claude.com/docs/en/sessions) define the scope of conversation recovery. Claude Workspace stores right-pane tabs and session layouts.

**Display and Git references** — [Claude Code UI mods](https://code.claude.com/docs/en/plugins/mods/interface) · [Loading plugins for a single session](https://code.claude.com/docs/en/cli-reference) · [Git diff](https://git-scm.com/docs/git-diff)
