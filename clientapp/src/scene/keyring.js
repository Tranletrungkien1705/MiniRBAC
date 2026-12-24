// A museum wall of old locks. One brass lock per role, its tag has the number of permissions; a key leaves the ring, turns in a lock and lights it.
// data: [{ label, value, people }]  a lock with no people stays dark inside.
import {
  CatmullRomCurve3, CircleGeometry, Color, CylinderGeometry, ExtrudeGeometry, Fog, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, Path, PlaneGeometry, Quaternion, Shape, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3, Euler,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { box, clamp, noise, normalsOf, paint, pixels, rnd } from './stage.js';

const N = 8; const FACE = '"IBM Plex Sans", "Be Vietnam Pro", sans-serif';
const flat = (l) => mergeGeometries(l.map((g) => { const f = g.index ? g.toNonIndexed() : g; f.deleteAttribute('uv1'); return f; }));
const round = (w, h, d, r, x, y, z) => new RoundedBoxGeometry(w, h, d, 3, r).translate(x, y, z);

function walnut() { const a = noise(512, 5, 4); const b = noise(512, 60, 2); return pixels(512, (i, x, y) => { const ring = Math.sin((y / 512) * 34 + a[i] * 16) * 0.5 + 0.5; const seam = x % 171 < 2 ? 0.45 : 1; const k = (0.52 + ring * 0.3 + b[i] * 0.16) * seam; return [132 * k, 78 * k, 54 * k]; }, { repeat: [2, 1] }); }
function plaster() { // aubergine wall with three pools of light from the rail
  const a = noise(512, 9, 5); return pixels(512, (i, x, y) => { let l = 0.3; for (const c of [0.24, 0.5, 0.76]) { const dx = (x / 512 - c) * 5.2; const dy = (y / 512 - 0.36) * 2.1; l += Math.exp(-(dx * dx + dy * dy) * 1.5) * 0.62; } l *= 0.86 + a[i] * 0.28; return [118 * l + 14, 72 * l + 8, 146 * l + 20]; });
}
function brassTone(g, w, h) { const s = g.createLinearGradient(0, 0, w, h); s.addColorStop(0, '#d9b368'); s.addColorStop(0.5, '#b98d43'); s.addColorStop(1, '#8c642b'); g.fillStyle = s; g.fillRect(0, 0, w, h); for (let k = 0; k < 420; k++) { g.strokeStyle = rnd() > 0.5 ? 'rgba(255,236,180,.22)' : 'rgba(70,40,14,.26)'; g.lineWidth = 0.6 + rnd(); g.beginPath(); const x = rnd() * w; const y = rnd() * h; const l = 8 + rnd() * 60; const t = rnd() * 0.7 - 0.35; g.moveTo(x, y); g.lineTo(x + Math.cos(t) * l, y + Math.sin(t) * l); g.stroke(); } for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(60,72,50,${0.05 + rnd() * 0.12})`; g.beginPath(); g.ellipse(rnd() * w, rnd() * h, 6 + rnd() * 26, 4 + rnd() * 14, rnd() * 3, 0, 7); g.fill(); } }

/** Outline of a lock plate. Three old patterns so the wall is not eight copies. */
function plate(kind) {
  const s = new Shape();
  if (kind === 0) { s.moveTo(-0.46, -0.6); s.lineTo(0.46, -0.6); s.quadraticCurveTo(0.6, -0.6, 0.6, -0.46); s.lineTo(0.6, 0.3); s.bezierCurveTo(0.6, 0.86, 0.26, 0.72, 0, 0.98); s.bezierCurveTo(-0.26, 0.72, -0.6, 0.86, -0.6, 0.3); s.lineTo(-0.6, -0.46); s.quadraticCurveTo(-0.6, -0.6, -0.46, -0.6); }
  else if (kind === 1) { for (let k = 0; k <= 72; k++) { const a = (k / 72) * Math.PI * 2; const r = 0.7 + Math.cos(a * 8) * 0.055; const x = Math.cos(a) * r; const y = 0.12 + Math.sin(a) * r * 1.06; k ? s.lineTo(x, y) : s.moveTo(x, y); } }
  else { s.moveTo(0, -0.72); s.bezierCurveTo(0.3, -0.6, 0.66, -0.36, 0.64, 0.1); s.lineTo(0.62, 0.62); s.quadraticCurveTo(0.34, 0.6, 0.22, 0.84); s.quadraticCurveTo(0, 0.7, -0.22, 0.84); s.quadraticCurveTo(-0.34, 0.6, -0.62, 0.62); s.lineTo(-0.64, 0.1); s.bezierCurveTo(-0.66, -0.36, -0.3, -0.6, 0, -0.72); }
  s.holes.push(hole()); return new ExtrudeGeometry(s, { depth: 0.09, bevelEnabled: true, bevelSize: 0.045, bevelThickness: 0.045, bevelSegments: 4, curveSegments: 28 });
}
function hole(k = 1) { const p = new Path(); p.absarc(0, 0.14, 0.105 * k, -0.95, Math.PI + 0.95, false); p.lineTo(-0.1 * k, -0.2); p.lineTo(0.1 * k, -0.2); p.closePath(); return p; }

/** A key along -z: the teeth look at the wall, the bow at the visitor. */
function keyGeo(kind) {
  const parts = [new CylinderGeometry(0.036, 0.042, 1.02, 16).rotateX(Math.PI / 2).translate(0, 0, 0.1)]; for (const z of [0.56, 0.48, -0.1]) parts.push(new TorusGeometry(0.052, 0.018, 8, 20).translate(0, 0, z));
  parts.push(box(0.03, 0.2, 0.2, 0, -0.12, -0.28), box(0.032, 0.09, 0.05, 0, -0.24, -0.35), box(0.032, 0.09, 0.05, 0, -0.24, -0.21), new SphereGeometry(0.05, 14, 10).translate(0, 0, -0.42));
  if (kind === 0) parts.push(new TorusGeometry(0.2, 0.038, 10, 34).rotateY(Math.PI / 2).translate(0, 0, 0.82)); else if (kind === 1) for (const [y, z] of [[0.13, 0.76], [-0.13, 0.76], [0, 0.96]]) parts.push(new TorusGeometry(0.115, 0.034, 10, 26).rotateY(Math.PI / 2).translate(0, y, z)); else parts.push(new TorusGeometry(0.19, 0.036, 10, 4).rotateY(Math.PI / 2).translate(0, 0, 0.82), new TorusGeometry(0.075, 0.024, 8, 20).rotateY(Math.PI / 2).translate(0, 0, 0.82));
  return flat(parts);
}

export function build({ scene, key, lamp, redraw }) {
  scene.fog = new Fog('#1d1026', 14, 34); scene.environmentIntensity = 0.5; key.color.set('#ffe2b8'); key.intensity = 2.1; key.position.set(-3.4, 8.2, 7.4); Object.assign(key.shadow.camera, { left: -8, right: 7, top: 6, bottom: -5 }); key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 5;
  const mesh = (geo, mat, parent = scene, cast = true) => { const m = new Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m; };
  const scratch = normalsOf(noise(256, 70, 2), 256, 1.1, { repeat: [2, 2] }); const grain = normalsOf(noise(256, 26, 4), 256, 1.4, { repeat: [6, 4] });
  const brassMap = paint(512, 512, brassTone, { repeat: [0.6, 0.6] });
  const brass = new MeshStandardMaterial({ map: brassMap, metalness: 0.86, roughness: 0.36, normalMap: scratch }); const steel = new MeshStandardMaterial({ color: '#b9b3c4', metalness: 0.92, roughness: 0.28, normalMap: scratch }); const iron = new MeshStandardMaterial({ color: '#4d4356', metalness: 0.8, roughness: 0.46, normalMap: scratch }); const black = new MeshStandardMaterial({ color: '#17101d', roughness: 0.6, metalness: 0.4 });
  const wood = new MeshStandardMaterial({ map: walnut(), roughness: 0.52, normalMap: grain }); const velvet = new MeshStandardMaterial({ color: '#43205f', roughness: 1, normalMap: grain });

  // wall, cabinet and shelf
  mesh(new PlaneGeometry(26, 13).translate(0, 0.6, -0.5), new MeshStandardMaterial({ map: plaster(), roughness: 0.95, normalMap: grain }), scene, false);
  mesh(flat([round(8.4, 5.6, 0.16, 0.05, 1.2, 0.1, -0.36)]), velvet); const T = 0.3; mesh(flat([round(8.4 + T, T, 0.5, 0.06, 1.2, 2.95, -0.2), round(8.4 + T, T, 0.5, 0.06, 1.2, -2.75, -0.2), round(T, 5.9, 0.5, 0.06, -3.05, 0.1, -0.2), round(T, 5.9, 0.5, 0.06, 5.45, 0.1, -0.2), round(8.2, 0.12, 0.34, 0.04, 1.2, 0.02, -0.2)]), wood);
  mesh(flat([round(16, 0.34, 1.5, 0.05, 0, -3.35, 0.1)]), wood); mesh(flat([[-2.86, 2.76], [5.26, 2.76], [-2.86, -2.56], [5.26, -2.56]].flatMap(([x, y]) => [round(0.44, 0.44, 0.1, 0.03, x, y, 0.06), new SphereGeometry(0.05, 12, 8).translate(x, y, 0.13)])), brass);
  // spot rail above the cabinet
  mesh(flat([round(12, 0.07, 0.07, 0.02, 0.4, 4.05, 1.3)]), black); for (const x of [-3.9, 0, 3.6]) { const c = new Group(); c.position.set(x, 3.86, 1.3); c.rotation.x = 0.5; scene.add(c); mesh(flat([new CylinderGeometry(0.15, 0.19, 0.46, 22), new CylinderGeometry(0.03, 0.03, 0.3, 8).translate(0, 0.3, 0)]), black, c); mesh(new CircleGeometry(0.16, 24).rotateX(Math.PI / 2).translate(0, -0.235, 0), new MeshBasicMaterial({ color: '#fff1d0' }), c, false); lamp(x, 3.62, 1.42, 1.3, '#ffdca0'); }

  // shelf things: a padlock and a stack of old ledgers
  const pad = new Group(); pad.position.set(-4.75, -2.72, 0.35); pad.rotation.y = 0.35; scene.add(pad); mesh(flat([round(0.9, 0.78, 0.34, 0.1, 0, 0, 0)]), iron, pad); mesh(new TubeGeometry(new CatmullRomCurve3([[-0.28, 0.34], [-0.29, 0.66], [-0.17, 0.88], [0, 0.95], [0.17, 0.88], [0.29, 0.66], [0.28, 0.34]].map(([x, y]) => new Vector3(x, y, 0))), 40, 0.068, 12), steel, pad); mesh(flat([new CylinderGeometry(0.2, 0.2, 0.05, 26).rotateX(Math.PI / 2).translate(0, -0.02, 0.18), ...[[-0.34, 0.28], [0.34, 0.28], [-0.34, -0.28], [0.34, -0.28]].map(([x, y]) => new SphereGeometry(0.035, 10, 8).translate(x, y, 0.17))]), brass, pad); mesh(flat([new CircleGeometry(0.05, 16).translate(0, 0.01, 0.207), box(0.045, 0.13, 0.002, 0, -0.07, 0.207)]), black, pad, false);
  [['#5d2a3a', 1.5, 0.26, 0.05], ['#2d3f55', 1.36, 0.2, -0.08], ['#6b4a26', 1.42, 0.24, 0.12]].reduce((y, [tone, w, h, r]) => { const b = new Group(); b.position.set(3.9, y + h / 2, 0.3); b.rotation.y = r; scene.add(b); mesh(round(w, h, 0.8, 0.03, 0, 0, 0), new MeshStandardMaterial({ color: tone, roughness: 0.75, normalMap: grain }), b); mesh(box(w - 0.06, h - 0.07, 0.8, 0.02, 0, -0.02), new MeshStandardMaterial({ color: '#e9dcc0', roughness: 0.95 }), b); mesh(flat([-0.5, -0.38, 0.42].map((x) => box(0.03, h + 0.012, 0.81, x, 0, 0.002))), brass, b, false); return y + h; }, -3.18);

  // locks
  const plates = [plate(0), plate(1), plate(2)]; const seat = new LatheGeometry([[0.13, 0], [0.2, 0], [0.24, 0.03], [0.2, 0.06], [0.13, 0.06]].map(([x, y]) => new Vector2(x, y)), 36).rotateX(Math.PI / 2).scale(1, 1.55, 1).translate(0, 0.02, 0.13);
  const hidden = new MeshBasicMaterial({ visible: false }); const locks = Array.from({ length: N }, (_, i) => {
    const g = new Group(); g.userData.i = i; g.position.set(-1.72 + (i % 4) * 1.95, i < 4 ? 1.62 : -1.18, -0.12); scene.add(g);
    const metal = i % 3 === 1 ? steel : i % 3 === 2 ? iron : brass; const body = new Group(); g.add(body); mesh(plates[i % 3], metal, body); mesh(seat, i % 3 === 0 ? steel : brass, body); const screws = [[-0.44, -0.42], [0.44, -0.42], [-0.44, 0.44], [0.44, 0.44]].map(([x, y]) => new SphereGeometry(0.052, 14, 10).scale(1, 1, 0.5).translate(x * (i % 3 === 1 ? 0.96 : 1), y, 0.15)); mesh(flat(screws), i % 3 === 0 ? steel : brass, body);
    const glow = mesh(new PlaneGeometry(0.5, 0.62).translate(0, 0.02, 0.012), new MeshBasicMaterial({ color: '#ffb84d' }), body, false); const halo = lamp(0, 0.05, 0.42, 1.9, '#ffbd5c', g);
    const print = paint(512, 224, () => {}); const tag = new Group(); tag.position.set(0, -0.98, 0.06); g.add(tag); mesh(round(1.56, 0.66, 0.05, 0.02, 0, 0, 0), brass, tag); mesh(new PlaneGeometry(1.46, 0.57).translate(0, 0, 0.03), new MeshBasicMaterial({ map: print, toneMapped: false }), tag, false); mesh(flat([new SphereGeometry(0.022, 10, 8).translate(-0.74, 0, 0.034), new SphereGeometry(0.022, 10, 8).translate(0.74, 0, 0.034)]), iron, tag, false);
    mesh(box(1.8, 2.3, 0.3, 0, -0.18, 0.1), hidden, g, false); return { g, body, glow, halo, print, tag, on: 0, lit: 0, pop: 0, phase: rnd() * 9 };
  });

  // the ring on its hook, the keys swing
  const hook = mesh(flat([round(0.5, 0.7, 0.1, 0.05, 0, 0.1, -0.42), new TubeGeometry(new CatmullRomCurve3([[0, 0.12, -0.36], [0, 0.1, 0], [0, -0.1, 0.16], [0, -0.02, 0.32]].map((p) => new Vector3(...p))), 24, 0.06, 10)]), iron); hook.position.set(-4.75, 2.75, 0);
  const ring = new Group(); ring.position.set(-4.75, 2.66, 0.1); scene.add(ring); mesh(new TorusGeometry(0.86, 0.055, 14, 72).translate(0, -0.84, 0), steel, ring);
  const kinds = [keyGeo(0), keyGeo(1), keyGeo(2)]; const kmat = [brass, steel, iron]; const keys = Array.from({ length: 7 }, (_, k) => { const a = -Math.PI / 2 + (k - 3) * 0.3; const p = new Group(); p.position.set(Math.cos(a) * 0.86, -0.84 + Math.sin(a) * 0.86, 0); ring.add(p); const m = mesh(kinds[k % 3], kmat[(k + (k > 3 ? 1 : 0)) % 3], p); const s = 1.05 + (k % 3) * 0.16; m.scale.setScalar(s); m.rotation.set(-Math.PI / 2, 0, 0); m.position.y = -0.98 * s; p.rotation.y = 0.5 + k * 0.42; return { p, m, phase: k * 1.3, rest: (k - 3) * 0.1 }; });

  // the travelling key
  const run = new Group(); scene.add(run); const turn = new Group(); run.add(turn); mesh(kinds[0], brass, turn).scale.setScalar(1.15); const spark = lamp(0, 0, 0.3, 0.9, '#ffd58a', run);
  const home = new Vector3(-3.35, -0.4, 2.0); const q0 = new Quaternion().setFromEuler(new Euler(0.5, -0.9, 0.5)); const q1 = new Quaternion(); const at = new Vector3(); const from = home.clone();
  const write = (l, d) => { const g = l.print.image.getContext('2d'); const s = g.createLinearGradient(0, 0, 0, 224); s.addColorStop(0, '#fbf6ea'); s.addColorStop(1, '#eee3cd'); g.fillStyle = s; g.fillRect(0, 0, 512, 224); g.fillStyle = '#4b2171'; g.textAlign = 'left'; g.textBaseline = 'middle'; const num = d.value.toLocaleString('vi-VN'); g.font = `700 ${num.length > 2 ? 104 : 136}px ${FACE}`; g.fillText(num, 26, 120); const x = 26 + g.measureText(num).width + 24; const width = 492 - x; g.fillStyle = '#33203f'; let px = 48; let lines; do { g.font = `600 ${px}px ${FACE}`; lines = ['']; for (const w of d.label.split(/\s+/)) { const t = `${lines[lines.length - 1]} ${w}`.trim(); if (g.measureText(t).width > width && lines[lines.length - 1]) lines.push(w); else lines[lines.length - 1] = t; } px -= 2; } while (px > 24 && (lines.length > 3 || lines.some((t) => g.measureText(t).width > width))); lines.slice(0, 3).forEach((t, k) => g.fillText(t, x, 114 + (k - (Math.min(3, lines.length) - 1) / 2) * (px + 9))); l.print.needsUpdate = true; };
  let count = 0; let now = 0; let clock = 0; let picked = -1;
  const warm = new Color('#ffb84d'); const off = new Color('#1a1020');

  return {
    eye: [0.35, 0.7, 11.6], look: [0.05, -0.02, 0], fov: 38, aspect: 1.42, sway: 0.9, hot: locks.map((l) => l.g),
    setData(list = []) { const rows = (list || []).slice(0, N); count = rows.length; locks.forEach((l, i) => { l.g.visible = i < count; if (rows[i]) { write(l, rows[i]); l.on = rows[i].people > 0 ? 1 : 0; } }); run.visible = count > 0; now = 0; clock = 0; },
    update(t, dt, { open, mouse }) {
      const e = 1 - Math.pow(0.88, dt); const s = dt / 60;
      if (open !== picked) { picked = open; if (open >= 0 && open !== now) { from.copy(run.position); now = open; clock = 0; } } clock += s;
      const T0 = 1.25; const T1 = 2.1; const T2 = open >= 0 ? 1e9 : 3.6; const T3 = T2 + 0.7; if (count && clock > T3) { from.copy(run.position); now = (now + 1) % count; clock = 0; }
      const l = locks[now]; const smooth = (v) => v * v * (3 - 2 * v); const go = smooth(clamp(clock / T0, 0, 1)); const push = smooth(clamp((clock - T0) / 0.4, 0, 1)); const twist = smooth(clamp((clock - T0 - 0.4) / 0.45, 0, 1)); const back = clamp((clock - T2) / 0.7, 0, 1);
      if (l) { at.set(l.g.position.x, l.g.position.y + 0.14, l.g.position.z + 1.5); run.position.lerpVectors(from, at, go); run.position.y += Math.sin(go * Math.PI) * 0.45; run.position.z += Math.sin(go * Math.PI) * 0.9 - push * 0.82 + back * 0.82; run.quaternion.slerpQuaternions(q0, q1, clock < 0.02 && from.distanceTo(home) < 0.1 ? 0 : smooth(clamp(clock / 0.7, 0, 1))); turn.rotation.z = (twist - back) * Math.PI * 0.5; }
      locks.forEach((k, i) => { const on = i === now && clock > T0 + 0.6 && clock < T2 + 0.2 ? 1 : 0; k.lit += (Math.max(on, k.on * 0.26) - k.lit) * e; k.pop += ((open === i ? 1 : 0) - k.pop) * e; k.glow.material.color.copy(off).lerp(warm, clamp(k.lit + Math.sin(t * 1.3 + k.phase) * 0.04 * k.on, 0, 1)); k.halo.material.opacity = k.lit * 0.2; k.g.position.z = -0.12 + k.pop * 0.16; k.tag.rotation.x = Math.sin(t * 5 + k.phase) * 0.03 * k.pop; });
      spark.material.opacity = 0.18 + twist * (1 - back) * 0.5; ring.rotation.z = Math.sin(t * 0.8) * 0.035 + mouse.x * 0.05; keys.forEach((k) => { k.p.rotation.z = k.rest + Math.sin(t * 1.25 + k.phase) * 0.075 - mouse.x * 0.1; k.p.rotation.y += Math.sin(t * 0.7 + k.phase) * 0.0012 * dt; }); redraw();
    },
  };
}
