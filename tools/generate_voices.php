<?php
/**
 * generate_voices.php — builds the NPC voice-bark pack with the ElevenLabs API.
 *
 * Reads   assets/voice/lines.json   (the script: voices + lines)
 * Writes  assets/voice/<id>.mp3     (one clip per line, skipped if it already exists)
 *         assets/voice/manifest.json (only clips that exist on disk -> zero 404s in the game)
 *
 * The API key is only read here, on the command line. The game never needs it at runtime.
 *
 * Usage (from the project root):
 *   php tools/generate_voices.php --dry-run
 *   php tools/generate_voices.php --key-file=C:/Users/you/elevenlabs.key
 *   php tools/generate_voices.php --only=m_welcome,j_hi --reserve=200
 *   php tools/generate_voices.php --manifest-only
 *   php tools/generate_voices.php --cost-per-char=0.5   (flash models bill ~0.5 credit/char)
 *
 * Key lookup order: --key-file, env ELEVENLABS_API_KEY, ./elevenlabs.key, ~/elevenlabs.key
 */
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('CLI only.');
}

$root = dirname(__DIR__);
$voiceDir = $root . '/assets/voice';
$opts = getopt('', ['dry-run', 'manifest-only', 'key-file:', 'only:', 'reserve:', 'force', 'cost-per-char:']);
$dryRun = isset($opts['dry-run']);
$reserve = isset($opts['reserve']) ? max(0, (int) $opts['reserve']) : 300;
// Credits charged per character. 1.0 is the safe default; eleven_flash_v2_5 measured at 0.5 on this account.
$costPerChar = isset($opts['cost-per-char']) ? max(0.1, (float) $opts['cost-per-char']) : 1.0;
$only = isset($opts['only']) ? array_filter(array_map('trim', explode(',', (string) $opts['only']))) : [];

$script = json_decode((string) file_get_contents($voiceDir . '/lines.json'), true);
if (!is_array($script) || empty($script['lines'])) {
    fwrite(STDERR, "lines.json is missing or invalid.\n");
    exit(1);
}

function write_manifest(array $script, string $voiceDir): int
{
    $clips = [];
    foreach ($script['lines'] as $line) {
        $file = $line['id'] . '.mp3';
        if (!is_file($voiceDir . '/' . $file)) {
            continue;
        }
        $speaker = $script['voices'][$line['speaker']]['name'] ?? $line['speaker'];
        $clips[] = [
            'id' => $line['id'],
            'speaker' => $line['speaker'],
            'name' => $speaker,
            'group' => $line['group'],
            'text' => $line['text'],
            'file' => 'assets/voice/' . $file,
        ];
    }
    file_put_contents($voiceDir . '/manifest.json', json_encode(['clips' => $clips], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) . "\n");
    return count($clips);
}

if (isset($opts['manifest-only'])) {
    echo 'manifest.json written with ', write_manifest($script, $voiceDir), " clips.\n";
    exit(0);
}

function find_key(array $opts, string $root): ?string
{
    $candidates = [];
    if (!empty($opts['key-file'])) {
        $candidates[] = (string) $opts['key-file'];
    }
    $env = getenv('ELEVENLABS_API_KEY');
    if ($env) {
        return trim($env);
    }
    $candidates[] = $root . '/elevenlabs.key';
    $home = getenv('USERPROFILE') ?: getenv('HOME');
    if ($home) {
        $candidates[] = $home . '/elevenlabs.key';
    }
    foreach ($candidates as $path) {
        if (is_file($path)) {
            $key = trim((string) file_get_contents($path));
            if ($key !== '') {
                return $key;
            }
        }
    }
    return null;
}

function api(string $method, string $url, string $key, ?array $body = null): array
{
    $ch = curl_init($url);
    $headers = ['xi-api-key: ' . $key, 'Accept: */*'];
    if ($body !== null) {
        $headers[] = 'Content-Type: application/json';
        curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($body));
    }
    curl_setopt_array($ch, [
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 60,
    ]);
    $data = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    $err = curl_error($ch);
    curl_close($ch);
    return [$status, $data === false ? $err : $data];
}

function remaining_credits(string $key): ?int
{
    [$status, $data] = api('GET', 'https://api.elevenlabs.io/v1/user/subscription', $key);
    if ($status !== 200) {
        return null;
    }
    $sub = json_decode($data, true);
    return (int) $sub['character_limit'] - (int) $sub['character_count'];
}

// Work out what is missing.
$todo = [];
foreach ($script['lines'] as $line) {
    if ($only && !in_array($line['id'], $only, true)) {
        continue;
    }
    if (!isset($script['voices'][$line['speaker']])) {
        fwrite(STDERR, "Unknown speaker '{$line['speaker']}' in line {$line['id']}.\n");
        exit(1);
    }
    if (!isset($opts['force']) && is_file($voiceDir . '/' . $line['id'] . '.mp3')) {
        continue;
    }
    $todo[] = $line;
}
$needed = array_sum(array_map(static fn (array $l): int => mb_strlen($l['text']), $todo));
echo count($todo), " clip(s) to generate, {$needed} characters (reserve kept: {$reserve}).\n";
foreach ($todo as $line) {
    printf("  %-12s %-7s %3d  %s\n", $line['id'], $line['speaker'], mb_strlen($line['text']), $line['text']);
}
if ($dryRun || !$todo) {
    echo 'manifest.json written with ', write_manifest($script, $voiceDir), " clips.\n";
    exit(0);
}

$key = find_key($opts, $root);
if ($key === null) {
    fwrite(STDERR, "No ElevenLabs key found (use --key-file=... or ELEVENLABS_API_KEY).\n");
    exit(1);
}
$left = remaining_credits($key);
if ($left === null) {
    fwrite(STDERR, "Could not read the subscription (bad key or network).\n");
    exit(1);
}
echo "Credits remaining before: {$left}\n";

$made = 0;
foreach ($todo as $line) {
    $cost = (int) ceil(mb_strlen($line['text']) * $costPerChar);
    if ($left - $cost < $reserve) {
        echo "STOP: '{$line['id']}' needs {$cost}, only {$left} left (reserve {$reserve}).\n";
        break;
    }
    $voice = $script['voices'][$line['speaker']];
    $url = sprintf(
        'https://api.elevenlabs.io/v1/text-to-speech/%s?output_format=%s',
        rawurlencode($voice['voice_id']),
        rawurlencode($script['output_format'] ?? 'mp3_44100_64')
    );
    [$status, $audio] = api('POST', $url, $key, [
        'text' => $line['text'],
        'model_id' => $script['model_id'] ?? 'eleven_flash_v2_5',
        'voice_settings' => $voice['settings'] ?? null,
    ]);
    if ($status !== 200 || strlen($audio) < 1000) {
        echo "FAIL {$line['id']}: HTTP {$status} ", substr((string) $audio, 0, 200), "\n";
        break;
    }
    file_put_contents($voiceDir . '/' . $line['id'] . '.mp3', $audio);
    $left -= $cost;
    $made++;
    printf("ok  %-12s %6d bytes\n", $line['id'], strlen($audio));
}

$after = remaining_credits($key);
echo "Generated {$made} clip(s). Credits remaining after: ", $after ?? 'unknown', "\n";
echo 'manifest.json written with ', write_manifest($script, $voiceDir), " clips.\n";
