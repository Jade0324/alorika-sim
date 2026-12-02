<?php
/**
 * db.php — shared PDO connection + helpers for the Alorika Tech Support Simulator.
 *
 * Default credentials match a fresh XAMPP install (root / no password).
 * Ports are tried in order: 3306 is the XAMPP default, 3307 is what XAMPP
 * uses when another MySQL server already owns 3306.
 * If the `alorika_sim` database does not exist yet it is created automatically,
 * and the tables are created on first use (same structure as schema.sql).
 */
declare(strict_types=1);

const DB_HOST = '127.0.0.1';
const DB_PORTS = [3306, 3307];
const DB_NAME = 'alorika_sim';
const DB_USER = 'root';
const DB_PASS = '';

const TICKETS = [
    '101' => ['title' => 'Faulty Monitor', 'par' => 240],
    '102' => ['title' => 'No Internet / LAN Repair', 'par' => 200],
    '103' => ['title' => 'Network Switch Reset', 'par' => 120],
    '104' => ['title' => 'PC POST / RAM Replacement', 'par' => 210],
    '105' => ['title' => 'DNS & IP Network Repair', 'par' => 150],
];

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

function json_out(array $payload, int $status = 200): void
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function pdo_options(): array
{
    return [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::ATTR_TIMEOUT => 3,
    ];
}

function db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $lastError = null;
    foreach (DB_PORTS as $port) {
        try {
            $conn = connect_port($port);
            ensure_schema($conn);
            $pdo = $conn;
            return $pdo;
        } catch (PDOException $e) {
            $lastError = $e;
        }
    }
    throw $lastError ?? new RuntimeException('No database port configured.');
}

function connect_port(int $port): PDO
{
    $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', DB_HOST, $port, DB_NAME);
    try {
        return new PDO($dsn, DB_USER, DB_PASS, pdo_options());
    } catch (PDOException $e) {
        $unknownDatabase = (int) $e->getCode() === 1049 || str_contains($e->getMessage(), '[1049]');
        if (!$unknownDatabase) {
            throw $e;
        }
    }
    $server = new PDO(sprintf('mysql:host=%s;port=%d;charset=utf8mb4', DB_HOST, $port), DB_USER, DB_PASS, pdo_options());
    $server->exec('CREATE DATABASE IF NOT EXISTS `' . DB_NAME . '` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
    $server = null;
    return new PDO($dsn, DB_USER, DB_PASS, pdo_options());
}

function ensure_schema(PDO $pdo): void
{
    $pdo->exec(
        'CREATE TABLE IF NOT EXISTS players (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            name VARCHAR(40) NOT NULL,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            last_seen DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            UNIQUE KEY uq_players_name (name)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );
    $pdo->exec(
        'CREATE TABLE IF NOT EXISTS ticket_logs (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            player_id INT UNSIGNED NOT NULL,
            ticket_code CHAR(3) NOT NULL,
            ticket_title VARCHAR(80) NOT NULL,
            time_seconds INT UNSIGNED NOT NULL,
            mistakes INT UNSIGNED NOT NULL DEFAULT 0,
            score INT UNSIGNED NOT NULL,
            grade CHAR(1) NOT NULL,
            completed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            KEY idx_logs_player (player_id),
            KEY idx_logs_ticket (ticket_code),
            CONSTRAINT fk_logs_player FOREIGN KEY (player_id) REFERENCES players (id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );
}

/** Same formula as computeScore() in js/api.js. */
function compute_score(string $ticketCode, int $time, int $mistakes, bool $proMode = false, int $hintsUsed = 0, int $diagBonus = 0): array
{
    $par = TICKETS[$ticketCode]['par'] ?? 180;
    $time = max(1, $time);
    $mistakes = max(0, $mistakes);
    $hintsUsed = max(0, min(10, $hintsUsed));
    $diagBonus = max(0, min(100, $diagBonus));
    $accuracy = max(0, 500 - 125 * $mistakes);
    $speed = $time <= $par ? 500 : (int) max(0, round(500 - ($time - $par) * 2.5));
    $flawless = $mistakes === 0 ? 150 : 0;
    $express = $time <= $par * 0.6 ? 100 : 0;
    $hintPenalty = $proMode ? $hintsUsed * 50 : 0;
    $base = max(0, $accuracy + $speed + $flawless + $express + $diagBonus - $hintPenalty);
    $proBonus = $proMode ? (int) round($base * 0.25) : 0;
    $total = $base + $proBonus;
    $grade = 'D';
    if ($total >= 1150) {
        $grade = 'S';
    } elseif ($total >= 1000) {
        $grade = 'A';
    } elseif ($total >= 800) {
        $grade = 'B';
    } elseif ($total >= 600) {
        $grade = 'C';
    }
    return ['total' => $total, 'grade' => $grade, 'pro_bonus' => $proBonus];
}

/** Best score per ticket per player, summed. Shared by leaderboard + rank lookup. */
function leaderboard_sql(): string
{
    return 'SELECT p.id AS player_id,
                   p.name,
                   COUNT(*) AS tickets_completed,
                   SUM(b.best_score) AS total_score,
                   SUM(b.best_time) AS total_time,
                   SUM(b.min_mistakes) AS total_mistakes
            FROM players p
            JOIN (
                SELECT player_id,
                       ticket_code,
                       MAX(score) AS best_score,
                       MIN(time_seconds) AS best_time,
                       MIN(mistakes) AS min_mistakes
                FROM ticket_logs
                GROUP BY player_id, ticket_code
            ) b ON b.player_id = p.id
            GROUP BY p.id, p.name';
}

function clean_name(string $raw): string
{
    $name = trim(strip_tags($raw));
    $name = preg_replace('/\s+/u', ' ', $name) ?? '';
    $name = preg_replace('/[^\p{L}\p{N} ._\'-]/u', '', $name) ?? '';
    return trim($name);
}
