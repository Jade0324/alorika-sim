<?php
/**
 * build_playlist.php — rebuilds assets/videos/playlist.json for Alorika TV.
 *
 * Scans assets/videos/ for video files (.mp4 / .webm / .m4v), keeps the titles and details you
 * already typed into playlist.json, adds new files (title made from the file name), drops entries
 * whose file is gone (zero-404), and links a poster (.jpg/.png/.webp) and captions (.vtt) that
 * share the video's base name, e.g.:
 *
 *   assets/videos/01-crimping-tutorial.mp4
 *   assets/videos/01-crimping-tutorial.jpg   ← poster / thumbnail (optional)
 *   assets/videos/01-crimping-tutorial.vtt   ← captions (optional)
 *
 * Usage (from the project root):   php tools/build_playlist.php
 *                                  php tools/build_playlist.php --dry-run
 * Files are listed in name order, so prefix them with 01-, 02-… to control the order.
 */
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('CLI only.');
}

$root = dirname(__DIR__);
$dir = $root . '/assets/videos';
$file = $dir . '/playlist.json';
$dryRun = in_array('--dry-run', $argv, true);

if (!is_dir($dir)) {
    fwrite(STDERR, "assets/videos/ does not exist.\n");
    exit(1);
}

$current = is_file($file) ? json_decode((string) file_get_contents($file), true) : null;
if (!is_array($current)) {
    $current = ['showreel' => true, 'videos' => []];
}
$known = [];
foreach ($current['videos'] ?? [] as $v) {
    if (is_array($v) && !empty($v['file'])) {
        $known[basename((string) $v['file'])] = $v;
    }
}

$videos = [];
$names = scandir($dir) ?: [];
sort($names, SORT_NATURAL | SORT_FLAG_CASE);
foreach ($names as $name) {
    if (!preg_match('/\.(mp4|webm|m4v)$/i', $name)) {
        continue;
    }
    $base = pathinfo($name, PATHINFO_FILENAME);
    $entry = $known[$name] ?? [];
    $entry['file'] = $name;
    if (empty($entry['title'])) {
        // "01-crimping-tutorial" → "Crimping tutorial"
        $title = preg_replace('/^\d+[\s._-]*/', '', $base);
        $title = trim(str_replace(['-', '_'], ' ', (string) $title));
        $entry['title'] = $title === '' ? $base : ucfirst($title);
    }
    foreach (['jpg', 'jpeg', 'png', 'webp'] as $ext) {
        if (is_file("$dir/$base.$ext")) {
            $entry['poster'] = "$base.$ext";
            break;
        }
    }
    if (isset($entry['poster']) && !is_file($dir . '/' . basename((string) $entry['poster']))) {
        unset($entry['poster']);
    }
    if (is_file("$dir/$base.vtt")) {
        $entry['captions'] = "$base.vtt";
    } elseif (isset($entry['captions']) && !is_file($dir . '/' . basename((string) $entry['captions']))) {
        unset($entry['captions']);
    }
    $mb = filesize("$dir/$name") / 1048576;
    if ($mb > 95) {
        fwrite(STDERR, sprintf("Warning: %s is %.0f MB. GitHub rejects files over 100 MB; compress it (see VIDEO.md).\n", $name, $mb));
    }
    $videos[] = $entry;
}

$out = [
    '_help' => 'Alorika TV playlist. Put .mp4 files in assets/videos/ and list them below (or run: php tools/build_playlist.php). See VIDEO.md.',
    '_example' => $current['_example'] ?? [
        'title' => 'How to crimp an RJ45 cable (T568B)',
        'file' => 'crimping-tutorial.mp4',
        'poster' => 'crimping-tutorial.jpg',
        'captions' => 'crimping-tutorial.vtt',
        'presenter' => 'Sir Uncle Dags (your name here)',
        'duration' => '4:32',
    ],
    'showreel' => $current['showreel'] ?? true,
    'videos' => $videos,
];

$json = json_encode($out, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) . "\n";
echo count($videos), " video(s):\n";
foreach ($videos as $v) {
    printf("  %-40s %s%s\n", $v['file'], $v['title'], isset($v['captions']) ? '  [captions]' : '');
}
if ($dryRun) {
    echo "(dry run: playlist.json not written)\n";
    exit(0);
}
file_put_contents($file, $json);
echo "playlist.json written.\n";
