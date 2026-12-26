# CHANGELOG

이 문서는 **MyCap (ScreenCaptureApp)**의 릴리스 히스토리를 최신순으로 기록합니다.

* **v0.0.37**: 품질/UX 개선(묶음 A):
  * `src/index.css` Vite 템플릿 잔재 제거 및 라이트/다크 모드 CSS 변수 시스템 구축 (`src/App.css`, `scripts/smoke.mjs` 다크 모드 오버플로우 검증 포함).
  * 멀티 모니터 지원: 커서 위치 기준 대상 디스플레이 캡처(`screen.getDisplayNearestPoint`), macOS `screencapture -R` 단일 인자 빌더(`buildMacScreencaptureArgs`), Windows 커서 캡처 PowerShell `MonitorFromPoint`/`GetMonitorInfo` 지원.
  * 메인 창 버튼으로 전체화면/영역 캡처 시 메인 창 자동 숨김 및 취소/실패 시 자동 복원.
  * 편집기(`EditorCanvas`) 다시 실행(`Redo`), 키보드 단축키(`Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`/`Ctrl+Y`, `Ctrl/Cmd+S`, `Esc`, `src/editor-shortcuts.ts` 및 단위 테스트), 저장 실패 버튼 고정 방지(`try/finally` + 중복 저장 가드).
  * `index.html` `lang="ko"` 통일, `src/App.tsx` 구버전 fallback(`'0.0.3'`) 제거.
* **v0.0.36**: 하네스 엔지니어링 3단계 개선:
  * `electron/main.ts`(939줄)를 `electron/updater.ts`(업데이트 상태 머신·macOS 교체 스크립트), `electron/capture.ts`(캡처 파이프라인·3개 보조 윈도우), 얇은 `electron/main.ts`(진입점·트레이·단축키)로 책임 분리.
  * 4개 `BrowserWindow` 모두 `contextIsolation: true`, `nodeIntegration: false` 명시 및 `electron/invariants.test.ts`를 `electron/*.ts` 전체 스캔으로 확장.
  * `electron/windows-scripts.test.ts` 추가: 공통 구조 검증 및 Windows CI에서의 실제 PowerShell 파서·내장 C# `Add-Type` 컴파일 검증.
  * `playwright-core` 기반 Electron 스모크 테스트(`scripts/smoke.mjs`, `npm run test:smoke`) 추가: preload/IPC 왕복, `settings.json` 영속화, 메인 창(440×580) 초기/업데이트 배너 표시 시 오버플로우 방지, 콘솔/`pageerror` 0건 검증.
  * `.github/workflows/ci.yml` 및 `.github/workflows/build.yml`에 `npm run test:smoke` 단계 통합.
* **v0.0.35**: 하네스 엔지니어링 2단계 개선:
  * `shared/ipc.ts` 신설로 24개 IPC 채널 상수 및 페이로드/API 타입을 단일 계약으로 통합 (`electron/main.ts`, `electron/preload.ts`, `src/electron.d.ts`, `src/App.tsx` 연동).
  * `tsconfig.app.json`/`tsconfig.node.json`에 `strict: true` 명시, `.oxlintrc.json`에 `typescript/no-explicit-any: error` 추가, `electron/main.ts`의 명시적 `any` 8건 제거(모듈 변수 `isQuitting`, `catch (err: unknown)`) 및 `execFileAsync` 상단 이동.
  * 커서 캡처 전략·물리 좌표 변환 로직을 `electron/capture-utils.ts`로, 렌더러 좌표·히스토리 로직을 `src/geometry.ts`로 추출하고 단위 테스트 추가 (`vitest.config.ts`에 `src/**/*.test.ts`, `shared/**/*.test.ts` 포함).
  * `electron/invariants.test.ts` 추가로 `AGENTS.md` §3 핵심 불변식(macOS `dmg`/`zip`, Windows `nsis`/`portable`, lockfile 버전 일치, IPC 채널 중복 금지, `createFromBitmap` `scaleFactor` 금지, 사용자 동의 업데이트 정책)을 기계적으로 검증.
  * `electron/settings.test.ts`의 의도된 `ENOENT` 에러 로그를 `vi.spyOn`으로 정리해 테스트 출력 노이즈 제거.
