// ============================================================================
// ModeSwitch 컴포넌트: 타이어 HUD 모드 ↔ 실시간 튜닝 그래프 모드 전환 슬라이더
// ============================================================================

import React from 'react'

// 오버레이 동작 모드 타입: 'tire' (타이어 4륜 HUD) 또는 'tuning' (실시간 튜닝 그래프 & 녹화)
export type OverlayMode = 'tire' | 'tuning'

interface ModeSwitchProps {
  mode: OverlayMode                       // 현재 선택된 모드
  onChange: (nextMode: OverlayMode) => void // 모드 변경 시 호출되는 콜백 함수
}

/**
 * 타이어 모드와 튜닝 그래프 모드를 부드러운 애니메이션 슬라이더로 전환하는 UI 컴포넌트입니다.
 * 평소에는 창이 마우스 클릭 관통(Click-through) 상태이므로, 이 스위치 영역에 마우스가 들어오면
 * 일시적으로 클릭을 허용하여 마우스로 탭을 바꿀 수 있게 합니다.
 */
export function ModeSwitch({ mode, onChange }: ModeSwitchProps) {
  // 마우스 커서가 스위치 영역에 들어오면 클릭 이벤트 수신 허용
  const handleMouseEnter = () => {
    window.overlay?.setIgnoreMouseEvents(false)
  }

  // 마우스 커서가 스위치 영역을 벗어나면 다시 게임 화면으로 클릭 관통 복원
  const handleMouseLeave = () => {
    window.overlay?.setIgnoreMouseEvents(true, true)
  }

  return (
    <div
      className="mode-switch-container"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      title="모드 전환 (타이어 / 튜닝)"
    >
      {/* 슬라이더 배경 및 전환 버튼 컨테이너 */}
      <div
        className={`mode-slider ${mode === 'tuning' ? 'is-tuning' : 'is-tire'}`}
        onClick={() => onChange(mode === 'tire' ? 'tuning' : 'tire')}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onChange(mode === 'tire' ? 'tuning' : 'tire')
          }
        }}
        aria-label={`현재 모드: ${mode === 'tire' ? '타이어' : '튜닝'}`}
      >
        {/* 슬라이딩되는 하이라이트 썸브(Thumb) */}
        <div className="mode-slider-thumb" />

        {/* 타이어 모드 선택 버튼 */}
        <button
          type="button"
          className={`mode-btn ${mode === 'tire' ? 'active' : ''}`}
          onClick={(e) => {
            e.stopPropagation()
            onChange('tire')
          }}
        >
          <span className="mode-icon">🛞</span>
          타이어
        </button>

        {/* 튜닝 모드 선택 버튼 */}
        <button
          type="button"
          className={`mode-btn ${mode === 'tuning' ? 'active' : ''}`}
          onClick={(e) => {
            e.stopPropagation()
            onChange('tuning')
          }}
        >
          <span className="mode-icon">⚡</span>
          튜닝
        </button>
      </div>
    </div>
  )
}

