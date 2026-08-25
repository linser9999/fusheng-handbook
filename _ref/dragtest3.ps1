# Drag test v3: drag widget card UP to the OS-clamped top (y=0), expect DOCK top
param([int]$pidArg)
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public class Win3 {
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
[Win3]::SetProcessDPIAware() | Out-Null

$script:wins = New-Object System.Collections.ArrayList
$targetPid = [uint32]$pidArg
function Enum-Now {
  $script:wins.Clear()
  $cb = [Win3+EnumProc]{
    param($h, $l)
    $p = [uint32]0
    [Win3]::GetWindowThreadProcessId($h, [ref]$p) | Out-Null
    if ($p -eq $targetPid) {
      $r = New-Object Win3+RECT
      [Win3]::GetWindowRect($h, [ref]$r) | Out-Null
      $sb = New-Object System.Text.StringBuilder 256
      [Win3]::GetWindowTextW($h, $sb, 256) | Out-Null
      $ex = [Win3]::GetWindowLongW($h, -20)
      $script:wins.Add([pscustomobject]@{
        H=$h; L=$r.Left; T=$r.Top; R=$r.Right; B=$r.Bottom;
        Title=$sb.ToString(); Topmost=(($ex -band 8) -ne 0); Visible=[Win3]::IsWindowVisible($h)
      }) | Out-Null
    }
    return $true
  }
  [Win3]::EnumWindows($cb, [IntPtr]::Zero) | Out-Null
}

$sw = [Win3]::GetSystemMetrics(0)
$sh = [Win3]::GetSystemMetrics(1)
Write-Output ("physical screen " + $sw + "x" + $sh)

Enum-Now
$main = $null; $widget = $null; $bestArea = 0
foreach ($w2 in $script:wins) {
  $area = ($w2.R - $w2.L) * ($w2.B - $w2.T)
  if ($w2.Topmost -and $area -gt $bestArea) { $widget = $w2; $bestArea = $area }
  elseif ($null -eq $main -and -not $w2.Topmost -and $area -gt 10000) { $main = $w2 }
}
if ($null -eq $main) { Write-Output "MAIN NOT FOUND"; exit 1 }
Write-Output ("widget rect: " + $widget.L + "," + $widget.T + " " + $widget.R + "," + $widget.B)
if ($main.Visible) {
  [Win3]::PostMessageW($main.H, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null
  Write-Output "WM_CLOSE sent to main"
}
Start-Sleep -Milliseconds 2500

$scale = ($widget.R - $widget.L) / 1020.0
$gx = [int]($widget.L + 510 * $scale)
$gy = [int]($widget.T + 210 * $scale)
Write-Output ("scale=" + $scale + " grab=" + $gx + "," + $gy)

# press card center, drag UP to screen top (OS clamps window at y=0)
[Win3]::SetCursorPos($gx, $gy) | Out-Null
Start-Sleep -Milliseconds 500
[Win3]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 300
$ty = 0
for ($i=1; $i -le 12; $i++) {
  $y = [int]($gy + ($ty - $gy) * $i / 12)
  [Win3]::SetCursorPos($gx, $y) | Out-Null
  Start-Sleep -Milliseconds 60
}
Start-Sleep -Milliseconds 300
[Win3]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
Write-Output "released at top; waiting for dock..."
Start-Sleep -Milliseconds 4500

# hover: cursor onto the top sliver zone, then away
[Win3]::SetCursorPos([int]($sw/2), [int]($sh/2)) | Out-Null
Start-Sleep -Milliseconds 1500
[Win3]::SetCursorPos($gx, 30) | Out-Null
Start-Sleep -Milliseconds 1800
[Win3]::SetCursorPos([int]($sw/2), [int]($sh/2)) | Out-Null
Start-Sleep -Milliseconds 2500
Write-Output "top dock test done"
