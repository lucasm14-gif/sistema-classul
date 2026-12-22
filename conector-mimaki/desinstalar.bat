@echo off
rem Remove o Conector Mimaki deste usuario.
echo   Isto remove o Conector Mimaki deste computador. Para desistir, feche a janela.
pause
taskkill /f /im ConectorMimaki.exe >nul 2>&1
reg delete "HKCU\Software\Microsoft\Windows\CurrentVersion\Run" /v ConectorMimaki /f >nul 2>&1
ping -n 2 127.0.0.1 >nul
if exist "%LOCALAPPDATA%\ConectorMimaki\ConectorMimaki.exe" rmdir /s /q "%LOCALAPPDATA%\ConectorMimaki"
echo   Removido.
pause
