// The 3D town. It only draws what the simulation says; it decides nothing.
import * as T from 'three';
import { COLS, PLACES, ROWS } from './core/city.js';

const K = 5, P = (x, y, h = 0) => new T.Vector3(x / K, h, -y / K), small = Math.min(innerWidth, innerHeight) < 500, still = matchMedia('(prefers-reduced-motion:reduce)').matches;
// Whole buildings and trees that stand between the camera and the cart fade out, so nothing hides it.
const CUT = { eye: { value: new T.Vector3() }, aim: { value: new T.Vector3() }, cut: { value: 0 } };
const see = (m, where = 'vec3 mid=modelMatrix[3].xyz+vec3(0.,6.,0.);') => { m.customProgramCacheKey = () => where; m.onBeforeCompile = s => {
  Object.assign(s.uniforms, CUT);
  s.vertexShader = 'uniform vec3 eye,aim;uniform float cut;varying float gone,tall;\n' + (where ? '' : 'attribute vec3 mid;\n') + s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
    vec4 wp=vec4(transformed,1.);
    #ifdef USE_INSTANCING
      wp=instanceMatrix*wp; vec3 mid=instanceMatrix[3].xyz+vec3(0.,2.,0.);
    #else
      ${where}
    #endif
    tall=(modelMatrix*wp).y; vec2 way=eye.xz-aim.xz; float far=length(way); way/=max(far,.01); vec2 off=mid.xz-aim.xz; float along=dot(off,way), side=length(off-way*along), sight=aim.y+(eye.y-aim.y)*max(along-7.,0.)/max(far,.01);
    gone=cut*step(0.,along)*(1.-smoothstep(12.,15.,side))*(1.-smoothstep(mid.y+1.,mid.y+4.,sight));`);
  s.fragmentShader = 'varying float gone,tall;\n' + s.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif(tall>.4&&fract(dot(floor(gl_FragCoord.xy),vec2(.75487766,.56984029)))<gone)discard;');
}; return m; };
const kept = (color, o = {}) => new T.MeshStandardMaterial({ color, roughness: .85, ...o }), mat = (color, o) => see(kept(color, o));   // kept: never faded
const rng = s => () => { s = s + 0x6d2b79f5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; };
const PAINT = ['#f0d3a0', '#e6a78b', '#9cc6bf', '#b5c3e4', '#efe2cc', '#d79a98', '#c7d6a5', '#f3e9d8'], LOCKER = { steel: '#93a6b5', cool: '#e4f3fb', fresh: '#57ab4e', padded: '#a883cf' }, TALL = { S: 1, M: 1.5, L: 2.2 }, GOLD = '#ffb31a';
// hour, sky top, sky bottom, sun colour, sun strength, soft light, lamps
const DAY = [[7, '#8fbfe0', '#ffe3bd', '#ffe0b0', 2.2, 1.2, 0], [10, '#6fb0df', '#e3eef0', '#fff3da', 3, 1.5, 0], [16, '#7db2da', '#f2e8d2', '#ffeccb', 2.9, 1.45, 0], [17.75, '#6d8fc4', '#ffc27a', '#ffb469', 2.5, 1.15, .45], [19, '#273064', '#c06a6d', '#ff9c7a', .7, .8, 1], [20, '#11173a', '#2c3163', '#9fb0ff', .5, .62, 1]];

export class World {
  constructor(el, names, town) {
    Object.assign(this, { el, names, town, mode: 'town', yaw: -.55, pitch: .72, far: 1, t: 0, tags: [], mine: new Set(), hour: -1 });
    const R = this.R = new T.WebGLRenderer({ canvas: el, antialias: true, powerPreference: 'high-performance' }); R.shadowMap.enabled = true; R.shadowMap.type = T.PCFShadowMap; R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.1;
    const S = this.S = new T.Scene(); this.cam = new T.PerspectiveCamera(36, 1, 1, 1200); this.look = P(0, 0); this.ratio = Math.min(devicePixelRatio, 1.75); S.fog = new T.Fog('#e3eef0', 260, 760);
    this.sky = document.createElement('canvas'); this.sky.width = 2; this.sky.height = 128; S.background = new T.CanvasTexture(this.sky); S.background.colorSpace = T.SRGBColorSpace;
    this.soft = new T.HemisphereLight('#dcecff', '#8d8272', 1.5); this.sun = new T.DirectionalLight('#fff', 3); const c = this.sun; c.castShadow = true; c.shadow.mapSize.set(2048, 2048); Object.assign(c.shadow.camera, { left: -135, right: 135, top: 100, bottom: -100, near: 20, far: 420 }); c.shadow.bias = -.0005; c.shadow.normalBias = .3; S.add(this.soft, c);
    this.box = new T.BoxGeometry(1, 1, 1); this.ground(); this.buildings(); this.places(); this.green(); this.carts = town.carts.map((c, i) => this.cart(c, i)); this.owner = this.person('#e24d3f', '#2b3350'); this.thief = this.person('#23262f', '#15171d', true); this.extras(); this.controls(); this.resize(); new ResizeObserver(() => this.resize()).observe(el.parentElement);
  }
  add(geo, m, x = 0, y = 0, z = 0, to = this.S, shadow = true) { const o = new T.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = shadow; o.receiveShadow = true; to.add(o); return o; }
  cube(w, h, d, m, x, y, z, to, shadow) { const o = this.add(this.box, m, x, y, z, to, shadow); o.scale.set(w, h, d); return o; }

  ground() {
    this.add(new T.PlaneGeometry(1600, 1600).rotateX(-Math.PI / 2), mat('#a9bb83'), 0, -.2, 0, this.S, false); this.cube(224, .2, 144, mat('#d5cbb8'), 0, -.06, 0, this.S, false);
    const road = mat('#565b66', { roughness: .95 }), line = new T.MeshBasicMaterial({ color: '#e9e6dc' }), flat = (w, d, m, x, z, y) => this.add(new T.PlaneGeometry(w, d).rotateX(-Math.PI / 2), m, x, y, z, this.S, false);
    for (const y of ROWS) flat(209, 9, road, 0, -y / K, .06); for (const x of COLS) flat(9, 129, road, x / K, 0, .07);
    const dash = [], cross = [], m = new T.Matrix4(); for (const y of ROWS) for (let x = -98; x < 99; x += 4) if (COLS.every(c => Math.abs(c / K - x) > 7.5)) dash.push([x, -y / K, 1.8, .22]); for (const x of COLS) for (let z = -58; z < 59; z += 4) if (ROWS.every(r => Math.abs(-r / K - z) > 7.5)) dash.push([x / K, z, .22, 1.8]);
    for (const x of COLS) for (const y of ROWS) for (let i = -3; i <= 3; i++) { if (x < 500) cross.push([x / K + 5.9, -y / K + i * 1.15, 1.7, .6]); if (y < 300) cross.push([x / K + i * 1.15, -y / K - 5.9, .6, 1.7]); }
    const all = [...dash, ...cross], marks = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), line, all.length); all.forEach(([x, z, w, d], i) => marks.setMatrixAt(i, m.makeScale(w, 1, d).setPosition(x, .1, z))); this.S.add(marks);
  }

  // Houses and shops as one mesh, with windows that light up in the evening
  buildings() {
    const pos = [], nor = [], uv = [], col = [], mid = [], r = rng(8), c = new T.Color(), quad = (a, b, d, e, n, w, h, k) => { for (const [p, u, v] of [[a, 0, 0], [b, w, 0], [d, w, h], [a, 0, 0], [d, w, h], [e, 0, h]]) { pos.push(...p); nor.push(...n); uv.push(u, v); col.push(k.r, k.g, k.b); mid.push(...quad.mid); } };
    const roofs = [], tower = this.tower = (x, z, w, d, h, paint) => { c.set(paint); const X = w / 2, Z = d / 2, n = Math.max(1, Math.round(w / 2.6)) / 4, q = Math.max(1, Math.round(d / 2.6)) / 4, v = Math.max(1, Math.round(h / 2.7)) / 4, C = [[x - X, 0, z + Z], [x + X, 0, z + Z], [x + X, 0, z - Z], [x - X, 0, z - Z]], up = p => [p[0], h, p[2]]; quad.mid = [x, h, z]; quad(C[0], C[1], up(C[1]), up(C[0]), [0, 0, 1], n, v, c); quad(C[1], C[2], up(C[2]), up(C[1]), [1, 0, 0], q, v, c); quad(C[2], C[3], up(C[3]), up(C[2]), [0, 0, -1], n, v, c); quad(C[3], C[0], up(C[0]), up(C[3]), [-1, 0, 0], q, v, c); roofs.push([x, h + .15, z, w + .5, .3, d + .5]); if (w > 6 && r() < .6) roofs.push([x + w * .2, h + .9, z - d * .15, 1.8, 1.4, 1.8]); };
    const taken = Object.values(PLACES).map(p => [p.at[0] / K, -(p.at[1] + p.side * 100) / K, p.side]);
    for (const x of [-80, -40, 0, 40, 80]) for (const z of [-40, 0, 40]) {
      const t = taken.find(q => Math.abs(q[0] - x) < 1 && Math.abs(q[1] - z) < 1); if (!t && x === 0 && z === 0) continue;                 // the park
      const spots = []; for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) if ((i || j) && !(t && Math.abs(i) < 1.1 && j === t[2])) spots.push([i, j]);
      for (const [i, j] of spots) { if (r() < .16) continue; const w = 6.4 + r() * 2.8, d = 6.4 + r() * 2.8; tower(x + i * 10.2, z + j * 10.2, w, d, 4 + Math.floor(r() * r() * 5) * 2.7 + (Math.abs(x) + Math.abs(z) < 60 ? 2.7 : 0), PAINT[Math.floor(r() * PAINT.length)]); }
    }
    tower(76, 33, 9, 8, 21, '#f0e4d0'); tower(86.5, 33, 9, 8, 16, '#e0a184');                                                                 // Lake View Flats
    const win = lit => canvas(256, 256, k => { const n = rng(4); k.fillStyle = lit ? '#000' : '#fff'; k.fillRect(0, 0, 256, 256); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const on = n() < .55; if (lit) { if (!on) continue; k.fillStyle = ['#ffd27a', '#ffc062', '#ffe3ab'][i % 3]; k.fillRect(i * 64 + 17, j * 64 + 15, 30, 32); } else { k.fillStyle = '#e8e2d8'; k.fillRect(i * 64 + 13, j * 64 + 11, 38, 40); k.fillStyle = '#54667c'; k.fillRect(i * 64 + 17, j * 64 + 15, 30, 32); k.fillStyle = '#7c90a6'; k.fillRect(i * 64 + 17, j * 64 + 15, 14, 32); } } });
    const g = new T.BufferGeometry(); for (const [k, a, n] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3], ['mid', mid, 3]]) g.setAttribute(k, new T.Float32BufferAttribute(a, n));
    const day = win(false), night = win(true); for (const t of [day, night]) t.wrapS = t.wrapT = T.RepeatWrapping; this.walls = see(kept('#fff', { map: day, vertexColors: true, emissive: '#fff', emissiveMap: night, emissiveIntensity: 0 }), ''); this.add(g, this.walls);
    const top = new T.InstancedMesh(this.box, mat('#cfc4b4'), roofs.length), m = new T.Matrix4(); roofs.forEach(([x, y, z, w, h, d], i) => top.setMatrixAt(i, m.makeScale(w, h, d).setPosition(x, y, z))); top.castShadow = top.receiveShadow = true; this.S.add(top);
  }
  stripes(a, b) { const t = canvas(64, 8, k => { k.fillStyle = a; k.fillRect(0, 0, 64, 8); k.fillStyle = b; k.fillRect(0, 0, 32, 8); }); t.wrapS = T.RepeatWrapping; return t; }
  awning(w, a, b, to, x, y, z) { const t = this.stripes(a, b); t.repeat.set(w / 2, 1); const o = this.add(new T.PlaneGeometry(w, 3), mat('#fff', { map: t, side: 2 }), x, y, z, to); o.rotation.x = -1.05; return o; }

  places() {
    const dark = mat('#3a3f4c'), wood = mat('#a87848'), glass = mat('#8fc3d6', { roughness: .15, metalness: .2 }), r = rng(21);
    for (const [id, p] of Object.entries(PLACES)) {
      const g = new T.Group(); g.position.copy(P(p.at[0], p.at[1])); g.rotation.y = p.side > 0 ? 0 : Math.PI; this.S.add(g); const at = (w, h, d, m, x, y, z) => this.cube(w, h, d, m, x, y, z, g);                       // -z is away from the street
      if (id === 'yard') {
        at(28, .12, 17, mat('#79808c'), 0, .1, -14); for (const x of [-9, 0, 9]) { at(6.4, .04, 11, mat('#5c9c70'), x, .19, -13); at(.7, 2.4, .7, mat('#fff'), x + 4.2, 1.2, -18); at(.5, .5, .1, new T.MeshBasicMaterial({ color: '#35d07c' }), x + 4.2, 1.9, -17.6); }
        for (const x of [-13, 13]) for (const z of [-8, -20]) at(.4, 6, .4, dark, x, 3, z); const o = at(28.5, .3, 14, mat('#28406b', { roughness: .3, metalness: .3 }), 0, 6.3, -14); o.rotation.x = .09; for (let i = -6; i <= 6; i++) { const q = at(.08, .34, 14, mat('#9fb4d8'), i * 2.2, 6.32, -14); q.rotation.x = .09; }
      } else if (id === 'market') {
        at(27, 6, 13, mat('#e9c88a'), 0, 3, -15); this.add(new T.CylinderGeometry(7, 7, 27.6, 28, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).scale(1, .5, 1), mat('#c9573c'), 0, 6, -15, g); for (const x of [-9, 0, 9]) { at(6, 4, .3, dark, x, 2, -8.4); this.awning(7.4, '#fff4dc', '#e2572f', g, x, 4.6, -7.3); }
        const sack = new T.SphereGeometry(1, 12, 8).scale(1, .55, .7); for (let i = 0; i < 22; i++) this.add(sack, mat(['#d8bd8c', '#c9a870', '#e6d3ab'][i % 3]), -12 + (i % 11) * 2.35, .5 + Math.floor(i / 11) * .8, -7 - r() * .6, g);
      } else if (id === 'greens') {
        const fruit = new T.IcosahedronGeometry(.42, 1); for (let i = 0; i < 6; i++) { const x = -10 + (i % 3) * 10, z = -9 - Math.floor(i / 3) * 9; at(6, 1.4, 3, wood, x, .7, z); at(.2, 5, .2, dark, x, 2.5, z - 1.4); this.add(new T.ConeGeometry(4.6, 1.7, 10), mat(['#e8472f', '#ffc62e', '#2f9c62', '#3f7fd0', '#ff8a2a', '#d64b86'][i]), x, 5.6, z - .6, g); for (let k = 0; k < 14; k++) this.add(fruit, mat(['#e23d2c', '#3f9a3c', '#ff9a26', '#7a3f8f', '#ffd24a'][(k / 3 | 0) % 5]), x - 2.4 + (k % 7) * .8, 1.6, z - .6 + Math.floor(k / 7) * 1.1, g); }
      } else if (id === 'dairy') {
        at(16, 7, 11, mat('#f5fbff'), 0, 3.5, -14); at(16.4, .8, 11.4, mat('#2f7fd0'), 0, 7.2, -14); at(9, 4, .3, glass, -2, 2.4, -8.4); at(2.6, 4.4, .3, dark, 5.4, 2.2, -8.4); this.awning(15, '#fff', '#2f8fe0', g, 0, 5.3, -7.2); at(2, 2.6, 1.6, mat('#dfe9ee'), -9.6, 1.3, -9);
      } else if (id === 'store') {
        at(20, 9, 12, mat('#f2e8da'), 0, 4.5, -14.5); at(20.4, .8, 12.4, mat('#7a4fa8'), 0, 9.2, -14.5); for (const x of [-6.4, 0, 6.4]) at(5.4, 4.4, .3, glass, x, 2.6, -8.4); this.awning(19, '#fff', '#8b5cc0', g, 0, 6, -7.2);
      } else if (id === 'lake') { at(24, .1, 12, mat('#b9ad98'), 0, .08, -10); at(8, 3.2, .4, mat('#fff'), 0, 1.6, -7); at(4, 2.8, .5, dark, 0, 1.4, -7); for (const x of [-9, 9]) this.add(new T.SphereGeometry(1.6, 12, 9), mat('#4f9148'), x, 1.4, -8, g); }
      else {
        const paint = { palm: '#ffd9a0', temple: '#f2b5a0', garden: '#bfe0c4', hill: '#c3d0f0', station: '#f6e8b8' }[id], q = new T.BufferGeometry(), A = [-7, 0, -6], B = [7, 0, -6], C = [7, 0, 6], D = [-7, 0, 6], E = [-4, 4, 0], F = [4, 4, 0]; q.setAttribute('position', new T.Float32BufferAttribute([D, C, F, D, F, E, B, A, E, B, E, F, A, D, E, C, B, F].flat(), 3)); q.computeVertexNormals();
        at(12, 5, 10, mat(paint), 0, 2.5, -15); this.add(q, mat('#b9553c'), 0, 5, -15, g); at(2.2, 3.6, .3, mat('#7a4a2c'), 0, 1.8, -9.9); for (const x of [-3.8, 3.8]) { at(2.4, 1.8, .3, glass, x, 2.9, -9.9); at(2.9, .3, .9, wood, x, 1.8, -9.7); } at(2.4, .1, 5, mat('#b9ad98'), 0, .08, -7.4); for (const x of [-8.5, -6, 6, 8.5]) at(2.4, 1.1, .3, mat('#fff'), x, .6, -6.2);
      }
      this.tag(p.name, () => P(p.at[0], p.at[1] + p.side * 75, id === 'lake' ? 25 : p.kind === 'home' ? 11 : 12), p.kind, id);
    }
  }
  green() {
    this.add(new T.CircleGeometry(15, 40).rotateX(-Math.PI / 2), mat('#8db56a'), 0, .08, 0, this.S, false); this.water = this.add(new T.CircleGeometry(7, 36).rotateX(-Math.PI / 2).scale(1.2, 1, .9), mat('#4fa3bd', { roughness: .1, metalness: .3 }), 2, .14, 1, this.S, false);
    const spots = [], r = rng(5); for (const y of ROWS) for (let x = -96; x < 97; x += 8.3) for (const s of [-1, 1]) { const z = -y / K + s * 6.1; if (COLS.every(c => Math.abs(c / K - x) > 7) && Object.values(PLACES).every(p => Math.abs(p.at[0] / K - x) > 15 || p.at[1] !== y || p.side !== -s) && r() < .6) spots.push([x, z, .75 + r() * .4]); }
    for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; spots.push([Math.cos(a) * 13, Math.sin(a) * 13, .9 + r() * .5]); } for (let i = 0; i < 90; i++) { const a = r() * 6.283, d = 130 + r() * 110; spots.push([Math.cos(a) * d * 1.15, Math.sin(a) * d * .8, 1.4 + r()]); }
    const crown = new T.IcosahedronGeometry(1.9, 1), p = crown.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + Math.sin(p.getX(i) * 3.1 + p.getY(i) * 5.3 + p.getZ(i) * 2.2) * .13; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * .95, p.getZ(i) * k); } crown.computeVertexNormals();
    const top = new T.InstancedMesh(crown, mat('#fff'), spots.length), trunk = new T.InstancedMesh(new T.CylinderGeometry(.2, .32, 3, 7), mat('#7b5a3e'), spots.length), m = new T.Matrix4(), c = new T.Color(); spots.forEach(([x, z, s], i) => { top.setMatrixAt(i, m.makeScale(s, s, s).setPosition(x, 4.1 * s, z)); top.setColorAt(i, c.setHSL(.26 + r() * .07, .4, .33 + r() * .08)); trunk.setMatrixAt(i, m.makeScale(s, s, s).setPosition(x, 1.5 * s, z)); }); top.castShadow = trunk.castShadow = true; top.receiveShadow = true; this.S.add(top, trunk);
    const lamps = []; for (const y of ROWS) for (let x = -90; x <= 90; x += 20) if (COLS.every(k => Math.abs(k / K - x) > 7)) lamps.push([x, -y / K + (x % 40 ? 5.3 : -5.3)]); const pole = new T.InstancedMesh(new T.CylinderGeometry(.1, .14, 6.4, 6), mat('#4a4f5b'), lamps.length); lamps.forEach(([x, z], i) => pole.setMatrixAt(i, m.makeTranslation(x, 3.2, z))); this.S.add(pole);
    const glow = canvas(64, 64, k => { const g = k.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#ffe2a8'); g.addColorStop(.25, '#ffc76699'); g.addColorStop(1, '#ffc76600'); k.fillStyle = g; k.fillRect(0, 0, 64, 64); }); this.lamps = new T.Points(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(lamps.flatMap(([x, z]) => [x, 6.5, z]), 3)), new T.PointsMaterial({ map: glow, size: 9, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending })); this.S.add(this.lamps);
  }

  cart(c, i) {
    const g = new T.Group(), cab = kept('#ff7a1a', { roughness: .4 }), dark = kept('#262b36'), grey = kept('#5d6573'), wheel = new T.CylinderGeometry(.72, .72, .5, 20).rotateX(Math.PI / 2); this.S.add(g); g.lockers = []; g.wheels = [];
    this.cube(7, .35, 3.9, grey, -1, 1.15, 0, g); this.cube(2.1, 2.3, 3.2, cab, 3.7, 1.9, 0, g); this.cube(.12, 1.3, 2.8, kept('#bfe0ee', { roughness: .1 }), 4.55, 3.7, 0, g).rotation.z = .25; this.cube(2.7, .16, 3.4, cab, 3.4, 4.55, 0, g); for (const z of [-1.5, 1.5]) this.cube(.12, 1.6, .12, dark, 2.4, 3.7, z, g); this.cube(.1, .4, .5, new T.MeshBasicMaterial({ color: '#fff3c4' }), 4.78, 1.9, 0, g);
    for (const [x, z] of [[3.9, 0], [-3, 1.8], [-3, -1.8]]) { const w = this.add(wheel, dark, x, .72, z, g); g.wheels.push(w); this.cube(.35, .35, .54, grey, x, .72, z, g); }
    const rider = new T.Group(); g.add(rider); this.add(new T.CylinderGeometry(.4, .46, 1.1, 12), kept('#274b8f'), 2.9, 3, 0, rider); this.add(new T.SphereGeometry(.36, 16, 12), kept('#8a5a3c'), 2.9, 3.85, 0, rider); this.add(new T.SphereGeometry(.41, 16, 8, 0, 6.3, 0, 1.6), cab, 2.9, 3.92, 0, rider);
    c.boxes.forEach((id, n) => {
      const b = this.town.boxes.get(id), h = TALL[b.size], k = new T.Group(), z = n < 4 ? -.95 : .95, x = -3.75 + (n % 4) * 1.62, body = kept(LOCKER[b.type], b.type === 'steel' ? { metalness: .55, roughness: .38 } : { roughness: .6 }), lid = new T.Group(), top = kept(LOCKER[b.type], b.type === 'steel' ? { metalness: .55, roughness: .38 } : { roughness: .6 }); g.add(k); k.position.set(x, 1.33, z); k.home = k.position.clone(); k.box = b;
      this.cube(1.5, h, 1.75, body, 0, h / 2, 0, k); this.cube(1.3, .05, 1.55, kept('#20242d'), 0, h + .01, 0, k, false); const side = Math.sign(z); if (b.type === 'fresh') for (let q = .3; q < h - .1; q += .3) this.cube(1.1, .08, .04, kept('#2f6b2c'), 0, q, side * .89, k, false); if (b.type === 'cool') this.cube(1.52, .22, 1.77, kept('#2f86d8'), 0, h * .55, 0, k, false); if (b.type === 'padded') this.cube(.7, .5, .04, kept('#7f58ab'), 0, h * .5, side * .89, k, false);
      k.goods = new T.Group(); k.add(k.goods); for (let q = 0; q < 5; q++) this.add(new T.IcosahedronGeometry(.3, 1), kept({ steel: ['#e2cfa2', '#d8a94a'], cool: ['#fff', '#7fb8e8'], fresh: ['#e8472f', '#4fa53f'], padded: ['#f4e3cf', '#d9a27a'] }[b.type][q % 2]), -.4 + (q % 3) * .4, h + .1, -.3 + (q / 3 | 0) * .6, k.goods, false); k.goods.visible = false;
      lid.position.set(0, h + .06, -side * .87); k.add(lid); this.cube(1.56, .16, 1.8, top, 0, .08, side * .87, lid); k.led = this.add(new T.SphereGeometry(.13, 10, 8), new T.MeshBasicMaterial({ color: '#8a93a3' }), 0, h * .82, side * .92, k, false); k.lid = lid; k.top = top; k.side = side; k.paint = LOCKER[b.type]; g.lockers.push(k);
    });
    g.siren = this.add(new T.SphereGeometry(.34, 14, 10), new T.MeshBasicMaterial({ color: '#571414' }), 3.2, 4.9, 0, g, false); g.position.copy(P(...c.at)); this.tag('Cart ' + c.id, () => g.position.clone().setY(8.4), 'cart', c.id); return g;
  }
  person(shirt, trousers, bar) {
    const g = new T.Group(), skin = kept('#8d5b3d'); this.S.add(g); g.scale.setScalar(1.75); g.legs = [-1, 1].map(s => { const l = new T.Group(); l.position.set(0, .82, s * .14); g.add(l); this.cube(.2, .82, .2, kept(trousers), 0, -.4, 0, l); return l; }); this.add(new T.CylinderGeometry(.24, .28, .78, 12), kept(shirt), 0, 1.2, 0, g); this.add(new T.SphereGeometry(.21, 16, 12), skin, 0, 1.84, 0, g); this.add(new T.SphereGeometry(.235, 16, 10, 0, 6.3, 0, bar ? 2.1 : 1.5), kept(bar ? '#15171d' : '#20160f'), -.03, 1.87, 0, g);
    g.arms = [-1, 1].map(s => { const a = new T.Group(); a.position.set(0, 1.5, s * .31); g.add(a); this.cube(.14, .66, .14, kept(shirt), 0, -.3, 0, a); this.add(new T.SphereGeometry(.09, 8, 6), skin, 0, -.66, 0, a); return a; }); if (bar) { const c = this.cube(.09, 1.5, .09, kept('#c8402c', { metalness: .4 }), .3, -.75, 0, g.arms[1]); c.rotation.z = 1.2; g.bar = c; } else { this.cube(.05, .26, .14, kept('#111'), .06, -.72, 0, g.arms[1]); } g.visible = false; return g;
  }
  extras() {
    const ring = new T.RingGeometry(.93, 1, 48).rotateX(-Math.PI / 2); this.rings = [0, 1, 2].map(() => { const o = new T.Mesh(ring, new T.MeshBasicMaterial({ color: '#ff3524', transparent: true, depthWrite: false })); o.visible = false; this.S.add(o); return o; });
    this.flash = new T.PointLight('#ff2a1a', 0, 46, 1.4); this.S.add(this.flash); this.way = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: .8 })); this.S.add(this.way); this.spot = new T.Mesh(new T.RingGeometry(2.4, 3.1, 40).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: GOLD, transparent: true, depthWrite: false })); this.spot.visible = false; this.S.add(this.spot);
  }
  tag(text, at, kind, id) { const e = document.createElement('span'); e.textContent = text; e.className = kind; this.names.append(e); this.tags.push({ e, at, kind, id, text }); }

  // Mark the lockers that belong to you, and the two places you chose
  own(ids, cart, shop, home) { this.mine = new Set(ids); this.myCart = cart; for (const t of this.tags) { t.e.classList.toggle('on', t.id === shop || t.id === home || (!!cart && t.id === cart)); if (t.kind === 'cart') t.e.textContent = t.id === cart ? 'Your lockers' : t.text; } }
  goods(ids, on) { for (const g of this.carts) for (const k of g.lockers) if (ids.includes(k.box.id)) k.full = on; }
  // Where somebody stands: beside the street at a place, or beside a locker
  stand(g, p) { g.visible = !!p; if (!p) return; g.position.copy(P(p.at[0], p.at[1])).add(new T.Vector3(-.6, 0, -p.side * 5.4)); g.rotation.y = p.side > 0 ? -Math.PI / 2 : Math.PI / 2; g.act = 'wait'; }

  light(h) {
    if (Math.abs(h - this.hour) < .04) return; this.hour = h; let i = DAY.findIndex(d => d[0] > h); i = i < 0 ? DAY.length - 1 : Math.max(1, i); const a = DAY[i - 1], b = DAY[i], k = T.MathUtils.clamp((h - a[0]) / (b[0] - a[0]), 0, 1), mix = n => new T.Color(a[n]).lerp(new T.Color(b[n]), k), num = n => a[n] + (b[n] - a[n]) * k;
    const c = this.sky.getContext('2d'), g = c.createLinearGradient(0, 0, 0, 128), low = mix(2); g.addColorStop(0, '#' + mix(1).getHexString()); g.addColorStop(.62, '#' + low.getHexString()); g.addColorStop(1, '#' + low.getHexString()); c.fillStyle = g; c.fillRect(0, 0, 2, 128); this.S.background.needsUpdate = true; this.S.fog.color.copy(low);
    const s = this.sun, u = T.MathUtils.clamp((h - 6) / 13, .06, .94) * Math.PI; s.position.set(Math.cos(u) * 170, 40 + Math.sin(u) * 130, 90); s.color.copy(mix(3)); s.intensity = num(4); this.soft.intensity = num(5); this.walls.emissiveIntensity = num(6) * 1.1; this.lamps.material.opacity = num(6) * .85;
  }
  controls() {
    const c = this.el, on = new Map(); let pinch = 0; const gap = () => { const [a, b] = [...on.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
    c.onpointerdown = e => { c.setPointerCapture(e.pointerId); on.set(e.pointerId, [e.clientX, e.clientY]); if (on.size === 2) pinch = gap(); };
    c.onpointermove = e => { const p = on.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; on.set(e.pointerId, [e.clientX, e.clientY]); if (on.size === 1) { this.yaw -= dx * .006; this.pitch = T.MathUtils.clamp(this.pitch + dy * .005, .14, 1.45); } else if (on.size === 2) { const g = gap(); this.zoom(pinch / g); pinch = g; } };
    c.onpointerup = c.onpointercancel = e => on.delete(e.pointerId); c.addEventListener('wheel', e => { e.preventDefault(); this.zoom(Math.exp(e.deltaY * .001)); }, { passive: false });
  }
  zoom(k) { this.far = T.MathUtils.clamp(this.far * k, .4, 1.6); }
  resize() { const { clientWidth: w, clientHeight: h } = this.el.parentElement; if (!w || !h) return; this.R.setPixelRatio(this.ratio); this.R.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.w = w; this.h = h; }

  path(c) {                                                              // the way your lockers will go next
    const key = c?.path.length ? c.path.join('|') : ''; if (key === this.wayKey && !(this.t - (this.wayT || 0) > .25)) return; this.wayKey = key; this.wayT = this.t; const p = key ? [c.at, ...c.path] : [], v = []; for (let i = 1; i < p.length; i++) { const a = P(...p[i - 1], .13), b = P(...p[i], .13), d = b.clone().sub(a).normalize(), n = new T.Vector3(-d.z, 0, d.x).multiplyScalar(.38), e = d.multiplyScalar(.38); a.sub(e); b.add(e); const q = [a.clone().add(n), a.clone().sub(n), b.clone().sub(n), b.clone().add(n)].map(o => o.toArray()); v.push(q[0], q[2], q[1], q[0], q[3], q[2], q[0], q[1], q[2], q[0], q[2], q[3]); }
    this.way.geometry.dispose(); this.way.geometry = new T.BufferGeometry(); if (v.length) this.way.geometry.setAttribute('position', new T.Float32BufferAttribute(v.flat(), 3)); this.way.visible = v.length > 0;
  }
  frame(dt, fast) {
    this.t += dt; this.light(this.town.time / 3600); const blink = still ? 1 : .5 + .5 * Math.sin(this.t * 16); let alarm = null;
    this.town.carts.forEach((c, i) => {
      const g = this.carts[i], d = new T.Vector3(c.dir[0], 0, -c.dir[1]), left = new T.Vector3(-c.dir[1], 0, -c.dir[0]), to = P(...c.at).addScaledVector(left, 2.2), k = fast ? 1 : 1 - Math.exp(-dt * 9), was = g.position.clone(); g.position.lerp(to, k); let q = Math.atan2(-d.z, d.x) - g.rotation.y; q -= Math.round(q / 6.2832) * 6.2832; g.rotation.y += q * (fast ? 1 : 1 - Math.exp(-dt * 8)); const run = was.distanceTo(g.position); g.wheels.forEach(w => w.rotation.z -= run / .72); let loud = false;
      for (const b of g.lockers) {
        const x = b.box, mine = this.mine.has(x.id), up = x.lid ? 1.75 : 0; b.lid.rotation.x += (-b.side * up - b.lid.rotation.x) * (1 - Math.exp(-dt * 7)); b.top.color.set(mine ? GOLD : b.paint); b.top.emissive.set(mine ? GOLD : '#000'); b.top.emissiveIntensity = mine ? .28 : 0; if (x.siren) loud = true; b.goods.visible = !!b.full && x.lid;
        b.led.material.color.set(x.siren ? (blink > .5 ? '#ff2b1c' : '#5a0f0a') : x.state === 'idle' ? '#8a93a3' : x.bolted ? '#2fd67c' : '#ffd23e'); b.led.scale.setScalar(x.siren ? 1.8 : 1.2);
        if (!x.mounted) { if (b.parent !== this.S) this.S.attach(b); b.position.lerp(P(...x.at, 2.1), .3); } else if (b.parent !== g) { g.add(b); b.position.copy(b.home); b.rotation.set(0, 0, 0); b.scale.setScalar(1); } else b.position.x = b.home.x + (x.shaking && !still ? Math.sin(this.t * 60) * .07 : 0);
        if (x.siren && !x.mounted) alarm = b.position;
      }
      g.siren.material.color.set(loud ? (blink > .5 ? '#ff3a28' : '#7a1410') : '#571414'); if (loud && !alarm) alarm = g.position; if (this.myCart === c.id) this.path(c); 
    });
    if (!this.myCart) this.way.visible = false; this.flash.intensity = alarm ? 260 * blink : 0; if (alarm) this.flash.position.copy(alarm).setY(6); this.rings.forEach((o, i) => { o.visible = !!alarm; if (!alarm) return; const k = still ? (i + 1) / 3 : (this.t * .7 + i / 3) % 1; o.position.copy(alarm).setY(.3); o.scale.setScalar(4 + k * 22); o.material.opacity = (1 - k) * .8; });
    for (const g of [this.owner, this.thief]) { if (!g.visible) continue; const s = still ? 0 : Math.sin(this.t * 9); if (g.act === 'hit') { g.arms[1].rotation.z = 1.6 + Math.sin(this.t * 11) * .75; g.arms[0].rotation.z = 1.1; } else if (g.act === 'walk') { g.legs[0].rotation.z = s * .6; g.legs[1].rotation.z = -s * .6; g.arms[0].rotation.z = g.arms[1].rotation.z = 1.4; } else { g.legs.forEach(l => l.rotation.z = 0); g.arms[1].rotation.z = g.act === 'touch' ? 1.35 : .1; g.arms[0].rotation.z = .05; } if (g.bar) g.bar.visible = g.act === 'hit'; }
    this.spot.visible = this.owner.visible; this.spot.position.copy(this.owner.position).setY(.16); this.spot.material.opacity = still ? .7 : .45 + .35 * Math.sin(this.t * 4);
    const mine = this.carts.find((g, i) => this.town.carts[i].id === (this.followId || this.myCart)), follow = this.mode === 'cart' && mine, focus = follow ? mine.position.clone().setY(2.5) : this.focus ? this.focus : P(0, 0), wide = Math.min(2.1, Math.max(1, 1.2 / this.cam.aspect)), r = (follow ? 40 : this.focus ? 74 : 232) * this.far * wide, lag = fast ? 1 : 1 - Math.exp(-dt * (follow ? 5 : 2.6)); if (follow && !still && !fast) this.yaw += dt * .035;
    this.look.lerp(focus, lag); this.dist = this.dist ? this.dist + (r - this.dist) * (1 - Math.exp(-dt * 2.8)) : r; this.S.fog.near = this.dist + 40; this.S.fog.far = this.dist + 560; const pitch = follow ? Math.min(this.pitch, .62) : this.pitch; this.cam.position.set(Math.sin(this.yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(this.yaw) * Math.cos(pitch)).multiplyScalar(this.dist).add(this.look); this.cam.lookAt(this.look); CUT.eye.value.copy(this.cam.position); CUT.aim.value.copy(this.look); CUT.cut.value += ((follow ? 1 : 0) - CUT.cut.value) * (1 - Math.exp(-dt * 4)); if (CUT.cut.value < .02) CUT.cut.value = 0; this.R.render(this.S, this.cam);
    const w = new T.Vector3(); for (const t of this.tags) { w.copy(t.at()).project(this.cam); const show = w.z < 1 && Math.abs(w.x) < 1.02 && Math.abs(w.y) < 1.02 && !(this.myCart && t.kind === 'cart' && t.id !== this.myCart) && (this.w > 520 || t.e.classList.contains('on') || t.kind === 'cart' || follow); t.e.style.display = show ? '' : 'none'; if (show) t.e.style.transform = `translate(${((w.x + 1) * this.w / 2).toFixed(1)}px,${((1 - w.y) * this.h / 2).toFixed(1)}px) translate(-50%,-50%)`; }
  }
}
