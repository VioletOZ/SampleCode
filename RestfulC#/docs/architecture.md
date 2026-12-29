# RestfulC# 구조와 요청 처리 흐름

ASP.NET Core Web API(.NET 10) + MySQL + Redis로 만든 회원 / 로그인 토큰 / 유저 검색 / 우편함(아이템 첨부) 서버.

## 1. 전체 구조

![구조](images/architecture.svg)

| 계층 | 위치 | 하는 일 |
|---|---|---|
| 페이지 | `Restful/wwwroot/` | 정적 HTML. `app.js`의 `api()`가 모든 API 호출에 `Authorization: Bearer {토큰}`을 붙이고, 401이면 토큰을 지운 뒤 로그인 화면으로 보낸다. 화면 출력은 `textContent`만 사용(XSS 방지). |
| 파이프라인 | `Restful/Program.cs` | `StaticFiles` → `RateLimiter` → `Authentication` → `Authorization` → `MapControllers`. DB·Redis 연결과 저장소 클래스는 모두 싱글톤. 로그인·회원가입은 클라이언트 IP마다 1분 10번(`AuthLimit`, 넘으면 429). |
| 인증 | `Restful/Auth/` | `TokenAuthenticationHandler`가 Bearer 토큰을 Redis에서 확인(`GETEX`로 30분 연장)해 유저 id를 넣는다. `TokenStore`는 토큰 발급·확인·삭제, `PasswordHasher`는 PBKDF2-SHA256. |
| 컨트롤러 | `Restful/Controllers/` | 입력 검증과 HTTP 응답 코드만 담당. `[Authorize]`가 붙은 액션은 `User.GetUserId()`로 본인을 알아낸다. |
| 데이터 | `Restful/Data/` | SQL은 여기에만 둔다(전부 파라미터 바인딩). 여러 문장을 묶어야 하면 `Transaction.RunAsync`(데드락 시 최대 3회 재시도). |
| DTO | `Restful/Models/Dtos.cs` | 요청·응답 record. 검증 특성(`Required`, `Range` 등)을 생성자 파라미터에 달면 `[ApiController]`가 자동으로 400을 돌려준다. |
| DB | `db/schema.sql`, `db/migrate_*.sql` | 새 DB는 `schema.sql`, 이미 만든 DB는 `migrate_*.sql`을 번호 순서대로(여러 번 실행해도 결과 동일). |

### REST 설계

자원(명사)을 URL로, 동작은 HTTP 메서드로 나타낸다. 자원 하나는 `/{id}`, 자원에 대한 동작 중 CRUD로 표현하기 어려운 것(아이템 받기)은 하위 경로 동사로 둔다.

| 메서드 | 경로 | 동작 | 성공 | 실패 |
|---|---|---|---|---|
| POST | `/api/users` | 회원가입 | 201 + `Location` | 400 검증, 409 중복 |
| POST | `/api/auth/login` | 로그인(토큰 발급) | 200 | 401 |
| POST | `/api/auth/logout` | 토큰 삭제 | 204 | 401 |
| GET | `/api/users/me`, `/api/users/{id}` | 유저 정보 | 200 | 404 |
| GET | `/api/users?q=&page=` | 아이디·닉네임 부분 검색(20개 단위) | 200 | 400 |
| GET | `/api/items` | 아이템 목록 | 200 | |
| GET | `/api/inventory` | 내 인벤토리 | 200 | |
| POST | `/api/inventory/grant` | 테스트 지급(Development 환경만) | 204 | 404 |
| POST | `/api/mails` | 메일 보내기(첨부 최대 5칸) | 201 + `Location` | 400, 404 받는 사람, 409 아이템 부족 |
| GET | `/api/mails?page=` | 받은 메일 목록 + 안 읽은 개수 | 200 | |
| GET | `/api/mails/{id}` | 메일 읽기(처음 읽으면 읽음 처리) | 200 | 404 |
| POST | `/api/mails/{id}/claim` | 첨부 받기 | 204 | 400 첨부 없음, 404, 409 이미 받음 |
| DELETE | `/api/mails/{id}` | 메일 삭제 | 204 | 404, 409 받지 않은 첨부 |

- 남의 메일은 "없는 메일"과 똑같이 404로 응답한다(존재 여부를 드러내지 않음). 모든 메일 쿼리에 `receiver_id = @me` 조건이 들어 있다.
- 오류 본문은 `{ "message": "..." }`, 검증 오류는 ASP.NET 기본 `ValidationProblem`(`errors`)이다.

## 2. 요청이 처리되는 순서

![요청 처리 흐름](images/request-flow.svg)

**로그인**
1. `AuthController.Login`이 `UserRepository.FindCredentialAsync`로 해시를 읽는다.
2. `PasswordHasher.Verify`로 비교한다. 없는 아이디도 더미 해시로 같은 시간만큼 계산해서 응답 시간으로 아이디 존재 여부를 알 수 없게 한다.
3. `TokenStore.CreateAsync`가 32바이트 난수 토큰을 만들어 Redis `web:token:{토큰}` = 유저 id, TTL 1800초로 저장한다.

**인증이 필요한 요청**
1. `UseAuthentication`에서 `TokenAuthenticationHandler`가 헤더의 토큰으로 Redis `GETEX … EX 1800`을 실행한다. 조회와 30분 연장이 명령 하나로 처리된다.
2. 키가 없으면 인증 실패 → `[Authorize]`가 401. 있으면 `ClaimsPrincipal`에 유저 id를 넣는다.
3. 컨트롤러 → 저장소 → MySQL 순서로 내려간다. 컨트롤러는 SQL을 모르고, 저장소는 HTTP를 모른다.

## 3. 우편함 아이템

![우편함 아이템](images/mail-items.svg)

- **보내기**: 한 트랜잭션에서 보낸 사람 인벤토리를 아이템 id 순서로 차감(`count >= @n` 조건) → 메일 → 첨부를 저장한다. 하나라도 모자라면 전부 롤백한다.
- **받기**: `UPDATE … SET item_status='claimed' WHERE item_status='pending' AND expire_date > NOW()`가 1행을 바꿨을 때만 인벤토리에 더한다. 같은 요청이 여러 번 와도 한 번만 성공한다.
- **만료 반환**: 별도 배치 없이, 보낸 사람이나 받는 사람이 우편함·인벤토리를 조회할 때 `pending` + 만료된 메일을 찾아 `returned`로 바꾸고 보낸 사람 인벤토리에 돌려준다. 받기와 같은 조건부 UPDATE라 동시에 여러 번 실행돼도 한 번만 반환된다.
- **삭제**: `pending`이면 409. 받거나 반환된 뒤에만 지울 수 있다(아이템 유실 방지). 첨부 행은 `ON DELETE CASCADE`로 함께 지워진다.

## 4. 실행

```bash
DOTNET="/mnt/c/Program Files/dotnet/dotnet.exe"
"$DOTNET" user-secrets set "ConnectionStrings:MySql" "Server=127.0.0.1;Port=3306;Database=account;User ID=...;Password=..." --project Restful
"$DOTNET" run --project Restful --launch-profile http   # http://localhost:5099
```

- MySQL: 새 DB는 `db/schema.sql`, 기존 DB는 `db/migrate_001_mail_items.sql`.
- Redis: 127.0.0.1:6379 (`appsettings.json`의 `ConnectionStrings:Redis`).
- API 예시: `Restful/Restful.http`.
