-- OZServer DB 스키마 (MySQL 8.0, X Plugin 33060으로 접속)
-- 서버는 시작 시 테이블을 만들지 않는다. 처음 한 번 이 파일을 실행한다.
--   mysql -u root -p < db/schema.sql
-- docker-compose.yml을 쓰면 MySQL 컨테이너가 처음 시작될 때 자동으로 실행된다.

CREATE DATABASE IF NOT EXISTS `account` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE `account`;

-- 유저 계정. 로그인 ID(uuid)로 조회하고, 없으면 자동 생성(닉네임은 서버가 '#' + 15자리 숫자로 생성)
--   SELECT id, nickname FROM user WHERE uuid = ?                     (로그인, Redis 캐시 미적중 시)
--   INSERT INTO user (uuid, nickname, login_date) VALUES (?, ?, NOW()) (신규)
--   UPDATE user SET login_date = NOW() WHERE id IN (...)               (지연 쓰기, 1초 또는 1000개 묶음)
CREATE TABLE IF NOT EXISTS `user` (
  `id`           int          NOT NULL AUTO_INCREMENT,
  `uuid`         varchar(20)  NOT NULL,                           -- 로그인 ID (UserManager::MAX_UUID_LENGTH)
  `nickname`     varchar(20)  NOT NULL,                           -- 중복 불가(가입 때 유저가 정함)
  `avatar`       tinyint unsigned NOT NULL DEFAULT 0,             -- 프로필 사진 번호(UserManager::AVATAR_COUNT)
  `created_date` datetime     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `login_date`   datetime     DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uuid_UNIQUE` (`uuid`),
  UNIQUE KEY `nickname_UNIQUE` (`nickname`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 웹게임(Pixel Raiders) 모드별 최고 기록. mode = RecordMode(1 생존 일수, 2 협동 웨이브). 순위 조회는 Redis(oz:rank:*) 우선
--   INSERT ... ON DUPLICATE KEY UPDATE best = GREATEST(best, ?)   (제출, 낮으면 그대로)
--   SELECT COUNT(*) FROM game_record WHERE mode = ? AND best > ?    (순위 = 높은 기록 수 + 1)
CREATE TABLE IF NOT EXISTS `game_record` (
  `user_id`      int          NOT NULL,
  `mode`         tinyint      NOT NULL,
  `best`         int unsigned NOT NULL,
  `updated_date` datetime     NOT NULL DEFAULT CURRENT_TIMESTAMP,   -- 기록이 오른 시각
  PRIMARY KEY (`user_id`, `mode`),
  KEY `mode_best` (`mode`, `best`),
  CONSTRAINT `fk_game_record_user` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 외부 계정 연동(구글 등). provider = 연동 종류('google'), subject = 그 서비스의 계정 고유값(구글 ID 토큰의 sub).
-- 한 외부 계정은 유저 1명에, 한 유저는 연동 종류마다 1개. 이메일·이름은 저장하지 않음
--   SELECT user_id FROM user_auth WHERE provider = ? AND subject = ?            (구글 로그인)
--   INSERT IGNORE INTO user_auth (provider, subject, user_id) VALUES (?, ?, ?)  (첫 로그인 때 연결)
CREATE TABLE IF NOT EXISTS `user_auth` (
  `provider`     varchar(16)  CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `subject`      varchar(64)  CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id`      int          NOT NULL,
  `created_date` datetime     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`provider`, `subject`),
  UNIQUE KEY `user_provider` (`user_id`, `provider`),
  CONSTRAINT `fk_user_auth_user` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 로그인 유지 토큰(구글로 로그인한 브라우저가 저장, 다음 접속 때 구글 없이 로그인). 원문이 아닌 SHA-256(16진수)만 저장.
-- 유효 30일(쓸 때마다 연장), 유저당 최대 5개(기기별, 넘으면 오래된 것부터 삭제), 로그아웃 때 삭제
--   SELECT user_id FROM user_login_token WHERE token_hash = ? AND expires_date > NOW()
CREATE TABLE IF NOT EXISTS `user_login_token` (
  `token_hash`   char(64)     CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id`      int          NOT NULL,
  `expires_date` datetime     NOT NULL,
  `created_date` datetime     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`token_hash`),
  KEY `user_created` (`user_id`, `created_date`),
  CONSTRAINT `fk_user_login_token_user` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
