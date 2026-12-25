# AGENTS.md

이 문서는 **MyCap (ScreenCaptureApp)** 프로젝트의 개발 규칙, 아키텍처 원칙 및 과거에 겪었던 핵심 주의사항을 정리한 가이드입니다.  
프로젝트를 유지보수하거나 새 기능을 추가하는 모든 에이전트와 개발자는 작업 전 반드시 이 문서를 숙지해야 합니다.

---

## 📌 0. 대원칙 (Standing Instructions)

1. **기본 릴리스 푸시 자동 수행:**
   * 사용자의 명시적 요청: *"앞으로 다시 얘기하지 않으면 기본으로 릴리스 푸시까지 해줘."*
   * **적용 대상:** 코드 수정, 기능 구현, 버그 수정, 설정/하네스 변경이 완료된 작업 (읽기 전용 질의·리뷰·조사 작업에는 적용하지 않음).
   * 완료 시 아래 릴리스 프로세스까지 수행합니다:
     1) `npm run check` 및 `npm run test:smoke` 검증 (fail-fast: `typecheck` → `lint --deny-warnings` → `test` → `build` → Electron 스모크)
     2) 버전 패치 올림: `npm version patch --no-git-tag-version` (`package.json`과 `package-lock.json` 동시 갱신)
     3) `git status`로 의도치 않은 파일이 없는지 확인 후 변경 파일을 **명시적으로 스테이징** (`git add <file1> <file2> ...`, `git add .` 금지)
     4) Git 커밋 (`git commit -m "..."`)
     5) Git 태그 생성 (`git tag -a vX.X.X -m "Release vX.X.X"`)
     6) 원격 푸시 (`git push origin main` 및 `git push origin vX.X.X`)
     7) GitHub Actions 워크플로우 완료 및 릴리스 배포 확인 (`CI`와 `Build desktop installers` 모두 `gh run list --limit 5` / `gh run view <RUN_ID>`)
2. **문서 및 UI 한글화:**
   * README, UI 텍스트, 사용자 알림 메시지는 일관되게 깔끔한 한국어로 유지합니다.
3. **크로스 플랫폼 검증 명령:**
   * 셸 문법(`&&` / `;`) 차이로 인한 검증 누락을 막기 위해 로컬·CI 모두 `npm run check`를 단일 진입점으로 사용합니다.

---

## 🏗️ 1. 프로젝트 개요 및 기술 스택

* **앱 이름:** `ScreenCaptureApp` (리포지토리: `sungback/MyCap`)
* **플랫폼:** Windows 10/11, macOS (Apple Silicon arm64)
* **런타임 및 프레임워크:**
  * Node.js `>=22.12.0` (CI 기준 Node 24)
  * Electron 44+
  * React 19, TypeScript 6
  * Vite 8 (`vite-plugin-electron`, `vite-plugin-electron-renderer`)
  * Oxlint (`--deny-warnings`)
  * `electron-builder` 26 (패키징 및 배포)
  * `electron-updater` 6 (자동 업데이트)

---

## 🧩 2. 핵심 아키텍처 및 윈도우 구조

### 소스 및 CI 구성

| 파일 | 역할 |
| :--- | :--- |
| `shared/ipc.ts` | 메인·프리로드·렌더러가 공유하는 IPC 단일 계약 (`IPC_CHANNELS`, 페이로드·API 타입) |
| `electron/main.ts` | 얇은 앱 진입점: 단일 인스턴스, 메인 윈도우/트레이/단축키/생명주기 및 컨트롤러 연결 |
| `electron/capture.ts` | 캡처 파이프라인(전체화면/영역/창), 오버레이·피커·편집기 윈도우, PowerShell/커서 보정 |
| `electron/updater.ts` | 자동 업데이트 상태 머신, macOS zip 교체 스크립트, `update:*` IPC 핸들러 |
| `electron/preload.ts` | 렌더러에 노출하는 IPC API (`shared/ipc.ts` 타입 준수) |
| `electron/windows-scripts.ts` | Windows 전용 PowerShell 스크립트 상수 (커서 캡처, PrintWindow, 화면 영역 캡처) |
| `electron/windows-scripts.test.ts` | PowerShell 필수 구조 검증 및 Windows CI에서의 파서·내장 C# 컴파일 검증 |
| `electron/capture-utils.ts` | 순수 로직: 커서 캡처 전략, 물리 좌표 변환, 검은 화면 판정, 창 핸들 파싱, 창 목록 필터 |
| `electron/cursor-draw.ts` | 순수 로직: macOS 폴백용 합성 커서 그리기 |
| `electron/settings.ts` | `userData/settings.json` 읽기/쓰기 |
| `electron/update-utils.ts` | 순수 로직: macOS 업데이트 zip 선택 |
| `electron/invariants.test.ts` | §3 핵심 주의사항 및 패키지/IPC/보안(`contextIsolation`, `nodeIntegration`) 불변식 테스트 |
| `src/geometry.ts` | 렌더러 순수 로직: 사각형 정규화, 캔버스 좌표 매핑·클램프, 히스토리 상한 관리 |
| `electron/*.test.ts`, `src/*.test.ts`, `shared/*.test.ts` | vitest 단위 테스트 (`npm test`). Electron API를 쓰지 않는 모듈만 테스트 대상 |
| `scripts/smoke.mjs` | Playwright `_electron` 기반 스모크 테스트 (`npm run test:smoke`): preload/IPC·설정 영속화·메인 창 오버플로우·콘솔 에러 0건 |
| `.github/workflows/ci.yml` | PR/`main` 푸시 시 Windows/macOS 교차 `npm run check` + `npm run test:smoke` 검증 |
| `.github/workflows/build.yml` | `v*` 태그 푸시(및 수동 실행) 시 태그-버전 일치 검증, `check`/`test:smoke`, 패키징 빌드, GitHub Release 발행 |

