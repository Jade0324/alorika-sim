<?php
/**
 * POST api/save_ticket.php
 * Body (JSON): { player_name, ticket_code, time_seconds, mistakes }
 * The score and grade are recomputed server-side so they cannot be forged.
 */
declare(strict_types=1);

require __DIR__ . '/db.php';

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    json_out(['ok' => false, 'error' => 'method_not_allowed', 'message' => 'Use POST.'], 405);
}

$input = json_decode((string) file_get_contents('php://input'), true);
if (!is_array($input)) {
    $input = $_POST;
}

$name = clean_name((string) ($input['player_name'] ?? ''));
$ticketCode = (string) ($input['ticket_code'] ?? '');
$time = filter_var($input['time_seconds'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 86400]]);
$mistakes = filter_var($input['mistakes'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 0, 'max_range' => 999]]);
$proMode = !empty($input['pro_mode']);
$hintsUsed = filter_var($input['hints_used'] ?? 0, FILTER_VALIDATE_INT, ['options' => ['min_range' => 0, 'max_range' => 50]]);
$diagBonus = filter_var($input['diag_bonus'] ?? 0, FILTER_VALIDATE_INT, ['options' => ['min_range' => 0, 'max_range' => 100]]);
if ($hintsUsed === false) {
    $hintsUsed = 0;
}
if ($diagBonus === false) {
    $diagBonus = 0;
}

$errors = [];
if (!preg_match('/^.{2,40}$/u', $name)) {
    $errors[] = 'player_name must be 2-40 characters.';
}
if (!array_key_exists($ticketCode, TICKETS)) {
    $errors[] = 'Unknown ticket_code.';
}
if ($time === false) {
    $errors[] = 'time_seconds must be an integer between 1 and 86400.';
}
if ($mistakes === false) {
    $errors[] = 'mistakes must be an integer between 0 and 999.';
}
if ($errors) {
    json_out(['ok' => false, 'error' => 'validation_failed', 'message' => implode(' ', $errors)], 422);
}

try {
    $pdo = db();
} catch (Throwable $e) {
    json_out(['ok' => false, 'error' => 'database_unavailable', 'message' => 'MySQL is not reachable. Start MySQL in XAMPP or import schema.sql.'], 503);
}

$score = compute_score($ticketCode, $time, $mistakes, $proMode, $hintsUsed, $diagBonus);

try {
    $pdo->beginTransaction();

    $upsert = $pdo->prepare(
        'INSERT INTO players (name) VALUES (:name)
         ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id), last_seen = CURRENT_TIMESTAMP'
    );
    $upsert->execute([':name' => $name]);
    $playerId = (int) $pdo->lastInsertId();

    $insert = $pdo->prepare(
        'INSERT INTO ticket_logs (player_id, ticket_code, ticket_title, time_seconds, mistakes, score, grade)
         VALUES (:player_id, :ticket_code, :ticket_title, :time_seconds, :mistakes, :score, :grade)'
    );
    $insert->execute([
        ':player_id' => $playerId,
        ':ticket_code' => $ticketCode,
        ':ticket_title' => TICKETS[$ticketCode]['title'],
        ':time_seconds' => $time,
        ':mistakes' => $mistakes,
        ':score' => $score['total'],
        ':grade' => $score['grade'],
    ]);
    $logId = (int) $pdo->lastInsertId();

    $pdo->commit();
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    json_out(['ok' => false, 'error' => 'save_failed', 'message' => 'Could not save the ticket log.'], 500);
}

// Player's leaderboard standing after this save (same tie-break as get_leaderboard.php).
$board = $pdo->query(
    'SELECT player_id, name, total_score, total_time FROM (' . leaderboard_sql() . ') lb
     ORDER BY total_score DESC, total_time ASC, name ASC'
)->fetchAll();
$myTotal = 0;
$rank = 1;
foreach ($board as $idx => $row) {
    if ((int) $row['player_id'] === $playerId) {
        $myTotal = (int) $row['total_score'];
        $rank = $idx + 1;
        break;
    }
}

json_out([
    'ok' => true,
    'source' => 'mysql',
    'log_id' => $logId,
    'player_id' => $playerId,
    'score' => $score['total'],
    'grade' => $score['grade'],
    'total_score' => $myTotal,
    'rank' => $rank,
]);
