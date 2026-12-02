# Alorika Tech Support Simulator

A 3D, browser-based IT support training game. You play an OJT (on-the-job trainee) on day one at Alorika's IT Support Hub, and your senior tech mentor, Sir Marco, guides you through three hands-on repair tickets:

| Ticket | Where | The job |
|---|---|---|
| **#101 Faulty Monitor** | Cubicle A | Unplug the power and HDMI cables, remove the dead monitor, drop it in the RMA bin, fetch the spare, mount it, reconnect it and power it on. |
| **#102 No Internet** | Cubicle B | Inspect the PC's back panel, pull out the frayed LAN cable, swap it for a new Cat6 cable, and connect the PC's RJ45 port to the wall jack. |
| **#103 Switch Reset** | Equipment Room | Power-cycle the access switch (OFF → wait 2 s → ON), then reseat the loose uplink cable in Port 4. |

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
| `W` `A` `S` `D` / arrow keys | Walk (`Shift` to run) |
| Drag the mouse | Look around (`Q` / `E` also turn) |
| Click | Interact with the highlighted object |
| `Tab` / `P` | Open or close the phone |
| `V` or `1` / `2` | Switch workbench view (Front / Back Panel) |
| Scroll wheel | Zoom while in Workbench mode |
| `Esc` | Close the phone, or exit Workbench mode |
| `M` / `H` | Mute / help |

**The phone apps:** *Tickets* (details and **Track Ticket**), *Senior Tech* (Sir Marco's chat with step-by-step hints), *Fast Travel* (live map plus teleport buttons) and *Inventory*.

**Guidance:** the objective card (top-left) always shows the next step. An orange waypoint floats over where you need to go, and cyan rings mark exactly what to click.

---

## Scoring

Each ticket is scored out of **1250 points**. The browser shows the score immediately, and the server recomputes it from the time and mistake count, so the saved score can't be faked by editing the request.

| Part | Points |
|---|---|
| Speed | 500 if you finish under par, minus 2.5 per second over par (par times: #101 4:00, #102 3:20, #103 2:00) |
| Accuracy | 500 − 125 per mistake |
| Flawless bonus | +150 for zero mistakes |
| Express bonus | +100 for finishing in under 60% of par |

**Grades:** S ≥ 1150, A ≥ 1000, B ≥ 800, C ≥ 600, otherwise D.

**What counts as a mistake:** removing the monitor before unplugging its cables, pressing the monitor's power button before reconnecting, plugging in a cable while the damaged one is still in place, switching the power back on before the 2-second wait ends, grabbing the uplink before the power cycle, or plugging the uplink into the wrong port.

**Leaderboard:** each player's best score on each ticket, added together.

---

## Project structure

```text
alorika-sim/
├── index.html            HUD, phone and modal markup + Three.js import map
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
│   ├── tickets.js        ticket state machine, Sir Marco's dialogue, mistakes, scoring
│   ├── phoneUI.js        phone apps + HUD + summary/leaderboard cards
│   ├── audio.js          Web Audio sound effects + ambience
│   └── api.js            fetch calls to the PHP API + localStorage fallback
└── api/
    ├── db.php            PDO connection, auto-creates DB/tables, shared scoring
    ├── save_ticket.php   POST: validate + store a ticket result
    └── get_leaderboard.php  GET: top players
```

**How the modules connect:** `main.js` creates a shared `ctx` object and a small event bus, and passes both to every module. When you click something, `interactions.js` sends an **action** (for example `A:hdmi` or `rack:power`). `tickets.js` checks that action against the current step, then updates the 3D station objects built by `rooms.js`, sends Sir Marco's chat messages, and refreshes the HUD and phone.

---

## Performance

There is one hemisphere light and one directional light, with no shadow maps. Static geometry is merged by material when the level loads, so the whole office draws in about **90 draw calls and 14k triangles**. That runs smoothly on integrated graphics.
