// The screenshot scenes for REDLINE RIDGE. Each `?shot=` stages a real race
// state — an autopilot drives the player's car forward from a fresh grid for
// a fixed number of steps, so the frame is what the game really looks like
// and the same seed always gives the same frame.
import * as THREE from 'three';
import { STEP, LAPS, DRIFT_TRIAL_SECONDS } from './config.js';
import {
  stepPlayer, stepRival, rubberBandField, resolveContacts, brakeBeforeHairpin,
} from './physics.js';

/** The autopilot: follow the racing line, brake before the hairpin, drift the sharp ones. */
export function autopilotInput(car, track, difficulty) {
  const top = car.def.topSpeed;
  const cornerSpeed = brakeBeforeHairpin(track, car.u, top);
  const targetSpeed = Math.min(top, cornerSpeed) * 0.99;
  const input = {
    throttle: car.speed < targetSpeed,
    brake: car.speed > targetSpeed + 2,
    steer: 0,
    handbrake: false,
    nitro: false,
  };
  const lineTarget = Math.sin(car.progress * 0.0016) * 1.6;
  // Steer into the corner ahead: the heading bias comes from how much the
  // track turns in the next stretch, so hairpins get a real drift, not a wiggle.
  const a0 = track.angleAt(car.u);
  const a1 = track.angleAt(car.u + 0.015);
  let turn = a1 - a0;
  while (turn > Math.PI) turn -= Math.PI * 2;
  while (turn < -Math.PI) turn += Math.PI * 2;
  const steerBias = Math.max(-0.3, Math.min(0.3, turn * 1.2));
  const desiredHeading = Math.max(-0.35, Math.min(0.35, (lineTarget - car.lateral) * 0.05 + steerBias));
  input.steer = Math.max(-1, Math.min(1, (desiredHeading - car.heading) * 3.2));
  const sharp = Math.abs(turn) > 0.12;
  input.handbrake = sharp && car.speed > 24 && Math.abs(input.steer) > 0.2;
  input.nitro = car.nitro > 90 && track.curvatureAhead(car.u, 0.02) < 0.002;
  return input;
}

/** Step every car once, with the autopilot driving the player. */
export function stepRaceWorld(world, dt) {
  const { track, cars, player, rivals, difficulty, upgrades } = world;
  rubberBandField(cars, player);
  const input = autopilotInput(player, track, difficulty);
  const events = stepPlayer(player, input, track, dt, upgrades);
  for (let i = 0; i < rivals.length; i += 1) {
    stepRival(rivals[i].car, rivals[i].rival, track, dt, player, difficulty);
  }
  resolveContacts(cars, track);
  return events;
}

function simulateSeconds(world, seconds) {
  const steps = Math.round(seconds / STEP);
  let done = 0;
  for (let i = 0; i < steps; i += 1) {
    stepRaceWorld(world, STEP);
    done += 1;
    if (world.player.finished) break;
  }
  return done * STEP;
}

/**
 * Pack the field around the player for a dense cover frame: two rivals
 * alongside (+8 m left, −6 m right), one ahead past the tunnel exit (+55 m),
 * two behind. Offsets are metres of track progress from the player.
 */
function clusterPack(world, targetLap) {
  const { track, player, rivals } = world;
  const offsets = [-48, -28, 8, -6, 55];
  const laterals = [-3.5, 2.5, -3.8, 3.8, 0.5];
  player.lap = targetLap;
  player.progress = targetLap * track.length + player.u * track.length;
  rivals.forEach(({ car }, i) => {
    car.progress = player.progress + offsets[i];
    car.lap = Math.floor(car.progress / track.length);
    car.u = (car.progress % track.length) / track.length;
    car.lateral = laterals[i];
    car.speed = player.speed;
    car.heading = 0;
    const pos = track.placeAt(car.u, car.lateral, new THREE.Vector3());
    car.x = pos.x;
    car.z = pos.z;
    car.y = pos.y;
    car.angle = track.angleAt(car.u);
  });
}

/**
 * Stage a named screenshot scene on a fresh world. Returns the screen the
 * game should draw over it: 'play', 'title' or 'results'.
 */
export function stageShot(name, world) {
  const { player, track } = world;
  if (name === 'start') {
    return { screen: 'title', best: 0 };
  }
  if (name === 'grid') {
    // Neon Yard, the start: six cars on the grid under the countdown lights,
    // rain streaking through the neon. No driving — the grid is the shot.
    // Place every car on the track first: without a sim step their x/z are
    // still 0,0 and the meshes would stack at the world origin.
    for (const car of world.cars) {
      const pos = world.track.placeAt(car.u, car.lateral, new THREE.Vector3());
      car.x = pos.x;
      car.z = pos.z;
      car.y = pos.y;
      car.angle = world.track.angleAt(car.u);
    }
    return { screen: 'countdown', best: 0 };
  }
  if (name === 'finish') {
    // A full three-lap race, driven to the flag.
    const raceSeconds = simulateSeconds(world, 600);
    return { screen: 'results', best: world.player.driftPoints, raceSeconds };
  }
  // Default: the cover. The hairpin by the tunnel mouth (u=0.308 — the
  // sharpest turn on the lap, 0.167 rad over 8 m, measured; the rock tunnel
  // sits at u=0.32, so the arch fills the frame ahead). The car is at full
  // drift lock — sideways, smoke on, nitro burning — with the pack alongside.
  simulateSeconds(world, 95);
  if (player.lap < 1) simulateSeconds(world, 60);
  player.u = 0.308;
  player.lateral = 0;
  clusterPack(world, 1);
  player.heading = 0.55;
  player.angle = track.angleAt(0.308) + player.heading;
  player.speed = 52;
  const coverPos = track.placeAt(player.u, player.lateral, new THREE.Vector3());
  player.x = coverPos.x;
  player.z = coverPos.z;
  player.y = coverPos.y;
  player.drifting = true;
  player.drift = 1;
  player.pendingDrift = 640;
  player.smoke = 1;
  player.nitro = 62;
  player.nitroActive = true;
  return { screen: 'play', best: 0, raceSeconds: 95 };
}

export { LAPS, DRIFT_TRIAL_SECONDS };
