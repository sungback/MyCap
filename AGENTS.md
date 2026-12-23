# AGENTS.md

이 문서는 **MyCap (ScreenCaptureApp)** 프로젝트의 개발 규칙, 아키텍처 원칙, 지금까지의 작업 내역 및 과거에 겪었던 시행착오와 핵심 주의사항을 정리한 가이드입니다.  
프로젝트를 유지보수하거나 새 기능을 추가하는 모든 에이전트와 개발자는 작업 전 반드시 이 문서를 숙지해야 합니다.

---

## 📌 0. 대원칙 (Standing Instructions)

1. **기본 릴리스 푸시 자동 수행:**
   * 사용자의 명시적 요청: *"앞으로 다시 얘기하지 않으면 기본으로 릴리스 푸시까지 해줘."*
   * 코드 수정 및 기능 구현이 완료되면 반드시 아래 릴리스 프로세스까지 완료해야 합니다:
     1) `npm test ; npm run build ; npm run lint` 검증 (Windows PowerShell 기준)
     2) `package.json` 버전 패치 올림 (예: `0.0.8` ➡️ `0.0.9`)
     3) Git 커밋 (`git add . ; git commit -m "..."`)
     4) Git 태그 생성 (`git tag -a vX.X.X -m "Release vX.X.X"`)
     5) 원격 푸시 (`git push origin main ; git push origin vX.X.X`)
     6) GitHub Actions 워크플로우 완료 및 릴리스 배포 확인 (`gh run view ...`)
2. **Windows PowerShell 명령줄 규칙:**
   * 개발 환경이 Windows PowerShell이므로 `&&` 연산자 대신 세미콜론(`;`)을 사용해야 합니다.
3. **문서 및 UI 한글화:**
   * README, UI 텍스트, 사용자 알림 메시지는 일관되게 깔끔한 한국어로 유지합니다.

---

## 🏗️ 1. 프로젝트 개요 및 기술 스택

* **앱 이름:** `ScreenCaptureApp` (리포지토리: `sungback/MyCap`)
* **플랫폼:** Windows 10/11, macOS (Apple Silicon arm64)
* **런타임 및 프레임워크:**
  * Electron 44+
  * React 19, TypeScript 6
  * Vite 8 (`vite-plugin-electron`, `vite-plugin-electron-renderer`)
  * Oxlint (초고속 Rust 기반 린터)
  * `electron-builder` 26 (패키징 및 배포)
  * `electron-updater` 6 (자동 업데이트)

---

## 🧩 2. 핵심 아키텍처 및 윈도우 구조

### 소스 구성 (`electron/`)

| 파일 | 역할 |
| :--- | :--- |
| `main.ts` | 앱 진입점: 윈도우/트레이/단축키/IPC/업데이트 연결 (Electron API 의존 코드) |
| `preload.ts` | 렌더러에 노출하는 IPC API |
| `windows-scripts.ts` | Windows 전용 PowerShell 스크립트 상수 (커서 캡처, PrintWindow, 화면 영역 캡처) |
| `capture-utils.ts` | 순수 로직: 검은 화면 판정, 창 핸들 파싱, 창 목록 필터 |
| `cursor-draw.ts` | 순수 로직: macOS 폴백용 합성 커서 그리기 |
| `settings.ts` | `userData/settings.json` 읽기/쓰기 |
| `update-utils.ts` | 순수 로직: 맥 업데이트 zip 선택 |
| `*.test.ts` | vitest 단위 테스트 (`npm test`). Electron API를 쓰지 않는 모듈만 테스트 대상 |

* 새 로직은 가능하면 Electron 의존 없는 모듈로 만들고 테스트를 함께 추가합니다. (`vitest.config.ts`는 `vite.config.ts`의 electron 플러그인이 테스트 중 실행되지 않도록 분리되어 있습니다.)
* `electron/` 안에서 상대 import는 `./foo.ts`처럼 확장자를 붙입니다. (`tsconfig.node.json`이 `nodenext`)

