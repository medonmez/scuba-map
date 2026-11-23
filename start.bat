@echo off
rem Scuba Map: yerel sunucuyu baslatir ve tarayicida acar.  Kullanim: start.bat [port]
cd /d "%~dp0"
where py >nul 2>nul && (py -3 tools\serve.py %* --open & goto :eof)
where python >nul 2>nul && (python tools\serve.py %* --open & goto :eof)
echo Python 3 gerekli: https://www.python.org/downloads/
pause
