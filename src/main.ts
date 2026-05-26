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
const sector1TimeEl = document.querySelector<HTMLSpanElement>('#sector1Time');
const sector2TimeEl = document.querySelector<HTMLSpanElement>('#sector2Time');
const sector3TimeEl = document.querySelector<HTMLSpanElement>('#sector3Time');
const surfaceEl = document.querySelector<HTMLSpanElement>('#surface');
const startOverlayEl = document.querySelector<HTMLDivElement>('#startOverlay');
const driverFormEl = document.querySelector<HTMLFormElement>('#driverForm');
const driverNameEl = document.querySelector<HTMLInputElement>('#driverName');
const leaderboardOverlayEl = document.querySelector<HTMLDivElement>('#leaderboardOverlay');
const leaderboardDriverEl = document.querySelector<HTMLElement>('#leaderboardDriver');
const leaderboardRowsEl = document.querySelector<HTMLDivElement>('#leaderboardRows');
const globalLeaderboardRowsEl = document.querySelector<HTMLDivElement>('#globalLeaderboardRows');
const globalLeaderboardStatusEl = document.querySelector<HTMLDivElement>('#globalLeaderboardStatus');
const closeLeaderboardEl = document.querySelector<HTMLButtonElement>('#closeLeaderboard');

if (
  !canvas ||
  !lapTimeEl ||
  !bestTimeEl ||
  !speedEl ||
  !sector1TimeEl ||
  !sector2TimeEl ||
  !sector3TimeEl ||
  !surfaceEl ||
  !startOverlayEl ||
  !driverFormEl ||
  !driverNameEl ||
  !leaderboardOverlayEl ||
  !leaderboardDriverEl ||
  !leaderboardRowsEl ||
  !globalLeaderboardRowsEl ||
  !globalLeaderboardStatusEl ||
  !closeLeaderboardEl
) {
  throw new Error('Game UI failed to initialize.');
}

const hud = {
  lapTime: lapTimeEl,
  bestTime: bestTimeEl,
  speed: speedEl,
  sector1Time: sector1TimeEl,
  sector2Time: sector2TimeEl,
  sector3Time: sector3TimeEl,
  surface: surfaceEl,
};

const ui = {
  startOverlay: startOverlayEl,
  driverForm: driverFormEl,
  driverName: driverNameEl,
  leaderboardOverlay: leaderboardOverlayEl,
  leaderboardDriver: leaderboardDriverEl,
  leaderboardRows: leaderboardRowsEl,
  globalLeaderboardRows: globalLeaderboardRowsEl,
  globalLeaderboardStatus: globalLeaderboardStatusEl,
  closeLeaderboard: closeLeaderboardEl,
};

type LapRecord = {
  lap: number;
  sectors: [number, number, number];
  total: number;
};

type GlobalLapRecord = {
  driverName: string;
  sectors: [number, number, number];
  total: number;
  createdAt?: string;
};

type TimingStatus = 'neutral' | 'yellow' | 'green' | 'purple';

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x82b8e0);
scene.fog = new THREE.Fog(0x82b8e0, 2200, 6200);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 8000);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const clock = new THREE.Clock();
const worldUp = new THREE.Vector3(0, 1, 0);
const temp = new THREE.Vector3();
const temp2 = new THREE.Vector3();
const ENABLE_TRACK_LAYOUT = true;
const METERS_TO_WORLD = 2;
const START_LINE_TO_FINISH_METERS = 309;
const START_GRID_STANDOFF_METERS = 3;
const SECTOR_SPLIT_METERS = [1900 - START_LINE_TO_FINISH_METERS, 3900 - START_LINE_TO_FINISH_METERS];
const MAX_TRACK_CROSSING_DELTA = 45 * METERS_TO_WORLD;
const FINISH_COMPLETION_TOLERANCE = 120 * METERS_TO_WORLD;

const sun = new THREE.DirectionalLight(0xffffff, 2.1);
sun.position.set(-80, 140, 60);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -360;
sun.shadow.camera.right = 360;
sun.shadow.camera.top = 360;
sun.shadow.camera.bottom = -360;
scene.add(sun);
scene.add(new THREE.HemisphereLight(0xd7f2ff, 0x476642, 1.8));

