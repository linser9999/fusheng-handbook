# 模拟真实拖动：关主窗 → 浮窗现身 → 拖卡片到右屏边 → 松手 → 悬停浮现测试
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class W32 {
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowW(string cls, string title);
  [DllImport("user32.dll")] public static extern bool PostMessageW(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  public struct RECT { public int Left, Top, Right, Bottom; }
}
"@
$sw = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds.Width
$sh = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds.Height
Write-Output "screen ${sw}x${sh}"

# 1) 关主窗（点 X 等价）→ 浮窗应现身
$main = [W32]::FindWindowW($null, "浮生 · 古风手帐")
Write-Output "main hwnd=$main"
if ($main -ne [IntPtr]::Zero) {
  [W32]::PostMessageW($main, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null
  Write-Output "WM_CLOSE sent to main"
}
Start-Sleep -Milliseconds 2500

# 2) 找浮窗与卡片中心（窗口内 390+120, 60+150 = 510,210）
$w = [W32]::FindWindowW($null, "浮生今务")
Write-Output "widget hwnd=$w"
if ($w -eq [IntPtr]::Zero) { Write-Output "WIDGET NOT FOUND"; exit 1 }
$r = New-Object W32+RECT
[W32]::GetWindowRect($w, [ref]$r) | Out-Null
Write-Output "widget rect: $($r.Left),$($r.Top) $($r.Right),$($r.Bottom)"
$gx = $r.Left + 510
$gy = $r.Top + 210

# 3) 按下卡片中心，向右拖到「卡片右缘贴屏边」（光标止于 screenW-120）
[W32]::SetCursorPos($gx, $gy) | Out-Null
Start-Sleep -Milliseconds 500
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class M {
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint data, UIntPtr extra);
}
"@
[M]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)  # LEFTDOWN
Start-Sleep -Milliseconds 300
$tx = $sw - 120
for ($i=1; $i -le 12; $i++) {
  $x = [int]($gx + ($tx - $gx) * $i / 12)
  [W32]::SetCursorPos($x, $gy) | Out-Null
  Start-Sleep -Milliseconds 70
}
Start-Sleep -Milliseconds 300
[M]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)  # LEFTUP
Write-Output "dragged to right edge, waiting for dock..."
Start-Sleep -Milliseconds 4000

# 4) 悬停浮现测试：光标先移开（离开露边带）再移入露边带
[W32]::SetCursorPos([int]($sw/2), [int]($sh/2)) | Out-Null
Start-Sleep -Milliseconds 1500
[W32]::SetCursorPos($sw - 20, $gy) | Out-Null
Start-Sleep -Milliseconds 1800
[W32]::SetCursorPos([int]($sw/2), [int]($sh/2)) | Out-Null
Start-Sleep -Milliseconds 2500

# 5) 截图留档
Add-Type -AssemblyName System.Drawing
$b = New-Object System.Drawing.Bitmap($sw, $sh)
$g2 = [System.Drawing.Graphics]::FromImage($b)
$g2.CopyFromScreen(0,0,0,0,$b.Size)
$b.Save("E:\project\plan\_ref\smoke2.png")
Write-Output "done"
