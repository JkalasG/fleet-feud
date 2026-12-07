import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

// 1. ESCENA, CÁMARA Y RENDERER
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1622);
scene.fog = new THREE.FogExp2(0x0b1622, 0.015);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 200);
camera.position.set(0, 18, 22);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ReinhardToneMapping;
document.body.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2.2; // Evita que la cámara baje del nivel del agua

// 2. POST-PROCESADO (BLOOM PARA LAVA Y BIOLUMINISCENCIA)
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));

const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.85, // Intensidad del brillo
  0.4,  // Radio
  0.85  // Umbral (solo brilla lo emisivo)
);
// ?bt=0.2 baja el umbral del bloom para ver el efecto (con 0,85 la lava no llega a activarlo).
const bloomThreshold = new URLSearchParams(location.search).get('bt');
if (bloomThreshold !== null) bloomPass.threshold = Number(bloomThreshold);
composer.addPass(bloomPass);
// ?out=1 añade el paso final de color (tono y sRGB), que el código original no trae.
if (new URLSearchParams(location.search).get('out') === '1') composer.addPass(new OutputPass());

// 3. ILUMINACIÓN ATMOSFÉRICA
const ambientLight = new THREE.AmbientLight(0x2a4d69, 1.4);
scene.add(ambientLight);

const dirLight = new THREE.DirectionalLight(0x7cc6fe, 1.5);
dirLight.position.set(15, 25, 10);
scene.add(dirLight);

// Luz cálida puntual desde los volcanes
const lavaLightLeft = new THREE.PointLight(0xff4500, 35, 30);
lavaLightLeft.position.set(-14, 6, -8);
scene.add(lavaLightLeft);

const lavaLightRight = new THREE.PointLight(0xff4500, 35, 30);
lavaLightRight.position.set(14, 6, -8);
scene.add(lavaLightRight);

// 4. OCÉANO Y CUADRÍCULA INTEGRADA (12x12)
const GRID_SIZE = 12;
const CELL_SIZE = 1.2;
const BOARD_WIDTH = GRID_SIZE * CELL_SIZE;

// Plano base del mar
const oceanGeo = new THREE.PlaneGeometry(140, 140);
const oceanMat = new THREE.MeshStandardMaterial({
  color: 0x0d3b4c,
  roughness: 0.35,
  metalness: 0.1,
  flatShading: true,
});
const ocean = new THREE.Mesh(oceanGeo, oceanMat);
ocean.rotation.x = -Math.PI / 2;
scene.add(ocean);

// Cuadrícula proyectada directamente sobre el agua
const gridHelper = new THREE.GridHelper(BOARD_WIDTH, GRID_SIZE, 0x38f2e6, 0x38f2e6);
gridHelper.position.y = 0.02;
gridHelper.material.transparent = true;
gridHelper.material.opacity = 0.32;
scene.add(gridHelper);

// Plano invisible para detectar clics/hover con Raycaster
const hitPlane = new THREE.Mesh(
  new THREE.PlaneGeometry(BOARD_WIDTH, BOARD_WIDTH),
  new THREE.MeshBasicMaterial({ visible: false })
);
hitPlane.rotation.x = -Math.PI / 2;
hitPlane.position.y = 0.03;
scene.add(hitPlane);

// Cursor visual que resalta la casilla activa
const hoverCursor = new THREE.Mesh(
  new THREE.PlaneGeometry(CELL_SIZE * 0.94, CELL_SIZE * 0.94),
  new THREE.MeshBasicMaterial({
    color: 0x4ef5ea,
    transparent: true,
    opacity: 0.35,
    side: THREE.DoubleSide,
  })
);
hoverCursor.rotation.x = -Math.PI / 2;
hoverCursor.position.y = 0.04;
hoverCursor.visible = false;
scene.add(hoverCursor);

// 5. GENERADORES PROCEDURALES LOW-POLY

// A) Bloques de roca perimetrales + antorchas en las 4 esquinas
const rockMat = new THREE.MeshStandardMaterial({ color: 0x3b4248, flatShading: true });
const lavaGlowMat = new THREE.MeshStandardMaterial({
  color: 0xff5500,
  emissive: 0xff3300,
  emissiveIntensity: 2.2,
  flatShading: true,
});