function createCheckerTexture(): THREE.CanvasTexture {
  const size = 256;
  const tileCount = 8;
  const tileSize = size / tileCount;
  const checkerCanvas = document.createElement('canvas');
  checkerCanvas.width = size;
  checkerCanvas.height = size;
  const context = checkerCanvas.getContext('2d');

  if (!context) {
    throw new Error('Failed to create checker texture.');
  }

  for (let y = 0; y < tileCount; y += 1) {
    for (let x = 0; x < tileCount; x += 1) {
      context.fillStyle = (x + y) % 2 === 0 ? '#59666d' : '#46545c';
      context.fillRect(x * tileSize, y * tileSize, tileSize, tileSize);
    }
  }

  context.strokeStyle = 'rgba(255,255,255,0.18)';
  context.lineWidth = 2;
  for (let i = 0; i <= tileCount; i += 1) {
    const p = i * tileSize;
    context.beginPath();
    context.moveTo(p, 0);
    context.lineTo(p, size);
    context.moveTo(0, p);
    context.lineTo(size, p);
    context.stroke();
  }

  const texture = new THREE.CanvasTexture(checkerCanvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(260, 260);
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(5200, 5200),
  ENABLE_TRACK_LAYOUT
    ? new THREE.MeshLambertMaterial({ color: 0x4d8f4e })
    : new THREE.MeshStandardMaterial({
        map: createCheckerTexture(),
        roughness: 0.88,
        metalness: 0,
      }),
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// Derived from Wikimedia Commons "Monza track map.svg" path3113, CC BY-SA 3.0.
// The SVG was retraced from satellite imagery and this path represents the modern GP circuit.
const monzaSvgPath =
  'm 1542.8438,997.31011 c -120.0271,3.46239 -239.4632,4.38879 -358.7611,5.94609 -24.6642,0.3249 0.4836,-34.06706 -25.9987,-23.48239 -36.4229,14.55784 -71.5495,27.24769 -111.0721,27.54539 -37.0837,0.2793 -89.6343,0.759 -113.85858,-7.2768 -26.25187,-8.70837 -53.20762,-29.18482 -63.06411,-37.21535 -17.95703,-14.63042 -35.27397,-37.10327 -48.0975,-68.1798 -14.81075,-35.89238 -26.79844,-95.40814 -35.59139,-148.16584 -4.77525,-28.65153 -17.44947,-96.77342 -20.72927,-122.5401 -3.03479,-23.84181 -23.46507,-8.92161 -29.44922,-25.47372 -24.88359,-68.82774 -56.78783,-121.22944 -59.16981,-130.66226 -12.15491,-24.93019 -15.52544,-40.92394 -10.96141,-58.60954 2.51504,-9.74577 21.18423,-25.87355 31.81055,-27.91463 48.28485,-9.27448 91.72764,-18.7665 141.59781,-26.89069 7.19282,-1.17176 15.50201,6.81723 19.58217,12.14608 24.39633,31.86252 92.0318,136.0776 132.33205,181.51184 39.73831,44.80068 82.03981,79.49356 131.36311,125.0689 47.7189,44.09281 97.8784,91.32569 145.3773,132.39443 12.4388,10.75498 34.3843,-3.19489 57.2519,-1.37654 5.1681,0.41095 21.2887,4.73224 31.4024,13.83275 5.0569,4.55026 10.6975,12.77785 19.1747,15.86355 8.4772,3.08569 35.7603,3.85639 39.4783,3.83414 180.1175,-1.07777 342.8969,-0.94843 523.5153,0.24735 36.6721,-0.0652 53.0009,16.91573 55.0895,50.13608 -0.2883,11.96939 -1.5155,25.14753 -11.1287,37.75185 -12.7528,16.72064 -34.6613,34.72018 -53.541,42.63071 -34.3252,14.38214 -69.4635,15.39125 -104.5094,19.43327 -90.3111,10.41603 -189.4012,6.7728 -282.0428,9.44523 z';

type SvgPoint = {
  x: number;
  y: number;
};

type SvgSegment =
  | {
      type: 'line';
      p0: SvgPoint;
      p1: SvgPoint;
    }
  | {
      type: 'cubic';
      p0: SvgPoint;
      p1: SvgPoint;
      p2: SvgPoint;
      p3: SvgPoint;
    };

function cubicPoint(p0: SvgPoint, p1: SvgPoint, p2: SvgPoint, p3: SvgPoint, t: number): SvgPoint {
  const mt = 1 - t;
  return {
    x: mt ** 3 * p0.x + 3 * mt ** 2 * t * p1.x + 3 * mt * t ** 2 * p2.x + t ** 3 * p3.x,
    y: mt ** 3 * p0.y + 3 * mt ** 2 * t * p1.y + 3 * mt * t ** 2 * p2.y + t ** 3 * p3.y,
  };
}

function parseSvgPath(pathData: string): SvgSegment[] {
  const tokens = pathData.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+)(?:e[-+]?\d+)?/gi);
  if (!tokens) {
    return [];
  }

  const isCommand = (value: string): boolean => /^[a-zA-Z]$/.test(value);
  const segments: SvgSegment[] = [];
  let index = 0;
  let command = '';
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;

  while (index < tokens.length) {
    if (isCommand(tokens[index])) {
      command = tokens[index];
      index += 1;
    }

    const relative = command === command.toLowerCase();
    const normalized = command.toLowerCase();

    if (normalized === 'm') {
      const nextX = Number(tokens[index]);
      const nextY = Number(tokens[index + 1]);
      index += 2;
      x = relative ? x + nextX : nextX;
      y = relative ? y + nextY : nextY;
      startX = x;
      startY = y;
      command = relative ? 'l' : 'L';
    } else if (normalized === 'c') {
      while (index < tokens.length && !isCommand(tokens[index])) {
        let x1 = Number(tokens[index]);
        let y1 = Number(tokens[index + 1]);
        let x2 = Number(tokens[index + 2]);
        let y2 = Number(tokens[index + 3]);
        let x3 = Number(tokens[index + 4]);
        let y3 = Number(tokens[index + 5]);
        index += 6;

        if (relative) {
          x1 += x;
          y1 += y;
          x2 += x;
          y2 += y;
          x3 += x;
          y3 += y;
        }

        segments.push({
          type: 'cubic',
          p0: { x, y },
          p1: { x: x1, y: y1 },
          p2: { x: x2, y: y2 },
          p3: { x: x3, y: y3 },
        });
        x = x3;
        y = y3;
      }
    } else if (normalized === 'z') {
      segments.push({ type: 'line', p0: { x, y }, p1: { x: startX, y: startY } });
      x = startX;
      y = startY;
    }
  }

  return segments;
}

function sampleSvgPath(pathData: string): THREE.Vector3[] {
  const svgTranslate = { x: -646.73628, y: -335.58706 };
  const sampled: SvgPoint[] = [];

  for (const segment of parseSvgPath(pathData)) {
    const steps = segment.type === 'cubic' ? 24 : 1;
    for (let i = 0; i < steps; i += 1) {
      const point =
        segment.type === 'cubic'
          ? cubicPoint(segment.p0, segment.p1, segment.p2, segment.p3, i / steps)
          : segment.p0;
      sampled.push({ x: point.x + svgTranslate.x, y: point.y + svgTranslate.y });
    }
  }

  let pixelLength = 0;
  for (let i = 0; i < sampled.length; i += 1) {
    const point = sampled[i];
    const next = sampled[(i + 1) % sampled.length];
    pixelLength += Math.hypot(next.x - point.x, next.y - point.y);
  }

  const bounds = sampled.reduce(
    (acc, point) => ({
      minX: Math.min(acc.minX, point.x),
      maxX: Math.max(acc.maxX, point.x),
      minY: Math.min(acc.minY, point.y),
      maxY: Math.max(acc.maxY, point.y),
    }),
    { minX: Number.POSITIVE_INFINITY, maxX: Number.NEGATIVE_INFINITY, minY: Number.POSITIVE_INFINITY, maxY: Number.NEGATIVE_INFINITY },
  );
  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerY = (bounds.minY + bounds.maxY) / 2;
  const metersPerSvgUnit = 5793 / pixelLength;

  return sampled.map(
    (point) =>
      new THREE.Vector3(
        -(point.x - centerX) * metersPerSvgUnit * METERS_TO_WORLD,
        0,
        -(point.y - centerY) * metersPerSvgUnit * METERS_TO_WORLD,
      ),
  );
}

