
# ============================================
# LAN HTTPS Trust Setup (Built-in CA + Hosts)
# ============================================

# --- 0. Auto-elevate ---
if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Start-Process powershell -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`"" -Verb RunAs
    exit
}

# --- 1. Config ---
$ServerIP = "192.168.0.166"
$Domains = @(
    "teable.opsuse.linkto.lan",
    "minio-teable.opsuse.linkto.lan"
)

# --- 2. Embedded CA cert ---
$EmbeddedCertBase64 = 'LS0tLS1CRUdJTiBDRVJUSUZJQ0FURS0tLS0tCk1JSUZKVENDQXcyZ0F3SUJBZ0lVSDFBWk9ldlVPZ3VzY1hoMm9qalRPNEtMUENjd0RRWUpLb1pJaHZjTkFRRUwKQlFBd0lqRWdNQjRHQTFVRUF3d1hUR2x1YTFSdklGTlZVMFVnVEVGT0lGSnZiM1FnUTBFd0hoY05Nall3TmpBMgpNVFF5TmpVM1doY05Nell3TmpBek1UUXlOalUzV2pBaU1TQXdIZ1lEVlFRRERCZE1hVzVyVkc4Z1UxVlRSU0JNClFVNGdVbTl2ZENCRFFUQ0NBaUl3RFFZSktvWklodmNOQVFFQkJRQURnZ0lQQURDQ0Fnb0NnZ0lCQUxubWh2MWIKL0d3NUMrTHAwcXNiS2s3blpseVpWcXF2Q2tKMGdtWkszMTNrakFrRXZwSG05am5WWXdOUlZhd0tBOGI3ZUhWdQo3Y0wyaGRvTGpxcU9OMndNUkszSFcvVHh1bUlndytzbVJGc29FTVZqenQ4MGQwa2d5ZnRSczR6Q3JaUmR4RDB0CmN1MnNiS1Y4OG51aWd4cmVDNklFaDlRREw2MFZCL2d6ckVDazlmODYrSWRrRmdzenZma0dDcXdKUjNlUElmclYKRjV1ajBXRGtFamtsZ09nWXM1ZWN0K0JvZ0VTWDRKM0NuVW1tTzBLZytYN3ZFdmEydHc0Q2dLcHk1R3lVcjhmbgprQ0t4SE9oQjMrWXhONWluNDY5MXMveFZkR2kzL29TVmhmMWEwTFNiUWpWdXhqbjI0MENrZlRmakRaQ29iRFRnCjhtZ0l4YVhwVjh6Z0MxZDc3Y1hvU1ZCVHVLK2N2NkFNRjFYN0UzcW8xdFBwaXU2Qk1GK3MyMk9MQlR1T0F1dWMKRVMwZ3FzdEQrRE1tUWF0UXYxclNCUHQwcmtyWlk3Uk5LaDhuK0pGYWJ5RDNwMmVaWWdqK0R5RHFtZkFhUDJkaQpqanBKN0NUSTlTWWRUd3F3NzVycmNjTmFDVllkOHdBdzY1aVo4N3BJY3lsRXE0ZmUvZnJMQTFIeDN3dHErRHQ0CjhYK0doT3N6Ui9kNVVFdUNmSWwyR09VK01kWWZhV0tpUHVhdHAxbU4vbzZjd0hxbFR1S2pyekloSmZDOG1QcGEKSHZVSy8zcHlBR2wyR2xzSWdwcWxPMytlTlN6SFhFR0dqdmZKaG9oV3JrUE55aW9aN0JDbVVkdXVFSUwrUDF5aApXbjJzQWIzQnRjSytEcFhEcjMrTGVuWWxJQmxZMjE1dkp1bnZBZ01CQUFHalV6QlJNQjBHQTFVZERnUVdCQlQ3CjBnaXhiRUVPclFrbTdLZ3FCRytidnhxamJ6QWZCZ05WSFNNRUdEQVdnQlQ3MGdpeGJFRU9yUWttN0tncUJHK2IKdnhxamJ6QVBCZ05WSFJNQkFmOEVCVEFEQVFIL01BMEdDU3FHU0liM0RRRUJDd1VBQTRJQ0FRQ0tKVGVaZ3I2TwpnWi9jaGZISEYzNThpNCtsUys0MjFab1FVMXpnUFZxZE5BeXRKL3R2eFRid1lPRDh3eE5qQlFNNDEwb0hYSExiCmpwNHEyd1hjOVUzWCtZdE45NEpkWSs2ejlyNFhSMFZJRGQwM0szNVVvK01HT2NFblM0U29MRlhtMlQ0bE9RTkYKNkxSYmFRV0dhQ2lFamdQakFiS0NVbG9QcXUxM2Z3QXFlUXpNWlBRTjdUSHN4b3BEZGg0UmZVWmc2eHNob2ZNNAowQlRoZ1ZTa3RVeE9DTGpWbW92UXlaR2VwOCt1OFFqc0paU0xUc1g2VU0wc1Z5S1F0Z0h5WkM2dWI1TTV4d3NsCmY4Y3FXYkxvZ2R3MFloNE9EYjN4TkRvWlBXLy9IOTc2QXIybTRJS0hGbXZlKzVRc3l3MUx3WnMrWWkycW9vL1YKR3BpcTBlWTF0citWWkFkKzRHa1VKcWtPQ0VjTHhOYjlHOFJzSVdWeTJoODgxWklHNFBDTlVSd0ZPUEVyS2FCNwpjN3Arb3JSSzZUQlVsdEUxMnNYWE0vdVNsdkJmM0tjSnM2dUExREFmRTA1eWRJTFdqVjFONUdlR0QzTytaUjBHCjV4d3p0MlBWSHVBeVZPbi8yeVgwTUtBSjUxaWFaNHVpUGRQSGMvcFhUWU5Jd2h0ZG1xZnFReE9FaHBqSzB1MXUKdXJaQkhGS0dORU9RM2Q5cUFhaGV1Z1hJSjlhQ2RqOUEzL3l6VGsrV2hiQmtBT1B4NFl0SWV1K25jVDVGR2d3ZwpNZTdoN2prK214UWpYN2dVcXRLMWdaUFRSYnFFeXIyRjRmc1FEZ0hTbUp0RUxwRUxnVjFhTnRwUFh5cjJ1ci9FClQ0dFh3MkdEYjNnbTVyN01nZjhzMlBqaEIvTHJqVHBVTUE9PQotLS0tLUVORCBDRVJUSUZJQ0FURS0tLS0tCg=='

# --- 3. Decode cert (FIX: use Join-Path to avoid backslash issues) ---
$TempCert = Join-Path $env:TEMP "rootCA-lan.pem"
Write-Host "Decoding CA certificate..." -ForegroundColor Cyan

try {
    $CertBytes = [System.Convert]::FromBase64String($EmbeddedCertBase64)
    [System.IO.File]::WriteAllBytes($TempCert, $CertBytes)
    Write-Host "OK: Certificate decoded" -ForegroundColor Green
} catch {
    Write-Host "ERROR: Base64 decode failed: $_" -ForegroundColor Red
    pause
    exit 1
}

# --- 4. Import to Root store ---
Write-Host "Importing CA to system trust store..." -ForegroundColor Cyan
try {
    Import-Certificate -FilePath $TempCert -CertStoreLocation Cert:\LocalMachine\Root -ErrorAction Stop | Out-Null
    Write-Host "OK: CA imported to LocalMachine\Root" -ForegroundColor Green
} catch {
    Write-Host "ERROR: Import failed: $_" -ForegroundColor Red
    pause
    exit 1
}

# --- 5. Cleanup ---
Remove-Item $TempCert -Force -ErrorAction SilentlyContinue

# --- 6. Update hosts (deduplicate) ---
$HostsFile = Join-Path $env:SystemRoot "System32\drivers\etc\hosts"
Write-Host "Updating hosts file..." -ForegroundColor Cyan

$Lines = Get-Content $HostsFile -ErrorAction SilentlyContinue
$Filtered = $Lines | Where-Object {
    $Line = $_
    $Skip = $false
    foreach ($Domain in $Domains) {
        if ($Line -match "\s+$Domain(\s+|$)") {
            $Skip = $true
            break
        }
    }
    -not $Skip
}

$NewEntries = $Domains | ForEach-Object { "$ServerIP`t$_" }
$Output = ($Filtered + $NewEntries) -join "`r`n"
[System.IO.File]::WriteAllText($HostsFile, $Output + "`r`n", [System.Text.Encoding]::UTF8)

Write-Host "OK: hosts updated -> $ServerIP maps to $($Domains -join ', ')" -ForegroundColor Green

# --- 7. Flush DNS ---
ipconfig /flushdns | Out-Null
Write-Host "OK: DNS cache flushed" -ForegroundColor Green

# --- 8. Done ---
Write-Host ""
Write-Host "Please restart your browser (Chrome/Edge) to take effect." -ForegroundColor Yellow
pause