* 새 로직은 가능하면 Electron/DOM 의존 없는 모듈로 만들고 테스트를 함께 추가합니다. (`vitest.config.ts`는 `vite.config.ts`의 electron 플러그인이 테스트 중 실행되지 않도록 분리되어 있습니다.)
* `electron/`과 `shared/` 안에서 상대 import는 `./foo.ts`처럼 확장자를 붙입니다. (`tsconfig.node.json`이 `nodenext`)
* IPC 채널·페이로드·API 변경은 반드시 `shared/ipc.ts`를 먼저 수정합니다. (`strict: true`, `typescript/no-explicit-any: error` 적용)

앱은 용도별로 독립된 4개의 Electron 윈도우로 구성됩니다:

| 윈도우 | 파일 | 역할 및 특이사항 |
| :--- | :--- | :--- |
| **메인 창 (`mainWindow`)** | `index.html` / `App.tsx` | 대시보드 및 단축키/옵션 안내. 창 닫기 시 종료되지 않고 백그라운드 트레이로 숨김 (`mainWindow.hide()`). 고정 크기 (440×580px). |
| **영역 선택 오버레이 (`overlayWindow`)** | `overlay.html` / `OverlaySelector.tsx` | 전체화면 무테두리 투명 창. 캡처된 데스크톱 배경 위에 드래그 박스로 사각형 영역을 선택. |
| **창 선택 피커 (`pickerWindow`)** | `picker.html` / `WindowPicker.tsx` | 열려 있는 다른 응용프로그램 창 목록 및 썸네일을 격자 형태로 표시하고 선택. |
| **캔버스 편집기 (`editorWindow`)** | `editor.html` / `EditorCanvas.tsx` | 캡처 완료된 이미지를 로드하여 화살표, 사각형, 텍스트, 블러 도구로 편집 후 클립보드 복사 및 저장. |

---

## ⚠️ 3. 핵심 주의사항 및 기술적 함정 (Gotchas)

> 핵심 불변식(macOS `dmg`/`zip` 타겟, Windows 합성 커서 금지, `createFromBitmap` `scaleFactor` 금지, 사용자 동의 업데이트 플래그, `contextIsolation`/`nodeIntegration` 보안 옵션)은 `electron/invariants.test.ts` 및 `electron/capture-utils.test.ts`에서, PowerShell/C# 구문은 Windows CI의 `electron/windows-scripts.test.ts`에서, 메인 창 스크롤바 방지와 IPC 왕복은 `scripts/smoke.mjs`에서 기계적으로 검증됩니다.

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

## 📜 4. 릴리스 히스토리

전체 릴리스 히스토리는 [CHANGELOG.md](./CHANGELOG.md) 또는 `git log`를 참고하세요.

---

## 🛠️ 5. 유용한 개발 명령어

```bash
# 개발 서버 실행
npm run dev

# 통합 검증 (typecheck + lint + test + build)
npm run check

# Electron 스모크 테스트 (빌드 후 실행)
npm run test:smoke

# 개별 검증
npm run typecheck
npm run lint
npm test
npm run build

# Windows / macOS 로컬 패키징 빌드 테스트
npm run dist:win
npm run dist:mac

# GitHub Actions 워크플로우 모니터링
gh run list --limit 5
gh run view <RUN_ID>
```