function buildNaturalBorder() {
  const borderGroup = new THREE.Group();
  const half = BOARD_WIDTH / 2 + CELL_SIZE * 0.65;

  for (let i = 0; i < GRID_SIZE; i++) {
    const offset = -BOARD_WIDTH / 2 + CELL_SIZE / 2 + i * CELL_SIZE;
    const positions = [
      [offset, -half], // Norte
      [offset, half],  // Sur
      [-half, offset], // Oeste
      [half, offset],  // Este
    ];

    positions.forEach(([x, z]) => {
      const stone = new THREE.Mesh(
        new THREE.BoxGeometry(CELL_SIZE * 0.88, 0.45, CELL_SIZE * 0.88),
        rockMat
      );
      stone.position.set(x, 0.15, z);
      stone.rotation.y = (Math.random() - 0.5) * 0.15;
      borderGroup.add(stone);
    });
  }

  // 4 Pilares con fuego en las esquinas
  const corners = [
    [-half, -half],
    [half, -half],
    [-half, half],
    [half, half],
  ];

  corners.forEach(([x, z]) => {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 1.1, 6), rockMat);
    pillar.position.set(x, 0.45, z);
    borderGroup.add(pillar);

    const flame = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), lavaGlowMat);
    flame.position.set(x, 1.15, z);
    borderGroup.add(flame);
  });

  scene.add(borderGroup);
}
buildNaturalBorder();

// B) Isla con anillo bioluminiscente
const sandMat = new THREE.MeshStandardMaterial({ color: 0xd9b382, flatShading: true });
const bioFoamMat = new THREE.MeshBasicMaterial({
  color: 0x3ef7e8,
  transparent: true,
  opacity: 0.75,
});

function createBioIsland(x, z, radius = 2.2) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);

  // Base de arena
  const sand = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.85, radius, 0.35, 7), sandMat);
  sand.position.y = 0.15;
  group.add(sand);

  // Roca central facetada
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(radius * 0.55, 0), rockMat);
  rock.position.y = 0.65;
  rock.scale.set(1, 1.3, 1);
  group.add(rock);

  // Anillo plano de espuma bioluminiscente
  const ring = new THREE.Mesh(new THREE.RingGeometry(radius * 1.05, radius * 1.25, 16), bioFoamMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  group.add(ring);

  scene.add(group);
  return ring;
}

const foamRings = [
  createBioIsland(-11, 6, 2.0),
  createBioIsland(11, -3, 1.8),
  createBioIsland(0, -12, 2.1),
  createBioIsland(6, 12, 2.3),
];

// C) Volcán con río de lava emisiva
function createVolcano(x, z, scale = 1) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.scale.setScalar(scale);

  // Montaña volcánica
  const mountain = new THREE.Mesh(new THREE.ConeGeometry(5.5, 8.5, 7, 1, true), rockMat);
  mountain.position.y = 4.0;
  group.add(mountain);

  // Cráter de lava
  const crater = new THREE.Mesh(new THREE.CircleGeometry(1.5, 7), lavaGlowMat);
  crater.rotation.x = -Math.PI / 2;
  crater.position.y = 7.8;
  group.add(crater);

  // Río de lava cayendo por la ladera
  const river = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 8.2), lavaGlowMat);
  river.position.set(0, 4.0, 2.75);
  river.rotation.x = -0.58;
  group.add(river);

  scene.add(group);
}

createVolcano(-14, -10, 1.2);
createVolcano(14, -10, 1.15);

// 6. INTERACCIÓN CON EL TABLERO (RAYCASTER)
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

window.addEventListener('pointermove', (event) => {
  pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(event.clientY / window.innerHeight) * 2 + 1;

  raycaster.setFromCamera(pointer, camera);
  const intersects = raycaster.intersectObject(hitPlane);

  if (intersects.length > 0) {
    const point = intersects[0].point;
    const col = Math.floor((point.x + BOARD_WIDTH / 2) / CELL_SIZE);
    const row = Math.floor((point.z + BOARD_WIDTH / 2) / CELL_SIZE);

    if (col >= 0 && col < GRID_SIZE && row >= 0 && row < GRID_SIZE) {
      hoverCursor.visible = true;
      hoverCursor.position.x = -BOARD_WIDTH / 2 + CELL_SIZE / 2 + col * CELL_SIZE;
      hoverCursor.position.z = -BOARD_WIDTH / 2 + CELL_SIZE / 2 + row * CELL_SIZE;
      return;
    }
  }
  hoverCursor.visible = false;
});

// 7. LOOP DE ANIMACIÓN
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const elapsed = clock.getElapsedTime();

  // Pulso sutil en la espuma bioluminiscente y en la luz de la lava
  foamRings.forEach((ring, idx) => {
    const pulse = 1 + Math.sin(elapsed * 2 + idx) * 0.04;
    ring.scale.set(pulse, pulse, 1);
  });

  lavaLightLeft.intensity = 32 + Math.sin(elapsed * 5) * 5;
  lavaLightRight.intensity = 32 + Math.cos(elapsed * 4.5) * 5;

  controls.update();
  composer.render(); // Renderiza usando el EffectComposer con Bloom
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});

animate();
