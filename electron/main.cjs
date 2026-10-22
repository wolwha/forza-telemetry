// ============================================================================
// 포르자 호라이즌 / 모터스포츠 텔레메트리 HUD 오버레이 - Electron 메인 프로세스
// ============================================================================

// [모듈 임포트] Electron 코어 기능 및 Node.js 내장 모듈
const { app, BrowserWindow, globalShortcut, ipcMain, shell } = require('electron')
const dgram = require('node:dgram') // UDP 소켓 통신을 위한 모듈 (텔레메트리 수신용)
const fs = require('node:fs')       // 파일 시스템 접근 모듈 (설정값 저장/읽기용)
const path = require('node:path')   // 파일/디렉토리 경로 처리 모듈

// [전역 상태 및 환경 설정 변수]
const isDev = process.argv.includes('--dev') // CLI 인자에 --dev가 포함되어 있는지 여부 (개발 모드 플래그)
let overlay                                   // 투명 오버레이 BrowserWindow 인스턴스
let editing = false                           // 오버레이 편집 모드 여부 (true: 위치/크기 조절 가능, false: 클릭 관통)
let saveTimer                                 // 윈도우 위치/크기 저장 디바운스를 위한 타이머
let telemetrySocket                           // UDP 소켓 객체
let lastTelemetrySentAt = 0                   // 렌더러로 마지막 데이터를 보낸 시각 (전송 주기 제한용, 약 30fps)
let viteServer                                // 개발 모드 시 백그라운드에서 실행되는 내장 Vite 서버 인스턴스
const telemetryPort = Number(process.env.FH6_PORT || 20440) // 포르자 Data Out 수신 포트 (기본값: 20440)
const defaultSize = { width: 320, height: 382 }            // 오버레이 기본 너비 및 높이

// [유틸리티 함수]
// 값을 주어진 최소값(min)과 최대값(max) 사이로 제한하는 함수
function clamp(value, min, max) { return Math.min(max, Math.max(min, value)) }

// 0 ~ 1 범위(또는 음수)의 값을 0 ~ 100 정수 백분율로 환산하는 함수
function percent(value) { return Math.round(clamp(Math.abs(value) * 100, 0, 100)) }

/**
 * [텔레메트리 패킷 파서]
 * 포르자 호라이즌(FH4, FH5, 차기작) 및 포르자 모터스포츠(FM)의 'Data Out' UDP 324바이트 패킷을 파싱합니다.
 * 패킷 데이터는 Little-Endian 포맷으로 인코딩되어 있습니다.
 *
 * @param {Buffer} packet - UDP로 수신된 324바이트 원시 바이너리 버퍼
 * @returns {object|null} UI 렌더링에 필요한 텔레메트리 데이터 객체 또는 크기 불일치 시 null
 */
