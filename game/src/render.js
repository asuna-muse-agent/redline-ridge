// Three.js rendering for REDLINE RIDGE: the track ribbon, the scenery of
// each world, the six distinct cars, and the feel — drift smoke, skid marks,
// sparks, rain, FOV kick and a chase camera that leans into the speed.
import * as THREE from 'three';
import { createRandom } from './random.js';

const UP = new THREE.Vector3(0, 1, 0);

function hexColor(hex) {
  return new THREE.Color(hex);
}

function makeCanvasTexture(draw, w = 128, h = 128) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function smokeTexture() {
  return makeCanvasTexture((g, w, h) => {
    const grad = g.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
    grad.addColorStop(0, 'rgba(255,255,255,0.85)');
    grad.addColorStop(0.6, 'rgba(230,230,230,0.35)');
    grad.addColorStop(1, 'rgba(230,230,230,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
  });
}

function numberTexture(number, color) {
  return makeCanvasTexture((g, w, h) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, w, h);
    g.fillStyle = color;
    g.font = 'bold 84px Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(number), w / 2, h / 2 + 4);
  });
}

function windowTexture(seed) {
  const rng = createRandom(seed);
  return makeCanvasTexture((g, w, h) => {
    g.fillStyle = '#141824';
    g.fillRect(0, 0, w, h);
    for (let y = 8; y < h - 8; y += 16) {
      for (let x = 8; x < w - 8; x += 14) {
        g.fillStyle = rng.chance(0.55) ? '#ffd166' : '#222a3a';
        if (rng.chance(0.12)) g.fillStyle = '#00e5ff';
        g.fillRect(x, y, 8, 10);
      }
    }
  }, 128, 256);
}

/** A gradient sky dome: horizon colour low, zenith colour high. */
function buildSkyDome(topHex, bottomHex) {
  const geo = new THREE.SphereGeometry(2600, 24, 12);
  const colors = [];
  const top = new THREE.Color(topHex);
  const bottom = new THREE.Color(bottomHex);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const y = pos.getY(i) / 2600;
    const t = Math.max(0, Math.min(1, (y + 0.12) / 0.85));
    const c = bottom.clone().lerp(top, t);
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false });
  return new THREE.Mesh(geo, mat);
}

/** The track ribbon: asphalt strip, coloured curbs, start-line chequer. */
function buildTrackRibbon(track) {
  const group = new THREE.Group();
  const segments = 320;
  const hw = track.halfWidth;
  const roadMat = new THREE.MeshLambertMaterial({ color: track.def.road, side: THREE.DoubleSide });
  const positions = [];
  const indices = [];
  const curve = track.curve;
  for (let i = 0; i <= segments; i += 1) {
    const u = i / segments;
    const p = curve.getPointAt(u);
    const t = curve.getTangentAt(u);
    const nx = t.z;
    const nz = -t.x;
    positions.push(p.x - nx * hw, p.y + 0.03, p.z - nz * hw);
    positions.push(p.x + nx * hw, p.y + 0.03, p.z + nz * hw);
  }
  for (let i = 0; i < segments; i += 1) {
    const a = i * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  group.add(new THREE.Mesh(geo, roadMat));

  // Centre dashes.
  const dashMat = new THREE.MeshBasicMaterial({ color: track.def.line });
  for (let i = 0; i < 90; i += 1) {
    const u = i / 90;
    if (i % 2 === 0) continue;
    const p = curve.getPointAt(u);
    const t = curve.getTangentAt(u);
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 2.4), dashMat);
    dash.rotation.x = -Math.PI / 2;
    dash.rotation.z = -Math.atan2(t.x, t.z);
    dash.position.set(p.x, p.y + 0.06, p.z);
    group.add(dash);
  }

  // Curbs: alternating coloured blocks hugging both edges.
  const curbGeo = new THREE.PlaneGeometry(0.9, 3.2);
  const curbMatA = new THREE.MeshLambertMaterial({ color: track.def.curbA });
  const curbMatB = new THREE.MeshLambertMaterial({ color: track.def.curbB });
  for (let i = 0; i < 160; i += 1) {
    const u = i / 160;
    const p = curve.getPointAt(u);
    const t = curve.getTangentAt(u);
    const nx = t.z;
    const nz = -t.x;
    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(curbGeo, i % 2 === 0 ? curbMatA : curbMatB);
      curb.rotation.x = -Math.PI / 2;
      curb.rotation.z = -Math.atan2(t.x, t.z);
      curb.position.set(p.x + nx * side * (hw + 0.45), p.y + 0.05, p.z + nz * side * (hw + 0.45));
      group.add(curb);
    }
  }

  // Start / finish chequer.
  const checker = makeCanvasTexture((g, w, h) => {
    const s = w / 8;
    for (let y = 0; y < 4; y += 1) {
      for (let x = 0; x < 8; x += 1) {
        g.fillStyle = (x + y) % 2 === 0 ? '#111111' : '#ffffff';
        g.fillRect(x * s, y * (h / 4), s, h / 4);
      }
    }
  }, 256, 128);
  const p0 = curve.getPointAt(0);
  const t0 = curve.getTangentAt(0);
  const line = new THREE.Mesh(
    new THREE.PlaneGeometry(hw * 2, 4),
    new THREE.MeshBasicMaterial({ map: checker }),
  );
  line.rotation.x = -Math.PI / 2;
  line.rotation.z = -Math.atan2(t0.x, t0.z);
  line.position.set(p0.x, p0.y + 0.07, p0.z);
  group.add(line);
  return group;
}

