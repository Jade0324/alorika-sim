# Alorika Tech Support Simulator

A 3D, browser-based IT support training game. You play an OJT (on-the-job trainee) on day one at Alorika's IT Support Hub, and your senior tech mentor, Sir Uncle Dags, guides you through five hands-on repair tickets across three game modes (**Guided OJT**, **Pro Tech ×1.25**, and **Live Shift**):

| Ticket | Where | The job |
|---|---|---|
| **#101 Faulty Monitor** | Cubicle A (Jessa) | Unplug the power and HDMI cables (watching the monitor power off / lose signal), remove the dead panel, RMA it, mount the spare, reconnect and power on. |
| **#102 No Internet / LAN Repair** | Cubicle B (Paolo) | Inspect the PC's back panel, optionally verify the fault with the **RJ45 Cable Tester**, remove the frayed cable, swap it for a blue Cat6, and connect the PC RJ45 port to the wall jack. |
| **#103 Switch Reset** | Equipment Room (Rack) | Power-cycle access switch `ALK-SW01` (`OFF → wait 2 s → ON`), then reseat the loose yellow uplink cable in Port 4↑. |
| **#104 PC POST / RAM Replacement** | Equipment Room (ESD Bench) | Diagnose 3 BIOS POST beeps on Mika's tower, clip on the **ESD grounding strap**, remove the PC side panel, pull the scorched DDR4 stick from Slot A1, RMA + grab a spare DDR4, seat it, close the case and verify POST OK. |
| **#105 DNS & IP Network Repair** | Cubicle A (Ken) | Verify Layer 1 in Back Panel View (do not unplug the healthy green-LED cable), then open the interactive **IT Command Prompt** (`ipconfig`, `ipconfig /flushdns`, `ipconfig /renew`, `ping portal.alorika.local`). |

Everything in the game is generated in code: the 3D models are procedural Three.js geometry, the monitor screens are animated canvases, and the sound effects are synthesized with the Web Audio API. The only image files are the optional textures in `assets/textures/` (see [ASSETS.md](ASSETS.md)), and each of those has a procedural fallback.

---

## Running it (XAMPP)

1. Copy the `alorika-sim` folder into `C:\xampp\htdocs\`.
2. Start **Apache** in the XAMPP Control Panel. Start **MySQL** too if you want the online leaderboard.
3. Open **http://localhost/alorika-sim/** in Chrome, Edge or Firefox.

You need an internet connection the first time, because Three.js is loaded from the jsDelivr CDN. There is no build step and nothing to install with npm.

> Open the game through `http://localhost`, not by double-clicking `index.html`. Browsers block ES modules on `file://` URLs.

### Database (optional)

The game works without a database. If MySQL is not reachable, results are saved to the browser's `localStorage`, and the summary card says **"Saved locally (offline mode)"**.

To use MySQL, either:

- **Do nothing.** On the first request, `api/db.php` creates the `alorika_sim` database and both tables by itself, using XAMPP's default `root` account with no password. It tries port **3306** first, then **3307** (XAMPP uses 3307 when another MySQL server already holds 3306).
- **Or import `schema.sql`** in phpMyAdmin (Import tab). It creates the same tables plus a `leaderboard` view for reports.

If your MySQL `root` account has a password, set `DB_PASS` (and `DB_USER` if needed) at the top of `api/db.php`.

---

## Controls

| Key / action | Does |
|---|---|
| `W` `A` `S` `D` / arrow keys | Walk (`Shift` to run; grab IT Hub coffee for +35% sprint boost) |
| Drag the mouse / `F` | Look around (`F` toggles FPS pointer-lock mouse look; `Q` / `E` also turn) |
| Click | Interact with the highlighted object |
| `Tab` / `P` | Open or close the phone |
| `V` or `1` / `2` | Switch workbench view (Front / Back Panel / Motherboard View) |
| Scroll wheel | Zoom while in Workbench mode |
| Drag / right-drag (workbench) | Rotate / pan the camera around the bench (`W` `A` `S` `D` or arrows orbit, `Q` / `E` closer / back, `C` resets the view) |
| `Esc` | Close tool / modal / phone, or exit Workbench mode |
| `M` / `O` / `H` | Mute / Settings & Color-Blind Assist / Help |
| `G` | Sir Uncle Dags' tutorial library (`Enter` = next tip) |