function parseTelemetry(packet) {
  // FH / FM Data Out 패킷 표준 크기는 정확히 324바이트입니다.
  if (packet.length !== 324) return null

  // 버퍼 오프셋별 데이터 타입 읽기 헬퍼 함수
  const f = (offset) => packet.readFloatLE(offset)   // 4바이트 Float
  const i = (offset) => packet.readInt32LE(offset)   // 4바이트 32비트 정수
  const u8 = (offset) => packet.readUInt8(offset)    // 1바이트 부호 없는 정수 (0~255)
  const s8 = (offset) => packet.readInt8(offset)     // 1바이트 부호 있는 정수 (-128~127)

  // 4개 타이어(FL, FR, RL, RR) 각각의 서스펜션/슬립/온도 데이터를 추출하는 헬퍼
  // 포르자 Data Out의 타이어 온도는 화씨(°F) 단위이므로 섭씨(°C)로 변환: (F - 32) * 5 / 9
  const wheel = (corner, suspensionOffset, combinedSlipOffset, tempOffset) => {
    const rawTempF = f(tempOffset)
    const tempC = rawTempF > 0 ? Math.round((rawTempF - 32) * (5 / 9)) : 0
    return {
      corner,
      // stress: 타이어 슬립률(타이어 마찰 한계 근접도)을 0~100% 점수로 환산
      stress: percent(f(combinedSlipOffset)),
      // load: 서스펜션 압축률(0~1)을 0~100% 값으로 환산
      load: Math.round(clamp(f(suspensionOffset) * 100, 0, 100)),
      // temp: 타이어 온도 (섭씨 °C)
      temp: tempC,
    }
  }

  // 차량 주행 속도 (m/s → km/h 변환)
  const rawSpeed = f(256) // m/s 단위
  const speed = Math.max(0, Math.round(rawSpeed * 3.6)) // km/h 단위

  // 엔진 회전수 (RPM) 관련
  const currentEngineRpm = Math.round(f(16))
  const engineMaxRpm = Math.round(f(8))
  const engineIdleRpm = Math.round(f(12))

  // 파워트레인 출력 정보
  const power = Math.round(f(260) / 745.7) // 와트(W)를 마력(BHP)으로 변환
  const torque = Math.round(f(264))        // 토크 (Nm)
  const boost = Math.max(0, Number(f(284).toFixed(1))) // 터보/슈퍼차저 부스트 압력 (PSI)

  return {
    isLive: true,
    isRaceOn: i(0) === 1,              // 게임 내 레이스/주행 중 여부 (1이면 주행 중)
    lateralG: f(20) / 9.80665,         // 횡가속도 (G 단위)
    longitudinalG: f(28) / 9.80665,    // 전후가속도 (G 단위)
    speed,
    currentEngineRpm,
    engineMaxRpm,
    engineIdleRpm,
    power,
    torque,
    boost,
    gear: s8(319),                     // 현재 기어단수 (0: R, 1~: 전진기어)
    accel: Math.round((u8(315) / 255) * 100),       // 가속 페달 입력률 (0~100%)
    brake: Math.round((u8(316) / 255) * 100),       // 브레이크 페달 입력률 (0~100%)
    clutch: Math.round((u8(317) / 255) * 100),      // 클러치 페달 입력률 (0~100%)
    handbrake: Math.round((u8(318) / 255) * 100),   // 핸드브레이크 입력률 (0~100%)
    steer: s8(320),                    // 스티어링 휠 조향각 (-127 ~ 127)
    distanceTraveled: Math.round(f(292)), // 총 주행 거리 (미터)
    wheels: [
      wheel('FL', 68, 180, 268),  // 전륜 좌측 (Front-Left)
      wheel('FR', 72, 184, 272),  // 전륜 우측 (Front-Right)
      wheel('RL', 76, 188, 276),  // 후륜 좌측 (Rear-Left)
      wheel('RR', 80, 192, 280),  // 후륜 우측 (Rear-Right)
    ],
  }
}

/**
 * [UDP 텔레메트리 수신 서버 시작]
 * 포르자 게임에서 송신하는 UDP 패킷을 수신하여 렌더러 프로세스로 중계합니다.
 * IPC 전송 부하를 줄이기 위해 최대 약 30Hz(33ms 간격)로 전송 주기를 제한(스로틀링)합니다.
 */
function startTelemetryReceiver() {
  telemetrySocket = dgram.createSocket('udp4')

  // 패킷 수신 이벤트
  telemetrySocket.on('message', (packet) => {
    const telemetry = parseTelemetry(packet)
    const now = Date.now()
    // 33ms 이상 경과했을 때만 렌더러(UI)로 IPC 전달 (불필요한 과부하 방지)
    if (telemetry && overlay && now - lastTelemetrySentAt >= 33) {
      lastTelemetrySentAt = now
      overlay.webContents.send('telemetry', telemetry)
    }
  })

  // 에러 발생 이벤트
  telemetrySocket.on('error', (error) => console.error('FH6 telemetry UDP error:', error.message))

  // 로컬 루프백 주소(127.0.0.1) 및 지정 포트 바인딩
  telemetrySocket.bind(telemetryPort, '127.0.0.1', () => console.log(`Listening for FH6 Data Out on UDP ${telemetryPort}`))
}

