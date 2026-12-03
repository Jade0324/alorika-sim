/**
 * api.js
 * Talks to the PHP/MySQL backend. If the backend or database is not
 * reachable (XAMPP MySQL stopped, schema not imported, static hosting...)
 * every call transparently falls back to localStorage so the game never breaks.
 */

const SAVE_URL = 'api/save_ticket.php';
const LEADERBOARD_URL = 'api/get_leaderboard.php';
const LOCAL_KEY = 'alorika_sim_ticket_logs';
const LAB_KEY = 'alorika_sim_lab_records';
const TIMEOUT_MS = 8000;

/** Scoring rules — mirrored exactly in api/db.php (server is authoritative). */
export const PAR_TIMES = { '101': 240, '102': 200, '103': 120, '104': 210, '105': 150 };

export function computeScore(ticketCode, timeSeconds, mistakes, { proMode = false, hintsUsed = 0, diagBonus = 0 } = {}) {
  const par = PAR_TIMES[ticketCode] ?? 180;
  const t = Math.max(1, Math.round(timeSeconds));
  const m = Math.max(0, Math.round(mistakes));
  const h = Math.max(0, Math.min(10, Math.round(hintsUsed)));
  const diag = Math.max(0, Math.min(100, Math.round(diagBonus)));
  const accuracy = Math.max(0, 500 - 125 * m);
  const speed = t <= par ? 500 : Math.max(0, Math.round(500 - (t - par) * 2.5));
  const flawless = m === 0 ? 150 : 0;
  const express = t <= par * 0.6 ? 100 : 0;
  const hintPenalty = proMode ? h * 50 : 0;
  const base = Math.max(0, accuracy + speed + flawless + express + diag - hintPenalty);
  const proBonus = proMode ? Math.round(base * 0.25) : 0;
  const total = base + proBonus;
  let grade = 'D';
  if (total >= 1150) grade = 'S';
  else if (total >= 1000) grade = 'A';
  else if (total >= 800) grade = 'B';
  else if (total >= 600) grade = 'C';
  return { par, time: t, mistakes: m, accuracy, speed, flawless, express, diagBonus: diag, hintPenalty, proBonus, proMode, total, grade };
}

async function fetchJson(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal, cache: 'no-store' });
    const text = await res.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error('Backend did not return JSON (is PHP running?)');
    }
    if (!res.ok || !data || data.ok !== true) {
      throw new Error((data && (data.message || data.error)) || `HTTP ${res.status}`);
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

/* ---------------- localStorage fallback ---------------- */

export function getLocalLogs() {
  try {
    const parsed = JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocal(entry) {
  const logs = getLocalLogs();
  logs.push({ ...entry, completed_at: new Date().toISOString() });
  localStorage.setItem(LOCAL_KEY, JSON.stringify(logs.slice(-500)));
}

function localLeaderboard(limit) {
  const best = new Map(); // "name|ticket" -> log with best score
  for (const log of getLocalLogs()) {
    const key = `${log.player_name.toLowerCase()}|${log.ticket_code}`;
    const prev = best.get(key);
    if (!prev || log.score > prev.score || (log.score === prev.score && log.time_seconds < prev.time_seconds)) {
      best.set(key, log);
    }
  }
  const players = new Map();
  for (const log of best.values()) {
    const key = log.player_name.toLowerCase();
    const p = players.get(key) || { name: log.player_name, tickets_completed: 0, total_score: 0, total_time: 0, total_mistakes: 0 };
    p.tickets_completed += 1;
    p.total_score += log.score;
    p.total_time += log.time_seconds;
    p.total_mistakes += log.mistakes;
    players.set(key, p);
  }
  return [...players.values()]
    .sort((a, b) => b.total_score - a.total_score || a.total_time - b.total_time)
    .slice(0, limit);
}

/* ---------------- public API ---------------- */

/**
 * Saves a finished ticket. Resolves with { source: 'mysql'|'local', ... }.
 * Never rejects.
 */
export async function saveTicketResult({ playerName, ticketCode, ticketTitle, timeSeconds, mistakes, proMode = false, hintsUsed = 0, diagBonus = 0 }) {
  const score = computeScore(ticketCode, timeSeconds, mistakes, { proMode, hintsUsed, diagBonus });
  const payload = {
    player_name: playerName,
    ticket_code: ticketCode,
    ticket_title: ticketTitle,
    time_seconds: score.time,
    mistakes: score.mistakes,
    pro_mode: !!proMode,
    hints_used: hintsUsed,
    diag_bonus: diagBonus,
    score: score.total,
    grade: score.grade
  };
  try {
    const data = await fetchJson(SAVE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return { source: 'mysql', score, rank: data.rank ?? null, totalScore: data.total_score ?? null };
  } catch (err) {
    saveLocal(payload);
    return { source: 'local', score, reason: err.message, rank: null, totalScore: null };
  }
}

/** Resolves with { source, entries[] }. Never rejects. */
export async function getLeaderboard(limit = 10) {
  try {
    const data = await fetchJson(`${LEADERBOARD_URL}?limit=${encodeURIComponent(limit)}`);
    return { source: 'mysql', entries: data.entries || [] };
  } catch (err) {
    return { source: 'local', entries: localLeaderboard(limit), reason: err.message };
  }
}

/* ---------------- Training Lab speedrun records (local) ---------------- */

const GRADE_RANK = { S: 0, A: 1, B: 2, C: 3, D: 4, F: 5 };

export function saveLabRecord({ playerName, lab, label, seconds, grade = 'A', mistakes = 0, metric = null }) {
  if (!playerName || !lab || !Number.isFinite(seconds) || seconds <= 0) return;
  try {
    const list = JSON.parse(localStorage.getItem(LAB_KEY) || '[]');
    const records = Array.isArray(list) ? list : [];
    const key = `${playerName.toLowerCase()}|${lab}`;
    const idx = records.findIndex((r) => `${(r.name || '').toLowerCase()}|${r.lab}` === key);
    const entry = {
      name: playerName,
      lab,
      label: label || lab,
      seconds: Math.max(1, Math.round(seconds)),
      metric: metric || null,
      grade: grade || 'A',
      mistakes: Math.max(0, Math.round(mistakes || 0)),
      updated_at: new Date().toISOString()
    };
    if (idx === -1) {
      records.push(entry);
    } else {
      const prev = records[idx];
      const betterGrade = (GRADE_RANK[entry.grade] ?? 9) < (GRADE_RANK[prev.grade] ?? 9);
      const sameGradeFaster = (GRADE_RANK[entry.grade] ?? 9) === (GRADE_RANK[prev.grade] ?? 9) && entry.seconds < prev.seconds;
      if (betterGrade || sameGradeFaster) records[idx] = entry;
    }
    localStorage.setItem(LAB_KEY, JSON.stringify(records.slice(-200)));
  } catch {
    // ignore storage quota errors
  }
}

export function getLabLeaderboard(limit = 15) {
  try {
    const list = JSON.parse(localStorage.getItem(LAB_KEY) || '[]');
    if (!Array.isArray(list)) return [];
    return list
      .sort((a, b) => (GRADE_RANK[a.grade] ?? 9) - (GRADE_RANK[b.grade] ?? 9) || a.seconds - b.seconds || a.mistakes - b.mistakes)
      .slice(0, limit);
  } catch {
    return [];
  }
}