**Game modes:**
- **Guided OJT:** All 5 tickets with cyan hint rings, 3D waypoints, and full coaching from Sir Uncle Dags.
- **Pro Tech (`×1.25` score bonus):** Hints and waypoints are hidden for true unassisted troubleshooting (request a temporary 14 s hint in Sir Uncle Dags' chat for `−50 pts`).
- **Live Shift:** Infinite randomized 3-ticket emergency waves with live **SLA countdown timers** (`+100` SLA bonus per ticket resolved on time).

**Quality-of-life & immersion:** Top HUD **Compass Strip** with objective pip, **Clean Streak** combo bonus (`2x+` mistake-free steps), **Auto-Save & Resume Shift** on the start screen, **Settings & Assist (`O`)** with per-channel audio sliders, mouse sensitivity, invert-Y, PBR reflection quality toggle, and **Color-Blind LED Assist** (high-contrast 3D LEDs + labeled Cable Tester pins). Visit the IT Hub **Fuel Station** for Kapeng Barako speed boosts (drink 3+ for Caffeine Overdrive, and sip from the Cold Water Dispenser to calm your hands!).

**The phone apps & tools:** *Tickets* (details and **Track Ticket**), *Senior Tech* (interactive quick-reply chat with Sir Uncle Dags), *Fast Travel* (live map + teleport buttons), *Inventory* (plus a live HUD carried-item pill), plus Workbench diagnostic tools (**RJ45 Cable Tester** and **IT Command Prompt**). The hallway **OJT OF THE MONTH** poster updates automatically with the #1 leaderboard player.

---

## Scoring

Each ticket is scored out of **1250 base points** (up to **1688** with diagnostic/SLA bonuses and the **Pro Tech ×1.25** multiplier). The browser shows the score immediately, and the server recomputes it from the time, mistakes, and mode flags, so the saved score can't be faked.

| Part | Points |
|---|---|
| Speed | 500 if you finish under par, minus 2.5 per second over par (par times: #101 4:00, #102 3:20, #103 2:00, #104 3:30, #105 2:30) |
| Accuracy | 500 − 125 per mistake |
| Flawless bonus | +150 for zero mistakes |
| Express bonus | +100 for finishing in under 60% of par |
| Diagnostic / SLA bonus | +50 for confirming faults with the Cable Tester / `ipconfig`, or +100 for meeting a Live Shift SLA |
| Pro Tech multiplier | +25% on final ticket score (−50 per requested hint) |

**Grades:** S ≥ 1150, A ≥ 1000, B ≥ 800, C ≥ 600, otherwise D.

**What counts as a mistake:** removing the monitor before unplugging its cables, pressing the monitor's power button before reconnecting, plugging in a cable while the damaged one is still in place, switching the switch power back on before the 2-second wait ends, grabbing the uplink before the power cycle, plugging the uplink into Port 8, opening the PC case without clipping on the ESD strap, powering on the bench PC with faulty RAM or an open case, unplugging Ken's healthy green-LED cable, or running destructive CLI commands.

**Leaderboard:** each player's best score on each ticket, added together (ties broken by total time).

---

## Project structure

```text
alorika-sim/
├── index.html            HUD, phone and modal markup + Three.js import map
├── sw.js                 offline-ready Service Worker (caches Three.js CDN, textures & voices)
├── schema.sql            players + ticket_logs tables (and a leaderboard view)
├── ASSETS.md             texture asset pipeline / how to add textures
├── assets/textures/      optional JPEG textures (procedural fallbacks exist)
├── css/
│   ├── main.css          HUD, workbench bar, modals, start screen
│   └── phone.css         smartphone UI
├── js/
│   ├── main.js           entry: renderer, lights, first-person controller, input, game loop
│   ├── rooms.js          the 4 zones + hallway, furniture, stations, NPCs, cables, LEDs
│   ├── textures.js       canvas textures: animated screens, signs, posters, floors
│   ├── interactions.js   raycast picking, hover outline/tooltip, workbench camera
│   ├── tickets.js        ticket state machine, Sir Uncle Dags' dialogue, mistakes, scoring
│   ├── phoneUI.js        phone apps + HUD + compass + summary/leaderboard cards
│   ├── settings.js       persistent settings, volume channels, color-blind & quality toggles
│   ├── touch.js          mobile virtual thumbstick, Gamepad API, haptics & Wake Lock
│   ├── audio.js          Web Audio sound effects + zone footsteps + ambience
│   ├── api.js            fetch calls to the PHP API + localStorage fallback
│   ├── voice.js          NPC voice lines: spatial audio, captions, talking mouths
│   ├── achievements.js   23 unlockables (J)
│   ├── training.js       Training Center entry (loads the stations below)
│   ├── tv.js             Alorika TV: showreel, video playlist, theater mode
│   ├── trivia.js         Tech Trivia quiz show (TV theater tab), 40 questions
│   ├── popquiz.js        Sir Uncle Dags' surprise one-question pop quizzes
│   ├── ducks.js          the rubber-duck hunt (7 hidden ducks)
│   ├── fame.js           OJT Wall of Fame (IT Hub): your achievements as plaques
│   ├── certificate.js    your OJT certificate as a downloadable PNG
│   ├── perf.js           zone culling + FPS / draw-call overlay (` key)
│   ├── crimper.js        RJ45 Crimping Station + cable tester
│   ├── pcBuilder.js      PC Parts Lab: teardown, rebuild, POST, exploded view
│   ├── videoCall.js      Sir Uncle Dags' live video call window
│   └── stationKit.js     shared 3D/UI helpers for the stations
├── assets/videos/        your tutorial videos + playlist.json (see VIDEO.md)
├── assets/voice/         57 voice clips + manifest
├── tools/                generate_voices.php, build_playlist.php (CLI tools)
└── api/
    ├── db.php            PDO connection, auto-creates DB/tables, shared scoring
    ├── save_ticket.php   POST: validate + store a ticket result
    └── get_leaderboard.php  GET: top players
```

**How the modules connect:** `main.js` creates a shared `ctx` object and a small event bus, and passes both to every module. When you click something, `interactions.js` sends an **action** (for example `A:hdmi` or `rack:power`). `tickets.js` checks that action against the current step, then updates the 3D station objects built by `rooms.js`, sends Sir Uncle Dags' chat messages, and refreshes the HUD and phone.

---

## Performance

Static geometry is merged by material at load, all office LEDs & glows render in **2 batched draw calls** (`InstancedMesh` + `Points`), celebration confetti uses 1 `InstancedMesh`, off-room monitor canvases are zone-culled, and `interactions.js` uses two-phase targeted raycasting. A lightweight Service Worker (`sw.js`) caches pinned Three.js modules, textures, and voices for fast repeat loads and offline classroom demos.

**Zone + doorway culling** (`js/perf.js`): a room is drawn only if you are in it or can see into it through a doorway that is actually on screen, using render layers only, so no game logic changes. Looking at Alorika TV in the IT Hub drops from about 266 to 56 draw calls.

**Adaptive resolution** (`js/perf.js`): the game measures its own frame time. When it runs below ~46 fps it lowers the render resolution step by step (from the *Settings → quality* level down to 0.75×), and at 1× or below it also turns off the frosted-glass blur behind the HUD panels; with steady 60 fps it steps back up. Opt out with `localStorage.alorika_sim_drs = '0'`. The TV showreel and Sir Uncle Dags' video call render at 15 fps, and the call's camera only sees the IT Hub.

Press the backquote key (`) or use *Settings → FPS overlay* to see FPS, draw calls, the current resolution step and which rooms are drawn; Shift + backquote turns culling off for comparison.

