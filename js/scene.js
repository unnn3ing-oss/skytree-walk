// Turn the exported buffer into three.js objects: merged meshes, instanced props in tiles, sky and sun.
import * as THREE from 'three';
import { view } from './load.js';
import { facadeMaterial } from './facade.js';

const TILE = 200, PROP_RANGE = 350;
const ROUGH = { water: 0.12, tower_glass: 0.06, skytree: 0.45 }, METAL = { tower_glass: 0.75, skytree: 0.15 };

export function buildScene({ manifest, buffer, atlas, rooms }) {
  const root = new THREE.Group(), props = [], materials = new Map(), geometries = new Map();
  const facade = facadeMaterial({ atlas, rooms, styles: view(buffer, manifest.styles), layout: manifest.layout });
  const materialFor = name => {
    if (name === 'facade') return facade;
    if (!materials.has(name)) materials.set(name, new THREE.MeshStandardMaterial({
      color: new THREE.Color(...manifest.colors[name]), roughness: ROUGH[name] ?? 0.82, metalness: METAL[name] ?? 0,
      flatShading: true, side: THREE.DoubleSide }));
    return materials.get(name);
  };
  const geometryFor = part => {
    const key = part.position.offset;
    if (!geometries.has(key)) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(view(buffer, part.position), 3));
      g.setIndex(new THREE.BufferAttribute(view(buffer, part.index), 1));
      if (part.cell) {
        g.setAttribute('cell', new THREE.BufferAttribute(view(buffer, part.cell), 2));
        g.setAttribute('style', new THREE.BufferAttribute(view(buffer, part.style), 1));
      }
      // bounds in the stored (quantised) units; the object transform turns them into metres
      g.boundingBox = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(65535, 65535, 65535));
      g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
      geometries.set(key, g);
    }
    return geometries.get(key);
  };

  const matrix = new THREE.Matrix4(), unpack = new THREE.Matrix4(), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (const part of manifest.meshes) {
    const geometry = geometryFor(part), material = materialFor(part.material);
    unpack.compose(new THREE.Vector3(...part.offset), new THREE.Quaternion(), new THREE.Vector3(...part.scale));
    if (!part.instances) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(...part.offset);
      mesh.scale.set(...part.scale);
      mesh.castShadow = part.name !== 'terrain' && part.material !== 'water';
      mesh.receiveShadow = true;
      root.add(mesh);
      continue;
    }
    const rows = view(buffer, part.instances), tiles = new Map();
    for (let i = 0; i < rows.length; i += 7) {
      const key = `${Math.floor(rows[i] / TILE)},${Math.floor(rows[i + 2] / TILE)}`;
      if (!tiles.has(key)) tiles.set(key, []);
      tiles.get(key).push(i);
    }
    for (const list of tiles.values()) {
      const mesh = new THREE.InstancedMesh(geometry, material, list.length);
      list.forEach((i, n) => {
        matrix.compose(new THREE.Vector3(rows[i], rows[i + 1], rows[i + 2]), turn.setFromAxisAngle(up, rows[i + 3]),
                       new THREE.Vector3(rows[i + 4], rows[i + 5], rows[i + 6]));
        mesh.setMatrixAt(n, matrix.multiply(unpack));
      });
      mesh.computeBoundingSphere();
      mesh.castShadow = mesh.receiveShadow = true;
      if (part.name.startsWith('st_') || part.name.startsWith('prop_')) props.push(mesh);
      root.add(mesh);
    }
  }
  // street furniture far from the walker is too small to see
  const update = eye => { for (const m of props) m.visible = m.boundingSphere.center.distanceTo(eye) < PROP_RANGE + m.boundingSphere.radius; };
  return { root, update };
}

export function addSky(renderer, scene, sun, shadows) {
  const sky = new THREE.Mesh(new THREE.SphereGeometry(4000, 24, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 d; void main() { d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 d; void main() {
      gl_FragColor = vec4(mix(vec3(0.55, 0.64, 0.76), vec3(0.16, 0.30, 0.58), pow(clamp(d.y, 0.0, 1.0), 0.55)), 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  }));
  const around = new THREE.Scene();
  around.add(sky.clone());
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(around, 0, 1, 5000).texture;
  scene.environmentIntensity = 0.55;
  scene.add(sky, new THREE.HemisphereLight(0xa8c2ea, 0x55504a, 0.25));
  const el = sun.elevation_deg * Math.PI / 180, az = sun.azimuth_deg * Math.PI / 180;   // clockwise from north (-z)
  const toSun = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  const light = new THREE.DirectionalLight(0xffe8c8, 3.4);
  if (shadows) {
    light.castShadow = true;
    light.shadow.mapSize.set(2048, 2048);
    Object.assign(light.shadow.camera, { left: -120, right: 120, top: 120, bottom: -120, near: 1, far: 1500 });
    light.shadow.bias = -0.0004;
    light.shadow.normalBias = 0.4;
  }
  scene.add(light, light.target);
  return eye => {                                    // the sun and its shadow box travel with the walker
    sky.position.copy(eye);
    light.target.position.copy(eye);
    light.position.copy(eye).addScaledVector(toSun, 700);
  };
}
