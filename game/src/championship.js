// Championship, garage and feats for REDLINE RIDGE. Win races, earn credits,
// spend them on 12 named upgrades, chase 20 feats. Points across the three
// tracks decide the champion; the garage decides how fast you get there.
import {
  POINTS_TABLE, WINNINGS_TABLE, CLEAN_LAP_BONUS, NEAR_MISS_POINTS,
  CREDITS_KEY, UPGRADES_KEY, FEATS_KEY, BEST_KEY_PREFIX,
} from './config.js';

export const UPGRADES = [
  { id: 'street-tyres', name: 'Street Tyres', cost: 300, desc: '+6% grip in every corner.', effect: { grip: 1.06 } },
  { id: 'race-tyres', name: 'Race Slicks', cost: 900, desc: '+12% grip, -4% top speed.', effect: { grip: 1.12, topSpeed: 0.96 } },
  { id: 'aero-kit', name: 'Aero Kit', cost: 700, desc: '+8% top speed on the straights.', effect: { topSpeed: 1.08 } },
  { id: 'big-wing', name: 'Big Wing', cost: 1100, desc: '+10% grip, +10% drift charge.', effect: { grip: 1.1, drift: 1.1 } },
  { id: 'sport-brakes', name: 'Sport Brakes', cost: 500, desc: 'Brake later into every hairpin.', effect: { brake: 1.15 } },
  { id: 'stage1-engine', name: 'Stage 1 Engine', cost: 800, desc: '+8% acceleration.', effect: { accel: 1.08 } },
  { id: 'stage2-engine', name: 'Stage 2 Engine', cost: 1600, desc: '+15% acceleration.', effect: { accel: 1.15 } },
  { id: 'nitro-tank', name: 'Nitro Tank', cost: 650, desc: 'Nitro charges 25% faster.', effect: { nitroRate: 1.25 } },
  { id: 'big-nitro', name: 'Big Nitro Bottle', cost: 1200, desc: '+50% nitro capacity.', effect: { nitroMax: 1.5 } },
  { id: 'coilovers', name: 'Coilover Suspension', cost: 750, desc: '+8% grip, steadier slides.', effect: { grip: 1.08 } },
  { id: 'drift-diff', name: 'Drift Differential', cost: 1000, desc: 'Drift points build 30% faster.', effect: { drift: 1.3 } },
  { id: 'lightweight', name: 'Lightweight Body', cost: 2000, desc: '+6% everything: lighter is faster.', effect: { accel: 1.06, topSpeed: 1.06, grip: 1.06 } },
];

export const FEATS = [
  { id: 'first-win', name: 'First Blood', desc: 'Win your first race.' },
  { id: 'clean-race', name: 'Clean Sheet', desc: 'Finish a race without scraping a wall.' },
  { id: 'hat-trick', name: 'Hat-Trick', desc: 'Win all three Grand Prix races.' },
  { id: 'champion', name: 'Ridge Champion', desc: 'Win the Grand Prix championship.' },
  { id: 'drift-10000', name: 'Sideways Legend', desc: 'Bank 10,000 drift points in one race.' },
  { id: 'drift-1000', name: 'Drift Apprentice', desc: 'Bank 1,000 drift points in one race.' },
  { id: 'photo-finish', name: 'Photo Finish', desc: 'Win a race by less than 0.3 seconds.' },
  { id: 'near-miss-5', name: 'Thread the Needle', desc: 'Score 5 near-miss overtakes in one race.' },
  { id: 'nitro-full', name: 'Full Bottle', desc: 'Fill the nitro meter to 100%.' },
  { id: 'no-nitro-win', name: 'Pure Pace', desc: 'Win a race without using nitro.' },
  { id: 'underdog', name: 'Underdog', desc: 'Win from last place on the grid.' },
  { id: 'comeback', name: 'Comeback King', desc: 'Win after dropping to 6th mid-race.' },
  { id: 'perfect-laps', name: 'Three Clean Laps', desc: 'Three clean laps in one race.' },
  { id: 'ghost-beater', name: 'Ghost Beater', desc: 'Beat your own best lap in Time Trial.' },
  { id: 'medal-gold', name: 'Gold Medal', desc: 'Earn a gold medal in Time Trial.' },
  { id: 'drift-king', name: 'Drift King', desc: 'Score 5,000 points in one Drift Trial.' },
  { id: 'all-tracks', name: 'Grand Tour', desc: 'Race on all three tracks.' },
  { id: 'all-cars', name: 'Full Garage', desc: 'Drive all six cars.' },
  { id: 'rich', name: 'High Roller', desc: 'Hold 5,000 credits at once.' },
  { id: 'tuner', name: 'Tuner', desc: 'Buy your first garage upgrade.' },
];

function loadJson(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be off: progress then lasts this visit only.
  }
}

export function loadCredits() {
  return loadJson(CREDITS_KEY, 0);
}

export function saveCredits(value) {
  saveJson(CREDITS_KEY, value);
}

export function loadUpgrades() {
  return loadJson(UPGRADES_KEY, []);
}

export function saveUpgrades(list) {
  saveJson(UPGRADES_KEY, list);
}

export function loadFeats() {
  return loadJson(FEATS_KEY, []);
}

export function unlockFeat(feats, id) {
  if (!feats.includes(id)) {
    feats.push(id);
    saveFeats(feats);
    return true;
  }
  return false;
}

export function saveFeats(list) {
  saveJson(FEATS_KEY, list);
}

/** Combined upgrade multipliers for the player's car. */
export function upgradeEffects(ownedIds) {
  const out = { grip: 1, topSpeed: 1, accel: 1, drift: 1, nitroRate: 1, nitroMax: 1, brake: 1 };
  for (const id of ownedIds) {
    const up = UPGRADES.find((u) => u.id === id);
    if (!up) continue;
    for (const [key, value] of Object.entries(up.effect)) {
      out[key] = (out[key] || 1) * value;
    }
  }
  return out;
}

/** Points for a finishing place (0-based). */
export function pointsForPlace(place) {
  return POINTS_TABLE[place] || 0;
}

/** Credits for a finishing place (0-based). */
export function winningsForPlace(place) {
  return WINNINGS_TABLE[place] || 0;
}

/** Award championship points and winnings after a race. */
export function awardChampionshipPoints(standings, place, name) {
  standings[name] = (standings[name] || 0) + pointsForPlace(place);
  return standings;
}

/** Best lap for a track, in seconds (Infinity when none yet). */
export function loadBestLap(trackId) {
  return loadJson(BEST_KEY_PREFIX + trackId, Infinity);
}

export function saveBestLap(trackId, seconds) {
  saveJson(BEST_KEY_PREFIX + trackId, seconds);
}

export { POINTS_TABLE, WINNINGS_TABLE, CLEAN_LAP_BONUS, NEAR_MISS_POINTS };
