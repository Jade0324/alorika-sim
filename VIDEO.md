# Alorika TV: adding your own video tutorials

The wall-mounted TV in the **IT Support Hub**, Sir Uncle Dags' room (on the east wall, across from his desk),
plays your own video tutorials. Until you add any, it runs an animated **company showreel**: brand intro, live
IT Hub stats, team cards, tech tips, a training-labs promo and a news ticker.

Players click the TV to open **theater mode**: a big player with normal video controls
(play/pause, seek, volume, fullscreen, captions) and a playlist.

---

## 1. Record and export

| Setting | Use |
|---|---|
| Format | **MP4 (H.264 video + AAC audio)**. `.webm` and `.m4v` also work. |
| Resolution | 1280×720 (720p) is plenty for the TV and theater mode; 1080p is fine too. |
| Bitrate | 2–5 Mbps. A 5-minute 720p tutorial is then about 75–190 MB, so compress to keep each file **under 95 MB**: GitHub rejects files over 100 MB. |
| Audio | Mono or stereo, 128 kbps AAC. Record in a quiet room. Your voice is what makes it personal! |

The free tool **HandBrake** works well: choose the *Fast 720p30* preset and set *Constant Quality ≈ 24*.
Phones and OBS Studio both export H.264 MP4 directly.

## 2. Add the files

Put everything in `assets/videos/`, using the same base name for each video's extras:

```
assets/videos/
  01-crimping-tutorial.mp4    ← the video (the 01-, 02- prefix sets the order)
  01-crimping-tutorial.jpg    ← optional thumbnail / poster (16:9)
  01-crimping-tutorial.vtt    ← optional captions (WebVTT)
  02-pc-teardown.mp4
```

Then update the playlist in one of two ways:

- **Automatic:** run `php tools/build_playlist.php` from the project folder (with XAMPP:
  `C:\xampp\php\php.exe tools\build_playlist.php`). It adds new videos, keeps the titles you
  already wrote, links posters and captions with the same name, and removes entries whose file
  is gone, so the TV never asks for a missing file.
- **By hand:** edit `assets/videos/playlist.json`.

```json
{
  "showreel": true,
  "videos": [
    {
      "title": "How to crimp an RJ45 cable (T568B)",
      "file": "01-crimping-tutorial.mp4",
      "poster": "01-crimping-tutorial.jpg",
      "captions": "01-crimping-tutorial.vtt",
      "presenter": "Sir Uncle Dags (Juan Dela Cruz)",
      "duration": "4:32"
    }
  ]
}
```

| Field | Meaning |
|---|---|
| `title` | Shown in the playlist, the TV tooltip and the showreel's "Video tutorials" screen |
| `file` | File in `assets/videos/` (or a full `https://` URL on a server that allows CORS) |
| `poster`, `captions` | Optional thumbnail and WebVTT captions |
| `presenter`, `duration` | Optional details shown under the title |
| `showreel` | `true` = play the company showreel between rounds of your videos |

Reload the game and your videos appear.

## 3. How the TV plays them

- After about 30 seconds of showreel, the TV starts the playlist. After the last video, it plays one
  full showreel loop and starts over (if `showreel` is `true`).
- The sound comes **from the TV's position** (3D audio), so it is quiet across the room and louder
  up close. In theater mode it plays at normal volume. Sir Uncle Dags' voice lines turn it down
  automatically while he talks.
- The video **pauses when nobody is in the IT Hub** and resumes when someone comes back, so the
  other rooms stay quiet and smooth.
- The TV's sound can be switched off in theater mode (🔊 button). The setting is saved in the browser.

## 4. Captions (recommended)

Captions make the tutorials usable without sound and are good accessibility practice. A `.vtt`
file is plain text:

```
WEBVTT

00:00.000 --> 00:04.000
Hi! I'm Sir Uncle Dags. Today we crimp a Cat6 cable.

00:04.000 --> 00:09.500
First, strip about one inch of the outer jacket.
```

YouTube Studio and most editors can export WebVTT. Turn captions on with the **CC** button in
theater mode.

## 5. Troubleshooting

| Problem | Fix |
|---|---|
| The TV keeps showing the showreel | Check that `playlist.json` has the file under `videos`, the name matches exactly (case!), and wait about 30 s in the IT Hub. Or click the TV and pick the video. |
| Theater mode shows a black screen | The browser cannot play that codec. Re-export as H.264 MP4. |
| No sound from the TV | Click the TV and check 🔊 *TV sound on*. Also check the game's mute button (M). |
| `git push` fails on a video | The file is over 100 MB: compress it, or keep videos out of Git (for example, upload them to the school server). |

## 6. Quiz your classmates on your videos (Tech Trivia)

After people watch your tutorials, test them. Your own questions join **Tech Trivia** on Alorika TV and Sir Uncle Dags' surprise **pop quizzes**.

Open `assets/trivia/custom-questions.json` and add questions to the `questions` list:

```json
{
  "questions": [
    {
      "c": "My Tutorial",
      "q": "In my crimping video, how much jacket do we strip first?",
      "a": ["About 2.5 cm", "About 1 mm", "About 10 cm", "All of it"],
      "why": "Enough to untwist and sort the wires; we trim them to about 13 mm afterwards."
    }
  ]
}
```

- `a` needs **exactly four different answers**, and the **first one is the correct one**. The game shuffles them.
- `c` is the category chip shown above the question (up to 24 characters). `why` appears after the player answers, so a wrong answer still teaches something.
- Reload the page. The Tech Trivia lobby says *"includes N of your own"* when they loaded. A question with a mistake (for example, three answers) is skipped instead of breaking the game.
