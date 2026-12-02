// Nitro for REDLINE RIDGE. The meter is earned, never free: drifting charges
// it, near-misses top it up, and Shift spends it for a boost. A full meter
// at the right moment is the difference between first and third.
import { NITRO_MAX, NITRO_BOOST_MS, NITRO_DRAIN } from './config.js';

/** Charge the meter by `amount` (0..100 scale), clamped to the cap. */
export function chargeNitro(car, amount) {
  car.nitro = Math.min(NITRO_MAX, car.nitro + amount);
  return car.nitro;
}

/** Spend the meter while boosting. Returns true while the boost is live. */
export function useNitro(car, dt, wantBoost) {
  car.nitroActive = wantBoost && car.nitro > 1 && car.speed > 5;
  if (car.nitroActive) {
    car.nitro = Math.max(0, car.nitro - NITRO_DRAIN * dt);
    return NITRO_BOOST_MS;
  }
  return 0;
}

/** The meter as a 0..1 fraction, for the HUD bar. */
export function nitroFraction(car) {
  return Math.max(0, Math.min(1, car.nitro / NITRO_MAX));
}

/** Is the meter full enough for the HUD to shout about it? */
export function nitroReady(car) {
  return car.nitro >= NITRO_MAX * 0.98;
}
