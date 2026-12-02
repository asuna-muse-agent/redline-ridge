// Arcade track physics for REDLINE RIDGE. Cars live in track space, not world
// space: `u` is how far around the closed loop they are (0..1), `lateral` is
// metres left/right of the centre line, `heading` is the yaw offset from the
// track tangent. That makes hairpins, tunnels and banked bowls all the same
// problem: stay on the line, brake before the corner, drift to charge nitro.
import * as THREE from 'three';
import {
  STEP, LAPS, CAR_LENGTH, ACCEL_MS2, BRAKE_MS2, MAX_STEER, STEER_RATE,
  GRIP_RECOVER, OFFTRACK_DRAG, WALL_SCRAPE_DRAG, DRIFT_MIN_SPEED,
  DRIFT_POINT_RATE, DRIFT_NITRO_RATE, RUBBER_BAND_METRES, RUBBER_BAND_MAX,
  NEAR_MISS_METRES,
} from './config.js';

/** Build the runtime view of a track definition: curve, length, samplers. */
export function createTrack(def) {
  const points = def.points.map((p) => new THREE.Vector3(p[0], p[2], p[1]));
  const curve = new THREE.CatmullRomCurve3(points, true, 'catmullrom', 0.5);
  const length = curve.getLength();
  const wrap = (u) => ((u % 1) + 1) % 1;
  return {
    def,
    curve,
    length,
    halfWidth: def.halfWidth,
    wrap,
    pointAt(u) {
      return curve.getPointAt(wrap(u));
    },
    tangentAt(u) {
      return curve.getTangentAt(wrap(u));
    },
    /** Heading of the track at u, in radians on the XZ plane. */
    angleAt(u) {
      const t = curve.getTangentAt(wrap(u));
      return Math.atan2(t.x, t.z);
    },
    /** Curvature (1/metres) a little ahead of u: what the driver must brake for. */
    curvatureAhead(u, ahead = 0.012) {
      const a0 = this.angleAt(u);
      const a1 = this.angleAt(u + ahead);
      let d = a1 - a0;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      return Math.abs(d) / (ahead * length);
    },
    /** World position of a car at (u, lateral): centre line plus the normal. */
    placeAt(u, lateral, out) {
      const p = curve.getPointAt(wrap(u));
      const t = curve.getTangentAt(wrap(u));
      const nx = t.z;
      const nz = -t.x;
      out.set(p.x + nx * lateral, p.y, p.z + nz * lateral);
      return out;
    },
  };
}

export function createCarState(def, isPlayer) {
  return {
    def,
    isPlayer,
    u: 0,
    lateral: 0,
    speed: 0,
    heading: 0,
    lap: 0,
    progress: 0,
    finished: false,
    finishTime: 0,
    bestLap: Infinity,
    lapStart: 0,
    drift: 0,
    drifting: false,
    pendingDrift: 0,
    driftPoints: 0,
    nitro: 40,
    nitroActive: false,
    offTrack: false,
    scraping: false,
    nearMissAt: -1,
    x: 0,
    z: 0,
    y: 0,
    angle: 0,
    smoke: 0,
    sparks: 0,
  };
}

/** The speed a corner of this curvature allows: brake before the hairpin. */
export function brakeBeforeHairpin(track, u, carTopSpeed) {
  const near = track.curvatureAhead(u, 0.008);
  const far = track.curvatureAhead(u, 0.03);
  const curve = Math.max(near, far * 0.8);
  if (curve < 0.002) return carTopSpeed;
  // Lateral grip ~ 14 m/s^2: v = sqrt(a / curvature).
  return Math.min(carTopSpeed, Math.sqrt(14 / curve));
}

/** Rubber-band the field so the race stays close for all three laps. */
export function rubberBandField(cars, player) {
  for (const car of cars) {
    if (car.isPlayer || car.finished) continue;
    const gap = player.progress - car.progress;
    const pull = Math.max(-1, Math.min(1, gap / RUBBER_BAND_METRES)) * RUBBER_BAND_MAX;
    car.rubberBand = pull;
  }
}

function advanceLap(car, prevU, track) {
  if (prevU > 0.85 && car.u < 0.15) {
    car.lap += 1;
    return true;
  }
  return false;
}

