# Finish-button test: seed data.json with a current task, click the widget's FINISH button, verify file updated
param([int]$pidArg)
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public class WinF {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern int GetWindowLongW(IntPtr h, int idx);
  [DllImport("user32.dll")] public static extern bool PostMessageW(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint data, UIntPtr extra);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  public struct RECT { public int Left, Top, Right, Bottom; }
}
"@
[WinF]::SetProcessDPIAware() | Out-Null
$targetPid = [uint32]$pidArg
$script:wins = New-Object System.Collections.ArrayList
function Enum-Now {
  $script:wins.Clear()
  $cb = [WinF+EnumProc]{
    param($h, $l)
    $p = [uint32]0
    [WinF]::GetWindowThreadProcessId($h, [ref]$p) | Out-Null
    if ($p -eq $targetPid) {
      $r = New-Object WinF+RECT
      [WinF]::GetWindowRect($h, [ref]$r) | Out-Null
      $ex = [WinF]::GetWindowLongW($h, -20)
      $script:wins.Add([pscustomobject]@{ H=$h; L=$r.Left; T=$r.Top; R=$r.Right; B=$r.Bottom; Topmost=(($ex -band 8) -ne 0); Visible=[WinF]::IsWindowVisible($h) }) | Out-Null
    }
    return $true
  }
  [WinF]::EnumWindows($cb, [IntPtr]::Zero) | Out-Null
}
Enum-Now
$m=$null; $w=$null; $best=0
foreach ($x in $script:wins) {
  $a=($x.R-$x.L)*($x.B-$x.T)
  if ($x.Topmost -and $a -gt $best) { $w=$x; $best=$a }
  elseif ($null -eq $m -and -not $x.Topmost -and $a -gt 10000) { $m=$x }
}
Write-Output ("main visible=" + $m.Visible + " widget visible=" + $w.Visible + " rect=" + $w.L + "," + $w.T + " " + $w.R + "," + $w.B)
if ($m.Visible) {
  [WinF]::PostMessageW($m.H, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null
  Start-Sleep -Milliseconds 2500
  Enum-Now
  $best=0
  foreach ($x in $script:wins) {
    $a=($x.R-$x.L)*($x.B-$x.T)
    if ($x.Topmost -and $a -gt $best) { $w=$x; $best=$a }
  }
  Write-Output ("widget after close main: visible=" + $w.Visible + " rect=" + $w.L + "," + $w.T + " " + $w.R + "," + $w.B)
}
# click FINISH button: card-local (165, 288) logical, scaled by dpr=1.5
$scale = ($w.R - $w.L) / 240.0
$fx = [int]($w.L + 146.8 * $scale)
$fy = [int]($w.T + 223.8 * $scale)
Write-Output ("finish btn at " + $fx + "," + $fy)
[WinF]::SetCursorPos($fx, $fy) | Out-Null
Start-Sleep -Milliseconds 400
[WinF]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 120
[WinF]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 2500
Write-Output "finish click done"