const trackPoints = sampleSvgPath(monzaSvgPath);

const centerLine = new THREE.CatmullRomCurve3(trackPoints, true, 'catmullrom', 0.28);
const trackWidth = 14 * METERS_TO_WORLD;
const runoffWidth = 19 * METERS_TO_WORLD;
const trackValidityInset = 0.3 * METERS_TO_WORLD;
const carHalfWidth = (4.8 * 0.86) / 2;
const carRearExtent = 4.05 * 0.86;
const carFrontExtent = 7.2 * 0.86;
const sampleCount = 2200;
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

function sampleAtTrackDistance(distanceWorld: number): TrackSample {
  const wrappedDistance = ((distanceWorld % totalTrackLength) + totalTrackLength) % totalTrackLength;
  let sampleIndex = samples.findIndex((sample) => sample.distance >= wrappedDistance);
  if (sampleIndex === -1) {
    sampleIndex = 0;
  }
  return samples[sampleIndex];
}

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

if (ENABLE_TRACK_LAYOUT) {
  scene.add(buildRibbon(runoffWidth, 0x53606a, 0.025));
  scene.add(buildRibbon(trackWidth, 0x23272d, 0.05));
}

function buildLine(offset: number, color: number): THREE.LineLoop {
  const points = samples.map((sample) => sample.point.clone().addScaledVector(sample.normal, offset));
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const material = new THREE.LineBasicMaterial({ color, linewidth: 2 });
  return new THREE.LineLoop(geometry, material);
}

if (ENABLE_TRACK_LAYOUT) {
  scene.add(buildLine(trackWidth / 2 - 1.4, 0xf8f8f8));
  scene.add(buildLine(-trackWidth / 2 + 1.4, 0xf8f8f8));
  scene.add(buildLine(trackWidth / 2 + 5.2, 0xb92127));
  scene.add(buildLine(-trackWidth / 2 - 5.2, 0xb92127));
}

function addStartFinish(): void {
  const finishSample = samples[0];
  const startSample = sampleAtTrackDistance(START_LINE_TO_FINISH_METERS * METERS_TO_WORLD);
  const group = new THREE.Group();
  const finishRotation = Math.atan2(finishSample.tangent.x, finishSample.tangent.z);
  const startRotation = Math.atan2(startSample.tangent.x, startSample.tangent.z);
  const stripeMaterialA = new THREE.MeshBasicMaterial({ color: 0xfafafa });
  const stripeMaterialB = new THREE.MeshBasicMaterial({ color: 0x111111 });
  const startLine = new THREE.Mesh(
    new THREE.BoxGeometry(trackWidth + 1.6, 0.09, 2.8),
    new THREE.MeshBasicMaterial({ color: 0xffffff }),
  );
  startLine.position.copy(startSample.point);
  startLine.position.y = 0.16;
  startLine.rotation.y = startRotation;
  group.add(startLine);

  const cellsAcross = 14;
  const rows = 2;
  const cellWidth = (trackWidth + 1.6) / cellsAcross;
  const cellDepth = 1.8;

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cellsAcross; col += 1) {
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(cellWidth, 0.08, cellDepth),
        (row + col) % 2 === 0 ? stripeMaterialA : stripeMaterialB,
      );
      stripe.position.copy(finishSample.point);
      stripe.position.addScaledVector(finishSample.normal, -trackWidth / 2 - 0.8 + cellWidth / 2 + col * cellWidth);
      stripe.position.addScaledVector(finishSample.tangent, (row - 0.5) * cellDepth);
      stripe.position.y = 0.18;
      stripe.rotation.y = finishRotation;
      group.add(stripe);
    }
  }

  scene.add(group);
}

if (ENABLE_TRACK_LAYOUT) {
  addStartFinish();
}

function addSectorLines(): void {
  const material = new THREE.MeshBasicMaterial({ color: 0xffffff });

  for (const distanceMeters of SECTOR_SPLIT_METERS) {
    const sample = sampleAtTrackDistance(distanceMeters * METERS_TO_WORLD);
    const line = new THREE.Mesh(new THREE.BoxGeometry(trackWidth + 1.2, 0.07, 0.75), material);
    line.position.copy(sample.point);
    line.position.y = 0.17;
    line.rotation.y = Math.atan2(sample.tangent.x, sample.tangent.z);
    scene.add(line);
  }
}

if (ENABLE_TRACK_LAYOUT) {
  addSectorLines();
}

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

function createBrakeBoardTexture(label: string): THREE.CanvasTexture {
  const boardCanvas = document.createElement('canvas');
  boardCanvas.width = 256;
  boardCanvas.height = 256;
  const context = boardCanvas.getContext('2d');

  if (!context) {
    throw new Error('Failed to create brake board texture.');
  }

  context.fillStyle = '#f6f3ea';
  context.fillRect(0, 0, boardCanvas.width, boardCanvas.height);
  context.strokeStyle = '#141820';
  context.lineWidth = 14;
  context.strokeRect(10, 10, boardCanvas.width - 20, boardCanvas.height - 20);
  context.fillStyle = '#151a22';
  context.font = '900 112px Arial, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(label, boardCanvas.width / 2, boardCanvas.height / 2 + 4);

  const texture = new THREE.CanvasTexture(boardCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return texture;
}

const brakeBoardTextures = new Map<string, THREE.CanvasTexture>();

function getBrakeBoardTexture(label: string): THREE.CanvasTexture {
  const existing = brakeBoardTextures.get(label);
  if (existing) {
    return existing;
  }

  const texture = createBrakeBoardTexture(label);
  brakeBoardTextures.set(label, texture);
  return texture;
}

function addBrakeMarkerBoard(entryDistanceMeters: number, markerDistanceMeters: number, side = -1): void {
  const sample = sampleAtTrackDistance((entryDistanceMeters - markerDistanceMeters) * METERS_TO_WORLD);
  const group = new THREE.Group();
  const postMaterial = new THREE.MeshStandardMaterial({ color: 0xd8ddd8, roughness: 0.65 });
  const boardMaterial = new THREE.MeshBasicMaterial({
    map: getBrakeBoardTexture(markerDistanceMeters.toString()),
    side: THREE.DoubleSide,
  });

  const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, 4.2, 0.32), postMaterial);
  post.position.y = 2.1;
  post.castShadow = true;
  group.add(post);

  const board = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 5.2), boardMaterial);
  board.position.y = 5.05;
  group.add(board);

  group.position.copy(sample.point).addScaledVector(sample.normal, side * (trackWidth / 2 + 8.5));
  group.position.y = 0.08;
  group.rotation.y = Math.atan2(-sample.tangent.x, -sample.tangent.z);
  scene.add(group);
}