function applyTrackLimits(car, track, dt, events) {
  const hw = track.halfWidth;
  car.offTrack = Math.abs(car.lateral) > hw;
  if (car.offTrack) car.speed *= 1 - OFFTRACK_DRAG * dt;
  if (Math.abs(car.lateral) > hw + 1.6) {
    car.lateral = Math.sign(car.lateral) * (hw + 1.6);
    car.speed *= 1 - WALL_SCRAPE_DRAG * dt;
    if (!car.scraping) {
      car.scraping = true;
      car.sparks = 1;
      // A wall scrape wipes the pending drift bonus — bank it clean or lose it.
      if (car.pendingDrift > 0) {
        car.pendingDrift = 0;
        events.push({ type: 'drift-lost' });
      }
    }
  } else {
    car.scraping = false;
  }
}

/** One physics step for the player's car. Returns events for the HUD. */
export function stepPlayer(car, input, track, dt, upgrades) {
  const events = [];
  const top = car.def.topSpeed * (upgrades.topSpeed || 1);
  const accel = car.def.accel * (upgrades.accel || 1);
  const grip = car.def.grip * (upgrades.grip || 1);
  const prevU = car.u;

  if (input.throttle) car.speed += accel * dt;
  if (input.brake) car.speed -= BRAKE_MS2 * dt;
  if (!input.throttle && !input.brake) car.speed -= 6 * dt;
  car.speed = Math.max(0, Math.min(top, car.speed));

  // Steering: turn the heading offset, grip pulls it back to the tangent.
  const steerAuthority = Math.min(1, car.speed / 14);
  const targetHeading = input.steer * MAX_STEER * steerAuthority * (car.drifting ? 1.5 : 1);
  car.heading += (targetHeading - car.heading) * Math.min(1, STEER_RATE * dt);
  if (!input.steer) car.heading *= Math.max(0, 1 - GRIP_RECOVER * grip * dt);

  // Drift: handbrake at speed holds a slide, charges points and nitro.
  const wantDrift = input.handbrake && car.speed > DRIFT_MIN_SPEED && Math.abs(input.steer) > 0.1;
  car.drifting = wantDrift;
  if (wantDrift) {
    car.drift = Math.min(1, car.drift + dt * 2.2);
    const gain = DRIFT_POINT_RATE * car.drift * (car.speed / top) * dt * car.def.drift;
    car.pendingDrift += gain;
    car.driftPoints += gain;
    car.nitro = Math.min(100, car.nitro + DRIFT_NITRO_RATE * car.drift * dt * 100 * car.def.drift);
    car.smoke = 1;
  } else {
    car.drift = Math.max(0, car.drift - dt * 3);
    if (car.pendingDrift > 0 && !car.scraping) {
      // Banked clean the moment the slide ends.
      events.push({ type: 'drift-banked', points: Math.round(car.pendingDrift) });
      car.pendingDrift = 0;
    }
    car.smoke = Math.max(0, car.smoke - dt * 2);
  }

  // Nitro: earned, never free — Shift spends the meter for a real boost.
  car.nitroActive = input.nitro && car.nitro > 1 && car.speed > 5;
  if (car.nitroActive) {
    car.speed = Math.min(top + 14, car.speed + 14 * dt * 2);
    car.nitro = Math.max(0, car.nitro - 34 * dt);
  }

  // Move along the track; the heading offset becomes lateral slide.
  const forward = Math.cos(car.heading);
  const slide = Math.sin(car.heading) * (car.drifting ? 1.9 : 1);
  car.u = track.wrap(car.u + (car.speed * forward * dt) / track.length);
  car.lateral += car.speed * slide * dt;
  applyTrackLimits(car, track, dt, events);

  if (advanceLap(car, prevU, track)) {
    events.push({ type: 'lap', lap: car.lap + 1 });
    if (car.lap >= LAPS) {
      car.finished = true;
      events.push({ type: 'finish' });
    }
  }
  car.progress = car.lap * track.length + car.u * track.length;
  const pos = track.placeAt(car.u, car.lateral, new THREE.Vector3());
  car.x = pos.x;
  car.z = pos.z;
  car.y = pos.y;
  car.angle = track.angleAt(car.u) + car.heading;
  return events;
}

