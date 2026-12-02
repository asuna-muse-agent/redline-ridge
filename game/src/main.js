// REDLINE RIDGE — boot, screens, race loop and menus. The game moves between
// four screens: title, countdown, race and results, with a garage and a feats
// book off the title. ?shot=race|start|drift|finish with &seed=N stages a
// screenshot scene instead of running the loop.
import * as THREE from 'three';
import { STEP, LAPS, DRIFT_TRIAL_SECONDS } from './config.js';
import { createRandom } from './random.js';
import { TRACKS, trackById } from './tracks.js';
import { CARS, carById } from './cars.js';
import { RIVALS } from './rivals.js';
import {
  createTrack, createCarState, stepPlayer, stepRival, rubberBandField,
  resolveContacts, checkNearMiss, brakeBeforeHairpin,
} from './physics.js';
import { bankDriftPoints, driftGrade } from './drift.js';
import { chargeNitro, nitroFraction, nitroReady } from './nitro.js';
import { createInput, ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, ACTION_MUTE, ACTION_CAMERA } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, buildCarMesh } from './render.js';
import { createHud, formatTime } from './hud.js';
import { createMinimap } from './minimap.js';
import { stageShot } from './shots.js';
import {
  UPGRADES, FEATS, loadCredits, saveCredits, loadUpgrades, saveUpgrades,
  loadFeats, unlockFeat, upgradeEffects, pointsForPlace, winningsForPlace,
  awardChampionshipPoints, loadBestLap, saveBestLap,
} from './championship.js';

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 1;
const trackParam = params.get('track');
const carParam = params.get('car');

const canvas = document.getElementById('game');
const statusLine = document.getElementById('status');
const hud = createHud(document);
const input = createInput(window);
const audio = createAudio();
const rng = createRandom(seed * 7919 + 13);

let screen = 'title';
let mode = 'gp';
let trackId = trackParam || 'ridge-pass';
let carId = carParam || 'comet';
let difficulty = 2;
let cameraMode = 'chase';
let credits = loadCredits();
let ownedUpgrades = loadUpgrades();
let feats = loadFeats();
let gpState = null;
let race = null;
let renderer = null;
let minimap = null;
let carMeshes = [];
let ghostMesh = null;
let ghostSamples = [];
let countdownT = 0;
let countdownStep = -1;
let paused = false;
let raceTime = 0;
let lapStartTime = 0;
let lapClean = true;
let lastLapMs = 0;
let score = 0;
let nearMisses = 0;
let usedNitro = false;
let lowestPlace = 6;
let newFeats = [];
let shotStaged = false;

function announce(message) {
  if (statusLine) statusLine.textContent = message;
}

function $(id) {
  return document.getElementById(id);
}

function showOnly(id) {
  for (const menu of ['menu-title', 'menu-garage', 'menu-feats', 'menu-results']) {
    $(menu).classList.toggle('hidden', menu !== id);
  }
  if (!id) {
    for (const menu of ['menu-title', 'menu-garage', 'menu-feats', 'menu-results']) {
      $(menu).classList.add('hidden');
    }
  }
  // The mute button belongs to the race, not to the menus.
  $('mute-btn').classList.toggle('hidden', id !== null);
}

