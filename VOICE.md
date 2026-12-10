# NPC Voices: ElevenLabs Voice Barks

The office talks. Sir Uncle Dags, the employees, the call-centre agents and the PA system have **61 short
voiced lines** ("barks"). They play on game events, come from the speaker's position in 3D, and show a
caption or a speech bubble.

The clips were generated **once** with ElevenLabs and are shipped as small MP3 files in `assets/voice/`.
**No API key is needed to play the game.** The key is only used by the generator tool on your own machine.

---

## How it works

| Piece | File | Role |
|---|---|---|
| Script | `assets/voice/lines.json` | Every speaker (ElevenLabs `voice_id` + settings) and every line (`id`, `speaker`, `group`, `text`) |
| Generator | `tools/generate_voices.php` | Calls the ElevenLabs API for missing lines, writes `<id>.mp3`, guards your credit budget |
| Manifest | `assets/voice/manifest.json` | Generated list of clips that actually exist, so the game never requests a missing file (zero-404 rule) |
| Runtime | `js/voice.js` + `css/voice.css` | `VoiceDirector`: picks lines, spatial audio, phone/PA filters, captions, bubbles, talking mouths, head nods, blinking |

`main.js` only adds three lines: the import, `ctx.voice = new VoiceDirector(ctx)` and `ctx.voice.update()` in the loop.
The voice layer **listens** to game events and never changes game state (see `COLLAB.md`).

### When characters talk

| Moment | Who / what |
|---|---|
| Shift starts | PA: "Good morning, and welcome to Alorika!" → Sir Uncle Dags' welcome ("Welcome to Alorika, anak!…", played by his tutorial card on the first day); Pro Mode → Uncle Dags reacts |
| First walk into a cubicle row | PA joke ("whoever microwaved fish…", `pa_fish`) |
| End of the first-day tour | "Stuck? Press G…" (`ud_guide`) |
| Every mistake (`hud.flashMistake`) | Uncle Dags scolds you (5 variants, interrupts other lines) |
| Tracked ticket advances a step | Uncle Dags praises you (≈55% of the time, 10 s cooldown) |
| Entering ticket #104 *ESD strap* / #105 *terminal* steps | Uncle Dags' step-specific line |
| POST "3 short beeps" toast / cable-tester toast | Uncle Dags' RAM / tester joke |
| Ticket resolved | Uncle Dags "ticket closed" (or "all done"); Grace from the NOC for #103 |
| Clicking Jessa / Paolo / Mika / Ken (their toast) | Their voice, chosen to match what the toast says (greeting, waiting, thanks) |
| Clicking Sir Uncle Dags | A joke |
| Coffee machine | Uncle Dags: "Easy on the coffee!" |
| Stuck on a step for ~2 minutes | Uncle Dags nags you |
| First time entering the server room | PA: "the server room is not a sauna" |
| Walking past seated agents | Funny call snippets ("the cloud is not literally in the sky"), from their seat |
| First walk up to Alorika TV | Uncle Dags: "Your tutorial videos will play here soon. No pressure!" |
| RJ45 Crimping Station | Uncle Dags on video call: welcome, the T568B colour song, strip / crimp tips, pass, fail and split-pair reactions |
| PC Parts Lab | Uncle Dags on video call: welcome, I/O-shield and thermal-paste reactions, teardown done, POST success, no-display |

### Audio modes

- **Spatial**: the voice comes from the NPC's 3D position (HRTF panner, distance falloff). A speech bubble shows over their head.
- **Talking faces**: every NPC has a mouth that opens with the loudness of the voice, plus a little head nod, in every mode (so you see Sir Uncle Dags talk on the video call). Idle NPCs blink every few seconds.
- **Phone**: Uncle Dags when you are not near him, and Grace (who is never on the floor), are band-pass filtered like a phone call (📱 caption).
- **PA**: the announcer has a band-pass filter plus echo (📢 caption).

Voices duck the ambient room tone (and Alorika TV's sound), go through the master gain (so **M** mutes them too),
follow the **Voice volume** slider in Settings (`ctx.settings.voiceGain`), and can be toggled with the
**speech-bubble button** (top-right) or **N**. The setting is saved in `localStorage`.
While Sir Uncle Dags' video call is open in a training station, his words appear in the call window instead of the bottom caption.

---

## Adding or changing lines

1. Edit `assets/voice/lines.json`: add `{ "id", "speaker", "group", "text" }`. Keep lines short and punchy.
2. Preview the cost: `php tools/generate_voices.php --dry-run`
3. Generate the missing clips:
   ```
   php tools/generate_voices.php --key-file=C:/Users/<you>/elevenlabs.key --cost-per-char=0.5
   ```
   - Only missing files are generated. Use `--force` to regenerate everything, or `--only=id1,id2` for specific lines.
   - `--reserve=300` (default) stops before the account drops below 300 credits.
   - `--cost-per-char=0.5` matches `eleven_flash_v2_5` billing measured on this account (the default of 1.0 is the safe assumption).
4. The manifest is rewritten automatically. Reload the game.

To play a line from gameplay code: `ctx.bus.emit('voice:play', { speaker: 'marco', group: 'good' })`
or `{ id: 'p_thanks' }`. Add `at: THREE.Vector3` for a spatial source and `priority: 3` to interrupt.

### Speakers (ElevenLabs premade voices: these work on the free tier)

| Speaker | Voice | Used for |
|---|---|---|
| `marco` | Chris (charming, down-to-earth) | Sir Uncle Dags |
| `jessa` | Jessica (playful, bright) | Jessa (#101) |
| `paolo` | Liam (energetic) | Paolo (#102) |
| `grace` | Matilda (professional) | NOC (#103) |
| `mika` / `agentF` | Laura (quirky) | Mika (#104) and female agents |
| `ken` / `agentM` | Will (relaxed) | Ken (#105) and male agents |
| `pa` | Daniel (broadcaster) | PA announcements |

> **Free-tier limits:** the API rejects *library* voices (e.g. community voices) with `402 paid_plan_required`.
> Only premade voices work unless the account is upgraded.

---

## Budget used (December 2026)

- **Account:** free tier, 10,000 credits per month (resets 25 Dec 2026). 8,347 were already used before this work.
- **The pack:** 43 clips, 2,069 characters (1.1 MB of MP3), cost **1,037 credits** with `eleven_flash_v2_5` (0.5 credit per character).
- **Training Center pack (3 Dec 2026):** 14 more Uncle Dags lines (TV, Crimping Station, PC Parts Lab), 918 characters, **459 credits**.
- **Left:** 158 credits until the reset on 25 Dec 2026. Plan the next batch (Live Shift / SLA barks, more station reactions) for after the reset.
- **Sound effects (`/v1/sound-generation`) were not generated.** They cost much more per clip than short voice lines, and the procedural Web Audio SFX already cover every action. See `ROADMAP.md`.

## Security

- The key lives **outside the repo** (e.g. `C:/Users/<you>/elevenlabs.key`), and `*.key`, `.env` and `api/config.local.php` are git-ignored.
- The game never calls ElevenLabs at runtime, so nothing secret is ever sent to the browser. That matters because the repo is public.
