import * as THREE from 'three';
import './style.css';

type TrackSample = {
  point: THREE.Vector3;
  tangent: THREE.Vector3;
  normal: THREE.Vector3;
  distance: number;
};

const canvas = document.querySelector<HTMLCanvasElement>('#game');
const lapTimeEl = document.querySelector<HTMLSpanElement>('#lapTime');
const bestTimeEl = document.querySelector<HTMLSpanElement>('#bestTime');
const speedEl = document.querySelector<HTMLSpanElement>('#speed');
const surfaceEl = document.querySelector<HTMLSpanElement>('#surface');

if (!canvas || !lapTimeEl || !bestTimeEl || !speedEl || !surfaceEl) {
  throw new Error('Game UI failed to initialize.');
}

const hud = {
  lapTime: lapTimeEl,
  bestTime: bestTimeEl,
  speed: speedEl,
  surface: surfaceEl,
};

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x82b8e0);
scene.fog = new THREE.Fog(0x82b8e0, 170, 520);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 900);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const clock = new THREE.Clock();
const worldUp = new THREE.Vector3(0, 1, 0);
const temp = new THREE.Vector3();
const temp2 = new THREE.Vector3();

const sun = new THREE.DirectionalLight(0xffffff, 2.1);
sun.position.set(-80, 140, 60);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -180;
sun.shadow.camera.right = 180;
sun.shadow.camera.top = 180;
sun.shadow.camera.bottom = -180;
scene.add(sun);
scene.add(new THREE.HemisphereLight(0xd7f2ff, 0x476642, 1.8));

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(900, 900),
  new THREE.MeshLambertMaterial({ color: 0x4d8f4e }),
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const trackPoints = [
  new THREE.Vector3(0, 0, 170),
  new THREE.Vector3(0, 0, 70),
  new THREE.Vector3(-18, 0, 22),
  new THREE.Vector3(-10, 0, -40),
  new THREE.Vector3(22, 0, -142),
  new THREE.Vector3(88, 0, -168),
  new THREE.Vector3(142, 0, -126),
  new THREE.Vector3(110, 0, -66),
  new THREE.Vector3(60, 0, -38),
  new THREE.Vector3(42, 0, 22),
  new THREE.Vector3(106, 0, 50),
  new THREE.Vector3(152, 0, 112),
  new THREE.Vector3(116, 0, 176),
  new THREE.Vector3(48, 0, 208),
];

const centerLine = new THREE.CatmullRomCurve3(trackPoints, true, 'catmullrom', 0.28);
const trackWidth = 23;
const runoffWidth = 38;
const sampleCount = 720;
const samples: TrackSample[] = [];
let totalTrackLength = 0;

for (let i = 0; i < sampleCount; i += 1) {
  const t = i / sampleCount;
  const point = centerLine.getPointAt(t);
  const tangent = centerLine.getTangentAt(t).normalize();
  const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
  if (i > 0) {
    totalTrackLength += point.distanceTo(samples[i - 1].point);
  }
  samples.push({ point, tangent, normal, distance: totalTrackLength });
}
totalTrackLength += samples[0].point.distanceTo(samples[samples.length - 1].point);

