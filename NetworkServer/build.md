# macOS 빌드·실행 안내 (macOS 13.2 Ventura, Apple M1)

> 작성 2026-12-27. Windows에서 코드만 확인해 작성했고 **macOS에서 직접 실행해 보지 않았다.** "확인 필요" 항목은 macOS에서 처음 진행할 때 확인한다.

## 0. 현재 상태: 지금 코드는 macOS에서 빌드되지 않는다

아래 이식 작업이 끝나기 전에는 5장 이후의 빌드 명령이 실패한다.

| 막히는 부분 | 위치 | 이식 방향 |
|---|---|---|
| 빌드 파일이 VS 프로젝트(`.vcxproj`)뿐 | `OZServer.vcxproj`, `D:\Sample\Directory.Build.targets`(MSBuild 전용) | `CMakeLists.txt` + `CMakePresets.json` 추가 |
| 구글 공개키 받기·서명 검증이 Windows API | `Auth/GoogleAuth.cpp`(WinHTTP, BCrypt, `#pragma comment`) | HTTPS는 Boost.Beast + OpenSSL, RS256 검증은 OpenSSL |
| SHA-256·난수가 Windows API | `Auth/Crypto.cpp`(BCrypt) | OpenSSL(`EVP_Digest`, `RAND_bytes`) |
| MSVC 전용 함수 | `Common/Log.h:63` `localtime_s` | macOS/Linux는 `localtime_r`(인자 순서 다름) |
| proto 재생성 스크립트가 Windows 배치 파일 | `D:\Sample\proto\build.bat` | 같은 일을 하는 `build.sh` 추가 |

`stdafx.h`의 `_CRT_SECURE_NO_WARNINGS`, `WIN32_LEAN_AND_MEAN`은 다른 OS에서 무시되므로 그대로 둬도 된다.

## 1. 개발 도구 (macOS 13.2 기준)

| 도구 | 버전 | 비고 |
|---|---|---|
| Xcode Command Line Tools | **14.3.1까지**(Apple Clang 14.0.3) | Xcode 15는 macOS 13.5 이상이 필요해 13.2에는 설치할 수 없다 |
| CMake | 3.25 이상 | 이식 후 사용 |
| Ninja | 최신 | 빌드 실행기 |
| vcpkg | 저장소 `vcpkg.json`의 `builtin-baseline` 그대로 | Windows와 같은 라이브러리 버전을 받기 위해 Homebrew 패키지 대신 vcpkg 사용 |
| git, pkg-config, autoconf·automake·libtool | 최신 | vcpkg가 일부 라이브러리를 빌드할 때 필요 |
| OrbStack(또는 Colima) | macOS 13을 지원하는 버전 | MySQL·Redis 컨테이너 실행. **Docker Desktop 최신판은 macOS 14 이상이 필요할 수 있다(확인 필요)** |

**권장: macOS를 13.7.x로 업데이트한다**(같은 Ventura 안의 무료 업데이트). 그러면 Xcode 15.2(Apple Clang 15)를 설치할 수 있어 C++20 지원이 나아진다.

### C++20 기능 점검 (Apple Clang 14 / libc++)
서버 코드가 쓰는 표준 라이브러리 기능 중 오래된 libc++에서 문제가 될 수 있는 것:

| 기능 | 위치 | 상태 |
|---|---|---|
| `std::views::keys` | `Room/Room.cpp:144` | libc++ 15에서 ranges 지원이 덜 됐을 수 있다(확인 필요). 안 되면 반복문으로 바꾼다 |
| `std::chrono::year_month_day`, `sys_days` | `Common/Log.h:195-197` | 확인 필요 |
| `std::from_chars`(정수만) | `Common/Log.h`, `Common/ServerConfig.h`, `Redis/UserCache.cpp` | 정수용은 지원된다 |
| `std::erase_if` | 여러 곳 | 지원된다 |

컴파일러가 부족하면 다음 중 하나로 해결한다.
- Homebrew의 `llvm`(clang 최신)으로 빌드한다. 단, Homebrew가 macOS 13을 아직 지원하는지 확인이 필요하다. 지원이 끝났다면 소스 빌드라 오래 걸린다.
- 아래 5장의 Docker(Linux) 빌드를 쓴다.

## 2. 라이브러리 (Windows와 같은 버전)

