-- 프로필 사진 번호 추가(2026-12-29). 이미 만든 DB에 한 번 실행
ALTER TABLE `user` ADD COLUMN `avatar` tinyint unsigned NOT NULL DEFAULT 0 AFTER `nickname`;
