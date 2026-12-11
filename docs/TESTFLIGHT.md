# TestFlight 배포 (GitHub Actions)

EAS(Expo 클라우드 빌드)는 쓰지 않습니다. `.github/workflows/testflight.yml` 이 macOS 러너에서
`expo prebuild` → `pod install` → `xcodebuild archive` → 업로드까지 모두 수행합니다.
서명(인증서·프로비저닝)은 **App Store Connect API 키**로 Xcode 가 자동 관리하므로 인증서 파일을 직접 만들 필요가 없습니다.
구성은 SketchPDF 의 TestFlight 워크플로와 같습니다.

## 1) 먼저 필요한 것 (본인)
- Apple Developer Program 가입 (연 $99)
- App Store Connect → **앱 → ＋ 신규 앱**: 번들 ID `com.bravekoon.sketchboard`, 이름 `SketchBoard`, 기본 언어 한국어.
  (이미 쓰이는 번들 ID 면 `mobile/app.json` 의 `ios.bundleIdentifier` 를 바꾸세요. *API 키는 앱 레코드를 대신 만들어 주지 않습니다.*)

## 2) GitHub Secrets 4개 (본인)
| Secret | 값 | 어디서 |
|---|---|---|
| `ASC_KEY_ID` | API 키 ID (10자리) | App Store Connect → 사용자 및 액세스 → 통합 → App Store Connect API |
| `ASC_ISSUER_ID` | Issuer ID (UUID) | 같은 페이지 맨 위 |
| `ASC_KEY_P8` | `.p8` 파일 **전체 텍스트** (`BEGIN`/`END` 줄 포함) | 같은 페이지에서 키 생성 (다운로드는 한 번만 가능) |
| `APPLE_TEAM_ID` | Team ID (10자리) | developer.apple.com/account → 멤버십 세부 정보 |

API 키 권한은 **관리자(Admin)** 로 하세요 (자동 서명이 배포 인증서를 대신 만들려면 필요). 이 값들은 채팅·이슈·커밋에 붙여 넣지 마세요.
등록: 저장소 → Settings → Secrets and variables → Actions → New repository secret.

## 3) 실행
- Actions → **TestFlight** → Run workflow, 또는
- `git tag v0.1.0 && git push origin v0.1.0` (같은 태그가 데스크톱 설치 파일 Release 도 만듭니다)

빌드 번호는 `github.run_number` 로 자동 증가합니다. 업로드 후 App Store Connect 처리에 10~30분이 걸리고, 이후 TestFlight 에서 테스터를 초대하면 됩니다.

## 비용·주의
- macOS 러너는 분당 요금이 Linux 의 10배입니다. 그래서 푸시마다가 아니라 **수동 실행/태그에서만** 돕니다.
- 러너 이미지는 `macos-26`(최신 Xcode). 계정에서 안 잡히면 저장소 **Variables** 에 `MAC_RUNNER`(예: `macos-15`)를 추가하세요.
- 실패하면 실행 화면의 `xcode-logs` 아티팩트에 로그가 남습니다.
- 이 워크플로는 Linux 개발 환경에서 **실행해 보지 못했습니다.** 단계는 SketchPDF 에서 쓰는 것과 같고 `expo prebuild`(스킴 `SketchBoard` 생성, 로컬 네트워크 권한 문구·알파 없는 아이콘 반영)까지는 확인했지만, 첫 실행에서 서명·Pod 단계가 실패할 수 있으니 로그를 보고 알려 주세요.
