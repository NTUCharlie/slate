/**
 * Claude Workspace Enhanced Mode — Display-Only UI Mod
 *
 * Strictly uses display-related `ui.render` hooks only (PRD §03 & §06):
 * - Distinguishes user messages vs Claude responses with subtle background tint & vertical spacing
 * - Highlights tool names, progress, and results while keeping native expand/collapse controls
 * - Never intercepts input, follow-up questions, authorization prompts, tool execution, or model requests
 * - Fails open (`return next(e)`) on any error so native terminal content & permission prompts remain visible
 */

export function register(on) {
  // Subtle spacing & visual separation for user vs assistant turns
  on('ui.render', async ($, e, next) => {
    try {
      const componentName = String(e?.component || '')

      // Never alter permission prompts, dialogs, or error banners
      if (
        /permission|confirm|prompt|dialog|error|approval/i.test(componentName) &&
        componentName !== 'AbovePrompt'
      ) {
        return next(e)
      }

      const props = e?.props && typeof e.props === 'object' ? { ...e.props } : undefined

      // User message surface contrast & breathing room
      if (/user.*message|human.*message/i.test(componentName) && props) {
        props.backgroundColor = props.backgroundColor || '#1c2436'
        props.paddingX = props.paddingX ?? 1
        props.marginTop = props.marginTop ?? 1
        return next({ ...e, props })
      }

      // Assistant reply breathing room
      if (/assistant.*message|claude.*message/i.test(componentName) && props) {
        props.marginTop = props.marginTop ?? 1
        props.paddingLeft = props.paddingLeft ?? 1
        return next({ ...e, props })
      }

      // Tool execution rows: accentuate tool name, progress, and result without hiding native collapse controls
      if (/tool.*(use|call|row|result|progress)/i.test(componentName) && props) {
        props.borderColor = props.borderColor || '#334155'
        props.accentColor = props.accentColor || '#639bff'
        return next({ ...e, props })
      }

      return next(e)
    } catch {
      // Fail open: keep underlying native output intact
      return next(e)
    }
  })
}