function addBrakeMarkerBoards(): void {
  const brakingZones = [
    { name: 'Rettifilo', entryMeters: 652, side: -1, boards: [150, 100, 50] },
    { name: 'Roggia', entryMeters: 1787, side: 1, boards: [150, 100, 50] },
    { name: 'Lesmo 1', entryMeters: 2206, side: 1, boards: [100, 50] },
    { name: 'Lesmo 2', entryMeters: 2522, side: 1, boards: [100, 50] },
    { name: 'Ascari', entryMeters: 3621, side: -1, boards: [150, 100, 50] },
    { name: 'Alboreto', entryMeters: 4978, side: -1, boards: [150, 100, 50] },
  ];

  for (const zone of brakingZones) {
    for (const board of zone.boards) {
      addBrakeMarkerBoard(zone.entryMeters, board, zone.side);
    }
  }
}

if (ENABLE_TRACK_LAYOUT) {
  addTrackDressing();
  addBrakeMarkerBoards();
}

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
const testStartPosition = new THREE.Vector3(0, 0, 0);
const testStartHeading = 0;
const startLineDistanceWorld = START_LINE_TO_FINISH_METERS * METERS_TO_WORLD;
const finishLineDistanceWorld = 0;
const sectorLineDistancesWorld = SECTOR_SPLIT_METERS.map((distanceMeters) => distanceMeters * METERS_TO_WORLD);
const trackStartSample = sampleAtTrackDistance(
  (START_LINE_TO_FINISH_METERS - START_GRID_STANDOFF_METERS) * METERS_TO_WORLD,
);

const state = {
  position: ENABLE_TRACK_LAYOUT ? trackStartSample.point.clone().setY(0) : testStartPosition.clone(),
  heading: ENABLE_TRACK_LAYOUT ? Math.atan2(trackStartSample.tangent.x, trackStartSample.tangent.z) : testStartHeading,
  speed: 0,
  lapStartTime: 0,
  bestLap: Number.POSITIVE_INFINITY,
  lastLap: Number.POSITIVE_INFINITY,
  lapStatus: 'neutral' as TimingStatus,
  timerRunning: false,
  lapDistanceTravelled: 0,
  sectorTimes: [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY],
  sectorStatuses: ['neutral', 'neutral', 'neutral'] as [TimingStatus, TimingStatus, TimingStatus],
  nextSectorIndex: 0,
  previousTrackDistance: trackStartSample.distance,
};

const session = {
  driverName: '',
  gameStarted: false,
  leaderboardOpen: false,
  leaderboardOpenedAt: 0,
  lapRecords: [] as LapRecord[],
  globalRecords: [] as GlobalLapRecord[],
  globalStatus: 'OFFLINE',
};

type BrowserAudioWindow = Window &
  typeof globalThis & {
    webkitAudioContext?: typeof AudioContext;
  };

function createDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
  const samplesAmount = 1024;
  const curve = new Float32Array(new ArrayBuffer(samplesAmount * Float32Array.BYTES_PER_ELEMENT));
  const deg = Math.PI / 180;

  for (let i = 0; i < samplesAmount; i += 1) {
    const x = (i * 2) / samplesAmount - 1;
    curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
  }

  return curve;
}

class EngineAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private bodyFilter: BiquadFilterNode | null = null;
  private presenceFilter: BiquadFilterNode | null = null;
  private airFilter: BiquadFilterNode | null = null;
  private airGain: GainNode | null = null;
  private oscillators: OscillatorNode[] = [];
  private started = false;

  async start(): Promise<void> {
    if (!this.context) {
      const AudioContextCtor = window.AudioContext ?? (window as BrowserAudioWindow).webkitAudioContext;
      if (!AudioContextCtor) {
        return;
      }

      this.context = new AudioContextCtor();
      this.master = this.context.createGain();
      this.master.gain.value = 0;

      const shaper = this.context.createWaveShaper();
      shaper.curve = createDistortionCurve(18);
      shaper.oversample = '2x';

      this.bodyFilter = this.context.createBiquadFilter();
      this.bodyFilter.type = 'lowpass';
      this.bodyFilter.frequency.value = 900;
      this.bodyFilter.Q.value = 0.7;

      this.presenceFilter = this.context.createBiquadFilter();
      this.presenceFilter.type = 'peaking';
      this.presenceFilter.frequency.value = 560;
      this.presenceFilter.Q.value = 0.9;
      this.presenceFilter.gain.value = 5;

      this.airFilter = this.context.createBiquadFilter();
      this.airFilter.type = 'highpass';
      this.airFilter.frequency.value = 2400;

      this.airGain = this.context.createGain();
      this.airGain.gain.value = 0;

      const compressor = this.context.createDynamicsCompressor();
      compressor.threshold.value = -21;
      compressor.knee.value = 24;
      compressor.ratio.value = 5;
      compressor.attack.value = 0.006;
      compressor.release.value = 0.16;

      const partials = [
        { multiplier: 0.5, type: 'sawtooth' as OscillatorType, gain: 0.26 },
        { multiplier: 1, type: 'sawtooth' as OscillatorType, gain: 0.48 },
        { multiplier: 1.5, type: 'triangle' as OscillatorType, gain: 0.18 },
        { multiplier: 2, type: 'square' as OscillatorType, gain: 0.07 },
      ];

      for (const partial of partials) {
        const oscillator = this.context.createOscillator();
        const gain = this.context.createGain();
        oscillator.type = partial.type;
        oscillator.frequency.value = 90 * partial.multiplier;
        gain.gain.value = partial.gain;
        oscillator.connect(gain);
        gain.connect(shaper);
        this.oscillators.push(oscillator);
      }

      const noiseBuffer = this.context.createBuffer(1, this.context.sampleRate * 2, this.context.sampleRate);
      const noiseData = noiseBuffer.getChannelData(0);
      for (let i = 0; i < noiseData.length; i += 1) {
        noiseData[i] = Math.random() * 2 - 1;
      }
      const noise = this.context.createBufferSource();
      noise.buffer = noiseBuffer;
      noise.loop = true;
      noise.connect(this.airFilter);
      this.airFilter.connect(this.airGain);
      this.airGain.connect(compressor);

      shaper.connect(this.bodyFilter);
      this.bodyFilter.connect(this.presenceFilter);
      this.presenceFilter.connect(compressor);
      compressor.connect(this.master);
      this.master.connect(this.context.destination);

      for (const oscillator of this.oscillators) {
        oscillator.start();
      }
      noise.start();
    }

    if (this.context.state !== 'running') {
      await this.context.resume();
    }

    this.started = true;
  }

  update(speed: number, throttle: number): void {
    if (
      !this.context ||
      !this.started ||
      !this.master ||
      !this.bodyFilter ||
      !this.presenceFilter ||
      !this.airFilter ||
      !this.airGain
    ) {
      return;
    }

    const now = this.context.currentTime;
    const speedRatio = THREE.MathUtils.clamp(Math.abs(speed) / 94, 0, 1);
    const rpm = 2100 + Math.pow(speedRatio, 1.05) * 10800 + throttle * 550;
    const firingFrequency = (rpm / 60) * 3.6;
    const volume = 0.04 + speedRatio * 0.13 + throttle * 0.025;
    const bodyFrequency = 760 + speedRatio * 2100;
    const presenceFrequency = 360 + speedRatio * 1050;
    const airVolume = Math.max(0, speedRatio - 0.42) * 0.025;

    this.master.gain.setTargetAtTime(volume, now, 0.035);
    this.bodyFilter.frequency.setTargetAtTime(bodyFrequency, now, 0.03);
    this.presenceFilter.frequency.setTargetAtTime(presenceFrequency, now, 0.03);
    this.presenceFilter.gain.setTargetAtTime(5 + speedRatio * 2, now, 0.04);
    this.airFilter.frequency.setTargetAtTime(2600 + speedRatio * 2400, now, 0.04);
    this.airGain.gain.setTargetAtTime(airVolume, now, 0.04);

    this.oscillators.forEach((oscillator, index) => {
      const multipliers = [0.5, 1, 1.5, 2];
      const detunes = [0.997, 1, 1.006, 1.012];
      const multiplier = multipliers[index] ?? 1;
      const detune = detunes[index] ?? 1;
      oscillator.frequency.setTargetAtTime(firingFrequency * multiplier * detune, now, 0.025);
    });
  }
}

const engineAudio = new EngineAudio();

function renderLeaderboard(): void {
  ui.leaderboardDriver.textContent = session.driverName || '--';
  ui.leaderboardRows.innerHTML = '';
  renderGlobalLeaderboard();

  if (session.lapRecords.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-row';
    empty.textContent = 'NO LAPS RECORDED';
    ui.leaderboardRows.append(empty);
    return;
  }

  const bestLap = Math.min(...session.lapRecords.map((record) => record.total));
  const bestSectors = [0, 1, 2].map((sectorIndex) =>
    Math.min(...session.lapRecords.map((record) => record.sectors[sectorIndex])),
  );

  for (const [index, record] of session.lapRecords.entries()) {
    const row = document.createElement('div');
    row.className = 'leaderboard-row';
    const previousRecord = session.lapRecords[index - 1];
    const statuses = [
      'neutral',
      compareLeaderboardTiming(record.total, previousRecord?.total, bestLap),
      compareLeaderboardTiming(record.sectors[0], previousRecord?.sectors[0], bestSectors[0]),
      compareLeaderboardTiming(record.sectors[1], previousRecord?.sectors[1], bestSectors[1]),
      compareLeaderboardTiming(record.sectors[2], previousRecord?.sectors[2], bestSectors[2]),
    ] as TimingStatus[];

    const cells = [
      record.lap.toString(),
      formatTime(record.total),
      formatTime(record.sectors[0]),
      formatTime(record.sectors[1]),
      formatTime(record.sectors[2]),
    ];

    for (const [cellIndex, cellText] of cells.entries()) {
      const cell = document.createElement('span');
      const status = statuses[cellIndex];
      cell.className = status === 'neutral' ? '' : `leaderboard-time timing-${status}`;
      cell.textContent = cellText;
      row.append(cell);
    }

    ui.leaderboardRows.append(row);
  }
}

function renderGlobalLeaderboard(): void {
  ui.globalLeaderboardRows.innerHTML = '';
  ui.globalLeaderboardStatus.textContent = session.globalStatus;

  if (session.globalRecords.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-row';
    empty.textContent = session.globalStatus === 'ONLINE' ? 'NO GLOBAL LAPS YET' : 'GLOBAL LEADERBOARD OFFLINE';
    ui.globalLeaderboardRows.append(empty);
    return;
  }

  const bestLap = Math.min(...session.globalRecords.map((record) => record.total));
  const bestSectors = [0, 1, 2].map((sectorIndex) =>
    Math.min(...session.globalRecords.map((record) => record.sectors[sectorIndex])),
  );

  for (const [index, record] of session.globalRecords.entries()) {
    const row = document.createElement('div');
    row.className = 'leaderboard-row global-row';
    const previousRecord = session.globalRecords[index - 1];
    const statuses = [
      'neutral',
      'neutral',
      compareLeaderboardTiming(record.total, previousRecord?.total, bestLap),
      compareLeaderboardTiming(record.sectors[0], previousRecord?.sectors[0], bestSectors[0]),
      compareLeaderboardTiming(record.sectors[1], previousRecord?.sectors[1], bestSectors[1]),
      compareLeaderboardTiming(record.sectors[2], previousRecord?.sectors[2], bestSectors[2]),
    ] as TimingStatus[];

    const cells = [
      (index + 1).toString(),
      record.driverName,
      formatTime(record.total),
      formatTime(record.sectors[0]),
      formatTime(record.sectors[1]),
      formatTime(record.sectors[2]),
    ];

    for (const [cellIndex, cellText] of cells.entries()) {
      const cell = document.createElement('span');
      const status = statuses[cellIndex];
      cell.className = status === 'neutral' ? '' : `leaderboard-time timing-${status}`;
      cell.textContent = cellText;
      row.append(cell);
    }

    ui.globalLeaderboardRows.append(row);
  }
}

