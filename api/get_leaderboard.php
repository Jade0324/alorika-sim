<?php
/**
 * GET api/get_leaderboard.php?limit=10
 * Returns players ranked by the sum of their best score on each ticket.
 */
declare(strict_types=1);

require __DIR__ . '/db.php';

$limit = filter_var($_GET['limit'] ?? 10, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 50]]);
if ($limit === false) {
    $limit = 10;
}

try {
    $pdo = db();
} catch (Throwable $e) {
    json_out(['ok' => false, 'error' => 'database_unavailable', 'message' => 'MySQL is not reachable. Start MySQL in XAMPP or import schema.sql.'], 503);
}

try {
    $sql = 'SELECT name, tickets_completed, total_score, total_time, total_mistakes FROM ('
        . leaderboard_sql()
        . ') lb ORDER BY total_score DESC, total_time ASC, name ASC LIMIT ' . (int) $limit;
    $rows = $pdo->query($sql)->fetchAll();
} catch (Throwable $e) {
    json_out(['ok' => false, 'error' => 'query_failed', 'message' => 'Could not load the leaderboard.'], 500);
}

$entries = array_map(static fn (array $r): array => [
    'name' => $r['name'],
    'tickets_completed' => (int) $r['tickets_completed'],
    'total_score' => (int) $r['total_score'],
    'total_time' => (int) $r['total_time'],
    'total_mistakes' => (int) $r['total_mistakes'],
], $rows);

json_out(['ok' => true, 'source' => 'mysql', 'entries' => $entries]);