/** Build a fresh race: track runtime, six cars on the grid, meshes in the scene. */
function createRace(nextTrackId, nextCarId, nextMode) {
  const track = createTrack(trackById(nextTrackId));
  if (!renderer) {
    renderer = createRenderer(canvas, track);
    renderer.resize(window.innerWidth, window.innerHeight);
  } else {
    renderer.loadTrack(track);
  }
  minimap = createMinimap($('hud-minimap'), track);
  for (const mesh of carMeshes) renderer.scene.remove(mesh);
  carMeshes = [];
  if (ghostMesh) {
    renderer.scene.remove(ghostMesh);
    ghostMesh = null;
  }
  ghostSamples = [];
  const playerDef = carById(nextCarId);
  const player = createCarState(playerDef, true);
  const rivals = RIVALS.map((rival, i) => {
    const car = createCarState(carById(rival.car), false);
    car.u = 0.002 + (5 - i) * 0.0035;
    car.lateral = (i % 2 === 0 ? -1 : 1) * (2 + (i % 3) * 1.5);
    car.progress = car.u * track.length;
    car.number = rival.number;
    car.rivalName = rival.short;
    car.rivalColor = rival.color;
    return { rival, car };
  });
  player.u = 0.002;
  player.lateral = 0;
  player.progress = player.u * track.length;
  player.number = 1;
  player.rivalName = 'YOU';
  const cars = [player, ...rivals.map((r) => r.car)];
  const raceObj = {
    track,
    cars,
    player,
    rivals,
    difficulty,
    upgrades: upgradeEffects(ownedUpgrades),
    mode: nextMode,
    time: 0,
    finished: false,
  };
  // Meshes: one per car, numbered, coloured by car or rival.
  for (const car of cars) {
    const def = car.def;
    const mesh = buildCarMesh(def, car.number, '#111111');
    if (!car.isPlayer) {
      mesh.traverse((child) => {
        if (child.isMesh && child.material && child.material.color) {
          child.material = child.material.clone();
        }
      });
    }
    renderer.scene.add(mesh);
    carMeshes.push(mesh);
  }
  // Time Trial ghost: a translucent echo of the best lap.
  if (nextMode === 'time') {
    const ghost = buildCarMesh(playerDef, 1, '#111111');
    ghost.traverse((child) => {
      if (child.isMesh) {
        child.material = child.material.clone();
        child.material.transparent = true;
        child.material.opacity = 0.4;
      }
    });
    renderer.scene.add(ghost);
    ghostMesh = ghost;
  }
  raceTime = 0;
  lapStartTime = 0;
  lapClean = true;
  lastLapMs = 0;
  score = 0;
  nearMisses = 0;
  usedNitro = false;
  lowestPlace = 6;
  newFeats = [];
  return raceObj;
}

/** Positions by progress, best first, with gaps for the tower. */
function positions(cars) {
  const sorted = [...cars].sort((a, b) => b.progress - a.progress);
  return sorted.map((car, i) => {
    const gap = i === 0 ? '' : `+${((sorted[0].progress - car.progress) / Math.max(20, car.speed || 30)).toFixed(1)}s`;
    return {
      place: i + 1,
      name: car.isPlayer ? 'YOU' : car.rivalName,
      color: car.isPlayer ? '#ffe14d' : `#${car.rivalColor.toString(16).padStart(6, '0')}`,
      gap,
      isPlayer: car.isPlayer,
      car,
    };
  });
}

function grantFeat(id) {
  if (unlockFeat(feats, id)) {
    newFeats.push(FEATS.find((f) => f.id === id));
    return true;
  }
  return false;
}

function startCountdown() {
  screen = 'countdown';
  countdownT = 0;
  countdownStep = -1;
  hud.show();
  hud.countdown('3');
  announce('Get ready. Three, two, one, go.');
}

function startRace(nextMode) {
  mode = nextMode || mode;
  race = createRace(trackId, carId, mode);
  showOnly(null);
  hud.show();
  startCountdown();
}

function endRace() {
  const player = race.player;
  const places = positions(race.cars);
  const place = places.findIndex((p) => p.isPlayer) + 1;
  const raceMs = raceTime * 1000;
  const winnings = mode === 'drift' ? Math.round(score / 10) : winningsForPlace(place - 1);
  const cleanBonus = lapClean ? 150 : 0;
  credits += winnings + cleanBonus;
  saveCredits(credits);
  let medal = '';
  if (mode === 'time' && lastLapMs > 0) {
    const par = { 'ember-coast': 76000, 'ridge-pass': 86000, 'neon-yard': 79000 }[trackId] || 80000;
    medal = lastLapMs <= par ? 'GOLD' : lastLapMs <= par * 1.15 ? 'SILVER' : 'BRONZE';
    if (medal === 'GOLD') grantFeat('medal-gold');
    const best = loadBestLap(trackId);
    if (lastLapMs < best) {
      saveBestLap(trackId, lastLapMs);
      grantFeat('ghost-beater');
    }
  }
  if (place === 1) grantFeat('first-win');
  if (lapClean) grantFeat('clean-race');
  if (score >= 10000) grantFeat('drift-10000');
  if (score >= 1000) grantFeat('drift-1000');
  if (nearMisses >= 5) grantFeat('near-miss-5');
  if (player.nitro >= 99.5) grantFeat('nitro-full');
  if (!usedNitro && place === 1) grantFeat('no-nitro-win');
  if (credits >= 5000) grantFeat('rich');
  if (mode === 'gp') {
    if (!gpState) gpState = { standings: {}, racesDone: 0 };
    awardChampionshipPoints(gpState.standings, place - 1, 'YOU');
    for (const p of places) {
      if (!p.isPlayer) awardChampionshipPoints(gpState.standings, p.place - 1, p.name);
    }
    gpState.racesDone += 1;
    if (place === 1 && gpState.racesDone === 3) grantFeat('hat-trick');
    const leader = Object.entries(gpState.standings).sort((a, b) => b[1] - a[1])[0];
    if (gpState.racesDone === 3 && leader && leader[0] === 'YOU') grantFeat('champion');
  }
  showResults({ places, place, raceMs, winnings, cleanBonus, medal });
}

