param([Parameter(Mandatory=$true)][string]$Folder)
$ErrorActionPreference='Stop'
$framework=[Runtime.InteropServices.RuntimeEnvironment]::GetRuntimeDirectory()
$refs=@('System.dll','System.Core.dll','System.Drawing.dll',(Join-Path $framework 'WPF/UIAutomationClient.dll'),(Join-Path $framework 'WPF/UIAutomationTypes.dll'),(Join-Path $framework 'WPF/WindowsBase.dll'))
Add-Type -Path (Join-Path $PSScriptRoot 'PaintDriver.cs') -ReferencedAssemblies $refs
try { [Zincc.PaintDriver]::Run($Folder); exit 0 }
catch { [Console]::Error.WriteLine($_.Exception.GetBaseException().Message); exit 1 }
