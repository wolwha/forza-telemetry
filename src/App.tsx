// ============================================================================
// App.tsx: 포르자 텔레메트리 HUD 오버레이 메인 UI 컴포넌트
// 타이어 4륜 모니터링 모드 및 실시간 튜닝 다이내믹스 그래프 모드 지원
// ============================================================================

import { useEffect, useRef, useState } from 'react'
import { ModeSwitch, OverlayMode } from './components/ModeSwitch'
import { TuningGraph } from './components/TuningGraph'
import { CategoryDropdown, TuningPurpose } from './components/CategoryDropdown'

type WheelProps = TelemetryWheel

// 게임이 실행되지 않았을 때 표시할 초기 기본 샘플 텔레메트리 데이터
const sampleTelemetry: TelemetryData = {
  isLive: false,
  isRaceOn: false,
  lateralG: 0.87,
  longitudinalG: -0.21,
  speed: 168,
  currentEngineRpm: 6420,
  engineMaxRpm: 8200,
  engineIdleRpm: 900,
  gear: 4,
  accel: 85,
  brake: 0,
  boost: 14.8,
  power: 620,
  torque: 740,
  wheels: [
    { corner: 'FL', stress: 62, load: 28, temp: 82 },
    { corner: 'FR', stress: 94, load: 35, temp: 89 },
    { corner: 'RL', stress: 47, load: 18, temp: 75 },
    { corner: 'RR', stress: 73, load: 19, temp: 79 },
  ],
}

/**
 * [타이어 게이지 컴포넌트]
 * 각 바퀴의 응력(Stress: 슬립 마찰도), 하중(Load: 서스펜션 압축률), 온도(Temp: 섭씨)를
 * 시각적인 세로 바 게이지와 수치로 표시합니다.
 */
function WheelGauge({ corner, stress, load, temp }: WheelProps) {
  // 온도에 따른 상태 클래스 (70°C 미만: 차가움, 70~100°C: 최적/그립, 101~115°C: 주의, 116°C 이상: 과열)
  const tempClass =
    temp === undefined
      ? ''
      : temp < 70
        ? 'temp-cool'
        : temp <= 100
          ? 'temp-optimal'
          : temp <= 115
            ? 'temp-warm'
            : 'temp-hot'

  return (
    <div className={`wheel wheel-${corner.toLowerCase()}`}>
      <div className="wheel-label">
        <span>{corner}</span>
        <span>{stress}%</span>
      </div>
      <div className="meter">
        {/* 서스펜션 하중(Load) 바 */}
        <i className="load-fill" style={{ height: `${load}%` }} />
        {/* 타이어 마찰 응력(Stress) 바 */}
        <i className="stress-fill" style={{ height: `${stress}%` }} />
      </div>
      <div className="metric">
        <b>STRESS</b>
        <span>{stress}%</span>
      </div>
      <div className="metric load">
        <b>LOAD</b>
        <span>{load}%</span>
      </div>
      <div className={`metric temp ${tempClass}`}>
        <b>TEMP</b>
        <span>
          {temp !== undefined ? (
            <>
              {temp}
              <small>°C</small>
            </>
          ) : (
            '--'
          )}
        </span>
      </div>
    </div>
  )
}

/**
 * [차량 탑뷰 SVG 일러스트 컴포넌트]
 * 타이어 HUD 중앙에 위치하는 스포츠카 상단 뷰 벡터 그래픽
 */