앱은 용도별로 독립된 4개의 Electron 윈도우로 구성됩니다:

| 윈도우 | 파일 | 역할 및 특이사항 |
| :--- | :--- | :--- |
| **메인 창 (`mainWindow`)** | `index.html` / `App.tsx` | 대시보드 및 단축키/옵션 안내. 창 닫기 시 종료되지 않고 백그라운드 트레이로 숨김 (`mainWindow.hide()`). 고정 크기 (440×580px). |
| **영역 선택 오버레이 (`overlayWindow`)** | `overlay.html` / `OverlaySelector.tsx` | 전체화면 무테두리 투명 창. 캡처된 데스크톱 배경 위에 드래그 박스로 사각형 영역을 선택. |
| **창 선택 피커 (`pickerWindow`)** | `picker.html` / `WindowPicker.tsx` | 열려 있는 다른 응용프로그램 창 목록 및 썸네일을 격자 형태로 표시하고 선택. |
| **캔버스 편집기 (`editorWindow`)** | `editor.html` / `EditorCanvas.tsx` | 캡처 완료된 이미지를 로드하여 화살표, 사각형, 텍스트, 블러 도구로 편집 후 클립보드 복사 및 저장. |

---

## ⚠️ 3. 핵심 주의사항 및 기술적 함정 (Gotchas)

### 🚨 1) 마우스 커서 캡처 관련 (절대 인위적인 커서 합성 금지)
* **Windows (`win32`):**
  * 일부 환경에서 `desktopCapturer` 결과에 실제 커서가 빠지는 경우가 있어, 커서 포함 옵션이 켜져 있으면 PowerShell(`CopyFromScreen` + `GetCursorInfo`/`DrawIconEx`)로 실제 시스템 커서 핸들(사용자 지정 색상/크기/모양)이 그려진 이미지를 받아 **통째로 교체**합니다. 실패하거나 크기가 다르면 원본 이미지를 그대로 사용합니다.
  * **주의:** `drawCursorOnNativeImage`와 같은 인위적인 화살표 커서(`CURSOR_TEMPLATE`)를 Windows에서 덧그리면 **이중 마우스 커서(실제 커서 + 하얀 가짜 마우스)**가 발생합니다. Windows에서는 합성 화살표를 쓰지 마십시오. (이미지를 통째로 교체하는 방식이라 이중 커서가 생기지 않습니다.)
* **macOS (`darwin`):**
  * macOS `desktopCapturer`는 시스템 커서를 포함하지 않습니다.
  * 커서 포함 옵션이 켜져 있으면 `/usr/sbin/screencapture -C`로 실제 커서(사용자 지정 색상 포함)가 담긴 이미지를 받아 사용합니다. 크기가 다르거나 실패하면 합성 화살표 커서(`drawCursorOnNativeImage`)로 대체합니다.

### 🚨 2) `NativeImage`의 `scaleFactor`와 `crop()` 좌표계 왜곡 주의
* `desktopCapturer.getSources`가 반환하는 `thumbnail` 이미지는 물리 픽셀 크기(`width * scaleFactor`, `height * scaleFactor`)를 가지며 내부 `scaleFactor`는 `1.0`입니다.
* 영역 캡처 시 오버레이에서 전달된 논리 좌표 `rect`는 `pixelRect = { x: Math.round(rect.x * scaleFactor), ... }`로 물리 픽셀로 변환된 후 `image.crop(pixelRect)`를 수행합니다.
* **주의:** 비트맵 조작 시 `nativeImage.createFromBitmap(bmp, { width, height, scaleFactor })`와 같이 `scaleFactor`를 1.0이 아닌 값(예: 1.5, 2.0)으로 넘기면, Electron 내부에서 이미지의 논리 크기를 다시 나누고 `crop()` 호출 시 `pixelRect`에 `scaleFactor`를 **이중으로 곱해버려** 캡처 영역이 오른쪽/아래로 밀리고 좌측이 잘려나가는 심각한 왜곡이 발생합니다.
* 비트맵을 재생성할 때는 반드시 `{ width, height }` (scaleFactor 생략 = 1.0 기본값)을 유지해야 합니다.

