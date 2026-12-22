@echo off
rem WebD 스튜디오 홈을 브라우저로 연다. 더블클릭하거나 터미널에서 실행한다.
rem   webd-studio.cmd                  기본 라이브러리(~/.webd/studio)
rem   webd-studio.cmd "폴더"           그 폴더를 라이브러리로
rem   webd-studio.cmd --port 47360     포트 고정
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
node "%~dp0skills\webd-library\scripts\library.mjs" open %*
if errorlevel 1 pause
endlocal
