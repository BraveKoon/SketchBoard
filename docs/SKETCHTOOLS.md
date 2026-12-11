# SketchTools 묶음 · 다운로드

## 설치 파일 만들기
`.github/workflows/desktop.yml` ("Desktop installers")가 두 설치 파일을 만듭니다.

| 플랫폼 | 파일 | 만드는 곳 |
|---|---|---|
| Windows | `SketchBoard-Setup.exe` (NSIS, x64, 설치 경로 선택 가능) | `windows-latest` |
| macOS | `SketchBoard.pkg` (Apple Silicon + Intel 유니버설) | `macos-latest` |

- **수동 실행**: Actions → Desktop installers → Run workflow → 실행 화면 맨 아래 *Artifacts* 에서 받기
- **릴리스**: `git tag v0.1.0 && git push origin v0.1.0` → 두 파일이 GitHub Release 에 같은 이름으로 첨부됩니다.
  태그 번호가 앱 버전이 됩니다.

파일 이름이 항상 같아서 아래 주소는 최신 릴리스를 가리킵니다.
- https://github.com/BraveKoon/SketchBoard/releases/latest/download/SketchBoard-Setup.exe
- https://github.com/BraveKoon/SketchBoard/releases/latest/download/SketchBoard.pkg

## SketchTools 에서 가져가기
저장소 루트의 [`sketchtool.json`](../sketchtool.json) 이 앱 정보(이름·설명·테마 색·아이콘)와 위 다운로드 주소를 담은 매니페스트입니다.
SketchTools 쪽에서 이 파일을 읽어 카드·다운로드 버튼을 만들면 됩니다. (이 파일 형식은 SketchTools 저장소가 비어 있어 기존 규격을 확인할 수 없었기 때문에
임시로 정한 것입니다. SketchTools 에 규격이 생기면 키 이름만 맞춰 주세요.)

## 서명 (선택)
기본 설치 파일은 **코드 서명이 없어** 처음 실행할 때 경고가 뜹니다.
- Windows: SmartScreen "추가 정보 → 실행"
- macOS: `.pkg` 우클릭 → 열기 (또는 시스템 설정 → 개인정보 보호 및 보안 → "그래도 열기")

서명하려면 Apple Developer ID 인증서(Installer/Application)와 Windows 코드 서명 인증서를 GitHub Secrets 로 넣고
워크플로의 `CSC_IDENTITY_AUTO_DISCOVERY: 'false'` 를 풀면 electron-builder 가 사용합니다.
