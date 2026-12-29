# PlayCheck single-page driver: the game opened directly as the top page (not inside index.html iframes).
# Used when the page origin matters (Google sign-in button) or CDP page-level features are needed (blocked URLs, navigation).
# Actions: {op:'eval',js} {op:'click',label,i} {op:'clickAt',x,y} (client px) {op:'clickGame',gx,gy[,ui]} {op:'key',code,kind,hold}
#          {op:'type',text} {op:'wait',ms} {op:'shot',path} {op:'metrics',w,h} {op:'cdp',method,params} {op:'navigate',url,ms}
#          {op:'targets'} (page targets: url list)
# -Match: substring of the page target url to drive (first match). steps.js is injected before eval/click (once per page load).
param([Parameter(Mandatory = $true)][string]$Actions, [Parameter(Mandatory = $true)][string]$Out, [int]$Port = 9339, [string]$Match = ':12346')
$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding($false)
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$steps = [IO.File]::ReadAllText((Join-Path $here 'steps.js'), $utf8)
$parsed = [IO.File]::ReadAllText($Actions, $utf8) | ConvertFrom-Json
$acts = foreach ($x in $parsed) { $x }

$list = Invoke-RestMethod "http://127.0.0.1:$Port/json/list"
$target = $list | Where-Object { $_.type -eq 'page' -and $_.url -like "*$Match*" } | Select-Object -First 1
if (-not $target) { throw "page matching '$Match' not found" }
$ws = New-Object System.Net.WebSockets.ClientWebSocket
$ws.ConnectAsync([Uri]$target.webSocketDebuggerUrl, [Threading.CancellationToken]::None).Wait()
$c = @{ pending = $null; ms = (New-Object IO.MemoryStream); id = 0 }
$buf = New-Object byte[] 1048576
$events = New-Object System.Collections.ArrayList

function RecvMsg([int]$timeout) {
  while ($true) {
    if (-not $c.pending) { $c.pending = $ws.ReceiveAsync([ArraySegment[byte]]::new($buf), [Threading.CancellationToken]::None) }
    if (-not $c.pending.Wait($timeout)) { return $null }
    $r = $c.pending.Result; $c.pending = $null
    $c.ms.Write($buf, 0, $r.Count)
    if ($r.EndOfMessage) { $s = $utf8.GetString($c.ms.ToArray()); $c.ms.SetLength(0); return $s }
  }
}
function Call($method, $params, [switch]$Raw) {
  $c.id++
  if ($null -eq $params) { $params = @{} }
  $msg = @{ id = $c.id; method = $method; params = $params } | ConvertTo-Json -Depth 20 -Compress
  $bytes = $utf8.GetBytes($msg)
  $ws.SendAsync([ArraySegment[byte]]::new($bytes), [System.Net.WebSockets.WebSocketMessageType]::Text, $true, [Threading.CancellationToken]::None).Wait()
  $tag = '{"id":' + $c.id + ','
  while ($true) {
    $s = RecvMsg 60000
    if ($null -eq $s) { throw "timeout $method" }
    if (-not $s.StartsWith($tag)) {
      if ($s -match '"method":"(Runtime.exceptionThrown|Log.entryAdded|Runtime.consoleAPICalled)"') { [void]$events.Add($s) }
      continue
    }
    if ($Raw) { return $s }
    $o = $s | ConvertFrom-Json
    if ($o.error) { throw ($method + ': ' + ($o.error | ConvertTo-Json -Compress)) }
    return $o.result
  }
}
function Drain([int]$ms) {   # collect events while waiting
  $end = (Get-Date).AddMilliseconds($ms)
  while ((Get-Date) -lt $end) {
    $left = [int]($end - (Get-Date)).TotalMilliseconds; if ($left -lt 1) { break }
    $s = RecvMsg $left
    if ($null -eq $s) { break }
    if ($s -match '"method":"(Runtime.exceptionThrown|Log.entryAdded|Runtime.consoleAPICalled)"') { [void]$events.Add($s) }
  }
}
$injected = $false
function Eval([string]$js) {
  $r = Call 'Runtime.evaluate' @{ expression = $js; returnByValue = $true; awaitPromise = $true }
  if ($r.exceptionDetails) { return @{ exception = $r.exceptionDetails.exception.description } }
  return $r.result.value
}
function Ensure { if (-not $script:injected) { $v = Eval $steps; if ($v -eq 'injected' -or $v -eq 'ok') { $script:injected = $true } } }
function Click($pos) {
  $x = [double]$pos.x; $y = [double]$pos.y
  [void](Call 'Input.dispatchMouseEvent' @{ type = 'mouseMoved'; x = $x; y = $y })
  Start-Sleep -Milliseconds 60
  [void](Call 'Input.dispatchMouseEvent' @{ type = 'mousePressed'; x = $x; y = $y; button = 'left'; clickCount = 1 })
  Start-Sleep -Milliseconds 40
  [void](Call 'Input.dispatchMouseEvent' @{ type = 'mouseReleased'; x = $x; y = $y; button = 'left'; clickCount = 1 })
  return @{ x = $x; y = $y }
}
$vk = @{ Enter = 13; Escape = 27; Space = 32; ArrowLeft = 37; ArrowUp = 38; ArrowRight = 39; ArrowDown = 40; ShiftLeft = 16; Tab = 9; Backspace = 8 }
function KeyInfo([string]$code) {
  if ($code -match '^Key([A-Z])$') { return @{ key = $Matches[1].ToLower(); vk = [int][char]$Matches[1] } }
  if ($code -match '^Digit([0-9])$') { return @{ key = $Matches[1]; vk = [int][char]$Matches[1] } }
  $k = $code; if ($code -eq 'Space') { $k = ' ' }; if ($code -eq 'ShiftLeft') { $k = 'Shift' }
  return @{ key = $k; vk = $vk[$code] }
}
function Key([string]$code, [string]$type) {
  $i = KeyInfo $code
  $p = @{ type = $type; code = $code; key = $i.key; windowsVirtualKeyCode = $i.vk; nativeVirtualKeyCode = $i.vk }
  if ($type -eq 'keyDown' -and $code -eq 'Enter') { $p.text = "`r" }
  [void](Call 'Input.dispatchKeyEvent' $p)
}

