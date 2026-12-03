@echo off
cd /d "%~dp0"
git pull
call npm install --legacy-peer-deps
call npm run build
echo Atualizado! Agora abra o iniciar.bat
pause
