// A small 3D room for the security-camera films: furniture, people who walk, light and shadow. Everything is set from the time, never from a clock.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
const L = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), files = {};
const load = n => files[n] || (files[n] = L.loadAsync(`build/models/${n}.glb`));
let R, env;
window.World = async (w = 720, h = 1280) => {
  if (!R) { R = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true }); R.setSize(w, h, false); R.toneMapping = THREE.ACESFilmicToneMapping; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; env = new THREE.PMREMGenerator(R).fromScene(new RoomEnvironment(), .04).texture; }
  const S = new THREE.Scene(), cam = new THREE.PerspectiveCamera(50, w / h, .05, 80); S.environment = env; S.environmentIntensity = .35; S.background = new THREE.Color('#050607');
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: .8, ...o });
  const add = (m, x = 0, y = 0, z = 0, yaw = 0) => { m.position.set(x, y, z); m.rotation.y = yaw * Math.PI / 180; m.castShadow = m.receiveShadow = true; S.add(m); return m; };
  const me = {
    THREE, S, cam, M, canvas: R.domElement,
    box: (x, y, z, a, b, c, col, o) => add(new THREE.Mesh(new THREE.BoxGeometry(a, b, c), col.isMaterial ? col : M(col, o)), x, y + b / 2, z),
    // a floor or wall from a scanned material; rep = repeats per metre
    async plane(name, x, y, z, a, b, { wall, yaw = 0, rep = 1, tint } = {}) { const G = await load(name); let mt; G.scene.traverse(n => { if (n.isMesh) mt = n.material; }); mt = mt.clone(); for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) if (mt[k]) { mt[k] = mt[k].clone(); mt[k].wrapS = mt[k].wrapT = THREE.RepeatWrapping; mt[k].repeat.set(a * rep, b * rep); mt[k].needsUpdate = true; } if (tint) mt.color.set(tint); const m = new THREE.Mesh(new THREE.PlaneGeometry(a, b), mt); m.receiveShadow = true; m.position.set(x, y, z); if (!wall) m.rotation.x = -Math.PI / 2; else m.rotation.y = yaw * Math.PI / 180; S.add(m); return m; },
    decal(cv, x, y, z, a, b, { wall, yaw = 0, glow } = {}) { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = new THREE.Mesh(new THREE.PlaneGeometry(a, b), glow ? new THREE.MeshBasicMaterial({ map: t, transparent: true }) : new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: .9, polygonOffset: true, polygonOffsetFactor: -2 })); m.receiveShadow = true; m.position.set(x, y, z); if (!wall) m.rotation.x = -Math.PI / 2; else m.rotation.y = yaw * Math.PI / 180; S.add(m); return m; },
    // furniture, standing on the floor, scaled to a height in metres
    async prop(name, x, z, yaw = 0, height = 0, { y = 0, hide = [] } = {}) { const G = await load(name), m = clone(G.scene), p = new THREE.Group(); m.traverse(n => { if (n.isMesh) { n.castShadow = n.receiveShadow = true; if (n.material.transmission) { n.material = n.material.clone(); n.material.transmission = 0; n.material.transparent = true; n.material.opacity = .5; } } if (n.isLight || hide.includes(n.name)) n.visible = false; }); const bb = new THREE.Box3(); m.updateMatrixWorld(true); m.traverseVisible(n => n.isMesh && bb.expandByObject(n, true)); const c = bb.getCenter(new THREE.Vector3()), s = height ? height / (bb.max.y - bb.min.y) : 1; m.position.sub(new THREE.Vector3(c.x, bb.min.y, c.z)); p.add(m); p.scale.setScalar(s); p.position.set(x, y, z); p.rotation.y = yaw * Math.PI / 180; S.add(p); return p; },
    // a person or an animal. hair: extra balls on the head; tint: colours by material name
    async actor(name, { tint = {}, hair = [], height = 1.75, unit } = {}) { const G = await load(name), m = clone(G.scene), p = new THREE.Group(); let hd; m.traverse(n => { if (n.isMesh || n.isSkinnedMesh) { n.castShadow = n.receiveShadow = true; n.frustumCulled = false; const f = q => { q = q.clone(); q.metalness = 0; if (tint[q.name]) q.color.set(tint[q.name]); return q; }; n.material = Array.isArray(n.material) ? n.material.map(f) : f(n.material); } if (/^head$/i.test(n.name) && !hd) hd = n; });
      m.updateMatrixWorld(true); const mx = new THREE.AnimationMixer(m), acts = {}; p.add(m); const u = unit || 4.8; p.scale.setScalar(height / u); S.add(p); 
      const ws = hd ? hd.getWorldScale(new THREE.Vector3()).x : 1; if (hd) for (const [x, y, z, a, b, c, col, box] of hair) { const e = new THREE.Mesh(box ? new THREE.BoxGeometry(2, 2, 2) : new THREE.SphereGeometry(1, 18, 12), M(col)); e.castShadow = true; e.position.set(x, y, z).divideScalar(ws); e.scale.set(a, b, c).divideScalar(ws); hd.add(e); }
      const A = { g: p, head: hd, clips: G.animations, pose(clip, t, x, z, yaw = 0, y = 0) { const a = G.animations.find(q => q.name.toLowerCase().split('|').pop() == clip.toLowerCase()) || G.animations.find(q => q.name.toLowerCase().endsWith('_' + clip.toLowerCase())) || G.animations.find(q => q.name.toLowerCase().includes(clip.toLowerCase())); if (A.now != a) { mx.stopAllAction(); mx.clipAction(a).reset().play(); A.now = a; } mx.setTime(((t % a.duration) + a.duration) % a.duration); p.position.set(x, y, z); p.rotation.y = yaw * Math.PI / 180; p.visible = true; }, hide() { p.visible = false; }, top() { p.updateMatrixWorld(true); return hd.getWorldPosition(new THREE.Vector3()); } }; return A; },
    lamp(x, y, z, power = 30, { tx = x, tz = z, angle = 1, shadow = true, color = '#fff6e6' } = {}) { const l = new THREE.SpotLight(color, power, 0, angle, .6, 1.4); l.position.set(x, y, z); l.target.position.set(tx, 0, tz); if (shadow) { l.castShadow = true; l.shadow.mapSize.set(1024, 1024); l.shadow.bias = -.0006; l.shadow.normalBias = .03; l.shadow.camera.near = .3; l.shadow.camera.far = 25; } S.add(l, l.target); return l; },
    fill(k = .5) { S.add(new THREE.HemisphereLight('#ffffff', '#30353a', k)); },
    look(px, py, pz, tx, ty, tz, fov = 50) { cam.position.set(px, py, pz); cam.fov = fov; cam.updateProjectionMatrix(); cam.lookAt(tx, ty, tz); cam.updateMatrixWorld(true); },
    // where a point in the room lands on the 1080 x 1920 picture
    at(x, y, z) { const v = new THREE.Vector3(x, y, z).project(cam); return [(v.x + 1) * 540, (1 - v.y) * 960]; },
    shoot(exp = 1) { R.toneMappingExposure = exp; R.render(S, cam); return R.domElement; },
  }; return me; };