function showResults(result) {
  screen = 'results';
  hud.hide();
  audio.idle();
  const rows = result.places
    .map((p) => {
      const pts = mode === 'gp' ? pointsForPlace(p.place - 1) : '';
      return `<tr class="${p.isPlayer ? 'you' : ''}"><td>${p.place}</td><td>${p.name}</td><td>${p.gap || '—'}</td>${mode === 'gp' ? `<td>${pts} pts</td>` : ''}</tr>`;
    })
    .join('');
  const featLines = newFeats.length
    ? `<div class="feats-unlocked">FEAT UNLOCKED: ${newFeats.map((f) => f.name).join(' · ')}</div>`
    : '';
  const title = mode === 'drift'
    ? `DRIFT TRIAL — ${Math.round(score).toLocaleString('en-US')} POINTS`
    : result.place === 1
      ? 'YOU WIN THE RACE'
      : `FINISHED ${result.place}${result.place === 2 ? 'nd' : result.place === 3 ? 'rd' : 'th'} — ${TRACKS.find((t) => t.id === trackId).name}`;
  $('results-title').textContent = title;
  $('results-sub').textContent = mode === 'time'
    ? `Best lap ${formatTime(lastLapMs)} · Medal: ${result.medal} · WIN: beat your ghost`
    : `WIN: finish 1st after 3 laps · CHAMPIONSHIP: points across 3 tracks · Time ${formatTime(result.raceMs)}`;
  $('results-table').innerHTML = `<table><thead><tr><th>#</th><th>Driver</th><th>Gap</th>${mode === 'gp' ? '<th>Points</th>' : ''}</tr></thead><tbody>${rows}</tbody></table>`;
  $('results-meta').innerHTML = `Winnings <b>${result.winnings} credits</b> · Clean-lap bonus <b>${result.cleanBonus}</b> · Drift score <b>${Math.round(score).toLocaleString('en-US')}</b> · Credits <b>${credits}</b>${featLines}`;
  const nextBtn = $('btn-next');
  if (mode === 'gp' && gpState && gpState.racesDone < 3) {
    nextBtn.textContent = 'NEXT TRACK';
    nextBtn.classList.remove('hidden');
  } else {
    nextBtn.classList.add('hidden');
  }
  showOnly('menu-results');
  if (result.place === 1) audio.fanfare();
  announce(`${title}. ${result.place === 1 ? 'You win.' : `Finished place ${result.place}.`}`);
}

