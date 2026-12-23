# SketchBoard

**여러 명이 함께 그리는 무료 화이트보드.** Sketch 시리즈 앱 중 하나입니다.

- **iOS 앱** (`mobile/`, Expo/React Native) — GitHub Actions가 빌드해서 TestFlight로 올립니다 (EAS 미사용)
- **Windows `.exe` / macOS `.pkg`** (`desktop/`, Electron) — GitHub Actions가 설치 파일을 만들어 Release에 붙입니다
- **릴레이 서버** (`server/`) — 인터넷으로 함께 그릴 때 쓰는 작은 Node 서버 (선택, 무료 호스팅 가능)
- **SketchTools 묶음 다운로드용** `sketchtool.json` — 고정된 다운로드 주소를 담은 매니페스트

디자인: Claude 톤의 베이지 배경 + 흰색 카드 + 오렌지 포인트. 사용자 친화적인 UI가 최우선입니다.

## 전부 무료
화이트보드 서비스에서 흔히 유료로 잠가 두는 기능을 모두 열어 뒀습니다.

| 기능 | SketchBoard |
|---|---|
| 보드 수 · 캔버스 크기 | 제한 없음 (끝없는 캔버스, 확대·축소·이동) |
| 최근 보드 | ✅ 그린 보드가 모두 자동 저장되고, 앱을 열면 최근 편집 순으로 미리보기와 함께 떠서 바로 이어서 작업 (이름 바꾸기·삭제) |
| 한글 문서 열기 | ✅ `hwp`(5.x) · `hwpx` 의 글자와 표를 보드로 가져와 그 위에 그리고 고치기 |
| 함께 그리기 | ✅ 실시간 동시 편집, 상대 커서·이름 표시 (최대 20명) |
| 도구 | 펜 · 형광펜 · 지우개 · 선 · 화살표 · 사각형 · 원 · 글자 · 메모지 |
| 되돌리기 / 다시 하기 | ✅ 내 작업만 되돌림 (다른 사람 그림은 안전) |
| 내보내기 | PNG · SVG · `.sketchboard` 파일 — 워터마크 없음 |
| 광고 · 로그인 · 구독 | 없음 |
| 오프라인 · 개인정보 | 혼자 그릴 때는 기기 안에서만. 함께 그릴 때도 방의 메모리에만 머물고 저장되지 않음 |

## 시작하기
- **혼자 그리기**: 앱을 열고 그리면 끝. 자동 저장되고, 다음에 열면 **최근 보드** 목록에서 이어서 그릴 수 있어요.
- **iPhone 화면**: 아래 탭 4개로 나뉘어요 — 홈(빠른 실행·최근 작업), 파일, 검색(도구·보드), 도구(그리기·함께·열기·내보내기).
- **한글 문서에 그리기**: **파일 열기** → `hwp`/`hwpx` 선택. 문서는 새 보드로 열리고 원본 파일은 바뀌지 않아요.
- **같이 그리기**: 데스크톱 앱 → **함께 그리기 → 방 열기** → 초대 주소를 친구에게. 자세한 방법은 [docs/COLLAB.md](docs/COLLAB.md).
- 단축키(데스크톱): `V` 이동 · `P` 펜 · `M` 형광펜 · `E` 지우개 · `L` 선 · `A` 화살표 · `R` 사각형 · `O` 원 · `T` 글자 · `N` 메모지 ·
  `Ctrl/⌘+Z` 되돌리기 · `Ctrl/⌘+Y` 다시 하기 · `Ctrl/⌘+S` 저장 · `Ctrl/⌘+O` 열기 · `Ctrl/⌘+B` 최근 보드 · `Ctrl/⌘+N` 새 보드 · `+`/`-` 확대·축소 · `F` 전체 보기 · 스페이스를 누른 채 끌면 이동