// [설정 파일 경로 반환] 사용자 데이터 디렉토리 내 JSON 파일 경로
function settingsPath() { return path.join(app.getPath('userData'), 'overlay-settings.json') }

// [설정 파일 읽기] 저장된 윈도우 위치(x, y) 및 크기(width, height) 정보를 반환
function readSettings() {
  try { return JSON.parse(fs.readFileSync(settingsPath(), 'utf8')) } catch { return {} }
}

/**
 * [윈도우 지오메트리(위치/크기) 영구 저장]
 * 사용자가 오버레이를 드래그하여 이동하거나 크기를 변경했을 때, 200ms 디바운스를 거쳐 파일에 저장합니다.
 */
function saveGeometry() {
  if (!overlay) return
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    const [x, y] = overlay.getPosition()
    const [width, height] = overlay.getSize()
    fs.writeFileSync(settingsPath(), JSON.stringify({ version: 2, x, y, width, height }, null, 2))
  }, 200)
}

/**
 * [오버레이 편집 모드 전환]
 * - 편집 모드 ON: 마우스 클릭/드래그 및 크기 조절 가능
 * - 편집 모드 OFF: 게임 플레이에 방해되지 않도록 마우스 이벤트를 게임 화면으로 통과(Click-through)
 */
function setEditing(next) {
  editing = next
  overlay.setResizable(editing) // 편집 모드일 때만 창 크기 조절 가능
  overlay.setIgnoreMouseEvents(!editing, { forward: true }) // 편집 모드가 아닐 때 클릭 통과
  overlay.webContents.send('edit-mode-changed', editing)   // UI에 현재 편집 상태 알림
}

/**
 * [렌더러 URL 결정 함수]
 * - 배포 모드: dist/index.html 정적 파일 로드
 * - 개발 모드: 내장 Vite 개발 서버를 즉시 구동하여 생성된 로컬 호스트 URL 반환
 */
async function rendererUrl() {
  if (!isDev) return `file://${path.join(__dirname, '../dist/index.html')}`
  
  // 개발 환경에서는 충돌 없이 임의의 사용 가능한 포트로 Vite 서버를 프로그래밍 방식으로 실행합니다.
  const { createServer } = await import('vite')
  viteServer = await createServer({
    root: path.join(__dirname, '..'),
    server: { host: '127.0.0.1', port: 0, strictPort: false },
  })
  await viteServer.listen()
  return viteServer.resolvedUrls.local[0]
}

/**
 * [오버레이 윈도우 생성]
 * 투명 배경, 프레임 제거, 최상위 표시(Always on Top), 클릭 관통 등 오버레이 HUD 전용 창을 설정하고 엽니다.
 */
function createWindow(url) {
  const saved = readSettings()
  const hasSavedPosition = Number.isFinite(saved.x) && Number.isFinite(saved.y)
  const hasSavedSize = saved.version === 2 && Number.isFinite(saved.width) && Number.isFinite(saved.height)

  overlay = new BrowserWindow({
    width: hasSavedSize ? saved.width : defaultSize.width,
    height: hasSavedSize ? saved.height : defaultSize.height,
    ...(hasSavedPosition ? { x: saved.x, y: saved.y } : {}),
    frame: false,             // 타이틀 바 및 윈도우 테두리 제거
    transparent: true,        // 배경을 투명하게 설정하여 HUD 형태 유지
    alwaysOnTop: true,        // 다른 창 위에 항상 최상위로 표시
    resizable: false,         // 기본적으로는 크기 조절 비활성화 (편집 모드에서 활성화)
    minWidth: 260,
    minHeight: 300,
    skipTaskbar: false,
    hasShadow: false,
    show: false,              // 준비 완료 후 깜빡임 없이 한 번에 표시
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'), // 렌더러와 통신하기 위한 프리로드 스크립트
      contextIsolation: true,                       // 컨텍스트 격리로 보안 강화
      nodeIntegration: false                        // 보안을 위해 렌더러의 Node 직접 접근 차단
    }
  })

  // 게임 전체화면 위에서도 최상위를 유지하도록 레벨 설정
  overlay.setAlwaysOnTop(true, 'screen-saver')
  overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  
  // 기본 상태: 마우스 이벤트를 게임으로 통과
  overlay.setIgnoreMouseEvents(true, { forward: true })

  // 창 이동 및 크기 조절 이벤트 발생 시 위치/크기 자동 저장
  overlay.on('moved', saveGeometry)
  overlay.on('resize', saveGeometry)

  // 렌더링 준비가 완료되면 화면에 표시하고 포커스
  overlay.once('ready-to-show', () => { overlay.show(); overlay.focus() })
  overlay.webContents.on('did-fail-load', (_, code, description) => console.error(`Overlay page failed to load (${code}): ${description}`))
  
  if (!hasSavedPosition) overlay.center()
  overlay.loadURL(url).catch(console.error)
}

