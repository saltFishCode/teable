@echo off
setlocal

:: 检查管理员权限
net session >nul 2>&1
if %errorlevel% neq 0 (
    echo 需要管理员权限，正在提权...
    powershell -Command "Start-Process '%~f0' -Verb runAs"
    exit /b
)

:: 调用同目录的 PowerShell 脚本，自动绕过 ExecutionPolicy
set "PS1_FILE=%~dp0install-opsuse.ps1"

if not exist "%PS1_FILE%" (
    echo [错误] 找不到 %PS1_FILE%
    echo 请确保 .cmd 和 .ps1 放在同一文件夹
    pause
    exit /b 1
)

echo 正在执行 %PS1_FILE%...
powershell -NoProfile -ExecutionPolicy Bypass -File "%PS1_FILE%"

pause