# Roadmap: what to build next

Written December 2026 to hand off the next round of work. **Read `COLLAB.md` first** if two agents are working at once.

## Where things stand

- **Base game:** a 3D office, tickets #101–#105, three modes (Guided, Pro, Live Shift), a phone HUD, scoring and a MySQL leaderboard with a localStorage fallback.
- **Gemini's milestones:** game modes, quick-reply chat, cable tester, tickets #104/#105, PBR lighting and textures, settings (volume channels, colour-blind LEDs, quality), compass, combo, resume shift, fast-travel POIs for the stations.
- **Claude's milestones:** 57 ElevenLabs voice lines with spatial audio and talking/blinking NPC faces (`VOICE.md`), 19 achievements, and the **Training Center**: Alorika TV with a live showreel and your own video tutorials (`VIDEO.md`), the RJ45 Crimping Station, the PC Parts Lab, and Sir Marco's live 3D video call.

---

## 1. Quick wins (no new APIs)

| Idea | Why | Where |
|---|---|---|
| **Settings panel** (volume per channel, caption size, mouse sensitivity, colour-blind LED mode) | Accessibility, and LED colours (red/green) are the whole gameplay signal | new `js/settings.js` + small hook in `main.js` |
| **Vendor Three.js locally** (`js/vendor/three.module.js`) and add a service worker | Runs offline in a classroom with no internet; first load gets faster | `index.html` import map |
| **Touch controls** (virtual joystick + tap to interact) | Playable on phones and tablets | new `js/touch.js` |
| **Resume shift** (save ticket progress to localStorage) | Refreshing the page no longer wipes a run | `tickets.js` |
| ~~**Achievements**~~ **Done:** 10 unlockables in `js/achievements.js` (press **J**). Next: show them on the final card and add achievements per ticket | Replay value | `js/achievements.js` |
| **InstancedMesh for LEDs and glows** | ~80 LED meshes become 2 draw calls | `rooms.js` |
| **Pause timers on `visibilitychange`** | Fair timing if the player switches tabs | `tickets.js` |

### Training Center next steps

| Idea | Why | Where |
|---|---|---|
| **Record the real tutorials** (crimping, PC teardown, ticket walkthroughs) and drop them in `assets/videos/` | The subject requirement: your own voices and faces. The TV and theater mode are ready | `VIDEO.md`, `tools/build_playlist.php` |
| **Use your handmade cables in ticket #102** | A cable you crimped (and tested!) replaces the shelf Cat6. A failed one gets caught by the cable tester. Great story | `tickets.js` (Gemini) + `ctx.training.crimper.stats` |
| **PC Lab "fault hunt" mode** | Marco secretly unplugs one thing (EPS, RAM, PCIe power); you diagnose from the debug LEDs / beeps / screen | `pcBuilder.js` (the POST logic already reports every fault) |
| **Front-panel header mini-puzzle** | The classic: which pins are PWR_SW? | `pcBuilder.js` |
| **Leaderboard for lab times** | Best crimp time / fastest clean build | `api/` (Gemini) + `training:*` events |
| **Marco walks over** to the bench for demos | More alive than a video call | needs NPC path-walking in `rooms.js` |
| **InstancedMesh LEDs** | The equipment room draws ~400 calls, mostly LED sphere + glow pairs | `rooms.js` (Gemini), see `COLLAB.md` |

## 2. Gameplay and fun

- **Office chaos events** (random, short, optional): printer jam ("PC LOAD LETTER?!"), a brownout where the lights flicker and a UPS beeps, a "Floor Manager walkthrough" where you must look busy, or a microwave-fish smell alarm (the PA joke pays off).
- **Silly ticket variants** to mix into Shift Mode: "mouse is upside down", "keyboard full of chicharon crumbs", "monitor is set to Arabic", "caps lock is a virus" (an agent already jokes about it).
- **Combo / streak multiplier:** consecutive correct actions within N seconds raise a multiplier, and a mistake resets it. Show it as a small HUD flame.
- **Customer satisfaction meter per employee:** Jessa's patience drains while her ticket waits. She changes from a happy idle to tapping her foot to arms crossed, with voiced barks at thresholds.
- **Photo mode / end-of-shift polaroid** of the player's best fix, for the final card.
- **Sir Marco's coffee economy:** coffee gives a sprint buff, but three coffees make the camera jitter. Marco already has a line for it.
- **Day 2 / Day 3** campaign with new rooms (printer area, training room) unlocked by grade.

## 3. More APIs worth adding

### ElevenLabs (already integrated): more of it

The free tier resets **25 Dec 2026** to 10,000 credits (158 left until then). Flash TTS bills ~0.5 credit per character, so that's ~20,000 characters a month.

