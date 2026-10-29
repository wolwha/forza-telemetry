// ============================================================================
// Electron Preload 스크립트: 렌더러(React)와 메인 프로세스(Node.js) 간의 안전한 통신 브릿지
// contextIsolation: true 설정 하에서 window.overlay 객체를 안전하게 노출합니다.
// ============================================================================

const { contextBridge, ipcRenderer } = require('electron')

// 웹 렌더러(window.overlay)에 공개할 API 목록
contextBridge.exposeInMainWorld('overlay', {
  // 1. 편집 모드 토글 (이동/크기조절 활성화 ↔ 게임 클릭 관통)
  toggleEditMode: () => ipcRenderer.send('toggle-edit-mode'),

  // 2. 편집 모드 상태 변경 이벤트 리스너 등록
  onEditModeChanged: (callback) => ipcRenderer.on('edit-mode-changed', (_, value) => callback(value)),

  // 3. 실시간 게임 텔레메트리 패킷 데이터 수신 리스너 (클린업 함수 반환)
  onTelemetry: (callback) => {
    const listener = (_, value) => callback(value)
    ipcRenderer.on('telemetry', listener)
    return () => ipcRenderer.removeListener('telemetry', listener)
  },

  // 4. 모드 전환 시 오버레이 창 크기 동적 조절
  resizeTo: (width, height) => ipcRenderer.send('resize-overlay', width, height),

  // 5. 버튼 등 UI 요소에 마우스 진입/이탈 시 클릭 관통 여부 제어
  setIgnoreMouseEvents: (ignore, forward) => ipcRenderer.send('set-ignore-mouse-events', ignore, forward),

  // 6. 애플리케이션 완전 종료
  closeApp: () => ipcRenderer.send('close-app'),

  // 7. 주행 텔레메트리 녹화 데이터 파일(JSON) 저장 요청 (Promise 반환)
  saveRecording: (payload) => ipcRenderer.invoke('save-recording', payload),

  // 8. 녹화 데이터가 저장된 폴더를 운영체제 파일 탐색기로 열기
  openFolder: (targetPath) => ipcRenderer.send('open-folder', targetPath),

  // 9. 튜닝 목적(tuningPurpose) 동기화
  setTuningPurpose: (purpose) => ipcRenderer.send('set-tuning-purpose', purpose),
  setCategory: (category) => ipcRenderer.send('set-category', category),
})

