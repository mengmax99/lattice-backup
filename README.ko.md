# Lattice Backup

**로컬 우선, 검증 가능, 감사 가능한 다중 대상 파일 백업.**

작성자: [Max-Zzz](https://github.com/mengmax99)

**언어:** [简体中文](README.md) · [English](README.en.md) · [Français](README.fr.md) · [Русский](README.ru.md) · 한국어 · [العربية](README.ar.md)

> [!WARNING]
> Lattice Backup은 활발히 개발 중이며 전체 테스트를 완료하지 않았습니다. 버그
> 또는 데이터 손실 위험이 있을 수 있습니다. 유일한 백업으로 사용하지 말고
> 독립적인 사본을 보관하며 복원을 직접 확인하세요.

> 상태: **Development Preview**. macOS와 Linux는 아직 플랫폼별 릴리스 검증이
> 필요합니다.

## 소개

Lattice Backup은 Windows, macOS 및 Linux용 로컬 백업 애플리케이션입니다.
중복 콘텐츠 검색, 선택적 암호화 해시 검증, 대용량 파일의 안정적인 전송,
증분 스냅샷, 미디어 인식 보고서 및 다중 대상 백업에 중점을 둡니다.

[인터페이스 스크린샷 보기](README.md#界面预览).

## 주요 기능

- 파일 크기 사전 필터와 MD5, SHA-1 또는 SHA-256 기반 중복 검사.
- 여러 대상에 동시에 백업하고 대상별로 독립 검증.
- 로컬, 이동식 및 네트워크 저장소에 맞춘 스트림과 버퍼 자동 조정.
- 대용량 파일 스트리밍, 이어받기, 256MB 체크포인트 및 자동 재시도.
- 동일 볼륨 하드 링크를 활용하는 불변 증분 스냅샷.
- 기본 SFTP, 명시적/암시적 FTPS 및 일반 FTP 클라이언트.
- 운영 체제 자격 증명 보관소에만 저장되는 원격 비밀번호.
- HTML, A4 가로 PDF, Excel, JSON 및 CSV 보고서.
- 내장 FFmpeg/FFprobe 미디어 분석, 정지 화면 및 5/10프레임 연속 캡처.
- 6개 언어 UI 및 보고서, 아랍어 RTL 지원.
- 서명된 업데이트 확인 기능 내장; 업데이트 서버는 릴리스 빌드 시 구성됩니다
  (구성되지 않은 빌드는 안내를 표시합니다).

## 플랫폼

| 플랫폼 / 프로토콜 | 상태 |
| --- | --- |
| Windows 10 / 11 | 주요 테스트 플랫폼 |
| macOS | 소스 빌드, 실험적 |
| Linux | 소스 빌드, 실험적 |
| SMB 2/3, UNC, 매핑 드라이브 | 운영 체제 탑재 사용 |
| macOS Finder 마운트, Linux GVFS | 지원됨 |
| AFP, NFS, WebDAV | 운영 체제 탑재 사용 |
| SFTP, FTPS, FTP | 기본 클라이언트, FTP는 암호화되지 않음 |
| Baidu, Quark, 115, Aliyun Drive | 로컬 동기화 폴더를 통해서만 지원 |

## 빌드

```bash
npm ci
npm run prepare:media
npm run app
```

릴리스 스크립트는 `scripts/`에 있습니다. [UPDATES.md](docs/UPDATES.md),
[UPGRADING.md](docs/UPGRADING.md), [SECURITY.md](SECURITY.md)를 참고하십시오.

## 오픈 소스 감사

이 프로젝트는 타사 코드의 저작권을 주장하지 않습니다. Tauri, React, Rust 및
기타 공개 오픈 소스 프로젝트를 기반으로 합니다. `genpdf`, FFmpeg/FFprobe,
번들 글꼴과 종속 항목의 저자 및 라이선스는
[ACKNOWLEDGEMENTS.md](ACKNOWLEDGEMENTS.md)와
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)에 명시되어 있습니다.

## 후원

자발적 후원은 개발과 크로스 플랫폼 테스트를 지원합니다. WeChat Pay와 Alipay
QR 코드, 향후 Afdian 페이지 및 보안 안내는 [SPONSOR.md](SPONSOR.md)에서 확인할
수 있습니다. 후원은 상용 라이선스를 의미하지 않습니다.

데이터 처리: [PRIVACY.md](PRIVACY.md).

## 라이선스

AGPL-3.0-or-later. AGPL을 준수할 수 없는 조직은
[상용 라이선스](COMMERCIAL_LICENSE.md)를 요청할 수 있습니다. 타사 구성 요소는
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)를 참고하십시오.