/** Title menu: tracks, cars, rivals, modes, garage, feats. */
function buildTitleMenu() {
  const trackList = $('track-list');
  trackList.innerHTML = TRACKS.map((t) => `
    <button class="card track-card${t.id === trackId ? ' selected' : ''}" data-track="${t.id}">
      <span class="card-name">${t.name}</span>
      <span class="card-tag">${t.tagline}</span>
      <span class="card-meta">Difficulty ${'★'.repeat(t.difficulty)}${'☆'.repeat(3 - t.difficulty)} · Best ${formatTime(loadBestLap(t.id))}</span>
    </button>`).join('');
  trackList.querySelectorAll('[data-track]').forEach((btn) => {
    btn.addEventListener('click', () => {
      trackId = btn.dataset.track;
      audio.click();
      buildTitleMenu();
    });
  });
  const carList = $('car-list');
  carList.innerHTML = CARS.map((c) => {
    const owned = c.price === 0 || ownedUpgrades.includes(`car-${c.id}`) || credits >= 0;
    const locked = c.price > 0 && !ownedUpgrades.includes(`car-${c.id}`) && c.id === 'ghost';
    return `<button class="card car-card${c.id === carId ? ' selected' : ''}" data-car="${c.id}">
      <span class="car-swatch" style="background:#${c.color.toString(16).padStart(6, '0')}"></span>
      <span class="card-name">${c.name}</span>
      <span class="card-tag">${c.desc}</span>
      <span class="card-meta">TOP ${Math.round(c.topSpeed * 3.6)} km/h · ACCEL ${c.accel} · GRIP ${c.grip.toFixed(2)} · DRIFT ${c.drift.toFixed(2)}${locked ? ` · 🔒 ${c.price} credits` : ''}</span>
    </button>`;
  }).join('');
  carList.querySelectorAll('[data-car]').forEach((btn) => {
    btn.addEventListener('click', () => {
      carId = btn.dataset.car;
      audio.click();
      buildTitleMenu();
    });
  });
  $('rivals-list').innerHTML = RIVALS.map((r) => `
    <div class="rival-row"><span class="rival-num" style="background:#${r.color.toString(16).padStart(6, '0')}">${r.number}</span>
    <span class="rival-name">${r.name}</span><span class="rival-desc">${r.desc}</span></div>`).join('');
  $('credits-line').textContent = `Credits: ${credits} · Upgrades owned: ${ownedUpgrades.length}/12 · Feats: ${feats.length}/20`;
  $('diff-line').textContent = `Difficulty: ${['', 'ROOKIE', 'CLUB', 'PRO'][difficulty]} (click to change)`;
}

function buildGarageMenu() {
  $('garage-list').innerHTML = UPGRADES.map((u) => {
    const owned = ownedUpgrades.includes(u.id);
    const afford = credits >= u.cost;
    return `<div class="shop-row"><span class="shop-name">${u.name}</span><span class="shop-desc">${u.desc}</span>
      <span class="shop-cost">${owned ? 'OWNED' : `${u.cost} cr`}</span>
      <button class="btn small" data-buy="${u.id}" ${owned || !afford ? 'disabled' : ''}>${owned ? '✓' : 'BUY'}</button></div>`;
  }).join('');
  $('garage-list').querySelectorAll('[data-buy]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const up = UPGRADES.find((u) => u.id === btn.dataset.buy);
      if (!up || credits < up.cost) return;
      credits -= up.cost;
      ownedUpgrades.push(up.id);
      saveCredits(credits);
      saveUpgrades(ownedUpgrades);
      grantFeat('tuner');
      audio.click();
      buildGarageMenu();
      $('credits-line').textContent = `Credits: ${credits} · Upgrades owned: ${ownedUpgrades.length}/12 · Feats: ${feats.length}/20`;
    });
  });
  $('garage-credits').textContent = `Credits: ${credits}`;
}

function buildFeatsMenu() {
  $('feats-list').innerHTML = FEATS.map((f) => `
    <div class="feat-row${feats.includes(f.id) ? ' done' : ''}"><span class="feat-mark">${feats.includes(f.id) ? '★' : '☆'}</span>
    <span class="feat-name">${f.name}</span><span class="feat-desc">${f.desc}</span></div>`).join('');
}

function bindMenus() {
  $('btn-gp').addEventListener('click', () => { gpState = { standings: {}, racesDone: 0 }; trackId = 'ember-coast'; startRace('gp'); });
  $('btn-time').addEventListener('click', () => startRace('time'));
  $('btn-drift').addEventListener('click', () => startRace('drift'));
  $('btn-garage').addEventListener('click', () => { buildGarageMenu(); showOnly('menu-garage'); audio.click(); });
  $('btn-feats').addEventListener('click', () => { buildFeatsMenu(); showOnly('menu-feats'); audio.click(); });
  $('btn-back-garage').addEventListener('click', () => { buildTitleMenu(); showOnly('menu-title'); });
  $('btn-back-feats').addEventListener('click', () => { buildTitleMenu(); showOnly('menu-title'); });
  $('btn-retry').addEventListener('click', () => startRace(mode));
  $('btn-menu').addEventListener('click', () => { buildTitleMenu(); showOnly('menu-title'); screen = 'title'; });
  $('btn-next').addEventListener('click', () => {
    const order = ['ember-coast', 'ridge-pass', 'neon-yard'];
    trackId = order[gpState.racesDone % 3];
    startRace('gp');
  });
  $('diff-line').addEventListener('click', () => {
    difficulty = (difficulty % 3) + 1;
    buildTitleMenu();
  });
  $('mute-btn').addEventListener('click', () => {
    const muted = audio.toggleMute();
    $('mute-btn').textContent = muted ? '🔇 MUTED' : '🔊 SOUND';
  });
  window.addEventListener('resize', () => {
    if (renderer) renderer.resize(window.innerWidth, window.innerHeight);
  });
}