### 🚨 3) macOS 자동 업데이트 및 Windows/macOS 업데이트 UI 분기
* `electron-builder` 설정 시 `mac.target`에 `["dmg", "zip"]`이 모두 포함되어야만 GitHub Release에 `latest-mac.yml`과 업데이트용 zip이 생성됩니다 (`dmg`만 지정 시 `latest-mac.yml` 404 에러 발생).
* **사용자 동의 기반 업데이트 다운로드:**
  * 사용자 모르게 백그라운드에서 임의로 데이터를 다운로드하거나 앱 종료 시 설치 마법사가 강제 실행되는 것을 막기 위해 `autoDownload = false`, `autoInstallOnAppQuit = false`를 적용합니다.
  * 새 버전 감지 시 "새 버전(vX.X.X)이 있습니다" 알림 및 UI를 제공하며, 사용자가 직접 **`[업데이트 다운로드]`** 버튼을 눌러야만 다운로드가 시작됩니다.
* **macOS Squirrel.Mac(ShipIt) 서명 제약 및 zip 자체 교체 해결책:**
  * macOS의 기본 `electron-updater` 백그라운드 엔진인 `Squirrel.Mac (ShipIt)`은 Apple 유료 개발자 계정의 Developer ID 인증서 서명을 강제합니다. 미서명(ad-hoc) 빌드에서 `autoUpdater.downloadUpdate()`를 호출하면 `did not pass validation` 에러가 발생합니다.
  * **해결책:** macOS에서는 `Squirrel.Mac`을 우회합니다. `update:startDownload` 시 릴리스의 `*-mac.zip`을 임시 폴더로 스트리밍 다운로드(진행률 0~100%)하고 `latest-mac.yml`의 sha512로 검증한 뒤 `ditto`로 압축을 풀어 둡니다. `[재시작하여 적용]` 클릭 시 분리된 `/bin/sh` 스크립트가 앱 종료를 기다렸다가 현재 `.app`을 교체하고 `open`으로 재실행합니다. (Node `fetch`로 받은 파일은 quarantine 속성이 없어 Gatekeeper 경고가 없습니다.)
  * **보안 한계:** 서명 검증 없이 같은 GitHub 릴리스의 sha512만 비교하므로 릴리스 계정이 탈취되면 보호되지 않습니다. Developer ID 서명·공증을 도입하면 `Squirrel.Mac`으로 되돌리는 것을 검토합니다.
  * 설치 폴더에 쓰기 권한이 없으면 자동 교체 대신 릴리스 페이지를 엽니다.
* **플랫폼별 버튼 문구 분기:**
  * Windows 설치형은 업데이트 적용 시 내부적으로 NSIS 설치 프로그램이 구동되어 앱을 덮어씌우는 재설치 과정을 거치므로 `[재설치하여 적용]`으로 표기합니다.
  * macOS는 앱을 종료·교체·재실행하므로 `[재시작하여 적용]`으로 표기합니다.

### 🚨 4) 메인 윈도우 크기와 스크롤바 방지
* 메인 윈도우는 고정 크기 창(`resizable: false`)입니다.
* UI에 새로운 요소(토글 스위치, 힌트, 안내 문구 등)를 추가할 때는 반드시 메인 창의 높이(`mainWindow` height, 현재 580px)와 패딩/마진을 점검하여 불필요한 세로 스크롤바가 생기지 않도록 관리해야 합니다.

### 🚨 5) 이미지 기본 저장 경로
* **모든 플랫폼 (Windows, macOS):** 사용자 `Downloads` (`app.getPath('downloads')`) 폴더에 직접 저장. 사용자가 캡처 이미지를 직관적으로 찾아 사용할 수 있도록 일원화.

