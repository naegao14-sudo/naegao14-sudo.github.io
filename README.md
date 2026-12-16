# 이음진학 v4 — 정적 사이트 + Supabase 로그인·자동 저장

## 파일 구성 (8개)
- `index.html` — 전체 화면·계산기·분석·코치·로그인 UI (head에 구글 애드센스 `ca-pub-4233388382732822`)
- `calc.js` — 2027학년도 17개 시·도 계산 엔진
- `supabase-config.js` — Supabase URL 및 공개 anon/publishable key
- `app-backend.js` — Gmail 인증 링크 가입, 아이디 로그인, 자동 저장
- `supabase-schema.sql` — profiles, username RPC, student_data 및 RLS
- `privacy.html` — 개인정보 안내
- `ads.txt` — 애드센스 게시자 확인 파일 (`google.com, pub-4233388382732822, DIRECT, f08c47fec0942fa0`)
- `README.md` — 설치 안내

## GitHub 업로드
- 루트 사이트 저장소 `naegao14-sudo/naegao14-sudo.github.io` (main / root) → **https://naegao14-sudo.github.io/**
- 같은 파일을 `naegao14-sudo/ieum-jinhak` (main / root)에도 두면 **https://naegao14-sudo.github.io/ieum-jinhak/** 에서도 열립니다.
- 애드센스는 도메인 루트의 `https://naegao14-sudo.github.io/ads.txt` 파일을 확인하므로 루트 저장소에 `ads.txt`가 있어야 합니다.

## 구글 애드센스
- `index.html` head에 `<meta name="google-adsense-account" content="ca-pub-4233388382732822">`와 `adsbygoogle.js?client=ca-pub-4233388382732822` 스크립트를 넣었습니다.
- 광고 게재는 애드센스 사이트 심사 승인 후 광고 단위(또는 자동 광고)를 켜야 시작됩니다.

## Supabase 설정
1. SQL Editor에서 `supabase-schema.sql` 전체를 실행합니다.
2. `supabase-config.js`의 URL과 공개 publishable key를 설정합니다. `service_role`/secret key는 브라우저 파일에 넣지 않습니다.
3. Authentication → Sign In / Providers → Email provider를 켜고 Confirm email을 활성화합니다.
4. URL Configuration의 Site URL은 `https://naegao14-sudo.github.io/`, Redirect URLs에는 `https://naegao14-sudo.github.io/**`, `https://naegao14-sudo.github.io/ieum-jinhak/**`를 등록합니다.

## 로그인·회원가입 흐름 (v4)
- 상단 **로그인** 탭 안에 `로그인` | `회원가입` 서브 탭이 있습니다.
- **로그인**: 아이디 + 비밀번호. 아래 `로그인 유지` 체크로 세션 보관 위치를 바꿉니다(체크 시 `localStorage`에 저장해 브라우저를 닫아도 유지, 해제 시 `sessionStorage`에만 두어 탭을 닫으면 로그아웃).
- **회원가입**: 아이디(중복 확인) → Gmail 주소 → 비밀번호(8자 이상) → **비밀번호 확인** → `인증 메일 보내기`. 두 비밀번호가 다르면 입력 중 바로 `비밀번호가 일치하지 않습니다.`가 표시되고, 제출해도 다음 단계(회원가입 요청)로 넘어가지 않습니다.
  - `supabase.auth.signUp(...)`으로 Gmail 인증 메일을 보냅니다. (`emailRedirectTo`는 현재 사이트 주소)
  - 인증은 implicit 플로우(`flowType: 'implicit'`)로 동작합니다. Gmail에 도착한 인증 링크를 어느 창(같은 브라우저, 새 탭, Gmail 인앱 브라우저)에서 열어도 이메일 인증이 즉시 완료됩니다.
  - 링크가 열린 창은 `#access_token=...`으로 이 사이트에 돌아오며 `인증` 탭으로 이동해 `"이메일 인증이 완료되었습니다! 바로 이용하시거나 원래 창에서 로그인해 주세요."`를 표시하고 주소창을 정리합니다.
  - 가입을 요청한 원래 창은 `ieum_email_for_username` RPC를 2.5초 간격(최대 10분)으로 폴링해 인증 완료를 감지하면 `로그인` 서브 탭으로 자동 전환하고, 아이디를 채운 뒤 `"이메일 인증이 완료되었습니다! 로그인하시면 바로 사용하실 수 있습니다."`를 표시합니다. `인증 완료 확인` 버튼으로 수동 확인도 가능합니다.
  - `인증 메일 다시 받기`는 `supabase.auth.resend({ type: 'signup', email })`을 호출합니다.
  - 인증 완료 후에는 아이디+비밀번호로 로그인할 수 있습니다.
- 참고: Supabase 무료 플랜(2026-06-03 이후 생성 프로젝트)은 기본 메일 서버 사용 시 이메일 템플릿 편집이 제한됩니다. 기본 Confirm signup 템플릿(인증 링크)을 그대로 사용합니다.

## 첫 화면
- 처음 접속하면 시·도가 선택되지 않은 빈 상태입니다(`시·도를 선택하세요`). 계산기 입력칸·목표 시뮬레이터·지역별 요점 카드는 `먼저 시·도를 선택해 주세요.` 안내로 시작하고, 시·도를 고르면 그 지역 기준으로 열립니다. 입력 기본값(출결·봉사 0 등)도 비워 둡니다.
- 저장된 데이터가 있으면 그 시·도와 입력값으로 복원됩니다.

## 자동 저장
- 로그인하면 입력·수정 내용(가내신 입력, 내신 분석 과목, 목표 점수/남은 학기)이 약 0.9초 디바운스로 `student_data`에 자동 저장됩니다(상태 표시: `자동 저장됨 · 시각`).
- 다시 로그인하면 저장된 내용을 불러와 입력 화면과 결과를 복원합니다.
- RLS는 `student_data.user_id = auth.uid()`로 본인 행만 허용합니다.

### 보안 주의
아이디 로그인을 위해 `ieum_email_for_username` RPC가 아이디에 해당하는 이메일을 반환합니다. 공개 서비스에서는 아이디 열거·이메일 노출 위험이 있으므로 요청 제한, Supabase Auth 보안 설정, CAPTCHA 검토가 필요합니다. anon/publishable key는 공개 가능하지만 RLS를 반드시 유지하세요.

## 작동 범위와 주의
정적 페이지 자체에는 서버가 없습니다. 인증과 계정 자동 저장에만 Supabase를 사용합니다. 모든 계산은 참고용이며 실제 산출은 해당 교육청의 공식 계획과 학교생활기록부가 우선합니다.
