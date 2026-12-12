export const IPC_CHANNELS = {
  // Workspace state
  STATE_LOAD: 'workspace:state:load',
  STATE_SAVE: 'workspace:state:save',
  ENV_INFO: 'workspace:env:info',

  // Dialogs
  DIALOG_PICK_DIR: 'dialog:pick-dir',
  DIALOG_PICK_FILE: 'dialog:pick-file',

  // PTY / Sessions
  PTY_START: 'pty:start',
  PTY_WRITE: 'pty:write',
  PTY_RESIZE: 'pty:resize',
  PTY_KILL: 'pty:kill',
  PTY_DATA: 'pty:data',
  PTY_STATUS: 'pty:status',
  PTY_EXIT: 'pty:exit',
  PTY_SESSION_LINKED: 'pty:session-linked',

  // Claude History
  HISTORY_LIST: 'history:list',
  HISTORY_VALIDATE: 'history:validate',

  // Files & HTML reports
  FILE_RESOLVE_REPORT: 'file:resolve-report',
  FILE_READ: 'file:read',
  FILE_LIST_DIR: 'file:list-dir',
  FILE_WATCH_REPORT: 'file:watch-report',
  FILE_UNWATCH_REPORT: 'file:unwatch-report',
  FILE_REPORT_EVENT: 'file:report-event',
  FILE_WATCH_TEXT: 'file:watch-text',
  FILE_UNWATCH_TEXT: 'file:unwatch-text',
  FILE_TEXT_CHANGED: 'file:text-changed',
  REPORT_REGISTER_TAB: 'report:register-tab',
  REPORT_UNREGISTER_TAB: 'report:unregister-tab',
  REPORT_NETWORK_BLOCKED: 'report:network-blocked',

  // Git (read-only)
  GIT_REPO_INFO: 'git:repo-info',
  GIT_HISTORY: 'git:history',
  GIT_COMMIT_FILES: 'git:commit-files',
  GIT_STATUS: 'git:status',
  GIT_DIFF: 'git:diff'
} as const
