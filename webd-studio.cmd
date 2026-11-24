@echo off
rem WebD 스튜디오를 연다. 더블클릭하거나 터미널에서 실행한다.
rem   webd-studio.cmd                 이 PC 브라우저로 목록을 연다
rem   webd-studio.cmd --lan           같은 와이파이의 폰·태블릿에서도 열리게(주소가 따로 나옴)
rem   webd-studio.cmd --port 47360    포트 고정
rem 프리셋 저장 폴더를 지정하려면 --lib "경로".
rem 닫으려면 이 창에서 Ctrl+C.
chcp 65001 >nul
setlocal
title WebD 스튜디오
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js를 찾지 못했습니다. Node 22 이상을 설치한 뒤 다시 실행하세요.
  pause
  exit /b 1
)
node "%~dp0scripts\studio.mjs" %*
if errorlevel 1 pause
endlocal