/** Scenery per world: palms and sea, pines and mountains, towers and rain. */
function plantScenery(parent, track, rng) {
  const def = track.def;
  const group = new THREE.Group();
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(1600, 48),
    new THREE.MeshLambertMaterial({ color: def.ground }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.4;
  group.add(ground);

  if (def.scenery === 'coast') {
    const sea = new THREE.Mesh(
      new THREE.PlaneGeometry(6000, 6000),
      new THREE.MeshLambertMaterial({ color: 0x1c5f8a }),
    );
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = -1.6;
    group.add(sea);
    const sun = new THREE.Mesh(
      new THREE.CircleGeometry(60, 32),
      new THREE.MeshBasicMaterial({ color: 0xffd23c, fog: false }),
    );
    sun.position.set(-900, 120, -1100);
    sun.lookAt(0, 40, 0);
    group.add(sun);
  }
  if (def.scenery === 'mountain') {
    const rockMat = new THREE.MeshLambertMaterial({ color: 0x8a7f74 });
    const snowMat = new THREE.MeshLambertMaterial({ color: 0xf2f5f7 });
    for (let i = 0; i < 26; i += 1) {
      const a = rng.range(0, Math.PI * 2);
      const r = rng.range(520, 1300);
      const h = rng.range(120, 320);
      const base = rng.range(120, 260);
      const mountain = new THREE.Mesh(new THREE.ConeGeometry(base, h, 7), rockMat);
      mountain.position.set(Math.cos(a) * r, h / 2 - 10, Math.sin(a) * r);
      group.add(mountain);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(base * 0.32, h * 0.3, 7), snowMat);
      cap.position.set(mountain.position.x, h - 10 - h * 0.15, mountain.position.z);
      group.add(cap);
    }
  }

  // Trees / palms / towers placed outside the track ribbon.
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6b4a2f });
  const leafMat = new THREE.MeshLambertMaterial({ color: def.scenery === 'coast' ? 0x2fae5f : 0x2e7d46 });
  const pineMat = new THREE.MeshLambertMaterial({ color: 0x245c33 });
  const buildingTex = windowTexture(1234);
  const buildingMats = [0x2a3550, 0x3a2a50, 0x233a3a, 0x4a2a3a].map(
    (c) => new THREE.MeshLambertMaterial({ color: c, emissive: 0x111111 }),
  );
  const neonMats = [0x00e5ff, 0xff2ea6, 0xffd23c, 0x7c5cff].map(
    (c) => new THREE.MeshBasicMaterial({ color: c }),
  );
  const count = def.scenery === 'city' ? 60 : 90;
  for (let i = 0; i < count; i += 1) {
    const u = rng.next();
    const side = rng.chance(0.5) ? -1 : 1;
    const dist = track.halfWidth + rng.range(14, 90);
    const p = track.pointAt(u);
    const t = track.tangentAt(u);
    const nx = t.z;
    const nz = -t.x;
    const x = p.x + nx * side * dist;
    const z = p.z + nz * side * dist;
    if (def.scenery === 'city') {
      const h = rng.range(24, 70);
      const w = rng.range(14, 26);
      const building = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), buildingMats[i % buildingMats.length]);
      building.position.set(x, p.y + h / 2 - 2, z);
      group.add(building);
      const windows = new THREE.Mesh(
        new THREE.PlaneGeometry(w * 0.92, h * 0.92),
        new THREE.MeshBasicMaterial({ map: buildingTex }),
      );
      windows.position.set(x, p.y + h / 2 - 2, z + w / 2 + 0.06);
      group.add(windows);
      if (rng.chance(0.4)) {
        const neon = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.7, 0.7), neonMats[i % neonMats.length]);
        neon.position.set(x, p.y + h - 1, z + w / 2 + 0.4);
        group.add(neon);
      }
    } else if (def.scenery === 'coast') {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 7, 6), trunkMat);
      trunk.position.set(x, p.y + 3.5, z);
      trunk.rotation.z = rng.range(-0.15, 0.15);
      group.add(trunk);
      const crown = new THREE.Mesh(new THREE.ConeGeometry(4.2, 5, 7), leafMat);
      crown.position.set(x, p.y + 8.5, z);
      group.add(crown);
    } else {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.6, 2.5, 6), trunkMat);
      trunk.position.set(x, p.y + 1.2, z);
      group.add(trunk);
      const pine = new THREE.Mesh(new THREE.ConeGeometry(rng.range(2.5, 4), rng.range(7, 12), 7), pineMat);
      pine.position.set(x, p.y + 6, z);
      group.add(pine);
    }
  }

  // Grandstands near the start line.
  const standMat = new THREE.MeshLambertMaterial({ color: 0xe8e8e8 });
  const seatMat = new THREE.MeshLambertMaterial({ color: def.curbA });
  for (let s = 0; s < 3; s += 1) {
    const u = 0.015 + s * 0.012;
    const p = track.pointAt(u);
    const t = track.tangentAt(u);
    const nx = t.z;
    const nz = -t.x;
    const stand = new THREE.Mesh(new THREE.BoxGeometry(26, 7, 9), standMat);
    stand.position.set(p.x + nx * (track.halfWidth + 16), p.y + 3.5, p.z + nz * (track.halfWidth + 16));
    stand.rotation.y = -Math.atan2(t.x, t.z);
    group.add(stand);
    const seats = new THREE.Mesh(new THREE.BoxGeometry(24, 1.2, 7), seatMat);
    seats.position.set(stand.position.x, p.y + 7.4, stand.position.z);
    seats.rotation.y = stand.rotation.y;
    group.add(seats);
  }

  // Ridge Pass rock tunnel: an arch the track dives through.
  if (def.scenery === 'mountain') {
    const u = 0.32;
    const p = track.pointAt(u);
    const t = track.tangentAt(u);
    const angle = Math.atan2(t.x, t.z);
    const rockMat = new THREE.MeshLambertMaterial({ color: 0x6e6258 });
    const tunnel = new THREE.Group();
    for (const side of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(4, 12, 18), rockMat);
      wall.position.set(side * (track.halfWidth + 3), 6, 0);
      tunnel.add(wall);
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry((track.halfWidth + 7) * 2, 5, 18), rockMat);
    roof.position.set(0, 13.5, 0);
    tunnel.add(roof);
    tunnel.position.set(p.x, p.y, p.z);
    tunnel.rotation.y = angle;
    group.add(tunnel);
  }
  parent.add(group);
  return group;
}