function buildRibbon(width: number, color: number, y: number): THREE.Mesh {
  const positions: number[] = [];
  const indices: number[] = [];

  for (const sample of samples) {
    const half = width / 2;
    const left = sample.point.clone().addScaledVector(sample.normal, half);
    const right = sample.point.clone().addScaledVector(sample.normal, -half);
    positions.push(left.x, y, left.z, right.x, y, right.z);
  }

  for (let i = 0; i < samples.length; i += 1) {
    const next = (i + 1) % samples.length;
    indices.push(i * 2, next * 2, i * 2 + 1, i * 2 + 1, next * 2, next * 2 + 1);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.82,
    metalness: 0,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}

scene.add(buildRibbon(runoffWidth, 0x53606a, 0.025));
scene.add(buildRibbon(trackWidth, 0x23272d, 0.05));

function buildLine(offset: number, color: number): THREE.LineLoop {
  const points = samples.map((sample) => sample.point.clone().addScaledVector(sample.normal, offset));
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const material = new THREE.LineBasicMaterial({ color, linewidth: 2 });
  return new THREE.LineLoop(geometry, material);
}

scene.add(buildLine(trackWidth / 2 - 1.4, 0xf8f8f8));
scene.add(buildLine(-trackWidth / 2 + 1.4, 0xf8f8f8));
scene.add(buildLine(trackWidth / 2 + 5.2, 0xb92127));
scene.add(buildLine(-trackWidth / 2 - 5.2, 0xb92127));

function addStartFinish(): void {
  const sample = samples[0];
  const group = new THREE.Group();
  const stripeMaterialA = new THREE.MeshBasicMaterial({ color: 0xfafafa });
  const stripeMaterialB = new THREE.MeshBasicMaterial({ color: 0x111111 });

  for (let i = 0; i < 12; i += 1) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 3.1), i % 2 === 0 ? stripeMaterialA : stripeMaterialB);
    stripe.position.copy(sample.point);
    stripe.position.addScaledVector(sample.normal, -trackWidth / 2 + 1.4 + i * 1.8);
    stripe.position.y = 0.13;
    stripe.rotation.y = Math.atan2(sample.tangent.x, sample.tangent.z);
    group.add(stripe);
  }

  scene.add(group);
}

addStartFinish();

function addTrackDressing(): void {
  const markerMat = new THREE.MeshStandardMaterial({ color: 0xf4f0e7, roughness: 0.7 });
  const barrierMat = new THREE.MeshStandardMaterial({ color: 0xd74437, roughness: 0.72 });
  const treeTrunk = new THREE.MeshStandardMaterial({ color: 0x7b5130, roughness: 1 });
  const treeTop = new THREE.MeshStandardMaterial({ color: 0x245f36, roughness: 1 });

  for (let i = 0; i < samples.length; i += 24) {
    const sample = samples[i];
    const side = i % 48 === 0 ? 1 : -1;
    const post = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.2, 0.7), markerMat);
    post.position.copy(sample.point).addScaledVector(sample.normal, side * (trackWidth / 2 + 10));
    post.position.y = 1.1;
    post.lookAt(sample.point.x, 1.1, sample.point.z);
    post.castShadow = true;
    scene.add(post);
  }

  for (let i = 12; i < samples.length; i += 18) {
    const sample = samples[i];
    const side = i % 36 === 0 ? 1 : -1;
    const barrier = new THREE.Mesh(new THREE.BoxGeometry(8, 1, 1.5), barrierMat);
    barrier.position.copy(sample.point).addScaledVector(sample.normal, side * (trackWidth / 2 + 6.6));
    barrier.position.y = 0.55;
    barrier.rotation.y = Math.atan2(sample.tangent.x, sample.tangent.z);
    barrier.castShadow = true;
    scene.add(barrier);
  }

  for (let i = 0; i < 96; i += 1) {
    const angle = i * 2.39;
    const radius = 190 + (i % 9) * 14;
    const x = Math.cos(angle) * radius + 22;
    const z = Math.sin(angle) * radius + 8;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.9, 5, 6), treeTrunk);
    trunk.position.set(x, 2.5, z);
    trunk.castShadow = true;
    const crown = new THREE.Mesh(new THREE.ConeGeometry(4.8, 12, 7), treeTop);
    crown.position.set(x, 10, z);
    crown.castShadow = true;
    scene.add(trunk, crown);
  }
}

addTrackDressing();

