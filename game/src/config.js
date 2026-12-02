// Global tuning constants for REDLINE RIDGE. One place for every number the
// physics, the AI and the HUD agree on.
export const STEP = 1 / 60;
export const LAPS = 3;
export const RACERS = 6;
export const CAR_LENGTH = 4.4;
export const CAR_WIDTH = 2.0;
// Speeds are metres per second (a displayed 216 km/h is 60 m/s).
export const TOP_SPEED_MS = 62;
export const MIN_SPEED_MS = 8;
export const ACCEL_MS2 = 26;
export const BRAKE_MS2 = 48;
export const OFFTRACK_DRAG = 0.55;
export const WALL_SCRAPE_DRAG = 0.35;
// Steering: radians of heading offset the car can hold, and how fast it turns.
export const MAX_STEER = 0.42;
export const STEER_RATE = 2.6;
export const GRIP_RECOVER = 3.2;
// Drift: hold a slide to charge points and nitro; a scrape wipes the pending pot.
export const DRIFT_MIN_SPEED = 18;
export const DRIFT_POINT_RATE = 220;
export const DRIFT_NITRO_RATE = 0.16;
export const NITRO_MAX = 100;
export const NITRO_BOOST_MS = 14;
export const NITRO_DRAIN = 34;
// Rubber-banding: the field never stretches out, never blatantly teleports.
export const RUBBER_BAND_METRES = 260;
export const RUBBER_BAND_MAX = 0.09;
// Championship points for places 1-6, and winnings in credits.
export const POINTS_TABLE = [25, 18, 15, 12, 10, 8];
export const WINNINGS_TABLE = [1200, 800, 550, 350, 220, 120];
export const CLEAN_LAP_BONUS = 150;
export const NEAR_MISS_POINTS = 40;
export const NEAR_MISS_METRES = 7;
export const DRIFT_TRIAL_SECONDS = 90;
export const BEST_KEY_PREFIX = 'redline-ridge-best-';
export const CREDITS_KEY = 'redline-ridge-credits';
export const UPGRADES_KEY = 'redline-ridge-upgrades';
export const FEATS_KEY = 'redline-ridge-feats';
