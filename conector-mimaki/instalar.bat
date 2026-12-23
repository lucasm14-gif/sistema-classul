@echo off
rem Instala o driver USB da Mimaki, se faltar, e o Conector Mimaki para o usuario atual.
setlocal
set "ORIGEM=%~dp0"
set "DESTINO=%LOCALAPPDATA%\ConectorMimaki"
echo.
echo   Conector Mimaki - sistema Classul
echo   Nao instale durante uma impressao.
echo.
if not exist "%ORIGEM%gs\gswin64c.exe" (echo   Extraia o zip inteiro para uma pasta antes de instalar.& pause & exit /b 1)
if not exist "%ORIGEM%dados\dados.bin" (echo   Extraia o zip inteiro para uma pasta antes de instalar.& pause & exit /b 1)
pause

rem Driver: procura o arquivo do Windows ou o programa na lista de instalados.
if exist "%SystemRoot%\System32\drivers\mkusb20d.sys" goto conector
set "LISTA=%TEMP%\mimaki-programas.txt"
reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall" /s >"%LISTA%" 2>nul
reg query "HKLM\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall" /s >>"%LISTA%" 2>nul
findstr /c:"Mimaki Driver" /c:"Mimaki Device Driver" "%LISTA%" >nul
if not errorlevel 1 goto conector
echo.
echo   Este computador ainda nao tem o driver USB da Mimaki.
echo   TIRE O CABO USB da maquina deste computador antes de continuar.
echo.
pause
powershell -NoProfile -ExecutionPolicy Bypass -File "%ORIGEM%driver.ps1"
if errorlevel 1 (pause & exit /b 1)
set "NOVO=1"

:conector
set "C="
for %%V in (v4.0.30319 v3.5) do if not defined C if exist "%SystemRoot%\Microsoft.NET\Framework64\%%V\csc.exe" set "C=%SystemRoot%\Microsoft.NET\Framework64\%%V\csc.exe"
if not defined C (echo   Este Windows nao tem o .NET de 64 bits. Tire um print.& pause & exit /b 1)
taskkill /f /im ConectorMimaki.exe >nul 2>&1
ping -n 2 127.0.0.1 >nul
xcopy "%ORIGEM%gs" "%DESTINO%\gs\" /e /i /y /q >nul
if errorlevel 1 (echo   Nao consegui copiar os arquivos. Tire um print.& pause & exit /b 1)
xcopy "%ORIGEM%dados" "%DESTINO%\dados\" /e /i /y /q >nul
if errorlevel 1 (echo   Nao consegui copiar os arquivos. Tire um print.& pause & exit /b 1)
"%C%" /nologo /optimize /target:winexe /platform:x64 /r:System.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll "/out:%DESTINO%\ConectorMimaki.exe" "%ORIGEM%Conector.cs"
if errorlevel 1 (echo   Erro ao montar o conector. Tire um print.& pause & exit /b 1)
reg add "HKCU\Software\Microsoft\Windows\CurrentVersion\Run" /v ConectorMimaki /t REG_SZ /d "\"%DESTINO%\ConectorMimaki.exe\"" /f >nul
start "" "%DESTINO%\ConectorMimaki.exe"
echo.
echo   Pronto! O conector ja esta ligado e abre sozinho com o Windows.
if defined NOVO echo   Agora ligue o cabo USB. Se a maquina nao aparecer, reinicie o computador com o cabo ligado.
echo   Volte para a aba Mimaki do sistema Classul.
echo.
pause
