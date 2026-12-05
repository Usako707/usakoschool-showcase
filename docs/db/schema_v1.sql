-- Usako School - Schema MySQL V1
-- Compatible MySQL 8+

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS resource_downloads;
DROP TABLE IF EXISTS resources;
DROP TABLE IF EXISTS mission_submissions;
DROP TABLE IF EXISTS missions;
DROP TABLE IF EXISTS classroom_members;
DROP TABLE IF EXISTS classrooms;
DROP TABLE IF EXISTS student_inventory;
DROP TABLE IF EXISTS reward_items;
DROP TABLE IF EXISTS student_badges;
DROP TABLE IF EXISTS badges;
DROP TABLE IF EXISTS student_skill_progress;
DROP TABLE IF EXISTS skills;
DROP TABLE IF EXISTS question_attempts;
DROP TABLE IF EXISTS game_sessions;
DROP TABLE IF EXISTS games;
DROP TABLE IF EXISTS student_profiles;
DROP TABLE IF EXISTS users;

SET FOREIGN_KEY_CHECKS = 1;

CREATE TABLE users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  email VARCHAR(191) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('teacher', 'parent', 'admin') NOT NULL DEFAULT 'teacher',
  first_name VARCHAR(80) NULL,
  last_name VARCHAR(80) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE student_profiles (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  owner_user_id BIGINT UNSIGNED NOT NULL,
  display_name VARCHAR(80) NOT NULL,
  avatar_code VARCHAR(60) NULL,
  age_group ENUM('5_6', '8_9') NOT NULL,
  grade ENUM('MS', 'GS', 'CP', 'CE1', 'CE2') NULL,
  stars INT UNSIGNED NOT NULL DEFAULT 0,
  coins INT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_student_profiles_owner (owner_user_id),
  CONSTRAINT fk_student_profiles_owner
    FOREIGN KEY (owner_user_id) REFERENCES users(id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE classrooms (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  owner_user_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(120) NOT NULL,
  description VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_classrooms_owner_name (owner_user_id, name),
  KEY idx_classrooms_owner (owner_user_id),
  CONSTRAINT fk_classrooms_owner
    FOREIGN KEY (owner_user_id) REFERENCES users(id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE classroom_members (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  classroom_id BIGINT UNSIGNED NOT NULL,
  student_profile_id BIGINT UNSIGNED NOT NULL,
  assigned_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_classroom_members (classroom_id, student_profile_id),
  KEY idx_classroom_members_class (classroom_id),
  KEY idx_classroom_members_student (student_profile_id),
  CONSTRAINT fk_classroom_members_class
    FOREIGN KEY (classroom_id) REFERENCES classrooms(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_classroom_members_student
    FOREIGN KEY (student_profile_id) REFERENCES student_profiles(id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE games (
  id SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(40) NOT NULL,
  name VARCHAR(120) NOT NULL,
  engine ENUM('canvas', 'phaser') NOT NULL,
  min_age TINYINT UNSIGNED NOT NULL,
  max_age TINYINT UNSIGNED NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_games_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE missions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  owner_user_id BIGINT UNSIGNED NOT NULL,
  classroom_id BIGINT UNSIGNED NOT NULL,
  game_id SMALLINT UNSIGNED NOT NULL,
  title VARCHAR(140) NOT NULL,
  instructions VARCHAR(300) NULL,
  target_difficulty TINYINT UNSIGNED NOT NULL DEFAULT 1,
  due_at DATETIME NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_missions_owner (owner_user_id),
  KEY idx_missions_classroom (classroom_id),
  KEY idx_missions_game (game_id),
  KEY idx_missions_active (is_active),
  KEY idx_missions_due (due_at),
  CONSTRAINT fk_missions_owner
    FOREIGN KEY (owner_user_id) REFERENCES users(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_missions_classroom
    FOREIGN KEY (classroom_id) REFERENCES classrooms(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_missions_game
    FOREIGN KEY (game_id) REFERENCES games(id)
    ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE game_sessions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_profile_id BIGINT UNSIGNED NOT NULL,
  game_id SMALLINT UNSIGNED NOT NULL,
  difficulty_level TINYINT UNSIGNED NOT NULL DEFAULT 1,
  score INT UNSIGNED NOT NULL DEFAULT 0,
  stars_earned TINYINT UNSIGNED NOT NULL DEFAULT 0,
  coins_earned INT UNSIGNED NOT NULL DEFAULT 0,
  device ENUM('mobile', 'tablet', 'desktop') NULL,
  started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ended_at DATETIME NULL,
  PRIMARY KEY (id),
  KEY idx_game_sessions_student (student_profile_id),
  KEY idx_game_sessions_game (game_id),
  KEY idx_game_sessions_started (started_at),
  CONSTRAINT fk_game_sessions_student
    FOREIGN KEY (student_profile_id) REFERENCES student_profiles(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_game_sessions_game
    FOREIGN KEY (game_id) REFERENCES games(id)
    ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE mission_submissions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  mission_id BIGINT UNSIGNED NOT NULL,
  student_profile_id BIGINT UNSIGNED NOT NULL,
  status ENUM('assigned', 'completed') NOT NULL DEFAULT 'assigned',
  completed_at DATETIME NULL,
  game_session_id BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_mission_submissions (mission_id, student_profile_id),
  KEY idx_mission_submissions_mission (mission_id),
  KEY idx_mission_submissions_student (student_profile_id),
  KEY idx_mission_submissions_session (game_session_id),
  CONSTRAINT fk_mission_submissions_mission
    FOREIGN KEY (mission_id) REFERENCES missions(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_mission_submissions_student
    FOREIGN KEY (student_profile_id) REFERENCES student_profiles(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_mission_submissions_session
    FOREIGN KEY (game_session_id) REFERENCES game_sessions(id)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE question_attempts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  session_id BIGINT UNSIGNED NOT NULL,
  question_order SMALLINT UNSIGNED NOT NULL,
  prompt_json JSON NOT NULL,
  correct_answer VARCHAR(32) NOT NULL,
  selected_answer VARCHAR(32) NULL,
  is_correct TINYINT(1) NOT NULL,
  response_ms INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_question_attempts_session (session_id),
  CONSTRAINT fk_question_attempts_session
    FOREIGN KEY (session_id) REFERENCES game_sessions(id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE skills (
  id SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(50) NOT NULL,
  name VARCHAR(120) NOT NULL,
  domain ENUM('math', 'color', 'logic') NOT NULL,
  description VARCHAR(255) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_skills_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE student_skill_progress (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_profile_id BIGINT UNSIGNED NOT NULL,
  skill_id SMALLINT UNSIGNED NOT NULL,
  mastery_score DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  level TINYINT UNSIGNED NOT NULL DEFAULT 1,
  streak_correct TINYINT UNSIGNED NOT NULL DEFAULT 0,
  last_practiced_at DATETIME NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_student_skill (student_profile_id, skill_id),
  KEY idx_student_skill_student (student_profile_id),
  KEY idx_student_skill_skill (skill_id),
  CONSTRAINT fk_student_skill_student
    FOREIGN KEY (student_profile_id) REFERENCES student_profiles(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_student_skill_skill
    FOREIGN KEY (skill_id) REFERENCES skills(id)
    ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE badges (
  id SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(50) NOT NULL,
  name VARCHAR(120) NOT NULL,
  description VARCHAR(255) NULL,
  icon_url VARCHAR(255) NULL,
  unlock_rule_json JSON NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_badges_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE student_badges (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_profile_id BIGINT UNSIGNED NOT NULL,
  badge_id SMALLINT UNSIGNED NOT NULL,
  earned_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_student_badge (student_profile_id, badge_id),
  KEY idx_student_badges_student (student_profile_id),
  KEY idx_student_badges_badge (badge_id),
  CONSTRAINT fk_student_badges_student
    FOREIGN KEY (student_profile_id) REFERENCES student_profiles(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_student_badges_badge
    FOREIGN KEY (badge_id) REFERENCES badges(id)
    ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE reward_items (
  id SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(50) NOT NULL,
  name VARCHAR(120) NOT NULL,
  item_type ENUM('avatar', 'sticker', 'skin') NOT NULL,
  price_coins INT UNSIGNED NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_reward_items_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE student_inventory (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_profile_id BIGINT UNSIGNED NOT NULL,
  reward_item_id SMALLINT UNSIGNED NOT NULL,
  equipped TINYINT(1) NOT NULL DEFAULT 0,
  obtained_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_student_inventory (student_profile_id, reward_item_id),
  KEY idx_student_inventory_student (student_profile_id),
  KEY idx_student_inventory_item (reward_item_id),
  CONSTRAINT fk_student_inventory_student
    FOREIGN KEY (student_profile_id) REFERENCES student_profiles(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_student_inventory_item
    FOREIGN KEY (reward_item_id) REFERENCES reward_items(id)
    ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE resources (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  slug VARCHAR(120) NOT NULL,
  title VARCHAR(180) NOT NULL,
  description TEXT NULL,
  level ENUM('Maternelle', 'CP', 'CE1', 'CE2', 'Mixte') NOT NULL,
  subject ENUM('Addition', 'Soustraction', 'Multiplication', 'Couleurs', 'Mixte') NOT NULL,
  theme ENUM('Fantasy', 'General') NOT NULL DEFAULT 'Fantasy',
  file_url VARCHAR(255) NOT NULL,
  file_type ENUM('pdf', 'zip', 'image') NOT NULL DEFAULT 'pdf',
  is_published TINYINT(1) NOT NULL DEFAULT 0,
  created_by BIGINT UNSIGNED NOT NULL,
  published_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_resources_slug (slug),
  KEY idx_resources_level_subject (level, subject),
  KEY idx_resources_created_by (created_by),
  CONSTRAINT fk_resources_created_by
    FOREIGN KEY (created_by) REFERENCES users(id)
    ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE resource_downloads (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  resource_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  downloaded_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_resource_downloads_resource (resource_id),
  KEY idx_resource_downloads_user (user_id),
  KEY idx_resource_downloads_date (downloaded_at),
  CONSTRAINT fk_resource_downloads_resource
    FOREIGN KEY (resource_id) REFERENCES resources(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_resource_downloads_user
    FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Seed minimal des jeux V1
INSERT INTO games (code, name, engine, min_age, max_age, is_active) VALUES
('coloriage_mystere', 'Coloriage Mystère', 'canvas', 5, 9, 1),
('atelier_potions', 'Atelier des Potions', 'phaser', 5, 7, 1),
('attrape_bonne_reponse', 'Attrape la Bonne Réponse', 'phaser', 7, 10, 1);