* **v0.0.34**: 하네스 엔지니어링 1단계 개선:
  * `package.json`에 `typecheck`(`tsc -b`), `check`(`typecheck && lint && test && build`), `engines.node >= 22.12.0` 추가 및 `oxlint --deny-warnings` 적용.
  * PR/`main` 푸시용 교차 플랫폼 검증 워크플로우(`.github/workflows/ci.yml`, Windows/macOS, Node 24, npm 캐시) 추가.
  * 릴리스 워크플로우(`.github/workflows/build.yml`)에 태그-버전 일치 검증, Node 24·npm 캐시, 최소 권한(`contents: read`, `release` 잡만 `contents: write`), `npm run check` 통합 적용.
  * `.editorconfig` 추가(UTF-8, LF, 2칸 들여쓰기).
  * `AGENTS.md`에서 릴리스 히스토리를 `CHANGELOG.md`로 분리해 컨텍스트 경량화, 릴리스 절차 안전장치 보완(`npm run check`, `npm version patch`, 명시적 `git add`).
  * `README.md`의 개발 명령어 및 프로젝트 구조를 실제 저장소와 동기화.
* **v0.0.33**: 안정성·정리 개선: `updateApi.getInfo`에 `canAutoLaunch` 타입 추가, 전체화면 캡처 실패/조기 반환 시 버튼 고정 방지(`try/finally`), 창 직접 닫기 시 IPC 리스너/핸들러 정리(새 창 보호 가드 포함), 편집기 캔버스 바깥 드래그 종료 처리 및 텍스트 입력 중복 커밋·Esc 취소·한글 IME 조합 가드 추가, CI 워크플로우에 `npm run lint`·`npm test` 단계 추가, 미사용 템플릿 에셋(`src/assets/`, `public/icons.svg`)·개발 의존성(`icon-gen`, `sharp`)·구 작업 문서(`TASK.md`, `TASKS.md`) 제거.
* **v0.0.32**: 용량 축소: `react`/`react-dom`을 devDependencies로 이동(Vite가 번들에 포함), `electronLanguages: [ko, en-US]`, `compression: maximum`. 맥 앱 299MB → 242MB, `app.asar` 11MB → 2.7MB.
* **v0.0.31**: 리팩토링(동작 변경 없음): `main.ts`에서 PowerShell 스크립트/순수 로직/설정 모듈 분리, vitest 단위 테스트 22개 추가.
* **v0.0.30**: 창 선택 목록에서도 작업 관리자 등 검게 나오는 미리보기를 같은 보정(PrintWindow → 화면 영역 캡처)으로 복구. 선택 창을 띄우기 전에 처리하며 최소화된 창은 복원하지 않음.
* **v0.0.29**: 작업 관리자 검은 화면 보정 강화: 검은 화면 판정을 "밝은 픽셀 비율 1% 미만"으로 변경(흰 점 하나 때문에 보정이 건너뛰어지던 문제), `PrintWindow`가 실패하면 창을 앞으로 가져와 화면 영역을 잘라 찍는 2차 보정 추가.
* **v0.0.28**: Windows 창 캡처에서 작업 관리자 등 GPU 렌더링 창이 검게 찍히면 PowerShell `PrintWindow(PW_RENDERFULLCONTENT)`로 재캡처(실패 시 원본 유지).
* **v0.0.27**: 창 캡처 선택 목록에서 시스템 보조 창(`IME Indicator`, `Status`)을 제외(작업 관리자 등 일반 창은 유지).
* **v0.0.26**: 메인 창에 `[로그인 시 자동 실행]` 토글 추가(`app.setLoginItemSettings`, 실행 시 `--hidden`으로 창 없이 트레이로 시작). 포터블/개발 모드에서는 토글을 숨김.
* **v0.0.25**: macOS 메뉴 막대(트레이) 아이콘을 파란 앱 아이콘 대신 흑백 템플릿 이미지(`public/trayTemplate.png`, `@2x`)로 교체해 메뉴 막대와 어울리게 변경.
* **v0.0.24**: Windows 커서 크기 계산에서 DPI 배율 이중 적용 제거(`CursorBaseSize`를 그대로 사용, 배율 125%에서 커 보이던 문제).
* **v0.0.23**: Windows 캡처 커서가 접근성 "포인터 크기" 설정보다 작게 찍히던 문제 수정(`CursorBaseSize`로 크기를 맞춰 `DrawIconEx` 호출).
* **v0.0.22**: Windows에서 커서가 캡처되지 않던 문제 수정(PowerShell로 실제 커서가 포함된 이미지 사용, 실패 시 원본 사용).
* **v0.0.21**: 마우스 커서 포함 토글 설정을 `userData/settings.json`에 저장하여 재시작 후에도 유지.
* **v0.0.20**: macOS에서 커서 포함 캡처 시 실제 커서 색상이 유지되도록 `screencapture -C` 사용(기존 흰색 합성 커서 문제 해결).
* **v0.0.19**: macOS를 DMG 드래그 방식에서 zip 다운로드 → 앱 번들 자동 교체 → 재실행 방식으로 변경.
* **v0.0.18**: Windows 업데이트를 `quitAndInstall(true, true)`로 무음 설치 + 자동 재실행.
* **v0.0.16**: macOS 다운로드 스트림을 `pipeline`으로 보강(backpressure, 오류 전파, 불완전 파일 제거).
* **v0.0.15**: 메인 창 세로 높이를 540px에서 580px로 확대하여 UI 여백 확보 및 불필요한 스크롤바 방지.
* **v0.0.14**: macOS `Squirrel.Mac`(`ShipIt`) 서명 검증 실패 에러 원천 해결: macOS 인앱 DMG 직접 스트리밍 다운로드(0~100% 진행률 표시) 및 자동 마운트(`shell.openPath`) 파이프라인 구축. 완료 시 `[DMG 열기]` 버튼 제공.
* **v0.0.13**: 무조건 자동 업데이트 방지: `autoDownload = false`, `autoInstallOnAppQuit = false` 설정. 새 버전 감지 시 "새 버전(vX.X.X)이 있습니다" 알림 노출 후 사용자가 `[업데이트 다운로드]` 버튼을 클릭해야 다운로드 개시.
* **v0.0.12**: Windows에서도 캡처 이미지 저장 기본 경로를 `Downloads`(`app.getPath('downloads')`) 폴더로 일원화.
* **v0.0.11**: macOS 캡처 이미지 저장 기본 경로를 `Pictures/ScreenCaptureApp`에서 `Downloads`(`app.getPath('downloads')`) 폴더로 변경.
* **v0.0.10**: Windows 업데이트 다운로드 완료 버튼 문구를 실제 동작에 부합하도록 `[재설치하여 적용]`으로 변경. macOS를 무설치 모드에서 분리하여 인앱 자동 업데이트(백그라운드 다운로드, 진행률 표시, 재시작 적용) 정상 복원. 업데이트 오류 시 최신 버전을 바로 다운로드할 수 있는 `[수동 다운로드]` 폴백 버튼 추가.
* **v0.0.9**: 에이전트 개발 지침 및 아키텍처, 과거 오류 및 주의사항을 총정리한 `AGENTS.md` 구축.
* **v0.0.8**: Windows에서 실 마우스 위에 하얀 가짜 마우스가 덧그려지는 이중 커서 버그 제거. `NativeImage`의 `scaleFactor` 중복 적용으로 인한 영역 캡처 좌표 잘림/밀림 문제 완전 해결.
* **v0.0.7**: 캡처 시 마우스 커서 포함 토글 옵션 및 시스템 트레이 연동 추가.
* **v0.0.6**: macOS `latest-mac.yml` 누락 해결 (`mac.target: ["dmg", "zip"]` 반영). UI에 플랫폼별 태그(설치형/무설치/macOS) 표시.
* **v0.0.5**: 자동 업데이트 UI 안내 기능 추가 및 캡처 버튼별 모던 컬러 테마 적용.
* **v0.0.4**: 전면 한국어화, 저장 위치 경로 표시, 메인 창 높이 최적화.
* **v0.0.3**: 기본 전체화면/영역/창 캡처 및 캔버스 편집기, 트레이 연동.
