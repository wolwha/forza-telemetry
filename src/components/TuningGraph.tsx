// ============================================================================
// TuningGraph 컴포넌트: HTML5 Canvas 기반 실시간 텔레메트리 다이내믹스 그래프
// 속도, RPM, 가속/제동 페달 입력, G-Force의 실시간 시계열 스트림을 60fps로 렌더링
// ============================================================================

import { useEffect, useRef, useState } from 'react'

// 시계열 그래프 데이터 포인트 포맷
interface TelemetryPoint {
  time: number
  speed: number         // 속도 (km/h)
  rpmPercent: number    // RPM 백분율 (0-100%)
  rpm: number           // 실제 엔진 회전수
  throttle: number      // 가속 페달 입력률 (0-100%)
  brake: number         // 브레이크 페달 입력률 (0-100%)
  lateralG: number      // 횡가속도 (G)
  longitudinalG: number // 전후가속도 (G)
  boost: number         // 과급압 (PSI)
  gear: number          // 기어 단수
}

interface TuningGraphProps {
  telemetry: TelemetryData // 부모로부터 전달받은 최신 텔레메트리 데이터
  isRecording?: boolean    // 현재 주행 기록 녹화 중인지 여부
}

// 각 채널(속도, RPM, 스로틀, 브레이크, G-Force)별 표시/숨김 상태
interface VisibleChannels {
  speed: boolean
  rpm: boolean
  throttle: boolean
  brake: boolean
  gforce: boolean
}