---

## Training Center

Three hands-on extras you can use any time, outside the ticket queue:

| Where | What |
|---|---|
| **Alorika TV** (IT Hub, east wall) | A wall-mounted TV with an animated company showreel: live IT Hub stats, the team, tech tips, a news ticker. It also plays **your own video tutorials**: drop MP4s in `assets/videos/` (see [VIDEO.md](VIDEO.md)). Click it for **theater mode**. |
| **RJ45 Crimping Station** (Equipment Room, under the T568B poster) | Make a real Cat6 patch cable: cut, strip, untwist, sort the 8 wires (T568B, or T568A for a crossover), trim, insert, crimp both ends, then prove it on the cable tester. The tester catches opens, reversed ends, miswires and **split pairs**. Modes: *Watch Sir Uncle Dags*, *Practice*, *Challenge*. Your finished cables pile up in the spares crate. |
| **PC Parts Lab** (Equipment Room, south wall) | A training PC with a glass side panel: **inspect** every part, **tear it down** in a safe order (shut down, unplug, drain, ESD strap, panel, cables before parts), **rebuild** it (I/O shield first, CPU triangle, thermal paste, RAM in A2 + B2, GPU in the top x16 slot + PCIe power, then the fiddly **front-panel header**: put the POWER SW, RESET SW, HDD LED and POWER LED plugs on the right pins, LEDs + to +), then press power. Debug LEDs, BIOS beeps and the OS show exactly what works. A **step coach** on the panel shows the next teardown or rebuild step (Uncle Dags says it, an orange arrow on the bench points at what to click, **🎯 Show me** swings the camera there). Includes an **exploded view**, a *Watch Sir Uncle Dags* demo and **🕵️ Fault Hunt**: Uncle Dags secretly breaks something (a loose RAM stick, a missing power cable, the monitor in the wrong port, swapped power/reset plugs…) and you diagnose it from the symptoms. |

