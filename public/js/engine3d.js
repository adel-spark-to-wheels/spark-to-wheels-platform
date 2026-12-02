// Interactive 3D inline-4 petrol engine (16 valves, DOHC), built procedurally with Three.js.
// Real kinematics: slider-crank piston motion, 1-3-4-2 firing order, valve lift tied to the cam angle.
import * as THREE from 'three';
import { OrbitControls } from './vendor/three/OrbitControls.js';
import { RoomEnvironment } from './vendor/three/RoomEnvironment.js';

const D2R = Math.PI / 180;
// geometry (1 unit = 1 cm)
const B = 8, R = 4.3, L = 14, S = 10, COMP = 3.0, YH = R + L + COMP + 0.4; // YH: cylinder head face
const XS = [-15, -5, 5, 15];
const FIRE = [0, 540, 180, 360]; // crank angle at which each cylinder starts its power stroke (1-3-4-2)
const VLIFT = 0.8, CAMY = YH + 10.5, VX = 1.6, VZ = 2.0;

const STROKES = [
  { key: 'power', ar: 'القدرة', en: 'Power', c0: 0, color: 0xff5a1f, op: 0.55, desc: 'اشتعال الخليط بشرارة الشمعة يدفع المكبس لأسفل ويدير المرفق، وهذا هو الشوط الوحيد الذي ينتج شغلًا.' },
  { key: 'exhaust', ar: 'العادم', en: 'Exhaust', c0: 180, color: 0x9aa0a6, op: 0.4, desc: 'يصعد المكبس ويدفع الغازات المحترقة خارج الأسطوانة عبر صمام العادم المفتوح.' },
  { key: 'intake', ar: 'السحب', en: 'Intake', c0: 360, color: 0x4fc3f7, op: 0.28, desc: 'ينزل المكبس ويفتح صمام السحب فيدخل الهواء والوقود إلى الأسطوانة.' },
  { key: 'compression', ar: 'الضغط', en: 'Compression', c0: 540, color: 0xffb74d, op: 0.45, desc: 'يغلق الصمامان ويصعد المكبس فيضغط الخليط ويرفع حرارته وضغطه قبل الإشعال.' },
];
const strokeOf = (c) => STROKES.find((s) => c >= s.c0 && c < s.c0 + 180) || STROKES[0];

const PARTS = {
  block: ['كتلة الأسطوانات', 'Cylinder Block', 'الهيكل الرئيسي للمحرك، يحتوي الأسطوانات ومجاري التبريد والزيت ويحمل عمود المرفق.'],
  head: ['رأس الأسطوانات', 'Cylinder Head', 'يغلق أعلى الأسطوانات ويحمل الصمامات والشمعات ومجاري السحب والعادم.'],
  piston: ['المكبس', 'Piston', 'يتحرك صعودًا وهبوطًا داخل الأسطوانة وينقل ضغط الاحتراق إلى ذراع التوصيل.'],
  rings: ['شنابر المكبس', 'Piston Rings', 'تمنع تسرب الغاز إلى علبة المرفق وتكشط الزيت عن جدار الأسطوانة.'],
  rod: ['ذراع التوصيل', 'Connecting Rod', 'يربط المكبس بعمود المرفق ويحوّل الحركة الخطية إلى دورانية.'],
  crank: ['عمود المرفق', 'Crankshaft', 'يحوّل حركة المكابس إلى دوران. الأوزان المقابلة تعادل كتلة المكبس والذراع.'],
  flywheel: ['الحدافة', 'Flywheel', 'كتلة دوارة تخزّن الطاقة وتنعّم الدوران بين أشواط القدرة، وتحمل ترس بدء التشغيل.'],
  pulley: ['بكرة المرفق', 'Crank Pulley', 'تدير الملحقات مثل المولد ومضخة الماء بواسطة السيور.'],
  cam: ['عمود الكامات', 'Camshaft', 'يدور بنصف سرعة المرفق وتفتح بروزاته الصمامات في توقيتها.'],
  sprocket: ['ترس التوقيت', 'Timing Sprocket', 'يربط الكامات بالمرفق بنسبة 2 إلى 1 لضبط توقيت الصمامات.'],
  intake: ['صمام السحب', 'Intake Valve', 'يفتح لإدخال الهواء والوقود في شوط السحب.'],
  exhaust: ['صمام العادم', 'Exhaust Valve', 'يفتح لإخراج الغازات المحترقة في شوط العادم.'],
  spring: ['زنبرك الصمام', 'Valve Spring', 'يعيد الصمام إلى مقعده ويبقيه مغلقًا بعد مرور بروز الكامة.'],
  plug: ['شمعة الإشعال', 'Spark Plug', 'تولّد الشرارة التي تشعل الخليط قبل النقطة الميتة العليا بقليل.'],
  imani: ['مشعب السحب', 'Intake Manifold', 'يوزّع الهواء على الأسطوانات.'],
  emani: ['مشعب العادم', 'Exhaust Manifold', 'يجمع غازات العادم من الأسطوانات.'],
  pan: ['حوض الزيت', 'Oil Pan', 'خزان زيت التزييت أسفل المحرك.'],
  chamber: ['غرفة الاحتراق', 'Combustion Chamber', 'الحيز بين تاج المكبس ورأس الأسطوانة حيث يُضغط الخليط ويحترق.'],
};