---

## 📜 4. 릴리스 히스토리 요약

* **v0.0.3**: 기본 전체화면/영역/창 캡처 및 캔버스 편집기, 트레이 연동.
* **v0.0.4**: 전면 한국어화, 저장 위치 경로 표시, 메인 창 높이 최적화.
* **v0.0.5**: 자동 업데이트 UI 안내 기능 추가 및 캡처 버튼별 모던 컬러 테마 적용.
* **v0.0.6**:
  * macOS `latest-mac.yml` 누락 해결 (`mac.target: ["dmg", "zip"]` 반영).
  * UI에 플랫폼별 태그(설치형/무설치/macOS) 표시.
* **v0.0.7**: 캡처 시 마우스 커서 포함 토글 옵션 및 시스템 트레이 연동 추가.
* **v0.0.8**:
  * Windows에서 실 마우스 위에 하얀 가짜 마우스가 덧그려지는 이중 커서 버그 제거.
  * `NativeImage`의 `scaleFactor` 중복 적용으로 인한 영역 캡처 좌표 잘림/밀림 문제 완전 해결.
* **v0.0.9**:
  * 에이전트 개발 지침 및 아키텍처, 과거 오류 및 주의사항을 총정리한 `AGENTS.md` 구축.
* **v0.0.10**:
  * Windows 업데이트 다운로드 완료 버튼 문구를 실제 동작에 부합하도록 `[재설치하여 적용]`으로 변경.
  * macOS를 무설치 모드에서 분리하여 인앱 자동 업데이트(백그라운드 다운로드, 진행률 표시, 재시작 적용) 정상 복원.
  * 업데이트 오류 시 최신 버전을 바로 다운로드할 수 있는 `[수동 다운로드]` 폴백 버튼 추가.
* **v0.0.11**:
  * macOS 캡처 이미지 저장 기본 경로를 `Pictures/ScreenCaptureApp`에서 `Downloads`(`app.getPath('downloads')`) 폴더로 변경.
* **v0.0.12**:
  * Windows에서도 캡처 이미지 저장 기본 경로를 `Downloads`(`app.getPath('downloads')`) 폴더로 일원화.
* **v0.0.13**:
  * 무조건 자동 업데이트 방지: `autoDownload = false`, `autoInstallOnAppQuit = false` 설정.
  * 새 버전 감지 시 "새 버전(vX.X.X)이 있습니다" 알림 노출 후 사용자가 `[업데이트 다운로드]` 버튼을 클릭해야 다운로드 개시.
* **v0.0.14**:
  * macOS `Squirrel.Mac`(`ShipIt`) 서명 검증 실패 에러 원천 해결: macOS 인앱 DMG 직접 스트리밍 다운로드(0~100% 진행률 표시) 및 자동 마운트(`shell.openPath`) 파이프라인 구축. 완료 시 `[DMG 열기]` 버튼 제공.
* **v0.0.15**:
  * 메인 창 세로 높이를 540px에서 580px로 확대하여 UI 여백 확보 및 불필요한 스크롤바 방지.
