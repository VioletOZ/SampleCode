-- RestfulC# DB 스키마 (MySQL 8.0.19+, account DB). 새 DB에 처음 한 번 실행한다.
--   mysql -u root -p < db/schema.sql
-- 이미 만든 DB는 migrate_*.sql을 번호 순서대로 실행한다(멱등).

CREATE DATABASE IF NOT EXISTS `account` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE `account`;

CREATE TABLE IF NOT EXISTS `web_user` (
  `id`            int          NOT NULL AUTO_INCREMENT,
  `login_id`      varchar(20)  NOT NULL,
  `password_hash` varchar(128) NOT NULL,
  `nickname`      varchar(12)  NOT NULL,
  `created_date`  datetime     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `login_date`    datetime     DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `login_id_UNIQUE` (`login_id`),
  UNIQUE KEY `nickname_UNIQUE` (`nickname`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 받은 메일. 만료(expire_date)된 메일은 조회에서 제외
-- item_status: none(첨부 없음) / pending(받기 전) / claimed(받은 사람이 받음) / returned(만료되어 보낸 사람에게 반환)
CREATE TABLE IF NOT EXISTS `web_mail` (
  `id`           bigint        NOT NULL AUTO_INCREMENT,
  `sender_id`    int           NOT NULL,
  `receiver_id`  int           NOT NULL,
  `title`        varchar(50)   NOT NULL,
  `body`         varchar(1000) NOT NULL,
  `created_date` datetime      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `read_date`    datetime      DEFAULT NULL,
  `item_status`  enum('none','pending','claimed','returned') NOT NULL DEFAULT 'none',
  `item_date`    datetime      DEFAULT NULL,
  `expire_date`  datetime      NOT NULL,
  PRIMARY KEY (`id`),
  KEY `receiver_list_idx`    (`receiver_id`, `id`),
  KEY `receiver_pending_idx` (`receiver_id`, `item_status`, `expire_date`),
  KEY `sender_pending_idx`   (`sender_id`, `item_status`, `expire_date`),
  CONSTRAINT `web_mail_sender_fk`   FOREIGN KEY (`sender_id`)   REFERENCES `web_user` (`id`),
  CONSTRAINT `web_mail_receiver_fk` FOREIGN KEY (`receiver_id`) REFERENCES `web_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `web_item` (
  `id`   int         NOT NULL,
  `name` varchar(30) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `name_UNIQUE` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

INSERT INTO `web_item` (`id`, `name`) VALUES (1, '골드'), (2, '천조각'), (3, '철조각') AS new
  ON DUPLICATE KEY UPDATE `name` = new.`name`;

CREATE TABLE IF NOT EXISTS `web_inventory` (
  `user_id` int             NOT NULL,
  `item_id` int             NOT NULL,
  `count`   bigint unsigned NOT NULL DEFAULT 0,
  PRIMARY KEY (`user_id`, `item_id`),
  KEY `web_inventory_item_fk` (`item_id`),
  CONSTRAINT `web_inventory_user_fk` FOREIGN KEY (`user_id`) REFERENCES `web_user` (`id`),
  CONSTRAINT `web_inventory_item_fk` FOREIGN KEY (`item_id`) REFERENCES `web_item` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 메일 첨부: 메일당 최대 5칸(slot 1~5), 칸마다 개수, 같은 아이템은 한 칸만
CREATE TABLE IF NOT EXISTS `web_mail_item` (
  `mail_id` bigint       NOT NULL,
  `slot`    tinyint      NOT NULL,
  `item_id` int          NOT NULL,
  `count`   int unsigned NOT NULL,
  PRIMARY KEY (`mail_id`, `slot`),
  UNIQUE KEY `mail_item_UNIQUE` (`mail_id`, `item_id`),
  KEY `web_mail_item_item_fk` (`item_id`),
  CONSTRAINT `web_mail_item_slot_chk`  CHECK (`slot` BETWEEN 1 AND 5),
  CONSTRAINT `web_mail_item_count_chk` CHECK (`count` > 0),
  CONSTRAINT `web_mail_item_mail_fk` FOREIGN KEY (`mail_id`) REFERENCES `web_mail` (`id`) ON DELETE CASCADE,
  CONSTRAINT `web_mail_item_item_fk` FOREIGN KEY (`item_id`) REFERENCES `web_item` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
