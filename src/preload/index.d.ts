import type { ClaudeWorkspaceApi } from './index'

declare global {
  interface Window {
    claudeWorkspace: ClaudeWorkspaceApi
  }
}

export {}
