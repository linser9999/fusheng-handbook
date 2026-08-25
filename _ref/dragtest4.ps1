# Click-dock test: drag to right edge -> click to dock -> click sliver to reveal -> click card to open main -> close main to tuck
param([int]$pidArg)
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public class Win4 {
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
[Win4]::SetProcessDPIAware() | Out-Null
$targetPid = [uint32]$pidArg
$script:wins = New-Object System.Collections.ArrayList
function Enum-Now {
  $script:wins.Clear()
  $cb = [Win4+EnumProc]{
    param($h, $l)
    $p = [uint32]0
    [Win4]::GetWindowThreadProcessId($h, [ref]$p) | Out-Null
    if ($p -eq $targetPid) {
      $r = New-Object Win4+RECT
      [Win4]::GetWindowRect($h, [ref]$r) | Out-Null
      $ex = [Win4]::GetWindowLongW($h, -20)
      $script:wins.Add([pscustomobject]@{ H=$h; L=$r.Left; T=$r.Top; R=$r.Right; B=$r.Bottom; Topmost=(($ex -band 8) -ne 0); Visible=[Win4]::IsWindowVisible($h) }) | Out-Null
    }
    return $true
  }
  [Win4]::EnumWindows($cb, [IntPtr]::Zero) | Out-Null
}
function Status {
  Enum-Now
  $m=$null; $w=$null; $best=0
  foreach ($x in $script:wins) {
    $a=($x.R-$x.L)*($x.B-$x.T)
    if ($x.Topmost -and $a -gt $best) { $w=$x; $best=$a }
    elseif ($null -eq $m -and -not $x.Topmost -and $a -gt 10000) { $m=$x }
  }
  Write-Output ("main visible=" + $m.Visible + " | widget visible=" + $w.Visible + " rect=" + $w.L + "," + $w.T + " " + $w.R + "," + $w.B)
  $script:found = @($m, $w)
}
function Click([int]$x, [int]$y) {
  [Win4]::SetCursorPos($x, $y) | Out-Null
  Start-Sleep -Milliseconds 300
  [Win4]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 120
  [Win4]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 800
}
function DragTo([int]$x1, [int]$y1, [int]$x2, [int]$y2) {
  [Win4]::SetCursorPos($x1, $y1) | Out-Null
  Start-Sleep -Milliseconds 400
  [Win4]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 250
  for ($i=1; $i -le 12; $i++) {
    $x = [int]($x1 + ($x2 - $x1) * $i / 12)
    $y = [int]($y1 + ($y2 - $y1) * $i / 12)
    [Win4]::SetCursorPos($x, $y) | Out-Null
    Start-Sleep -Milliseconds 60
  }
  Start-Sleep -Milliseconds 250
  [Win4]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 1200
}

$sw = [Win4]::GetSystemMetrics(0)
$sh = [Win4]::GetSystemMetrics(1)
Write-Output ("physical screen " + $sw + "x" + $sh)

Status
$m = $script:found[0]; $w = $script:found[1]
# close main so widget shows floating at startup position
if ($m.Visible) {
  [Win4]::PostMessageW($m.H, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null
  Start-Sleep -Milliseconds 2500
}
Status
$w = $script:found[1]
$scale = ($w.R - $w.L) / 1020.0
$gx = [int]($w.L + 510 * $scale); $gy = [int]($w.T + 210 * $scale)
Write-Output ("grab=" + $gx + "," + $gy + " scale=" + $scale)

# 1) drag card to right screen edge, release
DragTo $gx $gy ([int]($sw - 120 * $scale)) $gy
# 2) click once -> should DOCK right (hide to sliver)
Click ([int]($sw - 120 * $scale)) $gy
Write-Output "after click-to-dock:"
Status
$w = $script:found[1]
# 3) click the sliver strip (right edge, 60px wide) -> should reveal
Click ([int]($sw - 30)) ([int]($w.T + 210 * $scale))
Write-Output "after click sliver:"
Status
$w = $script:found[1]
# 4) click revealed card center -> toggle main (main opens, widget hides)
Click ([int]($w.L + 510 * $scale)) ([int]($w.T + 210 * $scale))
Write-Output "after click revealed card:"
Status
$m = $script:found[0]
# 5) close main -> widget returns tucked (docked sliver)
if ($m.Visible) {
  [Win4]::PostMessageW($m.H, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null
  Start-Sleep -Milliseconds 2500
  Write-Output "after close main:"
  Status
}
Write-Output "click-dock test done"
