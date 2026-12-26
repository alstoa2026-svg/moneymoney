# moneymoney

남은월급: 카드로 쓴 돈을 다음 월급에서 미리 빼서, 더 쓸 수 있는 돈을 보여주는 아이폰용 웹앱.

- 입력한 기록은 사용하는 기기 안에만 저장된다. 서버로 보내지 않는다.
- 빌드 과정 없이 GitHub Pages(main 브랜치, 루트)로 그대로 연다.
- 계산은 `core.js`, 화면은 `app.js`에 있다.
- 파일을 고치면 `sw.js`의 버전 이름도 올린다.
- 글꼴과 아이콘의 라이선스는 `THIRD-PARTY.txt`에 있다.
- 매일 알림은 `.github/workflows/reminder.yml`이 `scripts/push.mjs`로 보낸다. 앱 설정에서 만든 키를 저장소 비밀 값 `PUSH_KEY`에 넣어야 하며, 키는 코드에 올리지 않는다.
