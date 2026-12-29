# PlayCheck driver: runs a list of actions (JSON file) against Edge headless through CDP and writes results (JSON) to -Out.
# Actions: {op:'eval',frame,js} {op:'click',frame,label,i} {op:'clickAt',frame,gx,gy,ui} {op:'key',frame,code,kind:'press|down|up',hold}
#          {op:'type',text} {op:'wait',ms} {op:'shot',path} {op:'focus',frame} {op:'metrics',w,h}
# frame 0 = top page (PlayCheck/index.html), 1..3 = iframes (?pc=1..3, each its own target). steps.js is injected before eval/click.
param([Parameter(Mandatory = $true)][string]$Actions, [Parameter(Mandatory = $true)][string]$Out, [int]$Port = 9339)
$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding($false)
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$steps = [IO.File]::ReadAllText((Join-Path $here 'steps.js'), $utf8)
$parsed = [IO.File]::ReadAllText($Actions, $utf8) | ConvertFrom-Json
$acts = foreach ($x in $parsed) { $x }

$list = Invoke-RestMethod "http://127.0.0.1:$Port/json/list"
$urls = @{}
foreach ($t in $list) {
  if ($t.type -eq 'page' -and $t.url -like '*PlayCheck/index.html*' -and -not $urls[0]) { $urls[0] = $t.webSocketDebuggerUrl }
  if ($t.type -eq 'iframe' -and $t.url -match '[?&]pc=([0-9])') { $urls[[int]$Matches[1]] = $t.webSocketDebuggerUrl }
}
if (-not $urls[0]) { throw 'PlayCheck page not found' }
$conns = @{}
$buf = New-Object byte[] 1048576

function Conn([int]$f) {
  if ($conns[$f]) { return $conns[$f] }
  if (-not $urls[$f]) { throw "no target for frame $f" }
  $ws = New-Object System.Net.WebSockets.ClientWebSocket
  $ws.ConnectAsync([Uri]$urls[$f], [Threading.CancellationToken]::None).Wait()
  $c = @{ ws = $ws; pending = $null; ms = (New-Object IO.MemoryStream); id = 0; injected = $false }
  $conns[$f] = $c
  return $c
}
function RecvMsg($c, [int]$timeout) {
  while ($true) {
    if (-not $c.pending) { $c.pending = $c.ws.ReceiveAsync([ArraySegment[byte]]::new($buf), [Threading.CancellationToken]::None) }
    if (-not $c.pending.Wait($timeout)) { return $null }
    $r = $c.pending.Result; $c.pending = $null
    $c.ms.Write($buf, 0, $r.Count)
    if ($r.EndOfMessage) { $s = $utf8.GetString($c.ms.ToArray()); $c.ms.SetLength(0); return $s }
  }
}
function Call([int]$f, $method, $params, [switch]$Raw) {
  $c = Conn $f
  $c.id++
  $msg = @{ id = $c.id; method = $method; params = $params } | ConvertTo-Json -Depth 20 -Compress
  $bytes = $utf8.GetBytes($msg)
  $c.ws.SendAsync([ArraySegment[byte]]::new($bytes), [System.Net.WebSockets.WebSocketMessageType]::Text, $true, [Threading.CancellationToken]::None).Wait()
  $tag = '{"id":' + $c.id + ','
  while ($true) {
    $s = RecvMsg $c 60000
    if ($null -eq $s) { throw "timeout $method" }
    if (-not $s.StartsWith($tag)) { continue }
    if ($Raw) { return $s }
    $o = $s | ConvertFrom-Json
    if ($o.error) { throw ($method + ': ' + ($o.error | ConvertTo-Json -Compress)) }
    return $o.result
  }
}
function Eval([int]$f, [string]$js) {
  $r = Call $f 'Runtime.evaluate' @{ expression = $js; returnByValue = $true; awaitPromise = $true }
  if ($r.exceptionDetails) { return @{ exception = $r.exceptionDetails.exception.description } }
  return $r.result.value
}
function Ensure([int]$f) { if ($f -gt 0) { $c = Conn $f; if (-not $c.injected) { [void](Eval $f $steps); $c.injected = $true } } }
function Offset([int]$f) {
  if ($f -eq 0) { return @{ x = 0; y = 0 } }
  return Eval 0 "(r=>({x:r.left,y:r.top}))(document.querySelectorAll('iframe')[$($f - 1)].getBoundingClientRect())"
}
function Click([int]$f, $pos) {
  $o = Offset $f
  $x = [double]$pos.x + [double]$o.x; $y = [double]$pos.y + [double]$o.y
  [void](Call 0 'Input.dispatchMouseEvent' @{ type = 'mouseMoved'; x = $x; y = $y })
  Start-Sleep -Milliseconds 60
  [void](Call 0 'Input.dispatchMouseEvent' @{ type = 'mousePressed'; x = $x; y = $y; button = 'left'; clickCount = 1 })
  Start-Sleep -Milliseconds 40
  [void](Call 0 'Input.dispatchMouseEvent' @{ type = 'mouseReleased'; x = $x; y = $y; button = 'left'; clickCount = 1 })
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
  [void](Call 0 'Input.dispatchKeyEvent' $p)
}
function Focus([int]$f) { if ($f -gt 0) { [void](Eval 0 "document.querySelectorAll('iframe')[$($f - 1)].focus(); 1"); Start-Sleep -Milliseconds 100 } }

