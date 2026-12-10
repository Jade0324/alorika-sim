# Roadmap: what to build next

Updated 3 December 2026 (after round 4) to hand off the next round of work. **Read `COLLAB.md` first** if two agents are working at once.

## Where things stand

- **Base game:** a 3D office, tickets #101–#105, three modes (Guided, Pro, Live Shift), a phone HUD, scoring and a MySQL leaderboard with a localStorage fallback.
- **Gemini's milestones:** game modes, quick-reply chat, cable tester, tickets #104/#105, PBR lighting and textures, Settings (volume channels, colour-blind LEDs, quality, Reduce Motion, FPS overlay), compass, combo, resume shift, fast-travel POIs, `InstancedMesh` LEDs and confetti, two-phase raycasting, touch thumbstick + gamepad + wake lock, an offline service worker, Live Shift chaos events (brownout, printer jam, CRAC overheat), customer mood, the Training Labs leaderboard, the #102 handmade-cable payoff and the notice corkboard.
- **Claude's milestones:** 57 ElevenLabs voice lines with spatial audio and talking/blinking NPC faces (`VOICE.md`), 23 achievements, and the **Training Center**: Alorika TV (showreel, your own video tutorials with captions, **Tech Trivia**), the RJ45 Crimping Station, the PC Parts Lab (teardown, rebuild, POST, exploded view, Fault Hunt), Sir Uncle Dags' live 3D video call and his corner call bubble, **pop quizzes**, the **rubber-duck hunt**, the **Wall of Fame**, and **zone culling** with an FPS / draw-call overlay.

### Done since the first roadmap

Settings panel · touch controls · resume shift · service worker · `InstancedMesh` LEDs · chaos events · combo · customer mood · lab-time leaderboard · handmade cables in #102 (Gemini) · achievements on the final card · PC Lab Fault Hunt · Tech Trivia · pop quizzes · rubber ducks · Wall of Fame · your own trivia questions · front-panel header puzzle + reset button + "swapped plugs" fault · zone culling · click audit of every station part (Claude).

---

## 1. Next up (no new APIs)

| Idea | Why | Where |
|---|---|---|
| **Record the real tutorials** (crimping, PC teardown, ticket walkthroughs) and drop them in `assets/videos/` with `.vtt` captions | The subject requirement: your own voices and faces. The TV, captions and theater mode are ready | `VIDEO.md`, `tools/build_playlist.php` |
| **Your own trivia questions** | Quiz classmates on your own tutorials | `assets/trivia/custom-questions.json` (see `VIDEO.md`) |
| **Voice the pop quiz** | Two Uncle Dags lines are already scripted (`pq_ring`, `pq_late`, about 30 credits). They play automatically once the MP3s exist | `php tools/generate_voices.php --only=pq_ring,pq_late --cost-per-char=0.5 --reserve=60` |
| **Uncle Dags walks over** to the bench for demos | More alive than a video call | needs NPC path-walking in `rooms.js` (Gemini) |
| **Vendor Three.js locally** (`js/vendor/`) | The service worker caches the CDN copy after the first visit, but a first-ever offline load still fails | `index.html` import map (Gemini) |
| **Pause timers on `visibilitychange`** | Fair timing if the player switches tabs | `tickets.js` (Gemini) |

## 2. Gameplay and fun

- **Silly ticket variants** to mix into Shift Mode: "mouse is upside down", "keyboard full of chicharon crumbs", "monitor is set to Arabic", "caps lock is a virus" (an agent already jokes about it).
- **Photo mode / end-of-shift polaroid** of the player's best fix, for the final card.
- **Day 2 / Day 3** campaign with new rooms (printer area, training room) unlocked by grade.
- **"Floor Manager walkthrough"** chaos event: look busy (stand at a station) until the manager leaves.
- **Duck hints on Alorika TV:** the ticker could reveal one unfound duck's hiding place after a quiz.

## 3. More APIs worth adding

### ElevenLabs (already integrated): more of it

The free tier resets **25 Dec 2026** to 10,000 credits (about 158 left until then). Flash TTS bills ~0.5 credit per character, so that's ~20,000 characters a month.