function Car() {
  return (
    <svg className="car" viewBox="0 0 160 250" aria-label="top view sports car">
      <defs>
        <linearGradient id="paint" x1="0" x2="1">
          <stop stopColor="#d9dde2" />
          <stop offset=".48" stopColor="#f9fafb" />
          <stop offset="1" stopColor="#9da5ae" />
        </linearGradient>
      </defs>
      <path className="car-shadow" d="M49 11h62l16 21 9 64-9 115-19 28H52l-19-28-9-115 9-64z" />
      <path className="car-body" d="M50 13h60l15 23 8 62-8 109-20 27H55l-20-27-8-109 8-62z" />
      <path className="glass" d="M58 61h44l13 54H45z" />
      <path className="glass rear" d="M48 132h64l7 27H41z" />
      <path className="stripe" d="M76 20h8v211h-8z" />
      <path className="hood" d="M55 38h50M50 177h60" />
      <circle cx="80" cy="89" r="4" className="steering" />
      <path className="light" d="M36 49l13 6M124 55l13-6M33 189l16-5M127 184l16 5" />
    </svg>
  )
}

// 주행 녹화 시 저장되는 개별 프레임 데이터 포맷
interface TelemetryRecordFrame {
  timestamp: number
  elapsedMs: number
  tuningPurpose?: string
  category?: string
  speed: number
  rpm: number
  maxRpm: number
  gear: number
  accel: number
  brake: number
  clutch: number
  handbrake: number
  steer: number
  lateralG: number
  longitudinalG: number
  boost: number
  power: number
  torque: number
  distanceTraveled: number
  isLive: boolean
  isRaceOn: boolean
  wheels: {
    corner: 'FL' | 'FR' | 'RL' | 'RR'
    stress: number
    load: number
    temp?: number
  }[]
}

// 녹화 파일 저장 완료 후 표시되는 토스트 알림 상태 인터페이스
interface ToastInfo {
  id: number
  fileName: string
  filePath?: string
  frameCount: number
  tuningPurpose?: string
  category?: string
}