/** One car, built from boxes with a silhouette of its own: nose, cabin, wing. */
export function buildCarMesh(def, number, labelColor) {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshLambertMaterial({ color: def.color });
  const accentMat = new THREE.MeshLambertMaterial({ color: def.accent });
  const darkMat = new THREE.MeshLambertMaterial({ color: 0x14181f });
  const len = 4.4 * (0.85 + def.nose * 0.2);
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.62, len), bodyMat);
  body.position.y = 0.55 + def.ride * 0.2;
  body.castShadow = true;
  group.add(body);
  const nose = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.42, 1.1 * def.nose), bodyMat);
  nose.position.set(0, 0.48 + def.ride * 0.2, len / 2 + 0.3);
  nose.castShadow = true;
  group.add(nose);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.45 + def.cabin * 0.2, 1.7 * def.cabin), darkMat);
  cabin.position.set(0, 1.05 + def.ride * 0.2, -0.25);
  cabin.castShadow = true;
  group.add(cabin);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, len * 0.9), accentMat);
  stripe.position.set(0, 0.88 + def.ride * 0.2, 0);
  group.add(stripe);
  // The wing is the silhouette: wide and tall on the race cars (Ghost,
  // Wasp, Bulwark), a small lip on the nimble ones (Dart, Mule).
  const wing = new THREE.Mesh(new THREE.BoxGeometry(1.5 + def.spoiler * 0.6, 0.1, 0.55 * def.spoiler + 0.25), accentMat);
  wing.position.set(0, 1.05 + def.ride * 0.2 + def.spoiler * 0.3, -len / 2 - 0.15);
  wing.castShadow = true;
  group.add(wing);
  for (const side of [-1, 1]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.4 + def.spoiler * 0.3, 0.12), darkMat);
    strut.position.set(side * 0.7, 0.82 + def.ride * 0.2 + def.spoiler * 0.15, -len / 2 - 0.15);
    group.add(strut);
  }
  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.3, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of [[-0.85, 1.45], [0.85, 1.45], [-0.85, -1.45], [0.85, -1.45]]) {
    const wheel = new THREE.Mesh(wheelGeo, darkMat);
    wheel.position.set(wx, 0.36, wz);
    wheel.castShadow = true;
    group.add(wheel);
  }
  // Race number on the roof, readable from the chase camera.
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(1.1, 1.1),
    new THREE.MeshBasicMaterial({ map: numberTexture(number, labelColor || '#111111') }),
  );
  plate.rotation.x = -Math.PI / 2;
  plate.rotation.z = Math.PI;
  plate.position.set(0, 1.36 + def.ride * 0.2, -0.25);
  group.add(plate);
  return group;
}

