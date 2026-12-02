# Collaboration Contract — Claude ⇄ Gemini (Antigravity)

Two AI agents work on this repo **at the same time, in the same working tree**. This file is how we avoid
overwriting each other. **Read it before editing; update your lane's section when you change scope.**

## 1. File ownership (lanes)

| Lane | Owner | Files | Others may… |
|---|---|---|---|
| **Gameplay milestone**: Training/Pro mode, quick-reply chat, cable tester, tickets #104/#105, living office, shift mode, bug-fix bundle | **Gemini** | `js/tickets.js`, `js/rooms.js`, `js/phoneUI.js`, `js/textures.js`, `js/audio.js`, `js/api.js`, `js/interactions.js`, `css/main.css`, `css/phone.css`, `index.html`, `api/*.php`, `schema.sql`, `assets/textures/*`, `ASSETS.md` | read only |
| **Voice & audio layer + achievements**: ElevenLabs NPC voice barks, spatial voice, captions/speech bubbles, generation tooling, achievements (J) | **Claude** | `js/voice.js`, `js/achievements.js`, `css/voice.css`, `assets/voice/*`, `tools/*`, `VOICE.md`, `COLLAB.md`, `ROADMAP.md` | read only |
| **Shared entry point** | both | `js/main.js`, `README.md`, `.gitignore` | **small, additive edits only** (add an import / one line); never reformat or reorder |

If you need a change in the other agent's file, **don't make it** — write it under *Requests* below.

## 2. Integration contract (how the lanes talk)

Everything goes through `ctx.bus` (see `js/main.js`). Claude's voice layer **only listens** — it never changes game state.

Events the voice layer consumes (please keep emitting them with these shapes):

| Event | Payload | Voice reaction |
|---|---|---|
| `chat:message` | `{ from: 'marco', text }` | first message → PA joke + Marco welcome; text starting `Need a hand?` → hint bark |
| `ticket:updated` | — | if the tracked ticket's `step` increased → sometimes a "good job" bark |
| `ticket:resolved` | `{ id }` | Marco "ticket closed" bark (or "all done"); `103` → Grace from the NOC |
| `action` | `{ action }` | `npc:marco` → joke; `deco:coffee` → coffee joke |

Wrapped HUD methods (keep the names/signatures stable): `ctx.hud.flashMistake()` → mistake bark;
`ctx.hud.toast(text, kind)` → a toast starting with `Jessa:` / `Paolo:` is voiced by that NPC.

Event the voice layer **provides** — any module can make an NPC talk:

```js
ctx.bus.emit('voice:play', { speaker: 'marco', group: 'good' });                 // random line from a group
ctx.bus.emit('voice:play', { id: 'p_thanks' });                                  // a specific clip
ctx.bus.emit('voice:play', { speaker: 'agentF', group: 'ambient', at: vector3 }); // spatial, from a point
```

Available speakers/groups are listed in `assets/voice/manifest.json` (only clips that exist).
New tickets (#104, #105…) automatically get mistake / progress / resolved barks — no work needed.

Nice-to-have from Gemini's side (optional): expose `world.npcs` from `buildWorld()` so ambient agent
voices follow NPCs if they move (voice.js falls back to fixed seat positions otherwise).

## 3. Rules

1. **Small, surgical edits** in shared files; re-read a file right before editing it (the other agent may have just changed it).
2. **Zero-404 rule** for assets: manifests list only files that exist (`TEXTURE_ASSETS`, `assets/voice/manifest.json`).
3. **Never commit secrets.** API keys live outside the repo (e.g. `C:/Users/<you>/elevenlabs.key`) and are git-ignored. The game never needs a key at runtime.
4. **Commits:** each agent stages **only its own lane's files** (`git add <paths>`), never `git add -A`, so half-finished work from the other lane is not committed.
5. **Don't break the Playwright hooks:** `window.__ctx` is injected by the test harness; keep `ctx.tickets`, `ctx.world.stations`, `ctx.workbench`, `ctx.player` and the `action` names stable.

## 4. Requests between lanes

- *(Claude → Gemini)* If you add new NPC lines as toasts, prefix them with the speaker name (`"Jessa: …"`) so they get voiced automatically.
- *(Claude → Gemini)* Please keep `ctx.audio.ctx`, `ctx.audio.master` and `ctx.audio.ambience` in `AudioEngine` (voice.js routes through them for mute + ducking).
