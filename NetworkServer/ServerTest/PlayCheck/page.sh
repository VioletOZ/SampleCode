#!/bin/bash
# 사용: page.sh <작업 폴더(WSL)> < actions.json  — page.ps1(게임을 최상위 페이지로 연 탭) 실행 후 결과를 한 줄씩 출력
# PC_PORT(기본 9339), PC_MATCH(대상 탭 url 일부, 기본 :12346)
dir="$1"; mkdir -p "$dir"
n=$(date +%s%N)
cat > "$dir/a_$n.json"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File 'D:\Sample\NetworkServer\ServerTest\PlayCheck\page.ps1' -Actions "$(wslpath -w "$dir/a_$n.json")" -Out "$(wslpath -w "$dir/r_$n.json")" -Port "${PC_PORT:-9339}" -Match "${PC_MATCH:-:12346}" 2>&1 | iconv -f cp949 -t utf-8 2>/dev/null | grep -av "^$"
python3 -c '
import json,sys
r=json.load(open(sys.argv[1],encoding="utf-8-sig"))
if isinstance(r,dict): r=[r]
for x in r:
    if x["op"] in ("wait",): continue
    v=x["result"]
    if x["op"]=="events":
        for e in (v or []):
            try:
                m=json.loads(e); p=m["params"]
                if m["method"]=="Runtime.consoleAPICalled": print("console", p["type"], " ".join(str(a.get("value",a.get("description",""))) for a in p.get("args",[]))[:300])
                elif m["method"]=="Log.entryAdded": print("log", p["entry"]["level"], p["entry"].get("source"), p["entry"]["text"][:300], p["entry"].get("url","")[:120])
                else: print("exception", json.dumps(p.get("exceptionDetails",{}).get("exception",{}).get("description",""))[:300])
            except Exception as ex: print("event?", e[:200])
        continue
    print(x["op"], x.get("label") or "", "=>", v if isinstance(v,str) else json.dumps(v,ensure_ascii=False))
' "$dir/r_$n.json"
