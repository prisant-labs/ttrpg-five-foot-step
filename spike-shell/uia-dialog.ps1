# Spike only. Finds the native file dialog that belongs to ONE process (by its window handle), types a path into its
# file name box and presses its default button. It never sends keystrokes or mouse events to any other window:
# it only talks to elements of that dialog through UI Automation.
param([int]$ProcessId, [string]$Path, [int]$TimeoutSec = 25)
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type @"
using System; using System.Text; using System.Runtime.InteropServices; using System.Collections.Generic;
public class FindDlg {
  public delegate bool CB(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(CB cb, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll")] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  public static long Find(uint pid) { long found = 0; EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); if (p == pid && IsWindowVisible(h)) { var c = new StringBuilder(64); GetClassName(h, c, 64); if (c.ToString() == "#32770") { found = h.ToInt64(); return false; } } return true; }, IntPtr.Zero); return found; }
}
"@
$deadline = (Get-Date).AddSeconds($TimeoutSec)
$hwnd = 0
while ($hwnd -eq 0 -and (Get-Date) -lt $deadline) { $hwnd = [FindDlg]::Find([uint32]$ProcessId); if ($hwnd -eq 0) { Start-Sleep -Milliseconds 300 } }
if ($hwnd -eq 0) { Write-Output "NO_DIALOG for pid $ProcessId"; exit 2 }
$dlg = [System.Windows.Automation.AutomationElement]::FromHandle([IntPtr]$hwnd)
Write-Output ("DIALOG name='{0}' class='{1}' pid={2}" -f $dlg.Current.Name, $dlg.Current.ClassName, $dlg.Current.ProcessId)
if ($dlg.Current.ProcessId -ne $ProcessId) { Write-Output "WRONG_PROCESS"; exit 5 }
# The dialog's file name box and its default button are Win32 controls inside the dialog. UI Automation finds them
# and gives their window handles; the text and the click go to those two handles only (WM_SETTEXT and BM_CLICK).
Add-Type @"
using System; using System.Runtime.InteropServices;
public class Msg { [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, string l);
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l); }
"@
function Find-Control($cls, $id) {
  $all = $dlg.FindAll([System.Windows.Automation.TreeScope]::Descendants, (New-Object System.Windows.Automation.PropertyCondition ([System.Windows.Automation.AutomationElement]::AutomationIdProperty, $id)))
  foreach ($e in $all) { if ($e.Current.ClassName -eq $cls -and $e.Current.NativeWindowHandle -ne 0) { return $e } }
  return $null
}
$edit = Find-Control 'Edit' '1001'
if (-not $edit) { $edit = Find-Control 'Edit' '1148' }
if (-not $edit) { Write-Output "NO_FILENAME_BOX"; exit 3 }
Write-Output ("FILENAME_BOX name='{0}'" -f $edit.Current.Name)
[Msg]::SendMessage([IntPtr]$edit.Current.NativeWindowHandle, 0x000C, [IntPtr]::Zero, $Path) | Out-Null
$btn = Find-Control 'Button' '1'
if (-not $btn) { Write-Output "NO_BUTTON"; exit 4 }
Write-Output ("BUTTON name='{0}'" -f $btn.Current.Name)
Start-Sleep -Milliseconds 300
[Msg]::SendMessage([IntPtr]$btn.Current.NativeWindowHandle, 0x00F5, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null
Write-Output "CLICKED"
