@echo off
title Impulse Social
cd /d "%~dp0"
if not exist node_modules (
  echo Instalando dependencias pela primeira vez...
  call npm install --legacy-peer-deps
)
if not exist .next (
  echo Preparando a plataforma...
  call npm run build
)
start "" http://localhost:3000
echo.
echo Impulse Social rodando em http://localhost:3000
echo Pode fechar esta janela quando terminar de programar: os posts agendados
echo sao publicados pelo despertador na nuvem, com o PC ligado ou nao.
echo.
call npm run start
