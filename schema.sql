-- ============================================================
-- Alorika Tech Support Simulator — database schema
-- Import this file in phpMyAdmin (Import tab) or run:
--   mysql -u root < schema.sql
-- (api/db.php can also create everything automatically.)
-- ============================================================

CREATE DATABASE IF NOT EXISTS `alorika_sim`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `alorika_sim`;

-- OJT player profiles
CREATE TABLE IF NOT EXISTS `players` (
  `id`         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name`       VARCHAR(40)  NOT NULL,
  `created_at` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `last_seen`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_players_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per resolved ticket attempt
CREATE TABLE IF NOT EXISTS `ticket_logs` (
  `id`           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `player_id`    INT UNSIGNED NOT NULL,
  `ticket_code`  CHAR(3)      NOT NULL,              -- '101'..'105'
  `ticket_title` VARCHAR(80)  NOT NULL,
  `time_seconds` INT UNSIGNED NOT NULL,              -- completion time
  `mistakes`     INT UNSIGNED NOT NULL DEFAULT 0,
  `score`        INT UNSIGNED NOT NULL,              -- 0 - 1688 (incl. Pro Mode bonus)
  `grade`        CHAR(1)      NOT NULL,              -- S, A, B, C, D
  `completed_at` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_logs_player` (`player_id`),
  KEY `idx_logs_ticket` (`ticket_code`),
  CONSTRAINT `fk_logs_player`
    FOREIGN KEY (`player_id`) REFERENCES `players` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Convenience view: best score per ticket per player, summed (used for reports)
CREATE OR REPLACE VIEW `leaderboard` AS
SELECT p.`name`,
       COUNT(*)            AS tickets_completed,
       SUM(b.best_score)   AS total_score,
       SUM(b.best_time)    AS total_time,
       SUM(b.min_mistakes) AS total_mistakes
FROM `players` p
JOIN (
  SELECT `player_id`,
         `ticket_code`,
         MAX(`score`)        AS best_score,
         MIN(`time_seconds`) AS best_time,
         MIN(`mistakes`)     AS min_mistakes
  FROM `ticket_logs`
  GROUP BY `player_id`, `ticket_code`
) b ON b.player_id = p.id
GROUP BY p.id, p.`name`
ORDER BY total_score DESC, total_time ASC;