export function mountEngine3D(root) {
  root.innerHTML = `<div class="e3d">
  <div class="e3d-stage"><canvas class="e3d-canvas"></canvas><div class="e3d-labels"></div><div class="e3d-hint">اسحب للتدوير · قرّب بإصبعين أو العجلة · المس أي قطعة لمعرفة وظيفتها</div><div class="e3d-info" hidden></div><div class="e3d-err" hidden></div></div>
  <div class="e3d-panel">
    <div class="e3d-row"><button class="btn primary" id="e3run">▶ تشغيل المحرك · Start</button>
      <label class="e3d-sl">السرعة <input type="range" id="e3speed" min="0.05" max="2" step="0.05" value="0.4"><b id="e3sv">0.4×</b></label></div>
    <div class="e3d-modes" role="radiogroup"><label><input type="radio" name="e3mode" value="info" checked> معلومات القطعة</label><label><input type="radio" name="e3mode" value="dis"> فك وتركيب</label><label><input type="radio" name="e3mode" value="train"> تدريب أعطال</label></div>
    <div class="e3d-dis" id="e3dis" hidden></div>
    <div class="e3d-train" id="e3train" hidden></div>
    <div class="e3d-strokes"><span>اقفز إلى شوط الأسطوانة 1:</span><button class="btn sm" data-s="power">القدرة · Power</button><button class="btn sm" data-s="exhaust">العادم · Exhaust</button><button class="btn sm" data-s="intake">السحب · Intake</button><button class="btn sm" data-s="compression">الضغط · Compression</button></div>
    <div class="e3d-cyl" id="e3cyl"></div>
    <div class="e3d-tog"><label><input type="checkbox" data-t="cut" checked> مقطع جزئي (Cutaway)</label><label><input type="checkbox" data-t="labels"> أسماء القطع (Labels)</label>
      <label class="e3d-sl">تفكيك <input type="range" id="e3exp" min="0" max="1" step="0.02" value="0"></label></div>
    <div class="e3d-vis"><b>إظهار / إخفاء:</b></div>
  </div></div>`;
  const stage = root.querySelector('.e3d-stage'), canvas = root.querySelector('canvas'), labelsEl = root.querySelector('.e3d-labels');
  const infoEl = root.querySelector('.e3d-info'), errEl = root.querySelector('.e3d-err');
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
  catch (e) { errEl.hidden = false; errEl.textContent = 'متصفحك لا يدعم WebGL المطلوب للعرض ثلاثي الأبعاد.'; return () => {}; }
  const small = matchMedia('(max-width: 700px)').matches;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, small ? 1.5 : 2));
  renderer.shadowMap.enabled = !small; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.localClippingEnabled = true;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x12151a);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  const camera = new THREE.PerspectiveCamera(38, 1, 1, 400); camera.position.set(64, 50, 84);
  const controls = new OrbitControls(camera, canvas); controls.target.set(0, 7, 0); controls.enableDamping = true; controls.minDistance = 25; controls.maxDistance = 220; controls.maxPolarAngle = Math.PI * 0.62; controls.update();
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(40, 80, 50); sun.castShadow = !small; sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 10, far: 200 }); scene.add(sun);
  const rim = new THREE.DirectionalLight(0x88aaff, 0.9); rim.position.set(-50, 20, -40); scene.add(rim);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(80, 48), new THREE.MeshStandardMaterial({ color: 0x1b1f26, roughness: 0.85, metalness: 0.1 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -14.5; floor.receiveShadow = true; scene.add(floor);

  // ---------- materials ----------
  const clip = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0); // removes z > 0 when cutaway is on
  const clipOn = [clip];
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const M = {
    steel: std({ color: 0xc3c7cc, metalness: 1, roughness: 0.28 }),
    dark: std({ color: 0x3a3e45, metalness: 0.9, roughness: 0.4 }),
    alu: std({ color: 0xd9dde2, metalness: 1, roughness: 0.38 }),
    block: std({ color: 0x4d6a8a, metalness: 0.75, roughness: 0.5, side: THREE.DoubleSide, transparent: true, opacity: 0.38, clippingPlanes: clipOn, depthWrite: false }),
    liner: std({ color: 0x9aa4ae, metalness: 1, roughness: 0.2, side: THREE.DoubleSide, transparent: true, opacity: 0.55, clippingPlanes: clipOn, depthWrite: false }),
    head: std({ color: 0x8a96a3, metalness: 0.9, roughness: 0.42, side: THREE.DoubleSide, transparent: true, opacity: 0.55, clippingPlanes: clipOn, depthWrite: false }),
    pan: std({ color: 0x2a2e35, metalness: 0.8, roughness: 0.55, side: THREE.DoubleSide, clippingPlanes: clipOn }),
    valve: std({ color: 0xeceff1, metalness: 1, roughness: 0.18 }),
    exv: std({ color: 0xb08968, metalness: 1, roughness: 0.3 }),
    spring: std({ color: 0xd9381e, metalness: 0.6, roughness: 0.35 }),
    ceramic: std({ color: 0xf4f1ea, metalness: 0, roughness: 0.25 }),
    brass: std({ color: 0xd4a017, metalness: 1, roughness: 0.3 }),
    ring: std({ color: 0x20242a, metalness: 1, roughness: 0.3 }),
    rod: std({ color: 0xa7acb3, metalness: 1, roughness: 0.32 }),
    crank: std({ color: 0xb9bec5, metalness: 1, roughness: 0.3 }),
    cw: std({ color: 0x7d838b, metalness: 1, roughness: 0.4 }),
    imani: std({ color: 0x2d6cdf, metalness: 0.6, roughness: 0.4 }),
    emani: std({ color: 0x8c3b24, metalness: 0.8, roughness: 0.55 }),
    cam: std({ color: 0x9fb6cf, metalness: 1, roughness: 0.25 }),
    belt: std({ color: 0x111111, roughness: 0.9 }),
  };
  const chamberMat = new THREE.MeshStandardMaterial({ color: 0x4fc3f7, transparent: true, opacity: 0.3, roughness: 0.2, depthWrite: false, emissive: 0x000000 });

  // ---------- helpers ----------
  const grp = (name) => { const g = new THREE.Group(); g.name = name; scene.add(g); return g; };
  const mesh = (geo, mat, part, parent) => { const m = new THREE.Mesh(geo, mat); m.userData.part = part; m.castShadow = !small; m.receiveShadow = !small; parent.add(m); return m; };
  const cylX = (r, len, seg = 32) => new THREE.CylinderGeometry(r, r, len, seg).rotateZ(Math.PI / 2); // axis along x
  const yzPoly = (ptsZY, depth) => { // polygon given as (z,y), extruded along x
    const sh = new THREE.Shape(ptsZY.map(([z, y]) => new THREE.Vector2(-z, y)));
    const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false }); g.translate(0, 0, -depth / 2); g.rotateY(Math.PI / 2); return g;
  };
  const anchor = (parent, x, y, z) => { const o = new THREE.Object3D(); o.position.set(x, y, z); parent.add(o); return o; };
  const parts = {}; const reg = (key, root, anchorObj) => { parts[key] = { root, anchor: anchorObj, meshes: [] }; root.traverse((o) => { if (o.isMesh) o.userData.part = key; }); };

  // ---------- block, liners, oil pan ----------
  const gBlock = grp('block');
  mesh(new THREE.BoxGeometry(44, YH + 8, 12), M.block, 'block', gBlock).position.set(0, (YH - 8) / 2, 0);
  XS.forEach((x) => {
    const liner = mesh(new THREE.CylinderGeometry(B / 2 + 0.25, B / 2 + 0.25, YH - 3, 40, 1, true), M.liner, 'block', gBlock); liner.position.set(x, (YH + 3) / 2, 0);
  });
  const gPan = grp('pan'); mesh(new THREE.BoxGeometry(44, 6, 12), M.pan, 'pan', gPan).position.set(0, -11.5, 0); mesh(new THREE.BoxGeometry(46, 0.8, 14), M.pan, 'pan', gPan).position.set(0, -8.4, 0);
  reg('block', gBlock, anchor(gBlock, 20, 4, 6)); reg('pan', gPan, anchor(gPan, 20, -11, 6));

  // ---------- head ----------
  const gHead = grp('head');
  mesh(new THREE.BoxGeometry(44, 4, 12), M.head, 'head', gHead).position.set(0, YH + 2, 0);
  XS.forEach((x) => { // bearing caps on the head (static)
    [-1, 1].forEach((sz) => mesh(new THREE.BoxGeometry(2.4, 1.2, 3.2), M.dark, 'head', gHead).position.set(x + 5, YH + 4.6, sz * VZ));
  });
  reg('head', gHead, anchor(gHead, -20, YH + 3, 6));

  // ---------- manifolds ----------
  const gIn = grp('imani'), gEx = grp('emani');
  const plenum = (g, mat, sz, part) => {
    mesh(cylX(2.4, 40, 24), mat, part, g).position.set(0, YH + 4, sz * 13);
    XS.forEach((x) => {
      const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(x, YH + 2, sz * 5), new THREE.Vector3(x, YH + 2.4, sz * 8), new THREE.Vector3(x, YH + 4, sz * 12)]);
      mesh(new THREE.TubeGeometry(curve, 16, 1.3, 14), mat, part, g);
    });
  };
  plenum(gIn, M.imani, -1, 'imani'); plenum(gEx, M.emani, 1, 'emani');
  reg('imani', gIn, anchor(gIn, 0, YH + 7, -13)); reg('emani', gEx, anchor(gEx, 0, YH + 7, 13));

  // ---------- spark plugs ----------
  const gPlug = grp('plug');
  XS.forEach((x) => {
    const g = new THREE.Group(); g.position.set(x, YH, 0);
    mesh(new THREE.CylinderGeometry(0.5, 0.5, 2.4, 20), M.steel, 'plug', g).position.y = 0.9;
    mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.7, 6), M.steel, 'plug', g).position.y = 2.4;
    mesh(new THREE.CylinderGeometry(0.5, 0.62, 6.4, 20), M.ceramic, 'plug', g).position.y = 5.9;
    for (let k = 0; k < 3; k++) mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.18, 20), M.ceramic, 'plug', g).position.y = 4 + k * 1.1;
    mesh(new THREE.CylinderGeometry(0.22, 0.22, 2.4, 12), M.brass, 'plug', g).position.y = 10;
    mesh(new THREE.BoxGeometry(0.08, 0.08, 0.9), M.dark, 'plug', g).position.set(0, -0.15, 0.25);
    gPlug.add(g);
  });
  reg('plug', gPlug, anchor(gPlug, XS[3], YH + 11, 0));
  const sparkLights = XS.map((x) => { const l = new THREE.PointLight(0xaee1ff, 0, 18, 2); l.position.set(x, YH - 0.6, 0); scene.add(l); return l; });
  const sparkSprites = XS.map((x) => { const s = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 12), new THREE.MeshBasicMaterial({ color: 0xcdeeff, transparent: true, opacity: 0 })); s.position.set(x, YH - 0.4, 0); scene.add(s); return s; });

  // ---------- valve train ----------
  const gValves = grp('valves'), gSpring = grp('spring'); const valves = []; // {g, type, cyl, spring}
  const valveGeo = new THREE.LatheGeometry([[0, -0.1], [1.05, -0.05], [1.1, 0.1], [0.62, 0.22], [0.2, 0.55], [0.18, 8.5], [0.12, 8.5], [0, 8.5]].map(([r, y]) => new THREE.Vector2(r, y)), 28);
  const bucketGeo = new THREE.CylinderGeometry(0.95, 0.95, 0.6, 24);
  const springCurve = (h) => { const pts = []; const turns = 7; for (let i = 0; i <= turns * 18; i++) { const t = i / (turns * 18); const a = t * turns * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * 0.75, t * h, Math.sin(a) * 0.75)); } return new THREE.CatmullRomCurve3(pts); };
  const springGeo = new THREE.TubeGeometry(springCurve(4.6), 140, 0.1, 6);
  XS.forEach((x, ci) => {
    [['intake', -1], ['exhaust', 1]].forEach(([type, sz]) => [-1, 1].forEach((sx) => {
      const g = new THREE.Group(); g.position.set(x + sx * VX, YH, sz * VZ);
      mesh(valveGeo, type === 'intake' ? M.valve : M.exv, type, g);
      mesh(bucketGeo, M.dark, type, g).position.y = 8.8;
      gValves.add(g);
      const sp = new THREE.Group(); sp.position.set(x + sx * VX, YH + 4, sz * VZ); mesh(springGeo, M.spring, 'spring', sp); gSpring.add(sp);
      mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.15, 20), M.dark, 'spring', sp).position.y = 0; // seat
      valves.push({ g, sp, type, cyl: ci });
    }));
  });
  reg('intake', gValves, anchor(gValves, XS[0] - VX, YH + 6, -VZ)); reg('spring', gSpring, anchor(gSpring, XS[3] + VX, YH + 6, VZ));
  parts.exhaust = { root: gValves, anchor: anchor(gValves, XS[0] + VX, YH + 6, VZ), meshes: [] };

  // ---------- camshafts ----------
  const gCams = grp('cam'); const camShafts = [];
  const lobePts = []; for (let i = 0; i < 144; i++) { const a = (i / 144) * 360 - 180; const lift = Math.abs(a) < 62 ? VLIFT * 0.5 * (1 + Math.cos((a / 62) * Math.PI)) : 0; const r = 1.4 + lift; lobePts.push([r * Math.sin(a * D2R), r * Math.cos(a * D2R)]); }
  const lobeGeo = yzPoly(lobePts.map(([z, y]) => [z, y]), 1.0);
  const sprocketGeo = new THREE.CylinderGeometry(3.7, 3.7, 0.9, 36).rotateZ(Math.PI / 2);
  [['intake', -1], ['exhaust', 1]].forEach(([type, sz]) => {
    const sh = new THREE.Group(); sh.position.set(0, CAMY, sz * VZ);
    mesh(cylX(0.9, 46, 20), M.cam, 'cam', sh);
    XS.forEach((x, ci) => {
      // lobe peak when crank angle (cycle) = fire + (type==intake ? 450 : 270)
      const peakTheta = (FIRE[ci] + (type === 'intake' ? 450 : 270)) % 720; const camPeak = peakTheta / 2; // cam angle at peak
      [-1, 1].forEach((sx) => { const lobe = mesh(lobeGeo, M.cam, 'cam', sh); lobe.position.x = x + sx * VX; lobe.rotation.x = (180 - camPeak) * D2R; });
    });
    const sp = mesh(sprocketGeo, M.dark, 'sprocket', sh); sp.position.x = -23.2;
    for (let k = 0; k < 12; k++) { const t = mesh(new THREE.BoxGeometry(1, 0.7, 0.7), M.dark, 'sprocket', sh); const a = (k / 12) * Math.PI * 2; t.position.set(-23.2, Math.cos(a) * 3.9, Math.sin(a) * 3.9); t.rotation.x = -a; }
    gCams.add(sh); camShafts.push(sh);
  });
  reg('cam', gCams, anchor(gCams, 8, CAMY + 1.3, -VZ)); parts.sprocket = { root: gCams, anchor: anchor(gCams, -23.2, CAMY + 4.2, VZ), meshes: [] };

  // ---------- pistons & rods ----------
  const gPis = grp('piston'), gRod = grp('rod'); const pistons = [], rods = [];
  const pistonGeo = new THREE.CylinderGeometry(B / 2 - 0.05, B / 2 - 0.05, 5.5, 40);
  const ringGeo = new THREE.TorusGeometry(B / 2 - 0.02, 0.12, 8, 40).rotateX(Math.PI / 2);
  const pinGeo = cylX(0.85, 6.6, 20);
  const roundedRodShape = (() => { const pts = [[-0.7, 0.9], [-0.6, L - 1.1], [0.6, L - 1.1], [0.7, 0.9]]; return pts; })();
  const rodBodyGeo = yzPoly(roundedRodShape.map(([z, y]) => [z, y]), 0.5);
  const flangeGeo = new THREE.BoxGeometry(1.5, L - 2.6, 0.18);
  XS.forEach((x) => {
    const p = new THREE.Group(); mesh(pistonGeo, M.alu, 'piston', p).position.y = 0.25;
    for (let k = 0; k < 3; k++) mesh(ringGeo, M.ring, 'rings', p).position.y = COMP - 0.55 - k * 0.5;
    mesh(pinGeo, M.steel, 'piston', p); const dish = mesh(new THREE.CylinderGeometry(2.4, 2.8, 0.1, 28), M.dark, 'piston', p); dish.position.y = COMP + 0.0;
    gPis.add(p); pistons.push(p);
    const r = new THREE.Group();
    mesh(rodBodyGeo, M.rod, 'rod', r);
    [-1, 1].forEach((s) => { const f = mesh(flangeGeo, M.rod, 'rod', r); f.position.set(0, L / 2 + 0.2, s * 0.34); f.rotation.y = Math.PI / 2; });
    const big = mesh(cylX(2.15, 2.3, 32), M.rod, 'rod', r); big.position.y = 0;
    const small = mesh(cylX(1.15, 2.3, 24), M.rod, 'rod', r); small.position.y = L;
    gRod.add(r); rods.push(r);
  });
  reg('piston', gPis, anchor(gPis, XS[1] + 4.2, R + L + 2, 0)); parts.rings = { root: gPis, anchor: anchor(gPis, XS[2] - 4.2, R + L + 3.4, 0), meshes: [] }; reg('rod', gRod, anchor(gRod, XS[0] - 2.6, 9, 0));

  // ---------- crankshaft group ----------
  const gCrank = grp('crank'); const crankRot = new THREE.Group(); gCrank.add(crankRot);
  mesh(cylX(1.5, 47, 28), M.crank, 'crank', crankRot);
  const webSh = (() => { const rr = R; const sh = []; const ang = (t) => t; const pts = [];
    // counterweight: sector opposite the pin (pointing to -y)
    const sec = []; sec.push([0, 0]); for (let i = 0; i <= 16; i++) { const a = Math.PI + (i / 16 - 0.5) * 2 * 70 * D2R; sec.push([4.2 * Math.sin(a), 4.2 * Math.cos(a)]); } return sec; })();
  const cwGeo = yzPoly(webSh, 0.9);
  const armGeo = yzPoly([[-2.0, 0], [2.0, 0], [1.5, R], [-1.5, R]], 0.9);
  const hubGeo = cylX(2.1, 0.9, 28), bossGeo = cylX(2.0, 0.9, 28);
  const pinJGeo = cylX(1.6, 3.0, 28), mainGeo = cylX(2.0, 1.8, 28);
  XS.forEach((x, ci) => {
    const flip = ci === 1 || ci === 2; const th = flip ? Math.PI : 0;
    const pin = new THREE.Group(); pin.rotation.x = th; crankRot.add(pin);
    const pj = mesh(pinJGeo, M.crank, 'crank', pin); pj.position.set(x, R, 0);
    [-1, 1].forEach((sx) => {
      const wx = x + sx * 1.95;
      mesh(cwGeo, M.cw, 'crank', pin).position.x = wx; mesh(armGeo, M.crank, 'crank', pin).position.x = wx;
      mesh(hubGeo, M.crank, 'crank', pin).position.x = wx; const bo = mesh(bossGeo, M.crank, 'crank', pin); bo.position.set(wx, R, 0);
    });
  });
  [-20, -10, 0, 10, 20].forEach((x) => mesh(mainGeo, M.dark, 'crank', crankRot).position.x = x);
  const fly = new THREE.Group(); fly.position.x = 24.3; crankRot.add(fly);
  mesh(cylX(6.4, 1.7, 60), M.cw, 'flywheel', fly); mesh(cylX(6.7, 0.9, 72), M.dark, 'flywheel', fly).position.x = -0.1;
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; const h = mesh(cylX(0.5, 1.9, 12), M.dark, 'flywheel', fly); h.position.set(0, Math.cos(a) * 3.6, Math.sin(a) * 3.6); }
  const pul = new THREE.Group(); pul.position.x = -24.6; crankRot.add(pul);
  mesh(cylX(4.2, 1.8, 48), M.dark, 'pulley', pul); [0.5, -0.5].forEach((o) => mesh(new THREE.TorusGeometry(4.25, 0.18, 8, 48).rotateY(Math.PI / 2), M.steel, 'pulley', pul).position.x = o);
  const csp = mesh(new THREE.CylinderGeometry(1.85, 1.85, 0.9, 24).rotateZ(Math.PI / 2), M.dark, 'sprocket', crankRot); csp.position.x = -23.2;
  const gFly = fly, gPul = pul;
  parts.crank = { root: gCrank, anchor: anchor(scene, XS[2] - 2, 0, 3), meshes: [] };
  parts.flywheel = { root: fly, anchor: anchor(fly, 1, 4.5, 0), meshes: [] }; parts.pulley = { root: pul, anchor: anchor(pul, -1, 2.4, 0), meshes: [] };
  parts.chamber = { root: scene, anchor: anchor(scene, XS[1], YH - 1.2, 0), meshes: [] };

  // ---------- combustion chambers ----------
  const chambers = XS.map((x) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(B / 2 - 0.1, B / 2 - 0.1, 1, 36), chamberMat.clone()); m.userData.part = 'chamber'; scene.add(m); m.position.x = x; return m; });
  const flameLights = XS.map((x) => { const l = new THREE.PointLight(0xff7a2a, 0, 26, 2); l.position.set(x, YH - 2, 0); scene.add(l); return l; });

  gPlug.children.forEach((g, i) => g.traverse((o) => { o.userData.cyl = i; }));
  pistons.forEach((g, i) => g.traverse((o) => { o.userData.cyl = i; })); rods.forEach((g, i) => g.traverse((o) => { o.userData.cyl = i; }));
  valves.forEach((v) => { v.g.traverse((o) => { o.userData.cyl = v.cyl; }); v.sp.traverse((o) => { o.userData.cyl = v.cyl; }); }); chambers.forEach((m, i) => { m.userData.cyl = i; });
  // ---------- visibility toggles ----------
  const VIS = [['block', 'الكتلة', [gBlock]], ['head', 'الرأس', [gHead]], ['piston', 'المكابس', [gPis]], ['rod', 'الأذرع', [gRod]], ['crank', 'المرفق', [gCrank]], ['valve', 'الصمامات', [gValves, gSpring]], ['cam', 'الكامات', [gCams]], ['plug', 'الشمعات', [gPlug]], ['mani', 'المشعبات', [gIn, gEx]], ['pan', 'حوض الزيت', [gPan]]];
  const visEl = root.querySelector('.e3d-vis');
  VIS.forEach(([k, ar, gs]) => { const l = document.createElement('label'); l.innerHTML = `<input type="checkbox" checked data-v="${k}"> ${ar}`; l.firstChild.addEventListener('change', (e) => gs.forEach((g) => (g.visible = e.target.checked))); visEl.appendChild(l); });
  root.querySelector('[data-t=cut]').addEventListener('change', (e) => { clip.constant = e.target.checked ? 0 : 1000; });
  let showLabels = false; root.querySelector('[data-t=labels]').addEventListener('change', (e) => { showLabels = e.target.checked; labelsEl.style.display = showLabels ? 'block' : 'none'; });
  labelsEl.style.display = 'none';
  const labelDivs = {};
  Object.keys(PARTS).forEach((k) => { if (!parts[k]) return; const d = document.createElement('div'); d.className = 'e3d-lab'; d.innerHTML = `<span>${PARTS[k][0]}</span><small>${PARTS[k][1]}</small>`; labelsEl.appendChild(d); labelDivs[k] = d; });

  // ---------- state & UI ----------
  let theta = 20, omega = 0, isOn = false, speed = 0.4, explode = 0, mode = 'info', fault = null; const BASE = 90; // crank deg/s at 1x
  const runBtn = root.querySelector('#e3run'), spEl = root.querySelector('#e3speed'), svEl = root.querySelector('#e3sv'), cylEl = root.querySelector('#e3cyl');
  const disEl = root.querySelector('#e3dis'), trainEl = root.querySelector('#e3train');
  const toastMsg = (m) => { infoEl.hidden = false; infoEl.innerHTML = `<button class="e3d-x" aria-label="إغلاق">×</button><p>${m}</p>`; infoEl.querySelector('.e3d-x').onclick = () => (infoEl.hidden = true); };

  // removable assemblies (disassembly order rules: a part can only come off when everything bolted over it is already off)
  const RG = {
    plug: { g: [gPlug], off: [0, 45, 0], ar: 'شمعات الإشعال', req: [] },
    imani: { g: [gIn], off: [0, 28, -42], ar: 'مشعب السحب', req: [] },
    emani: { g: [gEx], off: [0, 28, 42], ar: 'مشعب العادم', req: [] },
    cams: { g: [gCams], off: [0, 55, 0], ar: 'عمودا الكامات', req: [] },
    valves: { g: [gValves, gSpring], off: [0, 32, 0], ar: 'الصمامات والزنبركات', req: ['cams'] },
    head: { g: [gHead], off: [0, 38, 0], ar: 'رأس الأسطوانات', req: ['plug', 'imani', 'emani', 'cams', 'valves'] },
    pist: { g: [gPis, gRod], off: [0, 62, 0], ar: 'المكابس وأذرع التوصيل', req: ['head'] },
    pan: { g: [gPan], off: [0, -26, 0], ar: 'حوض الزيت', req: [] },
    crank: { g: [gCrank], off: [0, -14, 38], ar: 'عمود المرفق والحدافة', req: ['pist', 'pan'] },
  };
  const PG = { plug: 'plug', imani: 'imani', emani: 'emani', cam: 'cams', sprocket: 'cams', intake: 'valves', exhaust: 'valves', spring: 'valves', head: 'head', piston: 'pist', rings: 'pist', rod: 'pist', pan: 'pan', crank: 'crank', flywheel: 'crank', pulley: 'crank' };
  const removed = {}, rem = {}; Object.keys(RG).forEach((k) => { removed[k] = false; rem[k] = 0; });
  const anyRemoved = () => Object.keys(removed).some((k) => removed[k]);
  const whyNoRemove = (k) => { const need = RG[k].req.filter((r) => !removed[r]); return need.length ? 'أزل أولًا: ' + need.map((r) => RG[r].ar).join('، ') : ''; };
  const whyNoInstall = (k) => { const on = Object.keys(RG).filter((q) => RG[q].req.includes(k) && removed[q]); return on.length ? 'ركّب أولًا: ' + on.map((r) => RG[r].ar).join('، ') + ' (تُركّب قبل ' + RG[k].ar + ')' : ''; };
  function setOn(on) {
    if (on && anyRemoved()) { toastMsg('لا يمكن تشغيل المحرك وبه قطع مفكوكة. ركّب كل القطع أولًا.'); return false; }
    isOn = on; runBtn.textContent = isOn ? '■ إيقاف · Stop' : '▶ تشغيل المحرك · Start'; runBtn.classList.toggle('stop', isOn); return true;
  }
  function removePart(k) { if (isOn) { toastMsg('أوقف المحرك أولًا قبل الفك.'); return false; } const w = whyNoRemove(k); if (w) { toastMsg(w); return false; } removed[k] = true; renderDis(); return true; }
  function installPart(k) { const w = whyNoInstall(k); if (w) { toastMsg(w); return false; } removed[k] = false; renderDis(); return true; }
  const ORDER = ['plug', 'imani', 'emani', 'cams', 'valves', 'head', 'pist', 'pan', 'crank'];
  function renderDis() {
    disEl.innerHTML = '<p class="e3d-note">المس قطعة في المشهد لفكّها، أو استخدم الأزرار. القطع تُفك بترتيبها الصحيح فقط، ويجب إيقاف المحرك.</p>' + ORDER.map((k) => { const rm = removed[k]; const why = rm ? whyNoInstall(k) : (isOn ? 'أوقف المحرك' : whyNoRemove(k)); return `<div class="e3d-dr ${rm ? 'off' : ''}"><span>${RG[k].ar}</span><b>${rm ? 'مفكوكة' : 'مركّبة'}</b><button class="btn sm" data-k="${k}" ${why ? 'disabled title="' + why + '"' : ''}>${rm ? 'تركيب' : 'فك'}</button></div>` + (why ? `<small class="e3d-why">${why}</small>` : ''); }).join('') + '<button class="btn sm" id="e3all">تركيب الكل بالترتيب</button>';
    disEl.querySelectorAll('[data-k]').forEach((b) => b.addEventListener('click', () => (removed[b.dataset.k] ? installPart(b.dataset.k) : removePart(b.dataset.k))));
    disEl.querySelector('#e3all').addEventListener('click', () => { let g = 0; while (Object.keys(removed).some((k) => removed[k]) && g++ < 20) [...ORDER].reverse().forEach((k) => { if (removed[k] && !whyNoInstall(k)) removed[k] = false; }); renderDis(); });
  }
  runBtn.addEventListener('click', () => { setOn(!isOn); renderDis(); });
  spEl.addEventListener('input', () => { speed = +spEl.value; svEl.textContent = speed.toFixed(2).replace(/0$/, '') + '×'; });
  root.querySelector('#e3exp').addEventListener('input', (e) => { explode = +e.target.value; });
  root.querySelectorAll('[data-s]').forEach((b) => b.addEventListener('click', () => { const s = STROKES.find((x) => x.key === b.dataset.s); theta = s.c0 + 15; isOn = false; omega = 0; runBtn.textContent = '▶ تشغيل المحرك · Start'; runBtn.classList.remove('stop'); }));

  // ---------- training faults ----------
  const FAULTS = [
    { id: 'plug3', part: 'plug', cyl: 2, ok: ['plug'], sym: 'المحرك يهتز عند الدوران وقوته ضعيفة، وجهاز الفحص يظهر انطفاء احتراق (Misfire) في الأسطوانة 3. لا تظهر شرارة ولا اشتعال في الأسطوانة 3.', fix: 'افحص الشمعة: الفجوة، الكربون، شروخ العازل، وقارنها بباقي الشمعات واختبر ملف الإشعال. استبدلها بنفس النوع والفجوة المطلوبة.' },
    { id: 'exv2', part: 'exhaust', cyl: 1, ok: ['exhaust'], sym: 'ضغط الأسطوانة 2 منخفض، وصوت فرقعة في العادم، والاشتعال فيها ضعيف. أحد صمامي العادم في الأسطوانة 2 لا يغلق تمامًا على مقعده.', fix: 'أجرِ اختبار الضغط (Compression Test) أو اختبار التسرب (Leak-down): هسيس من العادم يدل على صمام العادم. تُفك الرأس ويُستبدل الصمام ويُصحَّح المقعد.' },
    { id: 'ring1', part: 'rings', cyl: 0, ok: ['rings', 'piston'], sym: 'استهلاك زيت زائد وعادم مائل للزرقة، وضغط الأسطوانة 1 ضعيف ويرتفع قليلًا عند إضافة بضع قطرات زيت.', fix: 'اختبار الضغط الرطب: ارتفاع الضغط بعد الزيت يدل على الشنابر أو جدار الأسطوانة. تُفك الرأس والحوض، يُقاس الجدار والشنابر، وتُستبدل الشنابر وقد يلزم تجليخ الأسطوانة.' },
    { id: 'spr4', part: 'spring', cyl: 3, ok: ['spring'], near: ['intake'], sym: 'فرقعة في مجرى السحب وعدم انتظام عند السرعات العالية. أحد صمامات السحب في الأسطوانة 4 لا يعود إلى مقعده في وقته لأن ما يعيده ضعيف.', fix: 'افحص الزنبرك: قس طوله الحر واختبر قوته مقابل المواصفة، واستبدل أطقم الزنبركات (والأفضل كلها للأسطوانة).' },
    { id: 'belt', part: 'sprocket', cyl: null, ok: ['sprocket', 'cam'], sym: 'توقف عمودا الكامات عن الدوران مع استمرار دوران المرفق: الصمامات لا تتحرك والمحرك يتعثر ويفقد قدرته. هذا يحدث عند قطع سير التوقيت أو انزلاق الترس.', fix: 'افتح غطاء التوقيت وافحص السير أو الجنزير والتروس وعلامات التوقيت. استبدل الطقم كاملًا مع الشداد وأعد ضبط التوقيت، وافحص الصمامات لاحتمال تأثرها.' },
    { id: 'rod2', part: 'rod', cyl: 1, ok: ['rod'], sym: 'طرق معدني عميق من أسفل المحرك وضغط زيت منخفض، والمكبس 2 يهتز بحركة غير منتظمة.', fix: 'أوقف المحرك فورًا. افصل حوض الزيت وافحص كراسي ذراع التوصيل (Plastigauge) ولقم المرفق، واستبدل الكراسي أو المرفق عند التلف.' },
  ];
  let train = { on: false, solved: 0, tries: 0, wrong: 0, used: [], cur: null, done: false };
  const nameOf = (part, cyl) => (PARTS[part] ? PARTS[part][0] : part) + (cyl != null ? ` (الأسطوانة ${cyl + 1})` : '');
  function renderTrain(msg, good) {
    if (!train.on) { trainEl.innerHTML = '<p class="e3d-note">تدريب على تشخيص الأعطال: ستظهر أعراض عطل في المحرك العامل، والمطلوب أن تلمس القطعة المسؤولة في المشهد.</p><button class="btn primary sm" id="e3tstart">ابدأ التدريب</button>'; trainEl.querySelector('#e3tstart').onclick = () => nextFault(true); return; }
    const f = train.cur;
    trainEl.innerHTML = `<div class="e3d-sym"><b>الأعراض:</b> ${f.sym}</div><p class="e3d-note">المس القطعة المسؤولة عن العطل في المشهد (دوّر وقرّب للمعاينة).</p>${msg ? `<div class="e3d-fb ${good ? 'good' : 'bad'}">${msg}</div>` : ''}<div class="e3d-row"><button class="btn sm" id="e3hint" ${train.done ? 'disabled' : ''}>تلميح</button><button class="btn sm" id="e3next">${train.done ? 'عطل تالٍ' : 'تخطي'}</button><button class="btn sm" id="e3end">إنهاء</button></div><div class="e3d-score">الصحيح: ${train.solved} · المحاولات الخاطئة: ${train.wrong}</div>`;
    trainEl.querySelector('#e3hint').onclick = () => { const w = f.part === 'sprocket' ? 'راقب عمودي الكامات والصمامات: هل تتحرك؟' : `المشكلة في الأسطوانة ${f.cyl + 1}، ركّز على نوع القطعة بحسب الأعراض.`; renderTrain('تلميح: ' + w, false); };
    trainEl.querySelector('#e3next').onclick = () => nextFault(false);
    trainEl.querySelector('#e3end').onclick = () => { train.on = false; fault = null; renderTrain(); };
  }
  function nextFault(first) {
    Object.keys(removed).forEach((k) => (removed[k] = false)); renderDis();
    if (first) { train = { on: true, solved: 0, tries: 0, wrong: 0, used: [], cur: null, done: false }; }
    let pool = FAULTS.filter((f) => !train.used.includes(f.id)); if (!pool.length) { train.used = []; pool = FAULTS; }
    const f = pool[Math.floor(Math.random() * pool.length)]; train.used.push(f.id); train.cur = f; train.done = false; fault = f; theta = theta; setOn(true); renderTrain();
  }
  function answer(part, cyl) {
    const f = train.cur; if (!f || train.done) return;
    const right = f.ok.includes(part) && (f.cyl == null || cyl === f.cyl);
    if (right) { train.done = true; train.solved++; renderTrain(`صحيح! العطل في: ${nameOf(f.part, f.cyl)}.<br><b>كيف تفحصه وتصلحه:</b> ${f.fix}<br><button class="btn sm" id="e3fix">أصلح العطل (استبدال القطعة)</button>`, true); trainEl.querySelector('#e3fix').onclick = () => { fault = null; renderTrain('تم الإصلاح: المحرك يعمل طبيعيًا الآن. جرّب عطلًا آخر.', true); }; }
    else { train.wrong++; const near = f.near && f.near.includes(part) && cyl === f.cyl; renderTrain(`لا، ${nameOf(part, cyl)} ليست سبب هذا العطل.${near ? ' أنت قريب: انظر إلى ما يتحكم في عودته.' : ' راجع الأعراض وحاول مجددًا.'}`, false); }
  }
  root.querySelectorAll('input[name=e3mode]').forEach((r) => r.addEventListener('change', () => {
    mode = r.value; disEl.hidden = mode !== 'dis'; trainEl.hidden = mode !== 'train'; infoEl.hidden = true;
    if (mode === 'dis') renderDis(); if (mode === 'train') renderTrain(); if (mode !== 'train') { fault = null; train.on = false; }
  }));
  renderTrain();

  const pistonY = (phi) => { const r = phi * D2R; return R * Math.cos(r) + Math.sqrt(L * L - R * R * Math.sin(r) * Math.sin(r)); };
  const smooth = (c, a, b) => { const t = (c - a) / (b - a); return t <= 0 || t >= 1 ? 0 : Math.sin(t * Math.PI) ** 1.4; };
  const q = new THREE.Vector3(), tmp = new THREE.Vector3();
  let camAngle = 0;

  function update(dt) {
    const th = ((theta % 720) + 720) % 720;
    crankRot.rotation.x = th * D2R;
    const F = fault; if (!(F && F.part === 'sprocket')) camAngle = (th / 2) * D2R;
    camShafts.forEach((c) => (c.rotation.x = camAngle));
    const cs = []; const noHead = removed.head || removed.pist;
    XS.forEach((x, i) => {
      const c = (((th - FIRE[i]) % 720) + 720) % 720; const phi = c; cs.push(c);
      const py = pistonY(phi), rr = phi * D2R;
      pistons[i].position.set(x, py, 0);
      const cpy = R * Math.cos(rr), cpz = R * Math.sin(rr);
      rods[i].position.set(x, cpy, cpz); rods[i].rotation.x = Math.atan2(-cpz, py - cpy);
      if (F && F.part === 'rod' && F.cyl === i && isOn) { const t = performance.now() / 18; rods[i].position.z += Math.sin(t) * 0.5; rods[i].rotation.x += Math.sin(t * 1.3) * 0.05; }
      const crown = py + COMP; const h = Math.max(0.05, YH - crown);
      const ch = chambers[i]; ch.visible = !noHead; ch.scale.y = h; ch.position.y = crown + h / 2;
      const st = strokeOf(c % 720); ch.material.color.setHex(st.color); ch.material.opacity = st.op; ch.material.emissive.setHex(0x000000); ch.material.emissiveIntensity = 0;
      let flame = 0; if (st.key === 'power') flame = Math.max(0, 1 - c / 140);
      let spark = c > 705 || c < 8 ? Math.max(0, 1 - Math.abs(((c + 360) % 720) - 360) / 8) : 0;
      if (F) {
        if (F.part === 'plug' && F.cyl === i) { flame = 0; spark = 0; }
        if (F.part === 'exhaust' && F.cyl === i) flame *= 0.3;
        if (F.part === 'rings' && F.cyl === i) { flame *= 0.5; if (st.key === 'compression' || st.key === 'power') { ch.material.color.setHex(0x7a86a8); ch.material.opacity = 0.6; } }
        if (F.part === 'sprocket') flame *= 0.35;
      }
      if (flame > 0) { ch.material.emissive.setHex(0xff4a00); ch.material.emissiveIntensity = 2.2 * flame; ch.material.opacity = 0.35 + 0.5 * flame; }
      flameLights[i].intensity = noHead ? 0 : flame * 90;
      const sparkOn = !removed.plug && !removed.head; sparkLights[i].intensity = sparkOn ? spark * 60 : 0; sparkSprites[i].material.opacity = sparkOn ? spark : 0;
    });
    valves.forEach((v) => {
      const c = cs[v.cyl]; let lift = VLIFT * smooth(c, v.type === 'intake' ? 345 : 165, v.type === 'intake' ? 570 : 385); let sc = null;
      if (F) {
        if (F.part === 'sprocket') lift = 0;
        if (F.part === 'exhaust' && v.type === 'exhaust' && F.cyl === v.cyl) lift = Math.max(lift, 0.45);
        if (F.part === 'spring' && v.type === 'intake' && F.cyl === v.cyl) { if (c > 540 && c < 700) lift = Math.max(lift, 0.4); sc = 1 - 0.04 * Math.sin(performance.now() / 40); }
      }
      v.g.position.y = YH - lift; v.sp.scale.y = sc != null ? sc : Math.max(0.3, (4.6 - lift) / 4.6);
    });
    // explode + removal transforms
    const e = explode; for (const k in rem) { const tgt = removed[k] ? 1 : 0; rem[k] += (tgt - rem[k]) * Math.min(1, (dt || 0.016) * 4); if (Math.abs(tgt - rem[k]) < 0.002) rem[k] = tgt; }
    const ex = { plug: [0, 22 * e, 0], imani: [0, 16 * e, -12 * e], emani: [0, 16 * e, 12 * e], cams: [0, 34 * e, 0], valves: [0, 16 * e, 0], head: [0, 16 * e, 0], pist: [0, 0, 0], pan: [0, -12 * e, 0], crank: [0, 0, 0] };
    for (const k in RG) RG[k].g.forEach((g) => g.position.set(ex[k][0] + RG[k].off[0] * rem[k], ex[k][1] + RG[k].off[1] * rem[k], ex[k][2] + RG[k].off[2] * rem[k]));
    gSpring.position.y += 4 * e;
    fly.position.x = 24.3 + 7 * e; pul.position.x = -24.6 - 7 * e;
    cylEl.innerHTML = cs.map((c, i) => { const s = strokeOf(c); return `<div class="e3d-c" style="--c:#${s.color.toString(16).padStart(6, '0')}"><b>أسطوانة ${i + 1}</b><span>${s.ar} · ${s.en}</span></div>`; }).join('') + `<div class="e3d-angle">زاوية المرفق: ${Math.round(th)}° من 720°${isOn ? '' : ' · المحرك متوقف'}</div>`;
  }

  // labels
  function placeLabels() {
    if (!showLabels) return; const w = stage.clientWidth, h = stage.clientHeight;
    for (const k in labelDivs) { const p = parts[k]; p.anchor.getWorldPosition(tmp); tmp.project(camera); const d = labelDivs[k]; if (tmp.z > 1) { d.style.display = 'none'; continue; } d.style.display = 'block'; d.style.transform = `translate(${((tmp.x + 1) / 2) * w}px, ${((1 - tmp.y) / 2) * h}px)`; }
  }

  // picking
  const ray = new THREE.Raycaster(); const ptr = new THREE.Vector2(); let down = null;
  const STRUCT = { block: 1, head: 1, pan: 1, chamber: 1 };
  const visibleDeep = (o) => { for (let n = o; n; n = n.parent) if (!n.visible) return false; return true; };
  function pickAt(clientX, clientY) {
    const r = canvas.getBoundingClientRect(); ptr.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ptr, camera);
    const hits = ray.intersectObjects(scene.children, true).filter((h) => h.object.userData.part && visibleDeep(h.object) && !(h.object.material.clippingPlanes && h.object.material.clippingPlanes.length && h.point.z > clip.constant) && !(h.object.material.opacity === 0 ));
    const solid = hits.find((h) => !STRUCT[h.object.userData.part]) || hits[0];
    return solid ? { part: solid.object.userData.part, cyl: solid.object.userData.cyl != null ? solid.object.userData.cyl : null } : null;
  }
  function choose(part, cyl) {
    if (mode === 'train') { if (train.on) answer(part, cyl); else toastMsg('اضغط "ابدأ التدريب" أولًا.'); return; }
    if (mode === 'dis') { const k = PG[part]; if (!k) { toastMsg('كتلة الأسطوانات هي هيكل المحرك الأساسي ولا تُفك هنا.'); return; } if (removed[k]) installPart(k); else if (removePart(k)) toastMsg(`تم فك: ${RG[k].ar}. المسه مرة أخرى لإعادته.`); return; }
    const P = PARTS[part]; if (!P) return;
    let extra = ''; if (part === 'chamber' && cyl != null) { const st = strokeOf((((theta - FIRE[cyl]) % 720) + 720) % 720); extra = `<p class="e3d-now">الآن: شوط ${st.ar} (${st.en}). ${st.desc}</p>`; }
    infoEl.hidden = false; infoEl.innerHTML = `<button class="e3d-x" aria-label="إغلاق">×</button><h3>${P[0]}${cyl != null ? ' · الأسطوانة ' + (cyl + 1) : ''} <small>${P[1]}</small></h3><p>${P[2]}</p>${extra}`; infoEl.querySelector('.e3d-x').onclick = () => (infoEl.hidden = true);
  }
  canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
  canvas.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) { down = null; return; } down = null;
    const h = pickAt(e.clientX, e.clientY); if (!h) { infoEl.hidden = true; return; } choose(h.part, h.cyl);
  });

  function resize() { const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  const ro = new ResizeObserver(resize); ro.observe(stage); resize();
  let last = performance.now(), raf = 0, alive = true;
  function frame(now) {
    if (!alive) return; raf = requestAnimationFrame(frame);
    const dt = Math.min(0.2, (now - last) / 1000); last = now;
    const target = isOn ? BASE * speed : 0; omega += (target - omega) * Math.min(1, dt * 2.5); if (!isOn && omega < 0.3) omega = 0; theta += omega * dt;
    update(dt); controls.update(); placeLabels(); renderer.render(scene, camera);
  }
  raf = requestAnimationFrame(frame);
  window.__e3d = { get theta() { return theta; }, set theta(v) { theta = v; }, pistons, valves, rods, get on() { return isOn; }, get omega() { return omega; }, removed, rem, get fault() { return fault; }, get mode() { return mode; }, camShafts, choose, pickAt, screenOf(k) { const p = parts[k]; p.anchor.getWorldPosition(tmp); tmp.project(camera); const r = canvas.getBoundingClientRect(); return { x: r.left + ((tmp.x + 1) / 2) * r.width, y: r.top + ((1 - tmp.y) / 2) * r.height }; }, FAULTS, forceFault(id) { train.on = true; train.used = []; const f = FAULTS.find((x) => x.id === id); train.cur = f; train.done = false; fault = f; renderTrain(); } };
  return () => { alive = false; cancelAnimationFrame(raf); ro.disconnect(); controls.dispose(); scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); renderer.dispose(); delete window.__e3d; };
}