- **More barks:** add lines to `assets/voice/lines.json`, then run `php tools/generate_voices.php --cost-per-char=0.5`. The best candidates are Shift Mode and SLA warnings, chaos events, and patience barks.
- **Sound effects** (`POST /v1/sound-generation`, `model_id: eleven_text_to_sound_v3`, `loop: true` for ambience): call-centre murmur loop, server-room hum loop, coffee brewing, printer jam. Generate them **offline** like the voices and ship the MP3s, with the procedural Web Audio sounds as fallback. They cost more than voice lines, so plan the budget.
- **Speech-to-Text ("Scribe"):** hold **T** to ask Uncle Dags a question by voice. Needs a server proxy and costs credits per minute.
- **Conversational AI agent:** a live voice conversation with Sir Uncle Dags. This is the biggest wow factor but needs a paid plan and a PHP endpoint that issues signed session URLs, so the API key never reaches the browser.
- **Free-tier caveats:** only *premade* voices work through the API (library voices return `402`), and the free plan requires attribution and doesn't allow commercial use. Check the current terms before publishing.

### Claude API: "Ask Sir Uncle Dags anything" (free-form mentor chat)

Today the chat is scripted, with Gemini's quick replies on top. An LLM would let players ask real IT questions ("what's APIPA?", "why T568B?") and get in-character, short answers.

- **Architecture:** add a `api/mentor.php` proxy using the official Anthropic PHP SDK. The key stays server-side in a git-ignored file, like the ElevenLabs key. The browser sends `{question, ticket, step, mistakes}`, and PHP adds a fixed system prompt (Sir Uncle Dags' persona, the game's ticket steps, a "keep it under 60 words, never give away Pro Mode answers" rule).
- **Model:** `claude-opus-5-5` is the default and most capable choice. Use `output_config: {effort: "low"}` for snappy chat replies (its default effort is `medium`, and thinking can't be turned off). `claude-haiku-5-5` is the low-cost option ($0.10 / $0.50 per million input/output tokens vs $4 / $20 for Opus 5.5) if cost matters more than answer quality. That's your call.
- **Prompt caching:** put the long, fixed persona and ticket reference first in the system prompt and the per-request game state last, so the fixed part is cached. Check `usage.cache_read_input_tokens` to confirm hits. Very short prompts won't cache (there's a model-dependent minimum length).
- **Guardrails:** rate-limit per session in PHP (e.g. 20 questions per shift), cap the input length, and fall back to the scripted hint when the API is unavailable, the same pattern as the MySQL to localStorage fallback.
- **Voice:** speak replies with the browser's free `speechSynthesis`. Live ElevenLabs TTS for every reply would use up the free tier fast.

### Free browser APIs (no keys, no cost)

| API | Use |
|---|---|
| **Web Speech: `speechSynthesis`** | Optional voice for long, dynamic text (LLM replies, Uncle Dags' full chat), next to the ElevenLabs barks |
| **Web Speech: `SpeechRecognition`** (Chrome/Edge) | Voice commands such as "Hey Uncle Dags, hint", or typing CLI commands for #105 by voice |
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
6. **Keep things clickable.** `interactions.js` checks line of sight: any visible, non-interactive mesh in front of a target blocks the click. Give parts behind a frame or a fan an invisible hit proxy that sticks out (see the I/O shield in `pcBuilder.js`), and keep big click boxes from swallowing small things on top of them (the duck on the TV).

## 5. Next-session checklist

- [x] Gemini's milestones (modes, #104/#105, graphics, settings) and Claude's Training Center are committed locally.
- [x] Pushed to GitHub `main` on 3 Dec 2026 (`c6fff56`: modes, #104/#105, graphics overhaul, Training Center).
- [x] Rounds 3 and 4 (both agents) committed locally on 3 Dec 2026. **Not pushed yet**: push when you are happy with them.
- [ ] Play every station once on the target PC (real GPU) to check feel and frame rate (press the backquote key for the FPS overlay).
- [ ] Record and add the video tutorials (see `VIDEO.md`).
- [ ] Voice the two pop-quiz lines, and after the 25 Dec quota reset, the Shift Mode, SLA and chaos-event barks. (The sandboxed agent session could not reach api.elevenlabs.io, so run the tool yourself.)
- [ ] Decide on the "Ask Sir Uncle Dags" LLM chat (needs an Anthropic API key and a model choice) and build `api/mentor.php`.
- [x] Settings panel (Gemini) and achievements (Claude).