function createCar(): THREE.Group {
  const car = new THREE.Group();
  const red = new THREE.MeshStandardMaterial({ color: 0xd71920, roughness: 0.45, metalness: 0.15 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x090b10, roughness: 0.5, metalness: 0.1 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.9 });
  const halo = new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.38, metalness: 0.25 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.55, 6.4), red);
  body.position.y = 0.62;
  body.castShadow = true;
  car.add(body);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.36, 4.2), red);
  nose.position.set(0, 0.54, 4.6);
  nose.castShadow = true;
  car.add(nose);

  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.5, 1.15), dark);
  cockpit.position.set(0, 1.03, 0.15);
  cockpit.castShadow = true;
  car.add(cockpit);

  const rearWing = new THREE.Mesh(new THREE.BoxGeometry(4.25, 0.24, 0.75), red);
  rearWing.position.set(0, 1.15, -3.65);
  rearWing.castShadow = true;
  car.add(rearWing);

  const frontWing = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.18, 0.8), red);
  frontWing.position.set(0, 0.32, 6.8);
  frontWing.castShadow = true;
  car.add(frontWing);

  const haloMesh = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.045, 8, 18, Math.PI * 1.45), halo);
  haloMesh.position.set(0, 1.36, 0.45);
  haloMesh.rotation.set(Math.PI / 2, 0, Math.PI * 0.72);
  haloMesh.castShadow = true;
  car.add(haloMesh);

  const wheelGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.52, 18);
  for (const x of [-1.75, 1.75]) {
    for (const z of [-2.4, 3.2]) {
      const wheel = new THREE.Mesh(wheelGeo, rubber);
      wheel.position.set(x, 0.46, z);
      wheel.rotation.z = Math.PI / 2;
      wheel.castShadow = true;
      car.add(wheel);
    }
  }

  car.scale.setScalar(0.86);
  scene.add(car);
  return car;
}

const car = createCar();
const keys = new Set<string>();

const state = {
  position: samples[8].point.clone().setY(0),
  heading: Math.atan2(samples[8].tangent.x, samples[8].tangent.z),
  speed: 0,
  lapStartTime: performance.now(),
  bestLap: Number.POSITIVE_INFINITY,
  previousProgress: 0,
  lastLapAt: 0,
};

window.addEventListener('keydown', (event) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyR'].includes(event.code)) {
    event.preventDefault();
  }
  keys.add(event.code);
  if (event.code === 'KeyR') {
    resetCar();
  }
});

window.addEventListener('keyup', (event) => {
  keys.delete(event.code);
});

window.addEventListener('blur', () => {
  keys.clear();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    keys.clear();
  }
});

function resetCar(): void {
  keys.clear();
  const sample = samples[8];
  state.position.copy(sample.point).setY(0);
  state.heading = Math.atan2(sample.tangent.x, sample.tangent.z);
  state.speed = 0;
  state.previousProgress = 0;
  state.lapStartTime = performance.now();
}

function nearestTrackSample(position: THREE.Vector3): { sample: TrackSample; lateral: number; progress: number } {
  let best = samples[0];
  let bestIndex = 0;
  let bestDistSq = Number.POSITIVE_INFINITY;

  for (let i = 0; i < samples.length; i += 1) {
    const distSq = samples[i].point.distanceToSquared(position);
    if (distSq < bestDistSq) {
      best = samples[i];
      bestIndex = i;
      bestDistSq = distSq;
    }
  }

  temp.copy(position).sub(best.point);
  const lateral = temp.dot(best.normal);
  const progress = bestIndex / samples.length;
  return { sample: best, lateral, progress };
}

function formatTime(ms: number): string {
  if (!Number.isFinite(ms)) {
    return '--:--.---';
  }
  const minutes = Math.floor(ms / 60000);
  const seconds = Math.floor((ms % 60000) / 1000);
  const millis = Math.floor(ms % 1000);
  return `${minutes}:${seconds.toString().padStart(2, '0')}.${millis.toString().padStart(3, '0')}`;
}

