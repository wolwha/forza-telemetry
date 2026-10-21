/// <reference types="vite/client" />

interface Window {
  overlay?: {
    toggleEditMode: () => void
    onEditModeChanged: (callback: (editing: boolean) => void) => void
    onTelemetry: (callback: (data: TelemetryData) => void) => () => void
    resizeTo: (width: number, height: number) => void
    setIgnoreMouseEvents: (ignore: boolean, forward?: boolean) => void
    closeApp: () => void
    saveRecording: (payload: { fileName: string; content: string }) => Promise<{ success: boolean; filePath?: string; fileName?: string; error?: string }>
    openFolder: (targetPath?: string) => void
  }
}

interface TelemetryWheel {
  corner: 'FL' | 'FR' | 'RL' | 'RR'
  stress: number
  load: number
  temp?: number
}

interface TelemetryData {
  isLive: boolean
  isRaceOn: boolean
  lateralG: number
  longitudinalG: number
  wheels: TelemetryWheel[]
  speed?: number
  currentEngineRpm?: number
  engineMaxRpm?: number
  engineIdleRpm?: number
  power?: number
  torque?: number
  boost?: number
  gear?: number
  accel?: number
  brake?: number
  clutch?: number
  handbrake?: number
  steer?: number
  distanceTraveled?: number
}
