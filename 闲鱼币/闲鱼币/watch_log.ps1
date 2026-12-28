# Phone runtime log -> VS Code terminal (live tail)
# The AutoJs6 script appends each log line to a file on the phone.
# This script reads that file by byte offset over adb and prints new bytes live.
# NOTE: keep this file pure ASCII. Windows PowerShell 5.1 parses UTF-8-without-BOM
# scripts with the system code page, so non-ASCII comments break the parser.
# The log CONTENT is UTF-8 and is decoded explicitly below.
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File watch_log.ps1
# Quit : Ctrl+C

$ErrorActionPreference = "Continue"

try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}
try { $OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}

$RemoteMain = "/sdcard/Download/xianyu_run.log"
$RemoteAlt  = "/sdcard/xianyu_run.log"
$PollMs     = 300
$TmpFile    = Join-Path $env:TEMP ("xianyu_log_" + $PID + ".bin")

$StdOut = [Console]::OpenStandardOutput()

function Write-Ascii([string]$s) {
    $b = [System.Text.Encoding]::ASCII.GetBytes($s + "`r`n")
    $StdOut.Write($b, 0, $b.Length)
    $StdOut.Flush()
}

Write-Ascii "========================================================"
Write-Ascii "  Phone runtime log live sync (Ctrl+C to quit)"
Write-Ascii "  remote file : $RemoteMain"
Write-Ascii "  fallback    : $RemoteAlt"
Write-Ascii "========================================================"

function Resolve-LogFile {
    try {
        $r = (& adb shell "if [ -f '$RemoteMain' ]; then echo '$RemoteMain'; elif [ -f '$RemoteAlt' ]; then echo '$RemoteAlt'; fi" | Out-String).Trim()
        if ($r) { return $r }
    } catch {}
    return $RemoteMain
}

$curFile = Resolve-LogFile
$offset  = 0
$idle    = 0

while ($true) {
    try {
        $sizeTxt = (& adb shell "stat -c %s '$curFile' 2>/dev/null" | Out-String).Trim()
        $size = 0
        if (-not [int]::TryParse($sizeTxt, [ref]$size)) { $size = 0 }

        if ($size -lt $offset) { $offset = 0 }

        if ($size -gt $offset) {
            # tail -c +N prints from byte N; redirect through cmd so raw UTF-8
            # bytes are preserved and not re-decoded by PowerShell.
            $cmdLine = "adb exec-out tail -c +$($offset + 1) `"$curFile`" > `"$TmpFile`" 2>nul"
            & cmd /c $cmdLine
            if (Test-Path $TmpFile) {
                $bytes = [System.IO.File]::ReadAllBytes($TmpFile)
                if ($bytes.Length -gt 0) {
                    # copy bytes verbatim -> no mojibake in the terminal
                    $StdOut.Write($bytes, 0, $bytes.Length)
                    $StdOut.Flush()
                    $idle = 0
                    $offset += $bytes.Length
                }
            }
        } else {
            $idle++
            if ($idle -eq 20) {
                $f = Resolve-LogFile
                if ($f -ne $curFile) {
                    Write-Ascii "[watcher] log file switched: $curFile -> $f"
                    $curFile = $f
                    $offset = 0
                }
            }
        }
    } catch {
        Write-Ascii ("[watcher] " + $_.Exception.Message)
    }
    Start-Sleep -Milliseconds $PollMs
}
