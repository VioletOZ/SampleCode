@echo off
rem win-acme가 인증서를 갱신한 뒤 실행: nginx 설정 다시 읽기
"C:\nginx\nginx.exe" -p "C:\nginx" -s reload
