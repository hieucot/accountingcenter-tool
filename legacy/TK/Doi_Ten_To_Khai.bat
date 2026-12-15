@echo off
cd /d "%~dp0"
python "%~dp0Tool_Doi_Ten_To_Khai.py"
if errorlevel 1 (
    echo.
    echo Co loi xay ra khi chay tool. Nhan phim bat ky de dong...
    pause >nul
)
