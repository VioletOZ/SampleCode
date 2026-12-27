# DuckDNS 주소가 지금 공인 IP를 가리키게 갱신. 공인 IP가 바뀌어 사이트가 안 열릴 때 직접 한 번 실행한다.
# 토큰은 저장소 밖 %USERPROFILE%\.duckdns-token 파일에만 둔다(커밋 금지).
$domain = 'violetoz'
$tokenFile = Join-Path $env:USERPROFILE '.duckdns-token'
$token = (Get-Content -Raw $tokenFile).Trim()
$result = Invoke-RestMethod "https://www.duckdns.org/update?domains=$domain&token=$token&ip="
if ($result -ne 'OK') { Write-Error "DuckDNS 갱신 실패: $result"; exit 1 }