export default function App() {
  // [컴포넌트 로컬 상태]
  const [editing, setEditing] = useState(false)               // 창 위치/크기 조정 편집 모드
  const [mode, setMode] = useState<OverlayMode>('tire')       // 오버레이 표시 모드 ('tire' | 'tuning')
  const [telemetry, setTelemetry] = useState<TelemetryData>(sampleTelemetry) // 실시간 텔레메트리 데이터
  const [scale, setScale] = useState(1)                       // 창 크기에 따른 UI 스케일링 비율
  const [isRecording, setIsRecording] = useState(false)       // 주행 데이터 녹화 진행 여부
  const [recordDuration, setRecordDuration] = useState(0)     // 녹화 진행 시간(초)
  const [toast, setToast] = useState<ToastInfo | null>(null)  // 저장 완료 알림 토스트
  const [tuningPurpose, setTuningPurpose] = useState<TuningPurpose>(() => {
    return (
      (localStorage.getItem('fh6_telemetry_tuning_purpose') as TuningPurpose) ||
      (localStorage.getItem('fh6_telemetry_category') as TuningPurpose) ||
      '자동'
    )
  })

  // 비동기 콜백 및 타이머 내부 참조용 Refs
  const isRecordingRef = useRef(false)
  const recordFramesRef = useRef<TelemetryRecordFrame[]>([])
  const recordStartTimeRef = useRef(0)
  const simStepRef = useRef(0)
  const tuningPurposeRef = useRef<TuningPurpose>(tuningPurpose)

  // 튜닝 목적(tuningPurpose) 변경 처리 및 Electron 메인 프로세스(웹소켓 브리지) 동기화
  const handleTuningPurposeChange = (newPurpose: TuningPurpose) => {
    setTuningPurpose(newPurpose)
    tuningPurposeRef.current = newPurpose
    localStorage.setItem('fh6_telemetry_tuning_purpose', newPurpose)
    window.overlay?.setTuningPurpose?.(newPurpose)
  }

  // 주행 프레임 실시간 버퍼 수집
  const captureFrame = (data: TelemetryData) => {
    if (!isRecordingRef.current) return
    const now = Date.now()
    recordFramesRef.current.push({
      timestamp: now,
      elapsedMs: now - recordStartTimeRef.current,
      tuningPurpose: tuningPurposeRef.current,
      category: tuningPurposeRef.current,
      speed: data.speed ?? 0,
      rpm: data.currentEngineRpm ?? 0,
      maxRpm: data.engineMaxRpm ?? 8000,
      gear: data.gear ?? 0,
      accel: data.accel ?? 0,
      brake: data.brake ?? 0,
      clutch: data.clutch ?? 0,
      handbrake: data.handbrake ?? 0,
      steer: data.steer ?? 0,
      lateralG: Number((data.lateralG ?? 0).toFixed(3)),
      longitudinalG: Number((data.longitudinalG ?? 0).toFixed(3)),
      boost: data.boost ?? 0,
      power: data.power ?? 0,
      torque: data.torque ?? 0,
      distanceTraveled: data.distanceTraveled ?? 0,
      isLive: Boolean(data.isLive),
      isRaceOn: Boolean(data.isRaceOn),
      wheels: (data.wheels || []).map((w) => ({
        corner: w.corner,
        stress: w.stress,
        load: w.load,
        temp: w.temp,
      })),
    })
  }

  // [1. 윈도우 키 이벤트 및 Electron IPC 리스너 등록]
  useEffect(() => {
    // 초기 마운트 시 저장된 튜닝 목적을 Electron 메인 프로세스(웹소켓 브리지)로 동기화
    window.overlay?.setTuningPurpose?.(tuningPurposeRef.current)

    // F10 단축키로 편집 모드 토글
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'F10') {
        event.preventDefault()
        window.overlay?.toggleEditMode()
      }
    }
    window.addEventListener('keydown', onKeyDown)

    // Electron 메인 프로세스로부터 편집 모드 변경 알림 수신
    window.overlay?.onEditModeChanged(setEditing)

    // 실시간 게임 텔레메트리 패킷 수신 및 녹화 프레임 캡처
    const unsubscribe = window.overlay?.onTelemetry((data) => {
      setTelemetry(data)
      captureFrame(data)
    })

    return () => {
      window.removeEventListener('keydown', onKeyDown)
      unsubscribe?.()
    }
  }, [])

  // [2. 게임 미실행(SAMPLE DATA) 상태일 때 시각적 확인을 위한 부드러운 가상 주행 시뮬레이터]
  useEffect(() => {
    if (telemetry.isLive) return

    const interval = setInterval(() => {
      simStepRef.current += 0.05
      const t = simStepRef.current

      // 삼각함수 기반 가속, 코너링, 감속 사인파 주행 시뮬레이션
      const latG = Number((Math.sin(t * 0.8) * 1.15).toFixed(2))
      const longG = Number((Math.cos(t * 0.6) * 0.85).toFixed(2))
      const throttle = longG > 0 ? Math.round(longG * 100) : 0
      const brake = longG < 0 ? Math.round(Math.abs(longG) * 100) : 0
      const speed = Math.round(130 + Math.sin(t * 0.5) * 55)
      const gear = Math.min(6, Math.max(2, Math.floor(speed / 35)))
      const rpm = Math.round(3500 + (speed % 40) * 110 + throttle * 15)
      const boost = Number((throttle > 20 ? (throttle / 100) * 18.5 : 1.2).toFixed(1))

      const simData: TelemetryData = {
        isLive: false,
        isRaceOn: true,
        lateralG: latG,
        longitudinalG: longG,
        speed,
        currentEngineRpm: rpm,
        engineMaxRpm: 8200,
        engineIdleRpm: 900,
        gear,
        accel: throttle,
        brake,
        boost,
        power: Math.round(throttle * 5.8 + 140),
        torque: Math.round(throttle * 6.5 + 200),
        distanceTraveled: Math.round(t * 40),
        wheels: [
          {
            corner: 'FL',
            stress: Math.round(45 + Math.abs(latG) * 35),
            load: Math.round(25 + latG * 12),
            temp: Math.round(82 + Math.abs(latG) * 12 + Math.sin(t * 0.3) * 4),
          },
          {
            corner: 'FR',
            stress: Math.round(45 + Math.abs(latG) * 40),
            load: Math.round(25 - latG * 12),
            temp: Math.round(87 + Math.abs(latG) * 14 + Math.cos(t * 0.3) * 4),
          },
          {
            corner: 'RL',
            stress: Math.round(35 + Math.abs(latG) * 25),
            load: Math.round(20 + latG * 10),
            temp: Math.round(75 + Math.abs(latG) * 8 + Math.sin(t * 0.25) * 3),
          },
          {
            corner: 'RR',
            stress: Math.round(35 + Math.abs(latG) * 30),
            load: Math.round(20 - latG * 10),
            temp: Math.round(79 + Math.abs(latG) * 9 + Math.cos(t * 0.25) * 3),
          },
        ],
      }

      setTelemetry((prev) => {
        if (prev.isLive) return prev
        return simData
      })

      if (!telemetry.isLive) {
        captureFrame(simData)
      }
    }, 50)

    return () => clearInterval(interval)
  }, [telemetry.isLive])

  // [3. 오버레이 창 크기 변경 시 UI 비율 자동 스케일링]
  useEffect(() => {
    const updateScale = () => setScale(Math.min(window.innerWidth / 390, window.innerHeight / 465))
    updateScale()
    window.addEventListener('resize', updateScale)
    return () => window.removeEventListener('resize', updateScale)
  }, [])

  // [4. 녹화 진행 시간 카운터 타이머 (1초 주기 갱신)]
  useEffect(() => {
    if (!isRecording) return
    const interval = setInterval(() => {
      setRecordDuration(Math.floor((Date.now() - recordStartTimeRef.current) / 1000))
    }, 500)
    return () => clearInterval(interval)
  }, [isRecording])

  // [5. 저장 완료 토스트 팝업 5초 후 자동 닫기]
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => {
      setToast(null)
    }, 5000)
    return () => clearTimeout(timer)
  }, [toast])

  // [녹화 시작 핸들러] 프레임 버퍼 초기화 및 타이머 시작
  const startRecording = () => {
    recordFramesRef.current = []
    recordStartTimeRef.current = Date.now()
    isRecordingRef.current = true
    setIsRecording(true)
    setRecordDuration(0)
  }

  // [녹화 중지 및 파일 저장 핸들러] 수집된 프레임 통계 계산 및 JSON 파일 저장
  const stopRecording = async () => {
    isRecordingRef.current = false
    setIsRecording(false)

    const frames = [...recordFramesRef.current]
    if (frames.length === 0) return

    const startTime = new Date(recordStartTimeRef.current)
    const endTime = new Date()
    const durationSeconds = Number(((endTime.getTime() - startTime.getTime()) / 1000).toFixed(2))

    // 통계 추출
    const speeds = frames.map((f) => f.speed)
    const rpms = frames.map((f) => f.rpm)
    const lats = frames.map((f) => Math.abs(f.lateralG))
    const longs = frames.map((f) => Math.abs(f.longitudinalG))
    const boosts = frames.map((f) => f.boost)

    const pad = (n: number) => n.toString().padStart(2, '0')
    const dateStr = `${startTime.getFullYear()}-${pad(startTime.getMonth() + 1)}-${pad(startTime.getDate())}_${pad(startTime.getHours())}-${pad(startTime.getMinutes())}-${pad(startTime.getSeconds())}`
    const fileName = `fh6_telemetry_${dateStr}.json`

    // 메타데이터 및 프레임 배열을 포함한 내보내기 JSON 객체 생성
    const exportData = {
      metadata: {
        app: 'FH6 Telemetry Overlay',
        version: '0.3.1',
        tuningPurpose: tuningPurposeRef.current, // 🌟 튜닝 목적 변수 (자동, 로드레이스, 비포장 등)
        category: tuningPurposeRef.current,      // 하위 호환용
        recordedAt: startTime.toISOString(),
        completedAt: endTime.toISOString(),
        durationSeconds,
        totalFrames: frames.length,
        sampleRateHz: durationSeconds > 0 ? Number((frames.length / durationSeconds).toFixed(1)) : 0,
        stats: {
          topSpeed: speeds.length ? Math.max(...speeds) : 0,
          avgSpeed: speeds.length ? Math.round(speeds.reduce((a, b) => a + b, 0) / speeds.length) : 0,
          peakRpm: rpms.length ? Math.max(...rpms) : 0,
          peakLateralG: lats.length ? Number(Math.max(...lats).toFixed(2)) : 0,
          peakLongitudinalG: longs.length ? Number(Math.max(...longs).toFixed(2)) : 0,
          maxBoost: boosts.length ? Number(Math.max(...boosts).toFixed(1)) : 0,
        },
      },
      frames,
    }

    const jsonContent = JSON.stringify(exportData, null, 2)

    // Electron 환경이면 메인 프로세스로 파일 저장 요청, 웹 브라우저면 다운로드 트리거
    let savedPath: string | undefined
    if (window.overlay?.saveRecording) {
      const res = await window.overlay.saveRecording({ fileName, content: jsonContent })
      if (res.success) {
        savedPath = res.filePath
      }
    } else {
      const blob = new Blob([jsonContent], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = fileName
      a.click()
      URL.revokeObjectURL(url)
    }

    // 저장 완료 안내 토스트 팝업 표시
    setToast({
      id: Date.now(),
      fileName,
      filePath: savedPath,
      frameCount: frames.length,
      tuningPurpose: tuningPurposeRef.current,
      category: tuningPurposeRef.current,
    })
  }

  // [앱 닫기 핸들러]
  const handleCloseApp = () => {
    if (window.overlay?.closeApp) {
      window.overlay.closeApp()
    } else {
      window.close()
    }
  }

  // [시간 포맷 헬퍼] 초 단위를 MM:SS 형식으로 변환
  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60)
    const s = sec % 60
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
  }

  // [오버레이 크기 조절 드래그 핸들러] 편집 모드 우하단 핸들을 잡고 드래그할 때 창 크기 조절
  const beginResize = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    const [startX, startY, startWidth, startHeight] = [
      event.screenX,
      event.screenY,
      window.innerWidth,
      window.innerHeight,
    ]
    const onMove = (move: PointerEvent) => {
      const factor = Math.max(
        (startWidth + move.screenX - startX) / startWidth,
        (startHeight + move.screenY - startY) / startHeight
      )
      window.overlay?.resizeTo(startWidth * factor, startHeight * factor)
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  // [G-Force 표시 포맷 헬퍼] 부호 및 소수점 2자리 포맷
  const formatG = (value: number) => `${value >= 0 ? '+' : '−'}${Math.abs(value).toFixed(2)}`


  return (
    <main className={`hud ${editing ? 'editing' : ''} hud-mode-${mode}`} style={{ transform: `scale(${scale})` }}>
      <header>
        <div className="header-left">
          <span className={`live-dot ${telemetry.isLive ? 'active' : ''}`} />
          <strong>{mode === 'tire' ? 'CHASSIS TELEMETRY' : 'TUNING DYNAMICS'}</strong>

          {/* Tuning Dynamics 타이틀 옆의 record 버튼 및 주행 카테고리 선택 드롭박스 */}
          {(mode === 'tuning' || isRecording) && (
            <>
              <button
                type="button"
                className={`record-btn ${isRecording ? 'is-recording' : 'is-idle'}`}
                onClick={isRecording ? stopRecording : startRecording}
                onMouseEnter={() => window.overlay?.setIgnoreMouseEvents(false)}
                onMouseLeave={() => window.overlay?.setIgnoreMouseEvents(true, true)}
                title={isRecording ? '기록 종료 (JSON 파일 생성)' : '주행 파라미터 실시간 기록 시작 (JSON)'}
                aria-label={isRecording ? '기록 정지' : '기록 시작'}
              >
                {isRecording ? (
                  <>
                    <span className="record-stop-icon" />
                    <span className="record-time-text">{formatDuration(recordDuration)}</span>
                  </>
                ) : (
                  <span className="record-dot-icon" />
                )}
              </button>

              <CategoryDropdown
                value={tuningPurpose}
                onChange={handleTuningPurposeChange}
                disabled={isRecording}
              />
            </>
          )}
        </div>

        <div className="header-right">
          <span className="sample">{telemetry.isLive ? 'FH6 LIVE' : 'SAMPLE DATA'}</span>
          {/* 화면 우상단 프로그램 닫기 버튼 */}
          <button
            type="button"
            className="app-close-btn"
            onClick={handleCloseApp}
            onMouseEnter={() => window.overlay?.setIgnoreMouseEvents(false)}
            onMouseLeave={() => window.overlay?.setIgnoreMouseEvents(true, true)}
            title="프로그램 닫기"
            aria-label="프로그램 닫기"
          >
            <svg viewBox="0 0 12 12" width="10" height="10" className="close-svg">
              <line x1="2" y1="2" x2="10" y2="10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              <line x1="10" y1="2" x2="2" y2="10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </header>

      {/* JSON 파일 생성/저장 완료 토스트 알림 */}
      {toast && (
        <div
          className="save-toast"
          onMouseEnter={() => window.overlay?.setIgnoreMouseEvents(false)}
          onMouseLeave={() => window.overlay?.setIgnoreMouseEvents(true, true)}
        >
          <span className="toast-icon">💾</span>
          <div className="toast-content">
            <span className="toast-title">
              주행 기록 저장 완료 {toast.tuningPurpose ? `· ${toast.tuningPurpose} ` : ''}({toast.frameCount.toLocaleString()} 프레임)
            </span>
            <span className="toast-filename" title={toast.filePath || toast.fileName}>
              {toast.fileName}
            </span>
          </div>
          {toast.filePath && window.overlay?.openFolder && (
            <button
              type="button"
              className="toast-open-btn"
              onClick={() => window.overlay?.openFolder(toast.filePath)}
              title="저장 폴더 열기"
            >
              폴더 열기
            </button>
          )}
          <button
            type="button"
            className="toast-close-btn"
            onClick={() => setToast(null)}
            title="닫기"
          >
            ✕
          </button>
        </div>
      )}

      {editing && <div className="edit-banner">EDIT MODE · DRAG HUD TO POSITION · F10 TO LOCK</div>}

      {/* 중앙 메인 영역: 타이어 모드와 튜닝 모드 전환 */}
      <section className={`vehicle ${mode === 'tuning' ? 'vehicle-tuning' : ''}`}>
        {mode === 'tire' ? (
          <>
            {telemetry.wheels.map((wheel) => (
              <WheelGauge key={wheel.corner} {...wheel} />
            ))}
            <Car />
          </>
        ) : (
          <TuningGraph telemetry={telemetry} isRecording={isRecording} />
        )}
      </section>

      {/* 하단 영역: 좌측 하단 슬라이드 버튼 + 우측 G-Force 메트릭 */}
      <footer>
        <div className="footer-left">
          <ModeSwitch mode={mode} onChange={setMode} />
        </div>
        <div className="footer-right">
          <div className="g-metric">
            <label>LATERAL G</label>
            <output>
              {formatG(telemetry.lateralG)} <small>G</small>
            </output>
          </div>
          <span className="divider" />
          <div className="g-metric">
            <label>LONGITUDINAL</label>
            <output className={telemetry.longitudinalG < 0 ? 'negative' : ''}>
              {formatG(telemetry.longitudinalG)} <small>G</small>
            </output>
          </div>
        </div>
      </footer>

      <p className="hint">F10 · POSITION {editing ? 'UNLOCKED' : 'LOCKED'}</p>
      {editing && <div className="resize-handle" onPointerDown={beginResize} title="Drag to resize" />}
    </main>
  )
}