/** One physics step for an AI rival: racing line, braking points, rubber band. */
export function stepRival(car, rival, track, dt, player, difficulty) {
  const prevU = car.u;
  const top = car.def.topSpeed * rival.skill * (0.97 + difficulty * 0.03);
  const cornerSpeed = brakeBeforeHairpin(track, car.u, top);
  const band = 1 + (car.rubberBand || 0);
  let target = Math.min(top, cornerSpeed) * band;
  // Style: drifters carry more speed through the slide, blockers brake later.
  if (rival.style === 'drifter') target *= 1.03;
  if (rival.style === 'wild') target *= 1 + 0.06 * Math.sin(car.progress * 0.004);
  if (rival.style === 'steady') target *= 0.995;
  car.speed += Math.max(-BRAKE_MS2 * dt, Math.min(ACCEL_MS2 * 0.9 * dt, target - car.speed));

  // Racing line: the rival's own offset, weaving gently with the track.
  const lineTarget = rival.line * track.halfWidth * 0.55 + Math.sin(car.progress * 0.0016 + rival.number) * 1.4;
  const lineError = lineTarget - car.lateral;
  car.heading += (Math.max(-0.3, Math.min(0.3, lineError * 0.06)) - car.heading) * Math.min(1, 2.2 * dt);
  car.drifting = rival.style === 'drifter' && track.curvatureAhead(car.u, 0.01) > 0.006 && car.speed > 22;
  if (car.drifting) {
    car.pendingDrift += DRIFT_POINT_RATE * 0.5 * dt;
    car.smoke = 1;
  } else {
    car.smoke = Math.max(0, car.smoke - dt * 2);
  }
  car.u = track.wrap(car.u + (car.speed * Math.cos(car.heading) * dt) / track.length);
  car.lateral += car.speed * Math.sin(car.heading) * dt * 0.8;
  car.lateral = Math.max(-track.halfWidth - 1.2, Math.min(track.halfWidth + 1.2, car.lateral));
  if (Math.abs(car.lateral) > track.halfWidth) car.speed *= 1 - OFFTRACK_DRAG * dt * 0.5;

  if (advanceLap(car, prevU, track) && car.lap >= LAPS) car.finished = true;
  car.progress = car.lap * track.length + car.u * track.length;
  const pos = track.placeAt(car.u, car.lateral, new THREE.Vector3());
  car.x = pos.x;
  car.z = pos.z;
  car.y = pos.y;
  car.angle = track.angleAt(car.u) + car.heading;
}

/** Gentle car-to-car contact: push apart and match speeds, never a pile-up. */
export function resolveContacts(cars, track) {
  for (let i = 0; i < cars.length; i += 1) {
    for (let j = i + 1; j < cars.length; j += 1) {
      const a = cars[i];
      const b = cars[j];
      if (Math.abs(a.progress - b.progress) > CAR_LENGTH) continue;
      if (Math.abs(a.lateral - b.lateral) > 2.4) continue;
      const push = a.lateral <= b.lateral ? -1 : 1;
      a.lateral += push * 0.6;
      b.lateral -= push * 0.6;
      // Match speeds instead of stacking penalties: the pack stays together.
      const avg = (a.speed + b.speed) / 2;
      a.speed = Math.max(0, avg * 0.995);
      b.speed = Math.max(0, avg * 0.995);
    }
  }
}

/** Near-miss overtake: the player threads past a rival within a car width. */
export function checkNearMiss(player, rivals) {
  for (const rival of rivals) {
    if (rival.nearMissAt === player.progress) continue;
    if (player.progress > rival.progress && player.progress - rival.progress < CAR_LENGTH * 1.5) {
      const gap = Math.abs(player.lateral - rival.lateral);
      if (gap < NEAR_MISS_METRES && gap > 2.4 && rival.nearMissAt < 0) {
        rival.nearMissAt = player.progress;
        return rival;
      }
    } else if (player.progress < rival.progress) {
      rival.nearMissAt = -1;
    }
  }
  return null;
}

export { STEP };