| 라이브러리 | 버전 | 받는 곳 |
|---|---|---|
| Boost(Asio, Beast) | 1.86 계열(Windows는 `C:\boost_1_86_0`) | vcpkg `boost-asio`, `boost-beast` |
| Protobuf | **5.29.3**. 생성 코드(`proto/*.pb.cc`)와 버전이 정확히 같아야 한다 | vcpkg `protobuf` |
| MySQL Connector/C++ | 9.1.0(X DevAPI, 33060 포트) | vcpkg `mysql-connector-cpp` |
| redis-plus-plus + hiredis | vcpkg 기준선 버전 | vcpkg `redis-plus-plus` |
| OpenSSL | 3.x | vcpkg `openssl`(이식 후 추가) |
| GoogleTest | 1.17.0(ServerTest 전용) | vcpkg `gtest` |

M1에서 vcpkg 트리플릿은 `arm64-osx`가 자동으로 잡힌다.

## 3. 설치 명령

```bash
# 개발 도구(macOS 확인 창 + 관리자 비밀번호 필요)
xcode-select --install
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
brew install cmake ninja pkg-config autoconf automake libtool
brew install --cask orbstack

# vcpkg
git clone https://github.com/microsoft/vcpkg ~/vcpkg
~/vcpkg/bootstrap-vcpkg.sh
echo 'export VCPKG_ROOT=$HOME/vcpkg' >> ~/.zshrc && source ~/.zshrc

# 소스
git clone https://github.com/VioletOZ/SampleCode.git ~/Sample
```

## 4. DB·Redis 준비

```bash
cd ~/Sample/NetworkServer
cp .env.example .env              # DB 계정 입력(git에 올리지 않음)
docker compose up -d              # MySQL 8.0(3306/33060, 처음 시작할 때 db/schema.sql 적용) + Redis 7
```

- 서버는 MySQL **X Plugin 포트 33060**으로 접속한다. 3306이 아니다.
- 기존 Windows의 계정·기록을 그대로 쓰려면 Windows에서 `mysqldump account`로 백업해 Mac의 MySQL 컨테이너에 넣는다. Redis는 캐시라 옮기지 않아도 된다.

## 5. 빌드 (이식 후)

```bash
cd ~/Sample/NetworkServer
cmake -S . -B build -G Ninja \
  -DCMAKE_BUILD_TYPE=Debug \
  -DCMAKE_TOOLCHAIN_FILE=$VCPKG_ROOT/scripts/buildsystems/vcpkg.cmake
cmake --build build                         # 처음에는 vcpkg가 라이브러리를 빌드해서 오래 걸린다
ctest --test-dir build                      # ServerTest(저장소에 포함한 경우만)
```

- 출력 파일: `build/OZServer/OZServer`
- `CMakeLists.txt` 위치는 이식할 때 정한다.

### proto를 다시 생성할 때
같은 버전의 protoc(vcpkg가 받은 것)만 쓴다.

```bash
cd ~/Sample/proto && ./build.sh             # 이식 때 추가 예정. OZServer/proto와 Client/proto에 복사
```

### Docker로 빌드할 때 (컴파일러 문제를 피하는 방법)
Linux 컨테이너 안에서 빌드하므로 macOS 버전과 상관없다(Dockerfile은 이식 때 추가).

```bash
docker compose up -d --build ozserver
```

## 6. 실행

```bash
cd ~/Sample/NetworkServer/OZServer
cp server.conf.example server.conf          # db.*, redis.*, ws_port=12346, web_root=../../Game, google_client_id 입력
../build/OZServer/OZServer                  # 또는 [io_threads] [db_workers] [log_level]
```

- 작업 폴더의 `server.conf`를 읽는다. 상대 경로 `web_root`도 작업 폴더 기준이다.
- 실행 순서: 포트 열기 → MySQL → Redis → GameLoop. 셋 중 하나라도 실패하면 이유를 출력하고 종료 코드 1로 끝난다(`logs/error_YYYY-MM-DD.log`).
- 웹게임: `http://localhost:12346`
- 종료: Ctrl+C(남은 처리를 마무리한 뒤 종료), 한 번 더 누르면 바로 종료
- 구글 로그인은 구글 콘솔에 등록된 주소(`https://violetoz.duckdns.org`)에서만 된다. localhost에서는 게스트 로그인으로 확인한다.

## 7. macOS에서 처음 진행할 때 확인할 것
- [ ] macOS 13.2에 설치되는 Command Line Tools 버전과 `clang --version`
- [ ] Homebrew와 OrbStack이 macOS 13.2를 지원하는지
- [ ] vcpkg로 `mysql-connector-cpp`가 `arm64-osx`에서 빌드되는지
- [ ] `std::views::keys`, chrono 달력 타입이 Apple Clang에서 컴파일되는지