- **More barks:** add lines to `assets/voice/lines.json`, then run `php tools/generate_voices.php --cost-per-char=0.5`. The best candidates are Shift Mode and SLA warnings, chaos events, and patience barks.
- **Sound effects** (`POST /v1/sound-generation`, `model_id: eleven_text_to_sound_v3`, `loop: true` for ambience): call-centre murmur loop, server-room hum loop, coffee brewing, printer jam. Generate them **offline** like the voices and ship the MP3s, with the procedural Web Audio sounds as fallback. They cost more than voice lines, so plan the budget.
- **Speech-to-Text ("Scribe"):** hold **T** to ask Marco a question by voice. Needs a server proxy and costs credits per minute.
- **Conversational AI agent:** a live voice conversation with Sir Marco. This is the biggest wow factor but needs a paid plan and a PHP endpoint that issues signed session URLs, so the API key never reaches the browser.
- **Free-tier caveats:** only *premade* voices work through the API (library voices return `402`), and the free plan requires attribution and doesn't allow commercial use. Check the current terms before publishing.

### Claude API: "Ask Sir Marco anything" (free-form mentor chat)

Today the chat is scripted, with Gemini's quick replies on top. An LLM would let players ask real IT questions ("what's APIPA?", "why T568B?") and get in-character, short answers.

- **Architecture:** add a `api/mentor.php` proxy using the official Anthropic PHP SDK. The key stays server-side in a git-ignored file, like the ElevenLabs key. The browser sends `{question, ticket, step, mistakes}`, and PHP adds a fixed system prompt (Sir Marco's persona, the game's ticket steps, a "keep it under 60 words, never give away Pro Mode answers" rule).
- **Model:** `claude-opus-5-5` is the default and most capable choice. Use `output_config: {effort: "low"}` for snappy chat replies (its default effort is `medium`, and thinking can't be turned off). `claude-haiku-5-5` is the low-cost option ($0.10 / $0.50 per million input/output tokens vs $4 / $20 for Opus 5.5) if cost matters more than answer quality. That's your call.
- **Prompt caching:** put the long, fixed persona and ticket reference first in the system prompt and the per-request game state last, so the fixed part is cached. Check `usage.cache_read_input_tokens` to confirm hits. Very short prompts won't cache (there's a model-dependent minimum length).
- **Guardrails:** rate-limit per session in PHP (e.g. 20 questions per shift), cap the input length, and fall back to the scripted hint when the API is unavailable, the same pattern as the MySQL to localStorage fallback.
- **Voice:** speak replies with the browser's free `speechSynthesis`. Live ElevenLabs TTS for every reply would use up the free tier fast.

### Free browser APIs (no keys, no cost)

| API | Use |
|---|---|
| **Web Speech: `speechSynthesis`** | Optional voice for long, dynamic text (LLM replies, Marco's full chat), next to the ElevenLabs barks |
| **Web Speech: `SpeechRecognition`** (Chrome/Edge) | Voice commands such as "Hey Marco, hint", or typing CLI commands for #105 by voice |
| **Gamepad API** | Controller support (left stick to walk, A to interact) |
| **Vibration API** | Phone buzz on mistakes (mobile) |
| **Screen Wake Lock** | Keeps the screen on during a classroom demo |

### Hosting and school integration

- **Static hosting** (GitHub Pages / Netlify) works today: the PHP API falls back to localStorage automatically. For an online leaderboard without PHP, swap `js/api.js` to Supabase or Firebase. The contract is already isolated there.
- **xAPI / LRS** (e.g. SCORM Cloud, Learning Locker): send "OJT resolved ticket #102, grade A, 2 mistakes" statements, so an instructor can track progress in an LMS. That makes a strong addition for a college multimedia project.

## 4. Rules that must stay true

1. **No secrets in the repo, ever.** The repo is public. Keys live outside it (`C:/Users/<you>/*.key`) or in git-ignored `api/config.local.php`.
2. **Generate paid media offline**, ship the files, and keep a procedural fallback.
3. **Zero-404 manifests** for textures and voices.
4. **Every feature degrades gracefully:** no MySQL means localStorage; no voice pack means silence; no LLM means scripted hints.
5. **Re-run the Playwright playthrough** after each milestone: all tickets, zero console errors.

## 5. Next-session checklist

- [x] Gemini's milestones (modes, #104/#105, graphics, settings) and Claude's Training Center are committed locally.
- [x] Pushed to GitHub `main` on 3 Dec 2026 (`c6fff56`: modes, #104/#105, graphics overhaul, Training Center).
- [ ] Play every station once on the target PC (real GPU) to check feel and frame rate.
- [ ] Record and add the video tutorials (see `VIDEO.md`).
- [ ] After the 25 Dec quota reset, generate the Shift Mode, SLA and chaos-event voice barks.
- [ ] Decide on the "Ask Sir Marco" LLM chat (needs an Anthropic API key and a model choice) and build `api/mentor.php`.
- [x] Settings panel (Gemini) and achievements (Claude).
