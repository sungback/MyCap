# MyCap (ScreenCaptureApp)

간편하고 빠른 데스크톱 화면 캡처 및 주석 편집 애플리케이션입니다.  
전체화면, 영역 지정, 특정 창 캡처를 지원하며, 캡처 즉시 화살표·도형·텍스트·블러(모자이크) 등의 주석을 편집하고 클립보드에 자동 복사할 수 있습니다.

---

## 🚀 주요 기능

- **다양한 캡처 모드 & 옵션**
  - **멀티 모니터 지원**: 커서가 위치한 모니터를 기준으로 전체화면/영역 캡처를 수행합니다.
  - **마우스 커서 포함/제외 선택**: 캡처 시 마우스 커서의 포함 여부를 손쉽게 켜고 끌 수 있습니다 (메인 창 토글 및 시스템 트레이 메뉴 연동).
  - **전체화면 캡처**: 커서가 있는 모니터 전체 화면을 한 번에 캡처합니다 (메인 창 버튼 클릭 시 자동 숨김).
  - **영역 선택 캡처**: 마우스 드래그로 원하는 사각형 영역을 픽셀 단위로 선택하여 캡처합니다 (메인 창 버튼 클릭 시 자동 숨김, 취소 시 복원).
  - **창 선택 캡처**: 현재 실행 중인 프로그램 창 목록과 썸네일을 확인하고 특정 창만 캡처합니다.
  - **시스템 라이트/다크 모드 지원**: OS 테마 설정에 맞춰 메인 UI 색상이 자동으로 전환됩니다.
- **강력한 캔버스 편집기**
  - 화살표 그리기 (`Arrow`)
  - 사각형 테두리 그리기 (`Rectangle`)
  - 텍스트 입력 (`Text`)
  - 민감 정보 가림용 블러/모자이크 (`Blur`)
  - 최대 20단계 실행 취소 (`Ctrl/Cmd+Z`) 및 다시 실행 (`Ctrl/Cmd+Shift+Z` / `Ctrl+Y`)
  - 키보드 단축키: 저장 (`Ctrl/Cmd+S`), 닫기 (`Esc`)
- **편리한 워크플로우**
  - 캡처 즉시 시스템 클립보드(`image/png`)에 자동 복사
  - 사용자 다운로드 폴더(`Downloads`)에 자동 PNG 파일 저장
  - 파일 저장 시 네이티브 알림 표시 및 클릭 시 저장 폴더 바로 열기
  - 시스템 트레이 상주 및 백그라운드 단축키 상시 대기
- **자동 업데이트 & 다양한 배포 형태**
  - **설치형 (`Setup.exe`)**: `electron-updater`를 통한 백그라운드 무음 자동 업데이트 지원
  - **무설치 포터블 (`Portable.exe`)**: 설치 없이 바로 실행 가능하며, 새 버전 출시 시 원클릭 다운로드 안내

---

## ⌨️ 글로벌 단축키

어느 프로그램에서든 아래 단축키를 눌러 즉시 캡처할 수 있습니다.

| 기능 | Windows 단축키 | macOS 단축키 |
| :--- | :--- | :--- |
| **전체화면 캡처** | <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>S</kbd> | <kbd>Cmd</kbd> + <kbd>Shift</kbd> + <kbd>S</kbd> |
| **영역 선택 캡처** | <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>A</kbd> | <kbd>Cmd</kbd> + <kbd>Shift</kbd> + <kbd>A</kbd> |
| **창 선택 캡처** | <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>W</kbd> | <kbd>Cmd</kbd> + <kbd>Shift</kbd> + <kbd>W</kbd> |
| **영역/창 선택 취소** | <kbd>Esc</kbd> | <kbd>Esc</kbd> |

---

## 📦 다운로드 및 설치