* **v0.0.16**: macOS 다운로드 스트림을 `pipeline`으로 보강(backpressure, 오류 전파, 불완전 파일 제거).
* **v0.0.18**: Windows 업데이트를 `quitAndInstall(true, true)`로 무음 설치 + 자동 재실행.
* **v0.0.19**: macOS를 DMG 드래그 방식에서 zip 다운로드 → 앱 번들 자동 교체 → 재실행 방식으로 변경.
* **v0.0.20**: macOS에서 커서 포함 캡처 시 실제 커서 색상이 유지되도록 `screencapture -C` 사용(기존 흰색 합성 커서 문제 해결).
* **v0.0.21**: 마우스 커서 포함 토글 설정을 `userData/settings.json`에 저장하여 재시작 후에도 유지.
* **v0.0.22**: Windows에서 커서가 캡처되지 않던 문제 수정(PowerShell로 실제 커서가 포함된 이미지 사용, 실패 시 원본 사용).
* **v0.0.23**: Windows 캡처 커서가 접근성 "포인터 크기" 설정보다 작게 찍히던 문제 수정(`CursorBaseSize`로 크기를 맞춰 `DrawIconEx` 호출).
* **v0.0.24**: Windows 커서 크기 계산에서 DPI 배율 이중 적용 제거(`CursorBaseSize`를 그대로 사용, 배율 125%에서 커 보이던 문제).
* **v0.0.25**: macOS 메뉴 막대(트레이) 아이콘을 파란 앱 아이콘 대신 흑백 템플릿 이미지(`public/trayTemplate.png`, `@2x`)로 교체해 메뉴 막대와 어울리게 변경.
* **v0.0.26**: 메인 창에 `[로그인 시 자동 실행]` 토글 추가(`app.setLoginItemSettings`, 실행 시 `--hidden`으로 창 없이 트레이로 시작). 포터블/개발 모드에서는 토글을 숨김.
* **v0.0.27**: 창 캡처 선택 목록에서 시스템 보조 창(`IME Indicator`, `Status`)을 제외(작업 관리자 등 일반 창은 유지).
* **v0.0.28**: Windows 창 캡처에서 작업 관리자 등 GPU 렌더링 창이 검게 찍히면 PowerShell `PrintWindow(PW_RENDERFULLCONTENT)`로 재캡처(실패 시 원본 유지).
* **v0.0.29**: 작업 관리자 검은 화면 보정 강화: 검은 화면 판정을 "밝은 픽셀 비율 1% 미만"으로 변경(흰 점 하나 때문에 보정이 건너뛰어지던 문제), `PrintWindow`가 실패하면 창을 앞으로 가져와 화면 영역을 잘라 찍는 2차 보정 추가.
* **v0.0.30**: 창 선택 목록에서도 작업 관리자 등 검게 나오는 미리보기를 같은 보정(PrintWindow → 화면 영역 캡처)으로 복구. 선택 창을 띄우기 전에 처리하며 최소화된 창은 복원하지 않음.
* **v0.0.31**: 리팩토링(동작 변경 없음): `main.ts`에서 PowerShell 스크립트/순수 로직/설정 모듈 분리, vitest 단위 테스트 22개 추가.
* **v0.0.32**: 용량 축소: `react`/`react-dom`을 devDependencies로 이동(Vite가 번들에 포함), `electronLanguages: [ko, en-US]`, `compression: maximum`. 맥 앱 299MB → 242MB, `app.asar` 11MB → 2.7MB.
* **v0.0.33**: 안정성·정리 개선: `updateApi.getInfo`에 `canAutoLaunch` 타입 추가, 전체화면 캡처 실패/조기 반환 시 버튼 고정 방지(`try/finally`), 창 직접 닫기 시 IPC 리스너/핸들러 정리(새 창 보호 가드 포함), 편집기 캔버스 바깥 드래그 종료 처리 및 텍스트 입력 중복 커밋·Esc 취소·한글 IME 조합 가드 추가, CI 워크플로우에 `npm run lint`·`npm test` 단계 추가, 미사용 템플릿 에셋(`src/assets/`, `public/icons.svg`)·개발 의존성(`icon-gen`, `sharp`)·구 작업 문서(`TASK.md`, `TASKS.md`) 제거.

---

## 🛠️ 5. 유용한 개발 명령어

```powershell
# 개발 서버 실행
npm run dev

# 단위 테스트
npm test

# 빌드 및 린트 검증
npm run build ; npm run lint

# Windows 로컬 인스톨러 빌드 테스트
npm run dist:win

# macOS 로컬 패키징 빌드 테스트
npm run dist:mac

# GitHub Actions 워크플로우 모니터링
gh run list --limit 3
gh run view <RUN_ID>
```