At the stations, **Sir Uncle Dags joins on a live video call**: you see the real 3D Uncle Dags at his desk, talking to you. When he talks to you from another room, his face pops up in a small call bubble.

**Just for fun (and a bit of studying):**

- **🎮 Tech Trivia**: open Alorika TV (theater mode) → *Tech Trivia*. Ten questions from a 40-question bank (cabling, hardware, networking, support, Alorika), a timer, streak bonuses, a 50:50 "Ask Sir Uncle Dags" lifeline, and a short *why* after every answer. The wall TV shows the quiz live.
- **📞 Pop quizzes**: every few minutes of free roaming, Sir Uncle Dags calls with one quick question. Answer with **1-4** within 15 seconds. He never calls while you are at a station, in a menu or on the phone. Turn them off with 🔕 on the card, and back on in the Tech Trivia lobby.
- **🦆 Rubber-duck hunt**: seven rubber ducks are hidden around the office (rubber-duck debugging!). Each one quacks a piece of IT wisdom. Find all seven.
- **🏆 Wall of Fame**: the IT Hub's south-west wall shows every achievement as a plaque (gold once you earn it) and your lab record. Click it to see how to unlock the rest. Find all seven ducks and a golden duck appears on top.
- **📜 OJT certificate**: press **J** → *Get my OJT certificate* for a printable PNG with your name, tickets, achievements and lab records, signed by Sir Uncle Dags. (It says it comes from a training game.)

| Station key | Does |
|---|---|
| `Space` | Crimping Station: stop the strip/trim marker, or hold to push / squeeze |
| `R` | PC Parts Lab: rotate the CPU you are holding |
| `X` | PC Parts Lab: exploded view on/off |

## Sir Uncle Dags' tutorials

Your mentor, **Sir Uncle Dags**, teaches every part of the game the first time you meet it. An animated cartoon of him (he blinks, grins, winks and frowns, and his mouth moves with the voice) appears in a coach card with short steps. Some steps wait for you to **try it** (walk, look around, open the phone, switch the workbench view…), **spotlight** a HUD element, or **pin** a place in the office with its distance and an edge arrow.

- **First-day tour:** welcome to Alorika → walking → looking → using things → phone → objective card.
- **39 tutorials** in all: each ticket (#101–#105, built from the ticket itself), workbench, inventory, mistakes, Cable Tester, IT Terminal, chat, map, scoring, streaks, coffee, Pro Mode, Live Shift, chaos events, Equipment Room, Alorika TV, Tech Trivia, Crimping Station, PC Parts Lab, rebuilding the PC, the free bench camera, Fault Hunt, front-panel header, pop quizzes, ducks, Wall of Fame, achievements, certificate, settings.
- **G** opens the library (replay anything, *Show tips automatically*, *Read tips aloud*, reset). The phone's **OJT Guide** app and **Settings** offer the same.
- Lines with a recorded voice play the ElevenLabs clip; the rest can be read aloud by the browser's best English voice (Edge's natural voices sound best).

## NPC voices

Sir Uncle Dags, the employees, the call-centre agents and the PA system talk. There are 61 short, funny voice lines, generated with ElevenLabs and shipped as MP3 files in `assets/voice/`. They come from the speaker's position in 3D and show captions or speech bubbles, and the NPCs' mouths move as they talk. **No API key is needed to play.** Toggle the voices with the speech-bubble button (top-right) or **N**. See [VOICE.md](VOICE.md) to add lines.

**Achievements:** press **J** to see twenty-three light-hearted unlockables, such as *Flawless*, *Speedrunner*, *Cable Guy*, *It POSTs!*, *Fault Finder*, *Rubber Duck Debugger* and *Pop Quiz Hotshot*. They are saved in your browser.

## More docs

- [VIDEO.md](VIDEO.md): how to add your own video tutorials to Alorika TV
- [VOICE.md](VOICE.md): how the voice system works and how to generate new lines
- [ASSETS.md](ASSETS.md): the texture pipeline
- [COLLAB.md](COLLAB.md): how two AI agents share this repo without conflicts
- [ROADMAP.md](ROADMAP.md): what to build next, and which APIs would improve the game