/** One fixed physics step while racing. */
function stepRace(dt) {
  const player = race.player;
  const inputState = input.read();
  rubberBandField(race.cars, player);
  const events = stepPlayer(player, inputState, race.track, dt, race.upgrades);
  for (const { rival, car } of race.rivals) {
    stepRival(car, rival, race.track, dt, player, difficulty);
  }
  resolveContacts(race.cars, race.track);
  raceTime += dt;
  race.time = raceTime;

  for (const event of events) {
    if (event.type === 'lap') {
      const lapMs = (raceTime - lapStartTime) * 1000;
      lastLapMs = lapMs;
      lapStartTime = raceTime;
      if (lapClean) {
        score += 150;
        hud.message('CLEAN LAP', '+150 bonus');
      }
      lapClean = true;
      if (player.lap === LAPS - 1) hud.message('FINAL LAP', 'WIN: finish 1st after 3 laps');
      else hud.message(`LAP ${player.lap + 1}`, `${TRACKS.find((t) => t.id === trackId).name}`);
      audio.countdown(false);
    }
    if (event.type === 'drift-banked') {
      score += event.points;
      hud.message(driftGrade(event.points), `+${event.points} drift points`);
    }
    if (event.type === 'drift-lost') {
      hud.message('DRIFT LOST', 'Wall scrape wiped the pending bonus');
    }
    if (event.type === 'finish') {
      endRace();
      return;
    }
  }

  // Near-miss overtakes pay points and nitro.
  const near = checkNearMiss(player, race.rivals.map((r) => r.car));
  if (near) {
    nearMisses += 1;
    score += 40;
    chargeNitro(player, 8);
    hud.message('NEAR MISS', '+40 points · +nitro');
  }
  if (inputState.nitro && player.nitro > 1) usedNitro = true;
  if (player.scraping) {
    lapClean = false;
    audio.scrape();
    renderer.burstSparks(player.x, player.y, player.z);
  }

  // Ghost: record the player's line, replay the best lap.
  if (mode === 'time') {
    ghostSamples.push({ t: raceTime - lapStartTime, u: player.u, lateral: player.lateral });
    const best = loadBestLap(trackId);
    if (ghostMesh && Number.isFinite(best)) {
      const lapT = raceTime - lapStartTime;
      const idx = Math.floor(lapT / STEP / 12);
      const sample = ghostSamples[Math.min(idx, ghostSamples.length - 1)];
      if (sample) {
        const pos = race.track.placeAt(sample.u, sample.lateral, new THREE.Vector3());
        ghostMesh.position.set(pos.x, pos.y, pos.z);
        ghostMesh.rotation.y = -race.track.angleAt(sample.u);
      }
    }
  }

  // Drift trial ends at 90 seconds.
  if (mode === 'drift' && raceTime >= DRIFT_TRIAL_SECONDS) {
    endRace();
  }
}

/** Place the car meshes where the physics says they are. */
function syncMeshes() {
  for (let i = 0; i < race.cars.length; i += 1) {
    const car = race.cars[i];
    const mesh = carMeshes[i];
    if (!mesh) continue;
    mesh.position.set(car.x, car.y, car.z);
    mesh.rotation.y = -car.angle;
    // Drift smoke + skid marks from the rear wheels.
    if (car.drifting || car.smoke > 0.4) {
      const backX = car.x - Math.sin(car.angle) * 1.6;
      const backZ = car.z - Math.cos(car.angle) * 1.6;
      renderer.spawnDriftSmoke(backX, car.y, backZ);
      renderer.laySkidMark(backX, car.y, backZ, car.angle);
    }
  }
}