export function TuningGraph({ telemetry, isRecording = false }: TuningGraphProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null) // Canvas 엘리먼트 참조
  const historyRef = useRef<TelemetryPoint[]>([])          // 실시간 데이터 포인트 큐 버퍼
  const maxHistory = 150                                  // 최대 보관 포인트 수 (약 3~4초 분량의 스트림)

  // 세션 누적 피크(최고) 수치 추적 상태
  const [stats, setStats] = useState({
    topSpeed: 0,
    peakRpm: 0,
    peakLatG: 0,
    peakLongG: 0,
    maxBoost: 0,
  })

  // 각 채널별 독립적 표시/숨김 토글 상태 (기본값: 모두 표시)
  const [visibleChannels, setVisibleChannels] = useState<VisibleChannels>({
    speed: true,
    rpm: true,
    throttle: true,
    brake: true,
    gforce: true,
  })


  const toggleChannel = (key: keyof VisibleChannels) => {
    setVisibleChannels((prev) => ({
      ...prev,
      [key]: !prev[key],
    }))
  }

  const toggleAll = () => {
    const allActive = Object.values(visibleChannels).every(Boolean)
    const nextState = !allActive
    setVisibleChannels({
      speed: nextState,
      rpm: nextState,
      throttle: nextState,
      brake: nextState,
      gforce: nextState,
    })
  }

  // 텔레메트리가 들어올 때마다 히스토리 큐에 추가 및 피크 통계 업데이트
  useEffect(() => {
    const speed = telemetry.speed ?? 0
    const rpm = telemetry.currentEngineRpm ?? 0
    const maxRpm = Math.max(rpm, telemetry.engineMaxRpm || 8000)
    const rpmPercent = Math.min(100, Math.round((rpm / maxRpm) * 100))
    const throttle = telemetry.accel ?? 0
    const brake = telemetry.brake ?? 0
    const latG = Math.abs(telemetry.lateralG || 0)
    const longG = Math.abs(telemetry.longitudinalG || 0)
    const boost = telemetry.boost ?? 0
    const gear = telemetry.gear ?? 0

    const point: TelemetryPoint = {
      time: Date.now(),
      speed,
      rpmPercent,
      rpm,
      throttle,
      brake,
      lateralG: telemetry.lateralG || 0,
      longitudinalG: telemetry.longitudinalG || 0,
      boost,
      gear,
    }

    historyRef.current.push(point)
    if (historyRef.current.length > maxHistory) {
      historyRef.current.shift()
    }

    setStats((prev) => ({
      topSpeed: Math.max(prev.topSpeed, speed),
      peakRpm: Math.max(prev.peakRpm, rpm),
      peakLatG: Math.max(prev.peakLatG, latG),
      peakLongG: Math.max(prev.peakLongG, longG),
      maxBoost: Math.max(prev.maxBoost, boost),
    }))
  }, [telemetry])

  // Canvas 60fps 렌더링 루프
  useEffect(() => {
    let animId: number
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const render = () => {
      const dpr = window.devicePixelRatio || 1
      const rect = canvas.getBoundingClientRect()
      const width = rect.width
      const height = rect.height

      if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
        canvas.width = Math.floor(width * dpr)
        canvas.height = Math.floor(height * dpr)
      }

      ctx.save()
      ctx.scale(dpr, dpr)
      ctx.clearRect(0, 0, width, height)

      // 1. 그리드 배경선 그리기
      ctx.lineWidth = 1
      ctx.strokeStyle = 'rgba(120, 211, 248, 0.08)'
      const gridRows = 4
      for (let i = 1; i < gridRows; i++) {
        const y = (height / gridRows) * i
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.lineTo(width, y)
        ctx.stroke()
      }
      // 수직 시간선
      const gridCols = 5
      for (let i = 1; i < gridCols; i++) {
        const x = (width / gridCols) * i
        ctx.beginPath()
        ctx.setLineDash([3, 3])
        ctx.moveTo(x, 0)
        ctx.lineTo(x, height)
        ctx.stroke()
      }
      ctx.setLineDash([])

      // 0 기준선 (중앙 수평선 - G force용)
      const centerY = height / 2
      ctx.strokeStyle = 'rgba(120, 211, 248, 0.15)'
      ctx.beginPath()
      ctx.moveTo(0, centerY)
      ctx.lineTo(width, centerY)
      ctx.stroke()

      const history = historyRef.current
      if (history.length >= 2) {
        const step = width / (maxHistory - 1)
        const startIndex = maxHistory - history.length

        // 보조 함수: 특정 채널의 선 및 영역 그리기
        const drawSeries = (
          color: string,
          getY: (pt: TelemetryPoint) => number,
          fillColor?: string,
          lineWidth = 2
        ) => {
          ctx.beginPath()
          for (let i = 0; i < history.length; i++) {
            const x = (startIndex + i) * step
            const y = getY(history[i])
            if (i === 0) ctx.moveTo(x, y)
            else ctx.lineTo(x, y)
          }
          ctx.strokeStyle = color
          ctx.lineWidth = lineWidth
          ctx.lineCap = 'round'
          ctx.lineJoin = 'round'
          ctx.stroke()

          // 부드러운 그라디언트 영역 채우기
          if (fillColor) {
            const lastX = (startIndex + history.length - 1) * step
            const firstX = startIndex * step
            ctx.lineTo(lastX, height)
            ctx.lineTo(firstX, height)
            ctx.closePath()
            const grad = ctx.createLinearGradient(0, 0, 0, height)
            grad.addColorStop(0, fillColor)
            grad.addColorStop(1, 'rgba(0,0,0,0)')
            ctx.fillStyle = grad
            ctx.fill()
          }
        }

        // 2. 각 채널별 활성화 여부에 따라 독립적으로 렌더링
        // [Throttle] - 녹색 / 에메랄드
        if (visibleChannels.throttle) {
          drawSeries(
            '#00ff9d',
            (pt) => height - (pt.throttle / 100) * (height - 12) - 6,
            'rgba(0, 255, 157, 0.12)',
            2
          )
        }

        // [Brake] - 레드
        if (visibleChannels.brake) {
          drawSeries(
            '#ff4757',
            (pt) => height - (pt.brake / 100) * (height - 12) - 6,
            'rgba(255, 71, 87, 0.15)',
            2.5
          )
        }

        // [Speed] - 시안 (0 ~ 350 km/h 정규화)
        if (visibleChannels.speed) {
          drawSeries(
            '#00d2ff',
            (pt) => height - (Math.min(pt.speed, 350) / 350) * (height - 16) - 8,
            'rgba(0, 210, 255, 0.14)',
            2.2
          )
        }

        // [RPM] - 오렌지 / 앰버 (0 ~ 100%)
        if (visibleChannels.rpm) {
          drawSeries(
            '#ff9f1a',
            (pt) => height - (pt.rpmPercent / 100) * (height - 16) - 8,
            undefined,
            1.8
          )
        }

        // [G-Force] (중앙 centerY 기준: -2G ~ +2G)
        if (visibleChannels.gforce) {
          // Lateral G - 퍼플 / 바이올렛
          drawSeries(
            '#c56cf0',
            (pt) => {
              const clamped = Math.max(-2, Math.min(2, pt.lateralG))
              return centerY - (clamped / 2) * (centerY - 10)
            },
            undefined,
            1.8
          )
          // Longitudinal G - 옐로우
          drawSeries(
            '#ffea00',
            (pt) => {
              const clamped = Math.max(-2, Math.min(2, pt.longitudinalG))
              return centerY - (clamped / 2) * (centerY - 10)
            },
            undefined,
            1.8
          )
        }

        // 최신 포인트에 펄스 도트 그리기 (속도가 켜져 있을 때)
        if (visibleChannels.speed) {
          const latest = history[history.length - 1]
          const latestX = (startIndex + history.length - 1) * step
          const speedY = height - (Math.min(latest.speed, 350) / 350) * (height - 16) - 8
          ctx.fillStyle = '#00d2ff'
          ctx.beginPath()
          ctx.arc(latestX, speedY, 3.5, 0, Math.PI * 2)
          ctx.fill()
        }
      }

      ctx.restore()
      animId = requestAnimationFrame(render)
    }

    animId = requestAnimationFrame(render)
    return () => cancelAnimationFrame(animId)
  }, [visibleChannels])

  const curSpeed = telemetry.speed ?? 0
  const curRpm = telemetry.currentEngineRpm ?? 0
  const curGear = telemetry.gear ?? 0
  const curBoost = telemetry.boost ?? 0
  const curThrottle = telemetry.accel ?? 0
  const curBrake = telemetry.brake ?? 0

  const formatGear = (g: number) => {
    if (g === 0) return 'R'
    return `${g}`
  }

  const allChannelsActive = Object.values(visibleChannels).every(Boolean)

  return (
    <div className="tuning-container">
      {/* 상단 튜닝 상태 바 */}
      <div className="tuning-stats-bar">
        <div className="tuning-stat-chip gear-chip">
          <span className="stat-label">GEAR</span>
          <span className="stat-value gear-val">{formatGear(curGear)}</span>
        </div>
        <div className="tuning-stat-chip">
          <span className="stat-label">SPEED</span>
          <span className="stat-value speed-val">
            {curSpeed}
            <small>km/h</small>
          </span>
          <span className="stat-sub">TOP {stats.topSpeed}</span>
        </div>
        <div className="tuning-stat-chip">
          <span className="stat-label">RPM</span>
          <span className="stat-value rpm-val">
            {curRpm}
            <small>rpm</small>
          </span>
          <span className="stat-sub">PEAK {stats.peakRpm}</span>
        </div>
        <div className="tuning-stat-chip">
          <span className="stat-label">BOOST</span>
          <span className="stat-value boost-val">
            {curBoost.toFixed(1)}
            <small>psi</small>
          </span>
          <span className="stat-sub">MAX {stats.maxBoost.toFixed(1)}</span>
        </div>
      </div>

      {/* 중앙 캔버스 실시간 누적 그래프 영역 */}
      <div className={`tuning-graph-wrapper ${isRecording ? 'is-recording' : ''}`}>
        <canvas ref={canvasRef} className="tuning-canvas" />

        {isRecording && (
          <div className="tuning-rec-badge">
            <span className="tuning-rec-dot" />
            <span>RECORDING</span>
          </div>
        )}

        {/* 그래프 축 눈금 라벨 */}
        <div className="graph-axis-labels">
          <span>MAX</span>
          <span>MID / 0</span>
          <span>MIN</span>
        </div>
      </div>

      {/* 하단 개별 채널 토글 버튼들 */}
      <div
        className="tuning-legend-bar"
        onMouseEnter={() => window.overlay?.setIgnoreMouseEvents(false)}
        onMouseLeave={() => window.overlay?.setIgnoreMouseEvents(true, true)}
      >
        <div className="legend-items">
          <button
            type="button"
            className={`legend-tag tag-speed ${visibleChannels.speed ? 'active' : 'inactive'}`}
            onClick={() => toggleChannel('speed')}
            title="클릭하여 속도 그래프 켜기/끄기"
          >
            <span className="dot dot-speed" />
            속도 <b className="legend-num">{curSpeed}</b>
          </button>
          <button
            type="button"
            className={`legend-tag tag-rpm ${visibleChannels.rpm ? 'active' : 'inactive'}`}
            onClick={() => toggleChannel('rpm')}
            title="클릭하여 RPM 그래프 켜기/끄기"
          >
            <span className="dot dot-rpm" />
            RPM
          </button>
          <button
            type="button"
            className={`legend-tag tag-throttle ${visibleChannels.throttle ? 'active' : 'inactive'}`}
            onClick={() => toggleChannel('throttle')}
            title="클릭하여 가속 페달 그래프 켜기/끄기"
          >
            <span className="dot dot-throttle" />
            가속 <b className="legend-num">{curThrottle}%</b>
          </button>
          <button
            type="button"
            className={`legend-tag tag-brake ${visibleChannels.brake ? 'active' : 'inactive'}`}
            onClick={() => toggleChannel('brake')}
            title="클릭하여 제동 페달 그래프 켜기/끄기"
          >
            <span className="dot dot-brake" />
            제동 <b className="legend-num">{curBrake}%</b>
          </button>
          <button
            type="button"
            className={`legend-tag tag-gforce ${visibleChannels.gforce ? 'active' : 'inactive'}`}
            onClick={() => toggleChannel('gforce')}
            title="클릭하여 G-Force 그래프 켜기/끄기"
          >
            <span className="dot dot-gforce" />G
          </button>
        </div>

        <button
          type="button"
          className="filter-reset-btn"
          onClick={toggleAll}
          title="모든 그래프를 켜거나 끕니다"
        >
          {allChannelsActive ? '전체 해제' : '전체 켜기'}
        </button>
      </div>
    </div>
  )
}
