param([int]$StudioProcess, [string]$Version, [int]$Build)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$process = Get-Process -Id $StudioProcess
$timer = [Diagnostics.Stopwatch]::StartNew()
do {
    Start-Sleep -Milliseconds 300
    $process.Refresh()
    if ($process.HasExited) { throw 'Studio closed unexpectedly' }
    if ($timer.Elapsed.TotalSeconds -gt 30) { throw 'Studio window missing' }
} until ($process.MainWindowHandle -ne [IntPtr]::Zero -and $process.Responding -and $process.MainWindowTitle -like '*OpenTableGame*')
$window = [Windows.Automation.AutomationElement]::FromHandle($process.MainWindowHandle)
Write-Output "Checking Windows accessibility tree for $($window.Current.Name)"

function Wait-StudioControl([string]$Pattern, [switch]$Invoke) {
    $timer.Restart()
    $lastError = ''
    do {
        try {
            $controls = $window.FindAll([Windows.Automation.TreeScope]::Descendants,
                                        [Windows.Automation.Condition]::TrueCondition)
            foreach ($control in $controls) {
                $state = $control.Current
                $label = $state.Name
                if ($label -notmatch $Pattern) { continue }
                if ($Invoke) {
                    if ($state.ControlType -ne [Windows.Automation.ControlType]::Button -or !$state.IsEnabled) { continue }
                    $action = $null
                    if ($control.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern, [ref]$action)) {
                        $action.Invoke()
                    } elseif ($control.TryGetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern, [ref]$action)) {
                        # A button that opens a dialog can expose Expand instead of Invoke.
                        $action.Expand()
                    } else {
                        throw "Unsupported button patterns: $($control.GetSupportedPatterns().ProgrammaticName)"
                    }
                }
                Write-Output "Found $label"
                return
            }
        } catch {
            # The WebView replaces the accessibility tree while a dialog opens or closes.
            $lastError = $_.Exception.Message
        }
        Start-Sleep -Milliseconds 350
    } while ($timer.Elapsed.TotalSeconds -lt 18)
    $controls | Select-Object -First 25 | ForEach-Object { Write-Output $_.Current.Name }
    throw "Missing Studio control $Pattern. $lastError"
}

Wait-StudioControl '打开文件'
Wait-StudioControl '备份与恢复'
Wait-StudioControl '版本与更新' -Invoke
Wait-StudioControl "$([regex]::Escape($Version))\s*·\s*stable\s*#$Build\b"
Wait-StudioControl '^关闭$' -Invoke
Wait-StudioControl '工作台主题' -Invoke
foreach ($theme in '松林书桌', '航海图志', '套色印场', '星轨剧场') {
    Wait-StudioControl $theme
}
Write-Output "Native window, launchpad, stable version, update dialog and four themes passed"