[void](Call 0 'Emulation.setDeviceMetricsOverride' @{ width = 1920; height = 1080; deviceScaleFactor = 1; mobile = $false })   # cleared when this run disconnects
$results = New-Object System.Collections.ArrayList
foreach ($a in $acts) {
  $res = $null
  $fr = 0; if ($a.frame) { $fr = [int]$a.frame }
  try {
    switch ($a.op) {
      'eval' { Ensure $fr; $res = Eval $fr $a.js }
      'click' {
        Ensure $fr
        $i = 0; if ($a.i) { $i = [int]$a.i }
        $lab = $a.label | ConvertTo-Json -Compress
        $pos = Eval $fr "PC.btn($lab, $i)"
        if ($pos.err) { $res = $pos } else { $res = Click $fr $pos }
      }
      'clickAt' {
        Ensure $fr
        $fn = 'toClient'; if ($a.ui) { $fn = 'ui' }
        $pos = Eval $fr "PC.$fn($($a.gx), $($a.gy))"
        $res = Click $fr $pos
      }
      'focus' { Focus $fr; $res = 'focused' }
      'key' {
        if ($fr) { Focus $fr }
        $hold = 70; if ($a.hold) { $hold = [int]$a.hold }
        if ($a.kind -eq 'down') { Key $a.code 'keyDown' }
        elseif ($a.kind -eq 'up') { Key $a.code 'keyUp' }
        else { Key $a.code 'keyDown'; Start-Sleep -Milliseconds $hold; Key $a.code 'keyUp' }
        $res = 'key ' + $a.code
      }
      'type' { [void](Call 0 'Input.insertText' @{ text = $a.text }); $res = 'typed' }
      'wait' { Start-Sleep -Milliseconds ([int]$a.ms); $res = 'waited' }
      'metrics' { [void](Call 0 'Emulation.setDeviceMetricsOverride' @{ width = [int]$a.w; height = [int]$a.h; deviceScaleFactor = 1; mobile = $false }); $res = 'metrics' }
      'shot' {
        $s = Call 0 'Page.captureScreenshot' @{ format = 'png' } -Raw
        $m = [regex]::Match($s, '"data":"([^"]+)"')
        [IO.File]::WriteAllBytes($a.path, [Convert]::FromBase64String($m.Groups[1].Value))
        $res = $a.path
      }
    }
  } catch { $res = @{ error = $_.Exception.Message } }
  [void]$results.Add([ordered]@{ op = $a.op; frame = $fr; label = $a.label; result = $res })
}
[IO.File]::WriteAllText($Out, (ConvertTo-Json -InputObject $results.ToArray() -Depth 20), $utf8)
foreach ($c in $conns.Values) { $c.ws.Dispose() }
