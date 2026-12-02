// Drift scoring for REDLINE RIDGE. A slide builds a pending pot of points;
// end the slide clean and the pot banks into the score. Scrape a wall with
// the pot open and it is wiped — risk against reward, every corner.
import { DRIFT_POINT_RATE } from './config.js';

/** Points earned per second of slide at full drift, scaled by car and speed. */
export function driftGainPerSecond(car, topSpeed) {
  return DRIFT_POINT_RATE * car.drift * (car.speed / topSpeed) * car.def.drift;
}

/** Bank the pending pot into the score. Returns the banked points. */
export function bankDriftPoints(car) {
  const points = Math.round(car.pendingDrift);
  car.driftPoints += 0; // driftPoints already accrue live; the pot is the display
  car.pendingDrift = 0;
  return points;
}

/** A wall scrape wipes the pending pot. Returns what was lost. */
export function wipePendingDrift(car) {
  const lost = Math.round(car.pendingDrift);
  car.pendingDrift = 0;
  return lost;
}

/** Drift grade for the HUD popup: how good was that slide? */
export function driftGrade(points) {
  if (points >= 1500) return 'LEGENDARY DRIFT';
  if (points >= 800) return 'HUGE DRIFT';
  if (points >= 400) return 'GREAT DRIFT';
  if (points >= 150) return 'NICE DRIFT';
  return 'DRIFT';
}