function updateCamera(dt) {
  const player = race.player;
  if (cameraMode === 'hood') {
    const fx = Math.sin(player.angle);
    const fz = Math.cos(player.angle);
    renderer.camera.position.set(player.x + fx * 0.4, player.y + 1.5, player.z + fz * 0.4);
    renderer.camera.lookAt(player.x + fx * 24, player.y + 1.1, player.z + fz * 24);
    return;
  }
  if (cameraMode === 'top') {
    renderer.camera.position.set(player.x, player.y + 70, player.z + 0.1);
    renderer.camera.lookAt(player.x, player.y, player.z);
    return;
  }
  renderer.updateChaseCamera(player, dt);
}

function updateHud() {
  const player = race.player;
  const places = positions(race.cars);
  const place = places.findIndex((p) => p.isPlayer) + 1;
  lowestPlace = Math.min(lowestPlace, place);
  hud.update({
    lap: player.lap,
    laps: LAPS,
    speedKmh: Math.round(player.speed * 3.6),
    position: place,
    total: race.cars.length,
    timeMs: raceTime * 1000,
    bestMs: loadBestLap(trackId),
    nitroFrac: nitroFraction(player),
    nitroActive: player.nitroActive,
    pendingDrift: player.pendingDrift,
    score,
    tower: places,
  });
  minimap.draw(race.cars);
}

let last = performance.now();
let accumulator = 0;
let shotFrozen = false;
function loop(now) {
  requestAnimationFrame(loop);
  // A staged screenshot holds its frame: no physics, no camera drift.
  if (shotFrozen) return;
  const frameDt = Math.min(0.25, (now - last) / 1000);
  last = now;

  if (screen === 'countdown') {
    countdownT += frameDt;
    const step = Math.floor(countdownT / 0.8);
    if (step !== countdownStep) {
      countdownStep = step;
      if (step < 3) {
        hud.countdown(String(3 - step));
        audio.countdown(false);
      } else {
        hud.countdown('GO!');
        audio.countdown(true);
        hud.message('GO!', 'WIN: finish 1st after 3 laps');
        screen = 'play';
        setTimeout(() => hud.clearCountdown(), 700);
      }
    }
    syncMeshes();
    updateCamera(frameDt);
    renderer.render();
    return;
  }

  if (screen === 'play' && !paused) {
    accumulator += frameDt;
    let guard = 0;
    while (accumulator >= STEP && guard < 8) {
      stepRace(STEP);
      accumulator -= STEP;
      guard += 1;
      if (screen !== 'play') break;
    }
    if (screen === 'play') {
      syncMeshes();
      updateCamera(frameDt);
      renderer.updateEffects(frameDt, race.player);
      audio.engine(Math.min(1, race.player.speed / 62), input.read().throttle, race.player.drifting);
      updateHud();
      renderer.render();
    }
    if (input.actionPressed(ACTION_PAUSE)) {
      paused = true;
      screen = 'paused';
      hud.message('PAUSED', 'P to resume · R to restart · M to mute');
      audio.idle();
    }
  } else if (screen === 'paused') {
    renderer.render();
    if (input.actionPressed(ACTION_PAUSE)) {
      paused = false;
      screen = 'play';
      hud.message('GO!', '');
    }
  } else if (screen === 'title' || screen === 'results') {
    if (renderer && race) {
      // Idle orbit: slow camera drift over the staged scene.
      const t = now / 1000;
      const player = race.player;
      renderer.camera.position.set(player.x + Math.sin(t * 0.08) * 26, player.y + 12, player.z + Math.cos(t * 0.08) * 26);
      renderer.camera.lookAt(player.x, player.y + 1, player.z);
      renderer.render();
    }
  }

  if (input.actionPressed(ACTION_RESTART) && (screen === 'play' || screen === 'paused')) {
    paused = false;
    startRace(mode);
  }
  if (input.actionPressed(ACTION_MUTE)) {
    const muted = audio.toggleMute();
    $('mute-btn').textContent = muted ? '🔇 MUTED' : '🔊 SOUND';
  }
  if (input.actionPressed(ACTION_CAMERA) && screen === 'play') {
    cameraMode = cameraMode === 'chase' ? 'hood' : cameraMode === 'hood' ? 'top' : 'chase';
    hud.message(`CAMERA: ${cameraMode.toUpperCase()}`, '');
  }
  if (input.actionPressed(ACTION_CONFIRM) && screen === 'title') {
    gpState = { standings: {}, racesDone: 0 };
    trackId = 'ember-coast';
    startRace('gp');
  }
  input.consumePressed();
}