[void](Call 'Runtime.enable' @{})
[void](Call 'Log.enable' @{})
$results = New-Object System.Collections.ArrayList
foreach ($a in $acts) {
  $res = $null
  try {
    switch ($a.op) {
      'eval' { Ensure; $res = Eval $a.js }
      'click' {
        Ensure
        $i = 0; if ($a.i) { $i = [int]$a.i }
        $lab = $a.label | ConvertTo-Json -Compress
        $pos = Eval "PC.btn($lab, $i)"
        if ($pos.err) { $res = $pos } else { $res = Click $pos }
      }
      'clickAt' { $res = Click @{ x = $a.x; y = $a.y } }
      'clickGame' {
        Ensure
        $fn = 'toClient'; if ($a.ui) { $fn = 'ui' }
        $res = Click (Eval "PC.$fn($($a.gx), $($a.gy))")
      }
      'key' {
        $hold = 70; if ($a.hold) { $hold = [int]$a.hold }
        if ($a.kind -eq 'down') { Key $a.code 'keyDown' }
        elseif ($a.kind -eq 'up') { Key $a.code 'keyUp' }
        else { Key $a.code 'keyDown'; Start-Sleep -Milliseconds $hold; Key $a.code 'keyUp' }
        $res = 'key ' + $a.code
      }
      'type' { [void](Call 'Input.insertText' @{ text = $a.text }); $res = 'typed' }
      'wait' { Drain ([int]$a.ms); $res = 'waited' }
      'metrics' { [void](Call 'Emulation.setDeviceMetricsOverride' @{ width = [int]$a.w; height = [int]$a.h; deviceScaleFactor = 1; mobile = $false }); $res = 'metrics' }
      'cdp' { $p = @{}; if ($a.params) { foreach ($pr in $a.params.PSObject.Properties) { $p[$pr.Name] = $pr.Value } }; $res = Call $a.method $p }
      'navigate' {
        [void](Call 'Page.navigate' @{ url = $a.url }); $script:injected = $false
        $ms = 4000; if ($a.ms) { $ms = [int]$a.ms }; Drain $ms; $res = 'navigated'
      }
      'bot' {   # {op:'bot',ms,near,range,goal,until}(until = 참이면 멈추는 JS): PC.bot()이 고른 방향 키를 누르고 가까우면 공격(Z) — 사람이 하는 키 입력만
        Ensure
        $near = 40; if ($a.near) { $near = [int]$a.near }
        $range = 90; if ($a.range) { $range = [int]$a.range }
        $lastPot = (Get-Date).AddSeconds(-10)
        $end = (Get-Date).AddMilliseconds([int]$a.ms); $held = @{}; $n = 0; $atks = 0
        while ((Get-Date) -lt $end) {
          $goal = ''; if ($a.goal) { $goal = [string]$a.goal }
          $d = Eval "PC.bot($near, $range, '$goal')"
          if ($d.potion -and ((Get-Date) - $lastPot).TotalSeconds -gt 3) { Key 'KeyV' 'keyDown'; Start-Sleep -Milliseconds 40; Key 'KeyV' 'keyUp'; $lastPot = Get-Date }
          $want = @{}; foreach ($k in @($d.keys)) { if ($k) { $want[$k] = 1 } }
          foreach ($k in @($held.Keys)) { if (-not $want[$k]) { Key $k 'keyUp'; $held.Remove($k) } }
          foreach ($k in $want.Keys) { if (-not $held[$k]) { Key $k 'keyDown'; $held[$k] = 1 } }
          if ($d.atk) { Key 'KeyZ' 'keyDown'; Start-Sleep -Milliseconds 40; Key 'KeyZ' 'keyUp'; $atks++ }
          Drain 60; $n++
          if ($a.until -and (Eval $a.until) -eq $true) { $res_until = $true; break }
        }
        foreach ($k in @($held.Keys)) { Key $k 'keyUp' }
        $res = @{ loops = $n; attacks = $atks; until = [bool]$res_until }; $res_until = $false
      }
      'targets' { $res = @((Invoke-RestMethod "http://127.0.0.1:$Port/json/list") | ForEach-Object { $_.type + ' ' + $_.url }) }
      'shot' {
        $s = Call 'Page.captureScreenshot' @{ format = 'png' } -Raw
        $m = [regex]::Match($s, '"data":"([^"]+)"')
        [IO.File]::WriteAllBytes($a.path, [Convert]::FromBase64String($m.Groups[1].Value))
        $res = $a.path
      }
    }
  } catch { $res = @{ error = $_.Exception.Message } }
  [void]$results.Add([ordered]@{ op = $a.op; label = $a.label; result = $res })
}
Drain 200
$ev = @($events | ForEach-Object { $_ })
[void]$results.Add([ordered]@{ op = 'events'; label = ''; result = $ev })
[IO.File]::WriteAllText($Out, (ConvertTo-Json -InputObject $results.ToArray() -Depth 20), $utf8)
$ws.Dispose()