function parseGlobalRecord(record: unknown): GlobalLapRecord | null {
  if (!record || typeof record !== 'object') {
    return null;
  }

  const value = record as Record<string, unknown>;
  const driverName = typeof value.driverName === 'string' ? value.driverName : '';
  const lapMs = Number(value.lapMs);
  const sector1Ms = Number(value.sector1Ms);
  const sector2Ms = Number(value.sector2Ms);
  const sector3Ms = Number(value.sector3Ms);

  if (!driverName || ![lapMs, sector1Ms, sector2Ms, sector3Ms].every(Number.isFinite)) {
    return null;
  }

  return {
    driverName,
    total: lapMs,
    sectors: [sector1Ms, sector2Ms, sector3Ms],
    createdAt: typeof value.createdAt === 'string' ? value.createdAt : undefined,
  };
}

async function refreshGlobalLeaderboard(): Promise<void> {
  session.globalStatus = 'LOADING';
  renderGlobalLeaderboard();

  try {
    const response = await fetch('/api/laps', { headers: { Accept: 'application/json' } });
    if (!response.ok) {
      throw new Error(`Leaderboard request failed: ${response.status}`);
    }

    const payload = (await response.json()) as { records?: unknown[] };
    session.globalRecords = (payload.records ?? []).map(parseGlobalRecord).filter((record): record is GlobalLapRecord => record !== null);
    session.globalStatus = 'ONLINE';
  } catch {
    session.globalRecords = [];
    session.globalStatus = 'OFFLINE';
  }

  renderGlobalLeaderboard();
}

async function submitLapRecord(record: LapRecord): Promise<void> {
  try {
    const response = await fetch('/api/laps', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        driverName: session.driverName,
        lapMs: Math.round(record.total),
        sector1Ms: Math.round(record.sectors[0]),
        sector2Ms: Math.round(record.sectors[1]),
        sector3Ms: Math.round(record.sectors[2]),
      }),
    });

    if (!response.ok) {
      throw new Error(`Lap submit failed: ${response.status}`);
    }

    await refreshGlobalLeaderboard();
  } catch {
    session.globalStatus = 'OFFLINE';
    renderGlobalLeaderboard();
  }
}

function openLeaderboard(): void {
  if (!session.gameStarted || session.leaderboardOpen) {
    return;
  }

  session.leaderboardOpen = true;
  session.leaderboardOpenedAt = performance.now();
  keys.clear();
  renderLeaderboard();
  ui.leaderboardOverlay.classList.remove('hidden');
  void refreshGlobalLeaderboard();
}

function closeLeaderboard(): void {
  if (!session.leaderboardOpen) {
    return;
  }

  const pausedFor = performance.now() - session.leaderboardOpenedAt;
  if (state.timerRunning) {
    state.lapStartTime += pausedFor;
  }

  session.leaderboardOpen = false;
  session.leaderboardOpenedAt = 0;
  keys.clear();
  ui.leaderboardOverlay.classList.add('hidden');
  clock.getDelta();
}

function startGame(driverName: string): void {
  session.driverName = driverName.trim() || 'DRIVER';
  session.gameStarted = true;
  session.leaderboardOpen = false;
  session.leaderboardOpenedAt = 0;
  session.lapRecords = [];
  session.globalRecords = [];
  session.globalStatus = 'LOADING';
  state.bestLap = Number.POSITIVE_INFINITY;
  state.lastLap = Number.POSITIVE_INFINITY;
  state.lapStatus = 'neutral';
  resetCar();
  ui.startOverlay.classList.add('hidden');
  ui.leaderboardOverlay.classList.add('hidden');
  renderLeaderboard();
  void refreshGlobalLeaderboard();
  clock.getDelta();
}

ui.driverForm.addEventListener('submit', (event) => {
  event.preventDefault();
  startGame(ui.driverName.value);
});

ui.closeLeaderboard.addEventListener('click', () => {
  closeLeaderboard();
});