## 구조
```
shared/    보드 모델·충돌 해결·되돌리기·SVG 내보내기(board.js), 협업 클라이언트(sync.js), 릴레이(relay.js),
           한글 문서 읽기(hwp.js), 보드 보관함(library.js) — 원본
mobile/    iOS 앱 (Expo SDK 58, TypeScript, react-native-svg)
desktop/   Windows·macOS 앱 (Electron) + 공유 코드 테스트
server/    인터넷용 릴레이 서버 (Node, ws 하나)
scripts/   sync-shared.sh — shared/ 를 mobile·desktop·server 로 복사 (CI 가 동기화 여부를 검사)
docs/      TESTFLIGHT.md · SKETCHTOOLS.md · COLLAB.md
sketchtool.json   SketchTools 매니페스트
```

`shared/` 를 고쳤다면 `scripts/sync-shared.sh` 를 실행해 사본을 갱신하세요. 빠뜨리면 CI 가 실패합니다.

## 개발
```bash
# 공유 로직(보드·동기화·릴레이) 테스트 + 데스크톱
cd desktop && npm install && npm test && npm start

# 릴레이 서버
cd server && npm install && npm start

# iOS (macOS + Xcode 필요, 또는 Expo Go)
cd mobile && npm install && npm run typecheck && npm run ios
```

## 배포
| 대상 | 방법 | 문서 |
|---|---|---|
| iOS TestFlight | Actions → **TestFlight** → Run workflow (또는 `v*` 태그) | [docs/TESTFLIGHT.md](docs/TESTFLIGHT.md) |
| Windows `.exe` / macOS `.pkg` | Actions → **Desktop installers** (또는 `v*` 태그 → Release 에 자동 첨부) | [docs/SKETCHTOOLS.md](docs/SKETCHTOOLS.md) |
| 인터넷용 릴레이 | `server/` 를 Node 호스팅에 올리기 | [docs/COLLAB.md](docs/COLLAB.md) |

## 알려진 한계
- **iOS 앱은 실기기·시뮬레이터에서 실행해 보지 못했습니다** (개발 환경이 Linux). 확인한 것: 타입 검사, iOS JS 번들, `expo prebuild` 통과.
  첫 TestFlight 빌드가 첫 실기기 테스트입니다. (iPhone 의 필기 느낌·핀치 동작은 실기기에서 다듬어야 할 수 있어요.)
- **데스크톱 앱은 Linux 에서 패키징·실행해 확인**했습니다: 실제 Electron 창에서 그리기, 방 열기, 외부 클라이언트와의 양방향 동기화까지 점검.
  Windows `.exe` / macOS `.pkg` 는 첫 Actions 빌드가 첫 확인입니다.
- 공유 로직(보드 모델·되돌리기·동기화·릴레이)은 단위·통합 테스트 30개가 CI 에서 돕니다.
- 방을 **여는** 것은 데스크톱 앱(같은 Wi-Fi) 또는 릴레이 서버만 가능합니다. iPhone 은 참가만 됩니다.
- 한글 문서는 **글자와 표만** 가져옵니다. 그림·글꼴·색·머리말/꼬리말, 자동으로 매겨지는 문단 번호·글머리표는 가져오지 않고, 쪽 나눔은 원본과 다를 수 있습니다.
  암호 문서·배포용 문서·한글 97 이하 파일은 열 수 없고, `hwp`/`hwpx` 로 저장하는 기능은 없습니다. 아주 긴 문서는 앞부분만 가져옵니다.
  파서는 다른 구현(`@rhwp/core`)이 만든 파일로 검증했고, 한컴오피스가 직접 저장한 파일로는 아직 확인하지 못했습니다.
- 이미지 삽입·선택/이동/크기 조절·도형 채우기는 아직 없습니다 (지우개로 지우고 다시 그리는 방식).
- 데스크톱 설치 파일은 코드 서명이 되어 있지 않아 Windows SmartScreen / macOS Gatekeeper 경고가 뜹니다.
