-- 우편함 아이템 첨부 + 인벤토리. 여러 번 실행해도 결과가 같다(멱등).
--   mysql -u root -p account < db/migrate_001_mail_items.sql

USE `account`;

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

-- web_mail 변경: MySQL 8.0은 ADD COLUMN/INDEX IF NOT EXISTS가 없어 information_schema로 확인
DROP PROCEDURE IF EXISTS `migrate_001`;
DELIMITER //
CREATE PROCEDURE `migrate_001`()
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'web_mail' AND COLUMN_NAME = 'item_status') THEN
    ALTER TABLE `web_mail`
      ADD COLUMN `item_status` enum('none','pending','claimed','returned') NOT NULL DEFAULT 'none' AFTER `read_date`,
      ADD COLUMN `item_date`   datetime DEFAULT NULL AFTER `item_status`;
  END IF;

  -- 새 인덱스를 먼저 만들어야 외래 키가 쓰던 인덱스를 지울 수 있음
  IF NOT EXISTS (SELECT 1 FROM information_schema.STATISTICS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'web_mail' AND INDEX_NAME = 'receiver_list_idx') THEN
    ALTER TABLE `web_mail` ADD KEY `receiver_list_idx` (`receiver_id`, `id`);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.STATISTICS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'web_mail' AND INDEX_NAME = 'receiver_pending_idx') THEN
    ALTER TABLE `web_mail` ADD KEY `receiver_pending_idx` (`receiver_id`, `item_status`, `expire_date`);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.STATISTICS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'web_mail' AND INDEX_NAME = 'sender_pending_idx') THEN
    ALTER TABLE `web_mail` ADD KEY `sender_pending_idx` (`sender_id`, `item_status`, `expire_date`);
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.STATISTICS
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'web_mail' AND INDEX_NAME = 'receiver_expire_idx') THEN
    ALTER TABLE `web_mail` DROP KEY `receiver_expire_idx`;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.STATISTICS
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'web_mail' AND INDEX_NAME = 'web_mail_sender_fk') THEN
    ALTER TABLE `web_mail` DROP KEY `web_mail_sender_fk`;
  END IF;
END //
DELIMITER ;
CALL `migrate_001`();
DROP PROCEDURE `migrate_001`;
