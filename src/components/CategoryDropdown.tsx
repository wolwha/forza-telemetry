
import React, { useState, useRef, useEffect } from 'react'

// 실제 데이터 전달에 사용하는 영문 카테고리 코드
export const TUNING_CATEGORIES = [
  { value: 'auto', label: '자동', icon: '🔄' },
  { value: 'time_attack', label: '로드레이스', icon: '🏁' },
  { value: 'dirt_racing', label: '비포장', icon: '🏜️' },
  { value: 'cross_country', label: '크로스컨트리', icon: '🌲' },
  { value: 'drag', label: '드래그', icon: '⚡' },
  { value: 'drift', label: '드리프트', icon: '💨' },
] as const

export type TuningPurpose =
  (typeof TUNING_CATEGORIES)[number]['value']

export type TuningCategory = TuningPurpose

interface CategoryDropdownProps {
  value: TuningPurpose
  onChange: (tuningPurpose: TuningPurpose) => void
  disabled?: boolean
}

export function CategoryDropdown({
  value,
  onChange,
  disabled,
}: CategoryDropdownProps) {
  const [isOpen, setIsOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  const selected =
    TUNING_CATEGORIES.find((c) => c.value === value) ||
    TUNING_CATEGORIES[0]

  // 마우스 진입 시 클릭 통과 해제
  const handleMouseEnter = () => {
    window.overlay?.setIgnoreMouseEvents(false)
  }

  // 마우스 이탈 시 드롭다운이 닫혀 있으면 클릭 통과
  const handleMouseLeave = () => {
    if (!isOpen) {
      window.overlay?.setIgnoreMouseEvents(true, true)
    }
  }

  // 드롭다운 토글
  const handleToggle = () => {
    if (disabled) return

    const nextOpen = !isOpen
    setIsOpen(nextOpen)

    if (nextOpen) {
      window.overlay?.setIgnoreMouseEvents(false)
    } else {
      window.overlay?.setIgnoreMouseEvents(true, true)
    }
  }

  // 카테고리 선택
  const handleSelect = (tuningPurpose: TuningPurpose) => {
    onChange(tuningPurpose)
    setIsOpen(false)
    window.overlay?.setIgnoreMouseEvents(true, true)
  }

  // 외부 클릭 및 ESC 키 처리
  useEffect(() => {
    if (!isOpen) return

    const handlePointerDown = (e: PointerEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false)
        window.overlay?.setIgnoreMouseEvents(true, true)
      }
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false)
        window.overlay?.setIgnoreMouseEvents(true, true)
      }
    }

    window.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])

  return (
    <div
      className="category-dropdown-container"
      ref={containerRef}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <button
        type="button"
        className={`category-dropdown-trigger ${isOpen ? 'is-open' : ''}`}
        onClick={handleToggle}
        disabled={disabled}
        title={
          disabled
            ? '녹화 중에는 카테고리를 변경할 수 없습니다'
            : '주행 카테고리 선택'
        }
        aria-haspopup="listbox"
        aria-expanded={isOpen}
      >
        <span className="category-trigger-icon">{selected.icon}</span>
        <span className="category-trigger-label">{selected.label}</span>
        <span className="category-trigger-arrow">▼</span>
      </button>

      {isOpen && (
        <div className="category-dropdown-menu" role="listbox">
          {TUNING_CATEGORIES.map((cat) => {
            const isSelected = cat.value === value

            return (
              <button
                key={cat.value}
                type="button"
                className={`category-menu-item ${
                  isSelected ? 'is-selected' : ''
                }`}
                onClick={() => handleSelect(cat.value)}
                role="option"
                aria-selected={isSelected}
              >
                <span className="category-menu-item-icon">
                  {cat.icon}
                </span>
                <span className="category-menu-item-label">
                  {cat.label}
                </span>
                {isSelected && (
                  <span className="category-menu-item-check">✓</span>
                )}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
