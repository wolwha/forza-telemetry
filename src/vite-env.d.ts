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
    setTuningPurpose?: (purpose: string) => void
    setCategory?: (category: string) => void
  }
}

interface TelemetryWheel {
  corner: 'FL' | 'FR' | 'RL' | 'RR'
  stress: number
  load: number
  temp?: number
}

interface TelemetryData {
  timestamp?: number
  tuningPurpose?: string
  category?: string
  isLive: boolean
  isRaceOn: boolean
  lateralG: number
  longitudinalG: number
  wheels: TelemetryWheel[]
  speed?: number
  speedKmh?: number
  speedMs?: number
  currentEngineRpm?: number
  rpm?: number
  engineMaxRpm?: number
  maxRpm?: number
  engineIdleRpm?: number
  idleRpm?: number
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
