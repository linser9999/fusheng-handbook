# Click test: click widget card -> main shows + widget hides; close main -> widget returns
param([int]$pidArg)
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public class WinC {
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
[WinC]::SetProcessDPIAware() | Out-Null
$targetPid = [uint32]$pidArg
$script:wins = New-Object System.Collections.ArrayList
function Enum-Now {
  $script:wins.Clear()
  $cb = [WinC+EnumProc]{
    param($h, $l)
    $p = [uint32]0
    [WinC]::GetWindowThreadProcessId($h, [ref]$p) | Out-Null
    if ($p -eq $targetPid) {
      $r = New-Object WinC+RECT
      [WinC]::GetWindowRect($h, [ref]$r) | Out-Null
      $ex = [WinC]::GetWindowLongW($h, -20)
      $script:wins.Add([pscustomobject]@{ H=$h; L=$r.Left; T=$r.Top; R=$r.Right; B=$r.Bottom; Topmost=(($ex -band 8) -ne 0); Visible=[WinC]::IsWindowVisible($h) }) | Out-Null
    }
    return $true
  }
  [WinC]::EnumWindows($cb, [IntPtr]::Zero) | Out-Null
}
function Status {
  Enum-Now
  $m=$null; $w=$null; $best=0
  foreach ($x in $script:wins) {
    $a=($x.R-$x.L)*($x.B-$x.T)
    if ($x.Topmost -and $a -gt $best) { $w=$x; $best=$a }
    elseif ($null -eq $m -and -not $x.Topmost -and $a -gt 10000) { $m=$x }
  }
  Write-Output ("main visible=" + $m.Visible + " widget visible=" + $w.Visible + " widget rect=" + $w.L + "," + $w.T + " " + $w.R + "," + $w.B)
  $script:found = @($m, $w)
}
Status
$m = $script:found[0]; $w = $script:found[1]
# hover onto top sliver to reveal, then click the card center
$gx = [int]($w.L + 510*1.5); $gy = [int]($w.T + 210*1.5)
[WinC]::SetCursorPos($gx, 30) | Out-Null
Start-Sleep -Milliseconds 1500
Status
$w = $script:found[1]
$gx = [int]($w.L + 510*1.5); $gy = [int]($w.T + 210*1.5)
[WinC]::SetCursorPos($gx, $gy) | Out-Null
Start-Sleep -Milliseconds 400
[WinC]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 120
[WinC]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 2000
Write-Output "after click card:"
Status
$m = $script:found[0]
if ($m.Visible) {
  [WinC]::PostMessageW($m.H, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null
  Start-Sleep -Milliseconds 2000
  Write-Output "after close main:"
  Status
}
Write-Output "click test done"