window.addEventListener('keydown', (event) => {
  if (event.code === 'Escape') {
    event.preventDefault();
    if (session.leaderboardOpen) {
      closeLeaderboard();
    } else {
      openLeaderboard();
    }
    return;
  }

  if (!session.gameStarted || session.leaderboardOpen) {
    return;
  }

  if (['Space', 'ShiftLeft', 'ShiftRight', 'ArrowLeft', 'ArrowRight', 'KeyR'].includes(event.code)) {
    event.preventDefault();
  }
  if (['Space', 'ShiftLeft', 'ShiftRight', 'ArrowLeft', 'ArrowRight'].includes(event.code)) {
    void engineAudio.start();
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
  state.position.copy(ENABLE_TRACK_LAYOUT ? trackStartSample.point : testStartPosition).setY(0);
  state.heading = ENABLE_TRACK_LAYOUT ? Math.atan2(trackStartSample.tangent.x, trackStartSample.tangent.z) : testStartHeading;
  state.speed = 0;
  state.timerRunning = false;
  state.lapDistanceTravelled = 0;
  state.sectorTimes = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY];
  state.sectorStatuses = ['neutral', 'neutral', 'neutral'];
  state.nextSectorIndex = 0;
  state.previousTrackDistance = ENABLE_TRACK_LAYOUT ? trackStartSample.distance : 0;
  state.lapStartTime = 0;
  state.lapStatus = 'neutral';
  state.lastLap = Number.POSITIVE_INFINITY;
}

function nearestTrackSample(position: THREE.Vector3): { sample: TrackSample; lateral: number; progress: number; distance: number } {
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
  return { sample: best, lateral, progress, distance: best.distance };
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

function bestSectorTime(index: number): number {
  return Math.min(...session.lapRecords.map((record) => record.sectors[index]).filter(Number.isFinite));
}

function previousLapRecord(): LapRecord | undefined {
  return session.lapRecords[session.lapRecords.length - 1];
}

function compareTiming(value: number, previousValue: number | undefined, bestValue: number): TimingStatus {
  if (!Number.isFinite(value)) {
    return 'neutral';
  }

  if (!Number.isFinite(bestValue)) {
    return 'purple';
  }

  if (value < bestValue) {
    return 'purple';
  }

  if (previousValue !== undefined && Number.isFinite(previousValue) && value < previousValue) {
    return 'green';
  }

  return 'yellow';
}

function compareLeaderboardTiming(value: number, previousValue: number | undefined, bestValue: number): TimingStatus {
  if (!Number.isFinite(value)) {
    return 'neutral';
  }

  if (Number.isFinite(bestValue) && Math.abs(value - bestValue) < 0.5) {
    return 'purple';
  }

  if (previousValue !== undefined && Number.isFinite(previousValue) && value < previousValue) {
    return 'green';
  }

  return 'yellow';
}

function applyTimingStatus(element: HTMLElement, status: TimingStatus): void {
  const target = element.closest<HTMLElement>('.timing-card') ?? element;
  target.classList.remove('timing-yellow', 'timing-green', 'timing-purple');
  if (status !== 'neutral') {
    target.classList.add(`timing-${status}`);
  }
}

function getAccelerationForce(speed: number): number {
  const forwardSpeed = Math.max(0, speed);
  const topSpeed = 94;
  const speedRatio = THREE.MathUtils.clamp(forwardSpeed / topSpeed, 0, 1);
  const aeroLimit = Math.max(0, 1 - speedRatio ** 2.4);
  const tractionLimit = THREE.MathUtils.lerp(10, 18, THREE.MathUtils.smoothstep(forwardSpeed, 0, 34));
  const powerLimited = 72 * aeroLimit + 4;
  return Math.min(tractionLimit, powerLimited);
}

function getBrakingForce(speed: number): number {
  const speedAbs = Math.abs(speed);
  const speedRatio = THREE.MathUtils.clamp(speedAbs / 94, 0, 1);
  return 14 + 30 * speedRatio ** 0.9;
}

function forwardTrackDelta(previousDistance: number, currentDistance: number): number {
  return ((currentDistance - previousDistance) % totalTrackLength + totalTrackLength) % totalTrackLength;
}

function crossedTrackDistanceForward(previousDistance: number, currentDistance: number, lineDistance: number): boolean {
  const delta = forwardTrackDelta(previousDistance, currentDistance);
  if (delta <= 0 || delta > MAX_TRACK_CROSSING_DELTA) {
    return false;
  }

  const lineAhead = ((lineDistance - previousDistance) % totalTrackLength + totalTrackLength) % totalTrackLength;
  return lineAhead > 0 && lineAhead <= delta;
}

function invalidateCurrentLap(): void {
  state.timerRunning = false;
  state.lapStartTime = 0;
  state.lapDistanceTravelled = 0;
  state.sectorTimes = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY];
  state.sectorStatuses = ['neutral', 'neutral', 'neutral'];
  state.lapStatus = 'neutral';
  state.nextSectorIndex = 0;
}

function isCarFullyOffTrack(position: THREE.Vector3, heading: number): boolean {
  const sin = Math.sin(heading);
  const cos = Math.cos(heading);
  const footprintPoints = [
    { x: -carHalfWidth, z: carFrontExtent },
    { x: carHalfWidth, z: carFrontExtent },
    { x: -carHalfWidth, z: -carRearExtent },
    { x: carHalfWidth, z: -carRearExtent },
    { x: 0, z: carFrontExtent },
    { x: 0, z: -carRearExtent },
    { x: -carHalfWidth, z: 0 },
    { x: carHalfWidth, z: 0 },
    { x: 0, z: 0 },
  ];

  for (const point of footprintPoints) {
    temp.set(position.x + point.x * cos + point.z * sin, 0, position.z - point.x * sin + point.z * cos);
    if (Math.abs(nearestTrackSample(temp).lateral) <= trackWidth / 2 - trackValidityInset) {
      return false;
    }
  }

  return true;
}

function updateDriving(dt: number): void {
  const throttle = keys.has('Space') ? 1 : 0;
  const brake = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 1 : 0;
  const steer = (keys.has('ArrowLeft') ? 1 : 0) - (keys.has('ArrowRight') ? 1 : 0);
  const track = ENABLE_TRACK_LAYOUT ? nearestTrackSample(state.position) : null;
  const offTrackAmount = track ? Math.max(0, Math.abs(track.lateral) - trackWidth / 2) : 0;
  const onRunoff = track ? offTrackAmount > 0 && Math.abs(track.lateral) < runoffWidth / 2 : false;
  const offCircuit = track ? Math.abs(track.lateral) >= runoffWidth / 2 : false;

  const surfaceGrip = ENABLE_TRACK_LAYOUT && offCircuit ? 0.34 : ENABLE_TRACK_LAYOUT && onRunoff ? 0.62 : 1;
  const acceleration = getAccelerationForce(state.speed) * surfaceGrip;
  const braking = getBrakingForce(state.speed) * surfaceGrip;
  const drag = 0.026 + Math.abs(state.speed) * 0.0005;
  const rolling = state.speed > 0 ? 1.2 : 2.5;

  state.speed += throttle * acceleration * dt;
  state.speed -= brake * braking * dt;
  state.speed -= Math.sign(state.speed) * Math.min(Math.abs(state.speed), (rolling + Math.abs(state.speed) * drag) * dt);

  if (ENABLE_TRACK_LAYOUT && offCircuit) {
    state.speed *= Math.pow(0.44, dt);
  } else if (ENABLE_TRACK_LAYOUT && onRunoff) {
    state.speed *= Math.pow(0.72, dt);
  }

  state.speed = THREE.MathUtils.clamp(state.speed, -16, 94);

  const speedAbs = Math.abs(state.speed);
  const understeer = 1 / (1 + speedAbs * speedAbs * 0.00145);
  const lowSpeedAssist = THREE.MathUtils.smoothstep(speedAbs, 0, 18);
  const steerAuthority = 1.65 * understeer + 0.55 * lowSpeedAssist;
  const canSteer = speedAbs > 0.7;
  if (canSteer) {
    state.heading += steer * steerAuthority * Math.sign(state.speed) * dt;
  }

  temp.set(Math.sin(state.heading), 0, Math.cos(state.heading));
  state.position.addScaledVector(temp, state.speed * METERS_TO_WORLD * dt);

  car.position.copy(state.position).setY(0.16);
  car.rotation.set(0, state.heading, 0);

  const now = performance.now();
  let currentTrack = track;
  if (ENABLE_TRACK_LAYOUT) {
    currentTrack = nearestTrackSample(state.position);
    if (state.speed > 0) {
      const crossedStart = crossedTrackDistanceForward(state.previousTrackDistance, currentTrack.distance, startLineDistanceWorld);
      const crossedFinish = crossedTrackDistanceForward(state.previousTrackDistance, currentTrack.distance, finishLineDistanceWorld);
      const frameTrackDelta = forwardTrackDelta(state.previousTrackDistance, currentTrack.distance);
      const finishDistanceFromStart = totalTrackLength - startLineDistanceWorld;
      const canCompleteLap =
        state.nextSectorIndex >= 2 &&
        frameTrackDelta <= MAX_TRACK_CROSSING_DELTA &&
        state.lapDistanceTravelled + frameTrackDelta >= finishDistanceFromStart - FINISH_COMPLETION_TOLERANCE;
      const fullyOffTrack = state.timerRunning && isCarFullyOffTrack(state.position, state.heading);

      if (!state.timerRunning && crossedStart) {
        state.timerRunning = true;
        state.lapStartTime = now;
        state.lapDistanceTravelled = 0;
        state.sectorTimes = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY];
        state.sectorStatuses = ['neutral', 'neutral', 'neutral'];
        state.lapStatus = 'neutral';
        state.lastLap = Number.POSITIVE_INFINITY;
        state.nextSectorIndex = 0;
      } else if (state.timerRunning && fullyOffTrack) {
        invalidateCurrentLap();
      } else if (state.timerRunning && crossedFinish && canCompleteLap) {
        const lap = now - state.lapStartTime;
        if (lap > 1000) {
          const previousRecord = previousLapRecord();
          const sectorTimes: [number, number, number] = [
            state.sectorTimes[0],
            state.sectorTimes[1],
            lap - state.sectorTimes[0] - state.sectorTimes[1],
          ];
          if (state.nextSectorIndex >= 2) {
            state.sectorTimes[2] = sectorTimes[2];
            state.sectorStatuses[2] = compareTiming(sectorTimes[2], previousRecord?.sectors[2], bestSectorTime(2));
          }
          state.lastLap = lap;
          state.lapStatus = compareTiming(lap, previousRecord?.total, state.bestLap);
          state.bestLap = Math.min(state.bestLap, lap);
          const lapRecord = {
            lap: session.lapRecords.length + 1,
            sectors: sectorTimes,
            total: lap,
          };
          session.lapRecords.push(lapRecord);
          renderLeaderboard();
          void submitLapRecord(lapRecord);
        }
        state.timerRunning = false;
        state.lapStartTime = 0;
      }

      if (state.timerRunning && state.nextSectorIndex < sectorLineDistancesWorld.length) {
        const sectorLineDistance = sectorLineDistancesWorld[state.nextSectorIndex];
        const crossedSector = crossedTrackDistanceForward(state.previousTrackDistance, currentTrack.distance, sectorLineDistance);
        if (crossedSector) {
          const previousRecord = previousLapRecord();
          if (state.nextSectorIndex === 0) {
            state.sectorTimes[0] = now - state.lapStartTime;
            state.sectorStatuses[0] = compareTiming(state.sectorTimes[0], previousRecord?.sectors[0], bestSectorTime(0));
          } else {
            state.sectorTimes[1] = now - state.lapStartTime - state.sectorTimes[0];
            state.sectorStatuses[1] = compareTiming(state.sectorTimes[1], previousRecord?.sectors[1], bestSectorTime(1));
          }
          state.nextSectorIndex += 1;
        }
      }

      if (state.timerRunning && frameTrackDelta <= MAX_TRACK_CROSSING_DELTA) {
        state.lapDistanceTravelled += frameTrackDelta;
      }
    }
    state.previousTrackDistance = currentTrack.distance;
  }

  const surface = ENABLE_TRACK_LAYOUT ? (offCircuit ? 'GRASS' : onRunoff ? 'RUNOFF' : 'TRACK') : 'TEST PAD';
  hud.surface.textContent = surface;
  hud.lapTime.textContent = state.timerRunning
    ? formatTime(now - state.lapStartTime)
    : Number.isFinite(state.lastLap)
      ? formatTime(state.lastLap)
      : '0:00.000';
  hud.bestTime.textContent = formatTime(state.bestLap);
  hud.speed.textContent = Math.max(0, Math.round(state.speed * 3.6)).toString();
  hud.sector1Time.textContent = formatTime(state.sectorTimes[0]);
  hud.sector2Time.textContent = formatTime(state.sectorTimes[1]);
  hud.sector3Time.textContent = formatTime(state.sectorTimes[2]);
  applyTimingStatus(hud.lapTime, state.timerRunning ? 'neutral' : state.lapStatus);
  applyTimingStatus(hud.sector1Time, state.sectorStatuses[0]);
  applyTimingStatus(hud.sector2Time, state.sectorStatuses[1]);
  applyTimingStatus(hud.sector3Time, state.sectorStatuses[2]);
  engineAudio.update(state.speed, throttle);
}

function updateCamera(dt: number): void {
  const forward = temp.set(Math.sin(state.heading), 0, Math.cos(state.heading)).normalize();
  const target = temp2.copy(state.position).addScaledVector(forward, 8);
  target.y = 1.8;

  const desired = state.position
    .clone()
    .addScaledVector(forward, -14 - Math.min(12, state.speed * 0.08))
    .addScaledVector(worldUp, 7 + Math.min(4, state.speed * 0.035));

  camera.position.lerp(desired, 1 - Math.pow(0.00002, dt));
  camera.lookAt(target);
}

function animate(): void {
  const dt = Math.min(clock.getDelta(), 0.033);
  if (session.gameStarted && !session.leaderboardOpen) {
    updateDriving(dt);
  }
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
