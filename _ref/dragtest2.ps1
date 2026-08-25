# Drag test v2: enumerate windows by PID (no Chinese literals), physical coords, DPI aware
param([int]$pidArg)
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public class Win2 {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern int GetWindowLongW(IntPtr h, int idx);
  [DllImport("user32.dll")] public static extern bool PostMessageW(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint data, UIntPtr extra);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int idx);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  public struct RECT { public int Left, Top, Right, Bottom; }
}
"@
[Win2]::SetProcessDPIAware() | Out-Null

$script:wins = New-Object System.Collections.ArrayList
function Enum-Now {
  $script:wins.Clear()
  $cb = [Win2+EnumProc]{
    param($h, $l)
    $p = [uint32]0
    [Win2]::GetWindowThreadProcessId($h, [ref]$p) | Out-Null
    if ($p -eq $targetPid) {
      $r = New-Object Win2+RECT
      [Win2]::GetWindowRect($h, [ref]$r) | Out-Null
      $sb = New-Object System.Text.StringBuilder 256
      [Win2]::GetWindowTextW($h, $sb, 256) | Out-Null
      $ex = [Win2]::GetWindowLongW($h, -20)
      $script:wins.Add([pscustomobject]@{
        H=$h; L=$r.Left; T=$r.Top; R=$r.Right; B=$r.Bottom;
        Title=$sb.ToString(); Topmost=(($ex -band 8) -ne 0); Visible=[Win2]::IsWindowVisible($h)
      }) | Out-Null
    }
    return $true
  }
  [Win2]::EnumWindows($cb, [IntPtr]::Zero) | Out-Null
}

$targetPid = [uint32]$pidArg
$sw = [Win2]::GetSystemMetrics(0)   # physical width
$sh = [Win2]::GetSystemMetrics(1)   # physical height
Write-Output ("physical screen " + $sw + "x" + $sh)

Enum-Now
Write-Output ("windows of pid " + $targetPid + ": " + $script:wins.Count)
$main = $null; $widget = $null
$bestArea = 0
foreach ($w2 in $script:wins) {
  Write-Output ("  hwnd=" + $w2.H + " topmost=" + $w2.Topmost + " visible=" + $w2.Visible + " rect=" + $w2.L + "," + $w2.T + " " + $w2.R + "," + $w2.B + " title=[" + $w2.Title + "]")
  $area = ($w2.R - $w2.L) * ($w2.B - $w2.T)
  if ($w2.Topmost -and $area -gt $bestArea) { $widget = $w2; $bestArea = $area }
  elseif ($null -eq $main -and -not $w2.Topmost -and $area -gt 10000) { $main = $w2 }
}
if ($null -eq $main) { Write-Output "MAIN NOT FOUND"; exit 1 }
Write-Output ("closing main hwnd=" + $main.H)
[Win2]::PostMessageW($main.H, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null
Start-Sleep -Milliseconds 2500

# widget rect is unchanged by show; scale = physicalWidth / 1020 logical
$scale = ($widget.R - $widget.L) / 1020.0
$gx = [int]($widget.L + 510 * $scale)
$gy = [int]($widget.T + 210 * $scale)
Write-Output ("scale=" + $scale + " grab=" + $gx + "," + $gy)

# press card center, drag right until card right edge touches screen right edge
[Win2]::SetCursorPos($gx, $gy) | Out-Null
Start-Sleep -Milliseconds 500
[Win2]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 300
$tx = [int]($sw - 120 * $scale)   # cursor target: card right edge at screen edge
Write-Output ("drag target x=" + $tx)
for ($i=1; $i -le 14; $i++) {
  $x = [int]($gx + ($tx - $gx) * $i / 14)
  [Win2]::SetCursorPos($x, $gy) | Out-Null
  Start-Sleep -Milliseconds 60
}
Start-Sleep -Milliseconds 300
[Win2]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
Write-Output "released at right edge; waiting for dock..."
Start-Sleep -Milliseconds 4000

# hover test: move away, then onto sliver, then away
$cx = [int]($sw / 2); $cy = [int]($sh / 2)
[Win2]::SetCursorPos($cx, $cy) | Out-Null
Start-Sleep -Milliseconds 1500
[Win2]::SetCursorPos([int]($sw - 55 * $scale), $gy) | Out-Null
Start-Sleep -Milliseconds 1800
[Win2]::SetCursorPos($cx, $cy) | Out-Null
Start-Sleep -Milliseconds 2500
Write-Output "hover test done"