최신 빌드 파일은 [GitHub Releases](https://github.com/sungback/MyCap/releases)에서 다운로드할 수 있습니다.

- **Windows 설치형**: `ScreenCaptureApp-Setup-x.x.x.exe` (자동 업데이트 지원)
- **Windows 포터블형**: `ScreenCaptureApp-Portable-x.x.x.exe` (무설치 단일 실행 파일)
- **macOS (Apple Silicon)**: `ScreenCaptureApp-x.x.x-arm64.dmg`

> [!NOTE]
> **macOS에서 "손상되었기 때문에 열 수 없습니다" 경고가 뜨는 경우**  
> Apple 개발자 유료 인증서로 서명되지 않은 오픈소스 앱의 경우, macOS 보안(Gatekeeper)에 의해 실행이 차단될 수 있습니다.  
> 앱을 `응용 프로그램` 폴더로 드래그한 뒤, **터미널(Terminal)**에서 다음 명령어를 1회 실행하시면 정상 실행됩니다:  
> ```bash
> xattr -cr /Applications/ScreenCaptureApp.app
> ```
> 또는 **[시스템 설정]** ➡️ **[개인정보 보호 및 보안]** ➡️ **[확인 없이 열기]**를 클릭해 실행할 수 있습니다.

---

## 🛠️ 기술 스택

- **Runtime**: [Electron](https://www.electronjs.org/) 44+
- **Frontend**: [React 19](https://react.dev/), TypeScript
- **Bundler & Build Tool**: [Vite](https://vite.dev/) 8, `vite-plugin-electron`, `vite-plugin-electron-renderer`
- **Packaging**: [electron-builder](https://www.electron.build/)
- **Auto Updater**: [electron-updater](https://www.electron.build/auto-update)
- **Linter**: [Oxlint](https://oxc.rs/)
- **CI/CD**: GitHub Actions

---

## 💻 개발 및 빌드 가이드

### 1. 의존성 패키지 설치
```bash
npm install
```

### 2. 개발 모드 실행
```bash
npm run dev
```

### 3. 코드 검증 및 번들 빌드
```bash
# 통합 검증 (타입 검사 + 린트 + 단위 테스트 + 빌드)
npm run check

# Electron 스모크 테스트 (IPC, 설정 저장, 메인 창 오버플로우 검증)
npm run test:smoke

# 개별 실행
npm run typecheck
npm run lint
npm test
npm run build
```

### 4. 플랫폼별 배포 파일 빌드
```bash
# Windows (설치형 + 포터블 exe 생성)
npm run dist:win

# macOS (DMG 생성)
npm run dist:mac
```

---

## 📂 프로젝트 구조

```
MyCap/
├── .github/workflows/
│   ├── ci.yml               # PR/main 교차 플랫폼 검증 워크플로우
│   └── build.yml            # 태그 기반 패키징 빌드 및 릴리스 발행 워크플로우
├── shared/
│   └── ipc.ts               # 메인·프리로드·렌더러 공유 IPC 단일 계약
├── electron/
│   ├── main.ts              # 얇은 앱 진입점 (트레이, 단축키, 생명주기)
│   ├── capture.ts           # 캡처 파이프라인 및 오버레이·피커·편집기 윈도우
│   ├── updater.ts           # 자동 업데이트 상태 머신 및 macOS zip 교체
│   ├── preload.ts           # 보안 IPC 바인딩 (contextBridge)
│   ├── capture-utils.ts     # 순수 로직: 커서 전략, 물리 좌표 변환, 검은 화면 판정, 창 필터
│   ├── cursor-draw.ts       # 순수 로직: macOS 폴백용 합성 커서 그리기
│   ├── settings.ts          # 사용자 설정(settings.json) 읽기/쓰기
│   ├── update-utils.ts      # 순수 로직: macOS 업데이트 zip 선택
│   ├── invariants.test.ts   # 핵심 주의사항·패키지·IPC·보안 불변식 테스트
│   ├── windows-scripts.ts   # Windows 전용 PowerShell 스크립트 상수
│   ├── windows-scripts.test.ts # PowerShell 구조 및 Windows 파서/C# 컴파일 검증
│   └── *.test.ts            # vitest 단위 테스트
├── scripts/
│   └── smoke.mjs            # Playwright Electron 스모크 테스트
├── src/
│   ├── App.tsx              # 메인 대시보드 뷰
│   ├── OverlaySelector.tsx  # 화면 영역 선택 오버레이 뷰
│   ├── WindowPicker.tsx     # 실행 중인 창 목록 선택 뷰
│   ├── EditorCanvas.tsx     # 캡처 이미지 편집/주석 캔버스
│   ├── editor-shortcuts.ts  # 편집기 키보드 단축키 매핑
│   ├── geometry.ts          # 렌더러 순수 좌표·히스토리 유틸
│   └── *.test.ts            # 렌더러 유틸 단위 테스트
├── build/                   # 앱 아이콘 리소스 (.ico, .icns)
├── AGENTS.md                # 개발 규칙, 아키텍처 및 주의사항 가이드
├── CHANGELOG.md             # 릴리스 히스토리
├── package.json             # 프로젝트 메타데이터 및 빌드 설정
├── vite.config.ts           # Vite + Electron 멀티 윈도우 번들러 설정
└── vitest.config.ts         # Vitest 단위 테스트 설정
```

---

## 📄 라이선스

이 프로젝트는 개인 및 업무용으로 자유롭게 사용할 수 있습니다.