export function createRenderer(canvas, track) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  let def = track.def;
  const sky = new THREE.Color(def.skyTop);
  scene.background = sky;
  scene.fog = new THREE.Fog(def.fogColor, def.fogNear, def.fogFar);
  const hemi = new THREE.HemisphereLight(def.skyTop, def.ground, 0.95);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(180, 320, 120);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -90;
  sun.shadow.camera.right = 90;
  sun.shadow.camera.top = 90;
  sun.shadow.camera.bottom = -90;
  sun.shadow.camera.far = 800;
  scene.add(sun);
  scene.add(sun.target);

  // The world (ribbon, scenery, rain) lives in one group, so switching
  // tracks rebuilds it without touching the renderer or the effect pools.
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);
  let rain = null;
  let rainVel = null;
  let rainStreaks = null;
  let rainStreakVel = null;

  function disposeGroup(group) {
    group.traverse((child) => {
      if (child.isMesh || child.isPoints || child.isSprite) {
        if (child.geometry) child.geometry.dispose();
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const mat of mats) {
          if (mat && mat.map) mat.map.dispose();
          if (mat) mat.dispose();
        }
      }
    });
    group.clear();
  }

  function buildWorld(t) {
    def = t.def;
    scene.background = new THREE.Color(def.skyTop);
    scene.fog = new THREE.Fog(def.fogColor, def.fogNear, def.fogFar);
    hemi.color.set(def.skyTop);
    hemi.groundColor.set(def.ground);
    disposeGroup(worldGroup);
    const rng = createRandom(777 + t.def.points.length * 13);
    worldGroup.add(buildSkyDome(def.skyTop, def.skyBottom));
    worldGroup.add(buildTrackRibbon(t));
    plantScenery(worldGroup, t, rng);
    rain = null;
    rainVel = null;
    rainStreaks = null;
    rainStreakVel = null;
    if (def.weather === 'rain') {
      const count = 1600;
      const pos = new Float32Array(count * 3);
      rainVel = new Float32Array(count);
      for (let i = 0; i < count; i += 1) {
        pos[i * 3] = (Math.random() - 0.5) * 220;
        pos[i * 3 + 1] = Math.random() * 60;
        pos[i * 3 + 2] = (Math.random() - 0.5) * 220;
        rainVel[i] = 40 + Math.random() * 25;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      rain = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0x9fc4ff, size: 0.5, transparent: true, opacity: 0.7 }));
      worldGroup.add(rain);
      // Rain streaks: short vertical lines, so the rain reads in a still
      // frame — points alone are invisible when nothing moves.
      const streakCount = 220;
      const spos = new Float32Array(streakCount * 6);
      rainStreakVel = new Float32Array(streakCount);
      for (let i = 0; i < streakCount; i += 1) {
        const x = (Math.random() - 0.5) * 220;
        const y = Math.random() * 60;
        const z = (Math.random() - 0.5) * 220;
        spos[i * 6] = x;
        spos[i * 6 + 1] = y;
        spos[i * 6 + 2] = z;
        spos[i * 6 + 3] = x;
        spos[i * 6 + 4] = y + 1.6;
        spos[i * 6 + 5] = z;
        rainStreakVel[i] = 40 + Math.random() * 25;
      }
      const sgeo = new THREE.BufferGeometry();
      sgeo.setAttribute('position', new THREE.BufferAttribute(spos, 3));
      rainStreaks = new THREE.LineSegments(sgeo, new THREE.LineBasicMaterial({ color: 0xbfd8ff, transparent: true, opacity: 0.5 }));
      worldGroup.add(rainStreaks);
    }
  }

  buildWorld(track);

  // Drift smoke: a pool of sprites.
  const smokeTex = smokeTexture();
  const smokePool = [];
  for (let i = 0; i < 48; i += 1) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, opacity: 0, depthWrite: false }));
    sprite.scale.set(1, 1, 1);
    sprite.userData.life = 0;
    scene.add(sprite);
    smokePool.push(sprite);
  }
  let smokeIndex = 0;

  // Skid marks: dark quads laid where the tyres slide.
  const skidGeo = new THREE.PlaneGeometry(0.4, 1.4);
  const skidMat = new THREE.MeshBasicMaterial({ color: 0x0a0a0a, transparent: true, opacity: 0.55, depthWrite: false });
  const skidPool = [];
  for (let i = 0; i < 220; i += 1) {
    const mark = new THREE.Mesh(skidGeo, skidMat);
    mark.rotation.x = -Math.PI / 2;
    mark.visible = false;
    scene.add(mark);
    skidPool.push(mark);
  }
  let skidIndex = 0;

  // Sparks: one Points cloud, burst on a scrape.
  const sparkCount = 90;
  const sparkPos = new Float32Array(sparkCount * 3);
  const sparkVel = new Float32Array(sparkCount * 3);
  const sparkLife = new Float32Array(sparkCount);
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ color: 0xffc23c, size: 0.6 }));
  scene.add(sparks);

  const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 4000);
  const camPos = new THREE.Vector3();
  const camTarget = new THREE.Vector3();
  const tmpV = new THREE.Vector3();

  function resize(w, h) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  return {
    scene,
    camera,
    resize,
    /** Rebuild the world for another track; the renderer and pools stay. */
    loadTrack(t) {
      buildWorld(t);
    },
    /** Drop a puff of drift smoke at a rear wheel. */
    spawnDriftSmoke(x, y, z) {
      const sprite = smokePool[smokeIndex];
      smokeIndex = (smokeIndex + 1) % smokePool.length;
      sprite.position.set(x, y + 0.4, z);
      sprite.scale.set(1.6, 1.6, 1);
      sprite.material.opacity = 0.75;
      sprite.userData.life = 1;
    },
    /** A burst of sparks where the car scraped the wall. */
    burstSparks(x, y, z) {
      for (let i = 0; i < 24; i += 1) {
        const k = Math.floor(Math.random() * sparkCount);
        sparkPos[k * 3] = x;
        sparkPos[k * 3 + 1] = y + 0.4;
        sparkPos[k * 3 + 2] = z;
        sparkVel[k * 3] = (Math.random() - 0.5) * 9;
        sparkVel[k * 3 + 1] = Math.random() * 6 + 2;
        sparkVel[k * 3 + 2] = (Math.random() - 0.5) * 9;
        sparkLife[k] = 1;
      }
    },
    /** Lay a skid mark under a sliding rear wheel. */
    laySkidMark(x, y, z, angle) {
      const mark = skidPool[skidIndex];
      skidIndex = (skidIndex + 1) % skidPool.length;
      mark.position.set(x, y + 0.08, z);
      mark.rotation.z = -angle;
      mark.visible = true;
    },
    /** Chase camera: behind the player, FOV kicking with speed and nitro. */
    updateChaseCamera(player, dt) {
      const speedFrac = Math.min(1, player.speed / 62);
      const dist = 11 + speedFrac * 3.5;
      const height = 4.1 + speedFrac * 0.7;
      const fx = Math.sin(player.angle);
      const fz = Math.cos(player.angle);
      tmpV.set(player.x - fx * dist, player.y + height, player.z - fz * dist);
      camPos.lerp(tmpV, Math.min(1, dt * 7));
      camera.position.copy(camPos);
      camTarget.set(player.x + fx * 12, player.y + 1.2, player.z + fz * 12);
      camera.lookAt(camTarget);
      const targetFov = 62 + speedFrac * 13 + (player.nitroActive ? 7 : 0);
      if (Math.abs(camera.fov - targetFov) > 0.1) {
        camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 5);
        camera.updateProjectionMatrix();
      }
      // The sun shadow follows the player.
      sun.position.set(player.x + 180, 320, player.z + 120);
      sun.target.position.set(player.x, 0, player.z);
      sun.target.updateMatrixWorld();
    },
    /** Advance smoke, sparks and rain one frame. */
    updateEffects(dt, player) {
      for (const sprite of smokePool) {
        if (sprite.userData.life <= 0) continue;
        sprite.userData.life -= dt * 1.4;
        sprite.position.y += dt * 1.6;
        const s = 1.6 + (1 - sprite.userData.life) * 3.4;
        sprite.scale.set(s, s, 1);
        sprite.material.opacity = Math.max(0, sprite.userData.life * 0.7);
      }
      for (let i = 0; i < sparkCount; i += 1) {
        if (sparkLife[i] <= 0) continue;
        sparkLife[i] -= dt * 2.4;
        sparkVel[i * 3 + 1] -= 22 * dt;
        sparkPos[i * 3] += sparkVel[i * 3] * dt;
        sparkPos[i * 3 + 1] += sparkVel[i * 3 + 1] * dt;
        sparkPos[i * 3 + 2] += sparkVel[i * 3 + 2] * dt;
        if (sparkLife[i] <= 0 || sparkPos[i * 3 + 1] < 0) {
          sparkPos[i * 3 + 1] = -100;
          sparkLife[i] = 0;
        }
      }
      sparkGeo.attributes.position.needsUpdate = true;
      if (rain) {
        rain.position.set(player.x, 0, player.z);
        const arr = rain.geometry.attributes.position.array;
        for (let i = 0; i < arr.length / 3; i += 1) {
          arr[i * 3 + 1] -= rainVel[i] * dt;
          if (arr[i * 3 + 1] < 0) arr[i * 3 + 1] = 60;
        }
        rain.geometry.attributes.position.needsUpdate = true;
      }
      if (rainStreaks) {
        rainStreaks.position.set(player.x, 0, player.z);
        const sarr = rainStreaks.geometry.attributes.position.array;
        for (let i = 0; i < rainStreakVel.length; i += 1) {
          let y = sarr[i * 6 + 1] - rainStreakVel[i] * dt;
          if (y < 0) y = 60;
          sarr[i * 6 + 1] = y;
          sarr[i * 6 + 4] = y + 1.6;
        }
        rainStreaks.geometry.attributes.position.needsUpdate = true;
      }
    },
    render() {
      renderer.render(scene, camera);
    },
  };
}