function updateDriving(dt: number): void {
  const throttle = keys.has('ArrowUp') ? 1 : 0;
  const brake = keys.has('ArrowDown') ? 1 : 0;
  const steer = (keys.has('ArrowLeft') ? 1 : 0) - (keys.has('ArrowRight') ? 1 : 0);
  const track = nearestTrackSample(state.position);
  const offTrackAmount = Math.max(0, Math.abs(track.lateral) - trackWidth / 2);
  const onRunoff = offTrackAmount > 0 && Math.abs(track.lateral) < runoffWidth / 2;
  const offCircuit = Math.abs(track.lateral) >= runoffWidth / 2;

  const surfaceGrip = offCircuit ? 0.34 : onRunoff ? 0.62 : 1;
  const acceleration = 38 * surfaceGrip;
  const braking = 72;
  const drag = 0.115 + Math.abs(state.speed) * 0.0024;
  const rolling = state.speed > 0 ? 5.5 : 2.5;

  state.speed += throttle * acceleration * dt;
  state.speed -= brake * braking * dt;
  state.speed -= Math.sign(state.speed) * Math.min(Math.abs(state.speed), (rolling + Math.abs(state.speed) * drag) * dt);

  if (offCircuit) {
    state.speed *= Math.pow(0.44, dt);
  } else if (onRunoff) {
    state.speed *= Math.pow(0.72, dt);
  }

  state.speed = THREE.MathUtils.clamp(state.speed, -16, 94);

  const speedAbs = Math.abs(state.speed);
  const understeer = 1 / (1 + speedAbs * speedAbs * 0.00145);
  const lowSpeedAssist = THREE.MathUtils.smoothstep(speedAbs, 0, 18);
  const steerAuthority = 1.65 * understeer + 0.55 * lowSpeedAssist;
  state.heading += steer * steerAuthority * Math.sign(state.speed || 1) * dt;

  temp.set(Math.sin(state.heading), 0, Math.cos(state.heading));
  state.position.addScaledVector(temp, state.speed * dt);

  const outwardPush = Math.max(0, speedAbs - 58) * Math.abs(steer) * (1 - understeer) * 0.018;
  if (outwardPush > 0) {
    state.position.addScaledVector(track.sample.normal, Math.sign(track.lateral || steer) * outwardPush);
  }

  car.position.copy(state.position).setY(0.16);
  car.rotation.set(0, state.heading, 0);

  const newTrack = nearestTrackSample(state.position);
  const crossedStart = state.previousProgress > 0.9 && newTrack.progress < 0.1;
  const now = performance.now();
  if (crossedStart && now - state.lastLapAt > 5000) {
    const lap = now - state.lapStartTime;
    if (lap > 10000) {
      state.bestLap = Math.min(state.bestLap, lap);
    }
    state.lapStartTime = now;
    state.lastLapAt = now;
  }
  state.previousProgress = newTrack.progress;

  const surface = offCircuit ? 'GRASS' : onRunoff ? 'RUNOFF' : 'TRACK';
  hud.surface.textContent = surface;
  hud.lapTime.textContent = formatTime(now - state.lapStartTime);
  hud.bestTime.textContent = formatTime(state.bestLap);
  hud.speed.textContent = Math.max(0, Math.round(state.speed * 3.6)).toString();
}

function updateCamera(dt: number): void {
  const forward = temp.set(Math.sin(state.heading), 0, Math.cos(state.heading)).normalize();
  const target = temp2.copy(state.position).addScaledVector(forward, 8);
  target.y = 1.8;

  const desired = state.position
    .clone()
    .addScaledVector(forward, -14 - Math.min(12, state.speed * 0.08))
    .addScaledVector(worldUp, 7 + Math.min(4, state.speed * 0.035));

  camera.position.lerp(desired, 1 - Math.pow(0.0018, dt));
  camera.lookAt(target);
}

function animate(): void {
  const dt = Math.min(clock.getDelta(), 0.033);
  updateDriving(dt);
  updateCamera(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

resetCar();
animate();
