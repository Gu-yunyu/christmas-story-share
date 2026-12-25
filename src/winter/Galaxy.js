import * as THREE from 'three';
import { smooth } from './score.js';
import { projectChart, skyDirections } from './returnPath.js';

export const GALAXY_WIDTH_RATIO = .86;
export const GALAXY_INCLINATION = 55 * Math.PI / 180;
export const GALAXY_ANGULAR_SPEED = 4 * Math.PI / 180;

export function galaxyTimeline(elapsed, calm = false) {
  const time = Math.max(0, Number(elapsed) || 0);
  return {
    visible: time >= 2.5 && time < 8,
    nebula: smooth(2.5, 3.5, time),
    core: smooth(3.5, 4.8, time),
    arms: smooth(4.8, 5.5, time),
    opacity: (1 - smooth(6.65, 8, time)) * (calm ? .68 : 1),
    rotation: calm ? 0 : Math.max(0, Math.min(1.15, time - 5.5)) * GALAXY_ANGULAR_SPEED,
  };
}

export function constellationGap(bounds, width) {
  if (!Array.isArray(bounds) || bounds.length !== 2 || !bounds.every(Boolean) || !(width > 0)) return null;
  const [left, right] = [...bounds].sort((a, b) => a.x - b.x);
  const edgeLeft = left.x + left.width / 2;
  const edgeRight = right.x - right.width / 2;
  if (!(edgeRight > edgeLeft)) return null;
  return {
    x: (edgeLeft + edgeRight) / (2 * width),
    y: (left.y + right.y) / 2,
    width: (edgeRight - edgeLeft) * GALAXY_WIDTH_RATIO / width,
  };
}

function random(seed) {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return value - Math.floor(value);
}

function createGeometry(count) {
  const positions = new Float32Array(count * 3);
  const arms = new Float32Array(count);
  const seeds = new Float32Array(count);
  const sizes = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const seed = random(i + .17);
    const nucleus = i % 32 === 0;
    const arm = nucleus ? 4.0 : i % 7 < 5 ? i % 2 : 2 + random(i + 51) * 1.45;
    const radius = nucleus
      ? Math.pow(random(i + 7), 1.4) * .13
      : Math.pow(random(i + 7), .68);
    const angle = seed * Math.PI * 2;
    positions[i * 3] = Math.cos(angle) * radius;
    positions[i * 3 + 1] = Math.sin(angle) * radius;
    positions[i * 3 + 2] = (random(i + 119) - .5) * (.025 + radius * .095);
    arms[i] = arm;
    seeds[i] = seed;
    sizes[i] = .28 + Math.pow(random(i + 881), 2) * 1.4;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aArm', new THREE.BufferAttribute(arms, 1));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.2);
  return geometry;
}

const vertexShader = `
  attribute float aArm, aSeed, aSize;
  uniform float uTime, uNebula, uArms, uPixelWidth;
  uniform float uCore, uOpacity;
  varying float vSeed, vCore, vArm, vDust;
  varying vec2 vPlane;
  void main() {
    float arm = aArm;
    float radius = length(position.xy);
    float angle = atan(position.y, position.x);
    if (arm < 2.0) {
      float direction = arm < .5 ? 1.0 : -1.0;
      float twist = radius * 5.1 + direction * .12 * sin(radius * 15.0 + aSeed * 9.0);
      angle = angle + twist;
    }
    vec2 p = vec2(cos(angle), sin(angle)) * radius;
    float flutter = .016 * sin(aSeed * 118.0 + uTime * .37) * radius;
    p *= 1.0 + flutter;
    // Keep the silver/champagne core compact enough to remain a bright
    // nucleus, leaving the two curved arms visible around it.
    float core = exp(-radius * radius * 52.0);
    float arms = arm < 2.0 ? 1.0 : arm >= 3.5 ? 1.2 : .18;
    vec3 pos = vec3(p, position.z + .018 * sin(aSeed * 74.0 + uTime * .18));
    vec4 view = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * view;
    float reveal = arm < 2.0 ? uArms : arm >= 3.5 ? uCore : uNebula;
    float brightness = mix(.34, 1.0, arms) * reveal;
    vSeed = aSeed;
    vCore = max(core, arm >= 3.5 ? 1.0 : 0.0);
    vArm = arms;
    vDust = arm >= 2.0 && arm < 3.5 ? 1.0 : 0.0;
    vPlane = p;
    gl_PointSize = max(1.0, uPixelWidth * aSize * (.0012 + brightness * .004) / max(.25, -view.z * .075));
    gl_PointSize = min(gl_PointSize, 6.0);
  }`;

