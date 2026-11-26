import { ref, watch } from 'vue'

const STORAGE_KEY = 'ipqc:agent-panel-width'

export const AGENT_PANEL_WIDTH_DEFAULT = 360
export const AGENT_PANEL_WIDTH_MIN = 280
export const AGENT_PANEL_WIDTH_MAX = 640

function readStored(): number {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return AGENT_PANEL_WIDTH_DEFAULT
    const n = Number.parseInt(raw, 10)
    if (!Number.isFinite(n)) return AGENT_PANEL_WIDTH_DEFAULT
    return Math.min(AGENT_PANEL_WIDTH_MAX, Math.max(AGENT_PANEL_WIDTH_MIN, n))
  } catch {
    return AGENT_PANEL_WIDTH_DEFAULT
  }
}

function writeStored(value: number): void {
  try {
    localStorage.setItem(STORAGE_KEY, String(value))
  } catch {
    /* ignore */
  }
}

const width = ref(readStored())
watch(width, writeStored)

export function useAgentPanelWidth() {
  function clamp(next: number): number {
    return Math.min(AGENT_PANEL_WIDTH_MAX, Math.max(AGENT_PANEL_WIDTH_MIN, next))
  }

  function setWidth(next: number): void {
    width.value = clamp(next)
  }

  return { width, setWidth, clamp }
}