// [앱 준비 완료(App Ready) 이벤트 핸들러]
app.whenReady().then(async () => {
  // [IPC 통신 이벤트 등록]
  // 1. 편집 모드 토글 요청
  ipcMain.on('toggle-edit-mode', () => setEditing(!editing))

  // 2. 편집 모드 명시적 설정 요청
  ipcMain.on('set-edit-mode', (_, value) => setEditing(Boolean(value)))

  // 3. UI 컴포넌트(모드 스위치 버튼 등) 호버 시 마우스 클릭 허용/차단 제어
  ipcMain.on('set-ignore-mouse-events', (_, ignore, forward) => {
    if (!editing && overlay) {
      overlay.setIgnoreMouseEvents(Boolean(ignore), { forward: forward ?? Boolean(ignore) })
    }
  })

  // 4. 모드 전환(타이어 ↔ 튜닝) 시 렌더러에서 창 크기 조절 요청
  ipcMain.on('resize-overlay', (_, width, height) => {
    if (editing && overlay) overlay.setSize(Math.max(260, Math.round(width)), Math.max(300, Math.round(height)))
  })

  // 5. 앱 종료 요청
  ipcMain.on('close-app', () => {
    app.quit()
  })

  // 6. 주행 텔레메트리 녹화 데이터 파일 저장 (비동기 invoke)
  ipcMain.handle('save-recording', async (_, { fileName, content }) => {
    try {
      const dir = isDev
        ? path.join(process.cwd(), 'recordings')
        : path.join(app.getPath('documents'), 'FH6_Telemetry_Recordings')
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true })
      }
      const safeName = fileName || `fh6_telemetry_${Date.now()}.json`
      const filePath = path.join(dir, safeName)
      fs.writeFileSync(filePath, content, 'utf8')
      return { success: true, filePath, fileName: safeName }
    } catch (error) {
      console.error('Failed to save telemetry recording:', error)
      return { success: false, error: error.message }
    }
  })

  // 7. 녹화 파일이 저장된 폴더를 탐색기(Finder)로 열기
  ipcMain.on('open-folder', (_, targetPath) => {
    if (targetPath && fs.existsSync(targetPath)) {
      shell.showItemInFolder(targetPath)
    } else {
      const dir = isDev
        ? path.join(process.cwd(), 'recordings')
        : path.join(app.getPath('documents'), 'FH6_Telemetry_Recordings')
      if (fs.existsSync(dir)) {
        shell.openPath(dir)
      }
    }
  })

  // [전역 단축키 등록] 오버레이가 클릭 관통 상태여도 F10 키로 편집 모드를 켜고 끌 수 있도록 설정
  globalShortcut.register('F10', () => setEditing(!editing))

  // UDP 수신기 구동 및 오버레이 윈도우 생성
  startTelemetryReceiver()
  const url = await rendererUrl()
  createWindow(url)

  // macOS에서 도크 아이콘 클릭 등으로 활성화 시 창이 없으면 재생성
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(url) })
})

// [앱 종료 직전 정리 작업] 등록된 단축키, UDP 소켓, 개발 서버 해제
app.on('will-quit', () => {
  globalShortcut.unregisterAll()
  telemetrySocket?.close()
  viteServer?.close()
})

// [모든 윈도우 닫힘 이벤트] 윈도우 플랫폼에서는 앱 완전 종료
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