const fragmentShader = `
  uniform float uTime, uCore, uNebula, uArms, uOpacity, uCalm;
  varying float vSeed, vCore, vArm, vDust;
  varying vec2 vPlane;
  void main() {
    vec2 point = gl_PointCoord - .5;
    float circle = 1.0 - smoothstep(.17, .5, length(point));
    if (circle < .01) discard;
    float radial = length(vPlane);
    float band = smoothstep(.42, .77, abs(vPlane.y + .11 * sin(vPlane.x * 14.0 + vSeed * 6.0)));
    float dust = vDust * band;
    vec3 blue = vec3(.38, .72, 1.0);
    vec3 violet = vec3(.75, .49, 1.0);
    vec3 champagne = vec3(1.0, .78, .43);
    vec3 silver = vec3(.88, .95, 1.0);
    float arm = .5 + .5 * sin(vSeed * 8.0 + radial * 5.0);
    vec3 color = mix(blue, violet, arm);
    color = mix(color, mix(champagne, silver, .55 + .45 * sin(vSeed * 17.0)), vCore * uCore);
    float twinkle = .71 + .29 * sin(uTime * (uCalm > .5 ? .5 : 1.8) + vSeed * 42.0);
    float armLight = uArms * vArm * .78;
    float nucleus = uCore * vCore * 1.05;
    float density = vDust > .5 ? uNebula * .27 : armLight + nucleus;
    float outerFade = 1.0 - smoothstep(.79, 1.0, radial) * .56;
    float alpha = circle * density * twinkle * uOpacity * outerFade * (1.0 - dust * .42);
    float glow = 1.0 + vCore * uCore * 1.45;
    gl_FragColor = vec4(color * glow, alpha);
  }`;

export function createGalaxy(scene, { mobile = false, calm = false } = {}) {
  const count = mobile ? 15_000 : 40_000;
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uNebula: { value: 0 }, uCore: { value: 0 }, uArms: { value: 0 },
      uOpacity: { value: 0 }, uPixelWidth: { value: 1 }, uCalm: { value: calm ? 1 : 0 },
    },
    vertexShader, fragmentShader,
    transparent: true, depthWrite: false, depthTest: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(createGeometry(count), material);
  points.name = 'Secret spiral galaxy';
  points.visible = false;
  points.frustumCulled = false;
  const frame = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const diskNormal = new THREE.Vector3(0, 0, 1);
  const diskTilt = new THREE.Vector3(0, 1, 0);
  const quaternion = new THREE.Quaternion();
  let ratio = NaN, chart;
  scene.add(points);

  function update(s, camera, width, height) {
    const effect = s.voiceEffect;
    const state = effect?.effect === 'stars' ? galaxyTimeline(effect.elapsed, calm) : null;
    points.visible = !!state?.visible;
    if (!points.visible) return;
    if (ratio !== width / height) {
      ratio = width / height;
      chart = skyDirections(ratio);
    }
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    // Celestial delays its clickable boxes until both outlines finish waking.
    // The galaxy needs their exact chart projection from its first faint cloud.
    const bounds = projectChart(chart, camera, width, height);
    const gap = constellationGap(bounds, width);
    if (!gap) { points.visible = false; return; }
    const x = gap.x * 2 - 1;
    const y = 1 - 2 * gap.y / height;
    camera.updateMatrixWorld();
    direction.set(x, y, .5).unproject(camera).sub(camera.position).normalize();
    camera.getWorldDirection(forward);
    const depth = 18;
    const distance = depth / Math.max(.15, direction.dot(forward));
    frame.copy(camera.position).addScaledVector(direction, distance);
    points.position.copy(frame);
    camera.getWorldQuaternion(quaternion);
    points.quaternion.copy(quaternion);
    points.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(diskTilt, GALAXY_INCLINATION));
    points.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(diskNormal, state.rotation));
    const frustumWidth = 2 * depth * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect;
    const worldWidth = frustumWidth * gap.width;
    points.scale.setScalar(Math.max(.001, worldWidth / 2));
    material.uniforms.uTime.value = effect.elapsed;
    material.uniforms.uNebula.value = state.nebula;
    material.uniforms.uCore.value = state.core;
    material.uniforms.uArms.value = state.arms;
    material.uniforms.uOpacity.value = state.opacity;
    material.uniforms.uPixelWidth.value = gap.width * width;
  }
  function dispose() {
    points.removeFromParent();
    points.geometry.dispose();
    material.dispose();
  }
  return { points, count, update, dispose };
}