/** Screenshot staging: build the scene, drive it forward, paint twice, flag ready. */
function runShot() {
  const name = shotName || 'race';
  const shotTrack = name === 'grid' ? 'neon-yard' : 'ridge-pass';
  const shotCar = name === 'grid' ? 'wasp' : 'comet';
  trackId = shotTrack;
  carId = shotCar;
  race = createRace(shotTrack, shotCar, 'gp');
  const result = stageShot(name, race);
  syncMeshes();
  if (result.screen === 'title') {
    screen = 'title';
    buildTitleMenu();
    showOnly('menu-title');
    hud.hide();
  } else if (result.screen === 'countdown') {
    // The start: six cars on the grid under the countdown lights. Shot
    // from a broadcast side angle so the whole grid reads, not from the
    // chase camera — the rivals are invisible from behind at night.
    screen = 'countdown';
    countdownT = 0.2;
    countdownStep = 0;
    showOnly(null);
    hud.show();
    hud.countdown('3');
    raceTime = 0;
    score = 0;
    updateHud();
    const gp = race.player;
    const gfx = Math.sin(gp.angle);
    const gfz = Math.cos(gp.angle);
    // Side-on to the grid: 38 m out, 12 m up, looking at the grid's middle,
    // so all six cars fit inside the frame above the roadside towers.
    renderer.camera.position.set(gp.x + gfx * 15 + gfz * 38, gp.y + 12, gp.z + gfz * 15 - gfx * 38);
    renderer.camera.lookAt(gp.x + gfx * 18, gp.y + 1, gp.z + gfz * 18);
    renderer.camera.fov = 62;
    renderer.camera.updateProjectionMatrix();
  } else if (result.screen === 'results') {
    raceTime = result.raceSeconds || 200;
    score = Math.round(race.player.driftPoints);
    const places = positions(race.cars);
    const place = places.findIndex((p) => p.isPlayer) + 1;
    // The shot path skips finishRace, which is what banks the winnings —
    // credit them here so the results line reads the post-race balance.
    credits = winningsForPlace(place - 1);
    screen = 'results';
    showResults({ places, place, raceMs: raceTime * 1000, winnings: winningsForPlace(place - 1), cleanBonus: 0, medal: '' });
    $('results-title').textContent = place === 1 ? 'YOU WIN THE RACE' : `FINISHED ${place} — ${TRACKS.find((t) => t.id === trackId).name}`;
  } else {
    screen = 'play';
    showOnly(null);
    hud.show();
    raceTime = result.raceSeconds || 95;
    score = Math.round(race.player.driftPoints + race.player.pendingDrift);
    syncMeshes();
    updateHud();
    hud.message('GREAT DRIFT', '+640 drift points');    const player = race.player;
    if (player.drifting) {
      // A cloud, not a column: puffs spread wide behind the sliding car,
      // plus skid marks arcing back along the drift line.
      const fx = Math.sin(player.angle);
      const fz = Math.cos(player.angle);
      const px = Math.cos(player.angle);
      const pz = -Math.sin(player.angle);
      for (let i = 0; i < 16; i += 1) {
        const back = 1.6 + i * 0.45;
        const lat = ((i % 3) - 1) * 0.9;
        renderer.spawnDriftSmoke(player.x - fx * back + px * lat, player.y, player.z - fz * back + pz * lat);
      }
      for (let i = 0; i < 12; i += 1) {
        const back = 2 + i * 0.8;
        renderer.laySkidMark(player.x - fx * back, player.y, player.z - fz * back, player.angle);
      }
    }
    if (player.sparks) renderer.burstSparks(player.x, player.y, player.z);
  }
  if (screen !== 'countdown') updateCamera(0.5);
  renderer.render();
  renderer.render();
  shotFrozen = true;
  window.__shotReady = true;
}

// Boot.
buildTitleMenu();
bindMenus();
showOnly('menu-title');
if (shotName) {
  runShot();
} else {
  race = createRace(trackId, carId, 'gp');
  screen = 'title';
}
const unlockAudio = () => audio.unlock();
window.addEventListener('pointerdown', unlockAudio, { once: true });
window.addEventListener('keydown', unlockAudio, { once: true });
requestAnimationFrame(loop);
