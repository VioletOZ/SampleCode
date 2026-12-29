#!/bin/bash
# 사용: run.sh <작업 폴더(WSL)> < actions.json  — drive.ps1 실행 후 결과를 한 줄씩 출력
dir="$1"; mkdir -p "$dir"
n=$(date +%s%N)
cat > "$dir/a_$n.json"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File 'D:\Sample\NetworkServer\ServerTest\PlayCheck\drive.ps1' -Actions "$(wslpath -w "$dir/a_$n.json")" -Out "$(wslpath -w "$dir/r_$n.json")" -Port "${PC_PORT:-9339}" 2>&1 | iconv -f cp949 -t utf-8 2>/dev/null | grep -av "^$"
python3 -c '
import json,sys
r=json.load(open(sys.argv[1],encoding="utf-8-sig"))
if isinstance(r,dict): r=[r]
for x in r:
    if x["op"] in ("wait",): continue
    v=x["result"]
    print(x["op"], x["frame"], x.get("label") or "", "=>", v if isinstance(v,str) else json.dumps(v,ensure_ascii=False))
' "$dir/r_$n.json"
