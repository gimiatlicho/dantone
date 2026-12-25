const $ = selector => document.querySelector(selector);
const canvas = $('#view');
const stage = $('#stage');
const poster = $('#poster');
const heightMark = $('#height');
const embedded = window.self !== window.top;
const params = new URLSearchParams(location.search);
const requested = params.get('lang');
const lang = ['en', 'it'].includes(requested) ? requested : 'de';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const touch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const rad = Math.PI / 180;

document.body.classList.toggle('embedded', embedded);
const copy = {
  de: {
    controls: 'Zum Drehen ziehen · ' + (touch ? 'Mit zwei Fingern zoomen' : 'Zum Zoomen scrollen'),
    still: 'Standbilder · Drehen erfordert WebGL 2'
  },
  en: {
    house: 'House 1', region: 'South Tyrol', terrain: 'Terrain',
    terrainHint: 'Show or hide the approximate terrain',
    loading: 'Loading 3D model', views: 'Exterior views',
    model: 'House 1 in 3D. Drag or use arrow keys to rotate, plus and minus to zoom. Double-click to reset.',
    drop: 'The terrace floor is 1.20 metres above the lawn.', measure: '1.20 m',
    controls: 'Drag to rotate · ' + (touch ? 'Pinch to zoom' : 'Scroll to zoom'),
    still: 'Static views · WebGL 2 needed to rotate',
    labels: {
      '.popout': 'Open 3D model in a new tab', 'header a': 'Back to floor plans',
      '#home': 'Reset view', '#plus': 'Zoom in', '#minus': 'Zoom out', '#spin': 'Auto-rotate'
    }
  },
  it: {
    house: 'Casa 1', region: 'Alto Adige', terrain: 'Terreno',
    terrainHint: 'Mostra o nascondi il profilo indicativo del terreno',
    loading: 'Caricamento del modello 3D', views: 'Viste esterne',
    model: 'Casa 1 in 3D. Trascina o usa i tasti freccia per ruotare il modello. Usa più e meno per lo zoom. Fai doppio clic per ripristinare la vista.',
    drop: 'La terrazza si trova 1,20 metri sopra il prato.', measure: '1,20 m',
    controls: 'Trascina per ruotare · ' + (touch ? 'Usa due dita per lo zoom' : 'Scorri per lo zoom'),
    still: 'Viste statiche · Per ruotare serve WebGL 2',
    labels: {
      '.popout': 'Apri il modello 3D in una nuova scheda', 'header a': 'Torna alle planimetrie',
      '#home': 'Ripristina la vista', '#plus': 'Ingrandisci', '#minus': 'Riduci', '#spin': 'Rotazione automatica'
    }
  }
}[lang];

if (lang !== 'de') {
  document.documentElement.lang = lang;
  document.title = 'Kapellenhaus · ' + copy.house + ' in 3D';
  $('h1').textContent = copy.house;
  $('.sub').textContent = 'Bad Ramwald · ' + copy.region;
  $('#site span').textContent = copy.terrain;
  $('#site').title = copy.terrainHint;
  $('#loading').textContent = copy.loading;
  $('nav').setAttribute('aria-label', copy.views);
  canvas.setAttribute('aria-label', copy.model);
  heightMark.setAttribute('aria-label', copy.drop);
  $('#value text').textContent = copy.measure;
  for (const [selector, text] of Object.entries(copy.labels)) {
    $(selector).title = text;
    $(selector).setAttribute('aria-label', text);
  }
}

// Keep the static gallery usable while WebGL and the model are loading.
const links = [...document.querySelectorAll('nav a')];
const buttons = links.map((link, index) => {
  const button = document.createElement('button');
  button.textContent = link.dataset[lang] || link.textContent;
  button.dataset.v = index;
  button.addEventListener('click', () => select(index));
  link.replaceWith(button);
  return button;
});

// Azimuth, elevation, then optional detail target, distance, frame width and height.
const views = [
  [-42, 7],
  [20, -11, 0, 2.7, 6.37, 17.4, 11.44, 12.76],
  [-38, 16, -3.84, .981, 1.53, 7.05, 5.97, 4.14],
  [-4.5, 10.75, -4.455, 1.626, -3.85, 9.21, 6.94, 5.10],
  [-139, 21, -4.42, 2.77, -5.46, 18.75, 8.15, 5.63],
  [-78, 14],
  [157, 16],
  [103, 34, 3.41, -1.10, 5.13, 7.06, 5.23, 3.88],
  [90, 4],
  [-99, 68]
];
let T, renderer, scene, camera, site, shadow, contact;
let ready = false, terrain = true, spin = false, current = 0;
let width, height, topPad, bottomPad, moving, pose, frame, lastTime = 0;

function label(index) {
  current = index;
  heightMark.style.display = 'none';
  buttons.forEach((button, i) => button.setAttribute('aria-pressed', i === index));
  if (index < 0) return;
  const name = buttons[index].textContent;
  poster.alt = $('h1').textContent + ' · ' + name;
  $('#status').textContent = terrain && index === 1 ? heightMark.getAttribute('aria-label') : name;
}

function viewPose(index) {
  const portrait = terrain && index === 0 && width < height * .72;
  const [a, b, dx = 0, dy = 0, dz = 0, d = 35, fw = 26, fh = 16] = views[index];
  return {
    a: portrait ? -28 : a, b, z: portrait ? 1.285 : 1, x: 0, y: 0,
    dx, dy, dz, d, fw, fh, k: views[index].length > 2 ? 1 : 0
  };
}

function select(index) {
  if (buttons[index].hidden) return;
  cancel();
  label(index);
  if (!ready) {
    poster.dataset.shot = index;
    poster.src = terrain ? links[index].href : links[index].dataset.house;
    posterDrop();
    return;
  }
  const target = viewPose(index);
  const delta = ((target.a - pose.a) % 360 + 540) % 360 - 180;
  target.a = pose.a + delta;
  tween(target, 545 + Math.abs(delta) * 2.87 + (pose.k > .5 && target.k ? 230 : 0));
}

async function unpack(path, signal) {
  const response = await fetch(path, { signal });
  if (!response.ok) throw new Error(path + ' HTTP ' + response.status);
  const bytes = new Uint8Array(await response.arrayBuffer());
  // Some static hosts apply Content-Encoding and the browser decodes gzip for us.
  return bytes[0] === 0x1f && bytes[1] === 0x8b ? T.gunzipSync(bytes).buffer : bytes.buffer;
}

function makeContact() {
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { sz: { value: new T.Vector2(2.61, 7.365) } },
    vertexShader: `
      varying vec2 p;
      void main() {
        p = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec2 p;
      uniform vec2 sz;
      void main() {
        vec2 q = abs(p) - sz;
        float d = length(max(q, 0.0));
        float ao = .3*exp(-7.0*d) + .145*exp(-1.35*d) + .043*exp(-.51*d);
        gl_FragColor = vec4(.16, .145, .116, ao);
      }`
  });
  const plane = new T.Mesh(new T.PlaneGeometry(45, 45), material);
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = -.486;
  plane.renderOrder = -5;
  return plane;
}

function manageSite(show) {
  terrain = show;
  $('#site').setAttribute('aria-pressed', show);
  document.body.classList.toggle('house-only', !show);
  // The table, shed, entrance and cellar approach belong to the site mesh.
  buttons.forEach((button, i) => { button.hidden = !show && !links[i].dataset.house; });
  const query = new URLSearchParams();
  if (lang !== 'de') query.set('lang', lang);
  if (!show) query.set('terrain', 'off');
  $('.popout').href = query.toString() ? './?' + query : './';
  if (!ready) return;
  site.visible = show;
  shadow.visible = contact.visible = !show;
  renderer.shadowMap.needsUpdate = true;
  schedule();
}

function finishMaterial(material, environment) {
  const m = material;
  if (m.map) m.map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  if (['Folded graphite', 'Graphite steel', 'Charcoal aluminium'].includes(m.name)) m.color.multiplyScalar(1.47);
  if (m.name === 'Slate zinc') m.color.setHex(0x596068);
  if (m.name === 'Flue') m.metalness = .59;
  if (m.name === 'Shutter larch') m.color.setHex(0xdc985e);
  if (m.name === 'Weathered larch') m.color.setHex(0xa6a39f);
  if (!m.name.toLowerCase().includes('glass')) return;
  m.roughness = .094;
  m.metalness = .45;
  m.envMap = environment;
  m.envMapIntensity = 1.85;
  m.color.setHex(m.name === 'Glass' ? 0x435565 : 0x303f4c);
  // Reproduce the mountain and tree silhouettes reflected in the original viewer.
  m.onBeforeCompile = shader => {
     shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
     vec3 V=normalize(vViewPosition);
     vec3 R=inverseTransformDirection(reflect(-V,normal),viewMatrix);
     float az=atan(R.x,R.z);
     float ht=R.y+0.104;
     float ridge=0.018*cos(az*24.0)+0.013*cos(az*13.0)+0.008*sin(az*60.0)+0.004*cos(az*91.0)+.002*sin(az*257.);
     float hill=.026*cos(az*6.)+.043*sin(az*12.)+ridge*.36;
     float nearHill=-.042+.025*sin(az*7.)+.013*cos(az*18.)+.012*sin(az*32.);
     vec3 mountain=mix(vec3(.39,.46,.49),vec3(.11,.23,.38),smoothstep(.15,.83,ht));
     float distant=.065+.018*sin(az*16.)+ridge;
     mountain=mix(mountain,vec3(.235,.302,.35)+.022*cos(az*103.),1.-smoothstep(distant-.003,distant+.002,ht));
     mountain=mix(mountain,vec3(.106,.152,.181)+.009*cos(az*73.),1.-smoothstep(hill-.002,hill+.002,ht));
     float tree=0.;
     for(int i=0;i<3;i++){
      float t=az*(72.+float(i)*26.)+float(i)*71.;
      float rt=fract(sin(floor(t)*102.36)*1493.47);
      float profile=max(0.,1.-abs(fract(t)-.5)*2.);
      float l=(.012+rt*rt*.032)*profile+.0025*sin(t*100.)+.002*sin(t*138.);
      tree=max(tree,l);
     }
     mountain=mix(mountain,vec3(.053,.073,.085)+.006*sin(az*521.),1.-smoothstep(nearHill+tree-.002,nearHill+tree+.002,ht));
     mountain*=.49+.51*smoothstep(-.24,.15,ht);
     mountain+=vec3(.021,.017,.013);
     outgoingLight=mix(outgoingLight*.56,mountain*.61,.75);
     #include <opaque_fragment>`);
  };
}

function lightScene(hdr) {
  const env = new T.DataTexture(hdr.data, hdr.width, hdr.height, hdr.format, hdr.type);
  env.mapping = T.EquirectangularReflectionMapping;
  env.colorSpace = hdr.colorSpace;
  env.minFilter = env.magFilter = T.LinearFilter;
  env.needsUpdate = true;
  scene.environment = env;
  scene.environmentIntensity = .80;
  scene.environmentRotation.y = .59;

  const sun = new T.DirectionalLight(0xffeed9, 2.47);
  sun.position.set(-8, 14, 9);
  sun.target.position.set(0, 2, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: .25, far: 48 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = .012;
  sun.shadow.bias = -.00015;
  const soft = new T.DirectionalLight(0xfff6eb, 1.30);
  soft.position.set(7, 6, -1);
  scene.add(sun, sun.target, soft, new T.HemisphereLight(0xfff9f1, 0xe9e5e1, 1.34));

  shadow = new T.Mesh(new T.PlaneGeometry(100, 100),
    new T.ShadowMaterial({ opacity: .095, color: 0x504537, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -.496;
  shadow.receiveShadow = true;
  contact = makeContact();
  scene.add(shadow, contact);
}

const controller = new AbortController();
async function start() {
  const context = canvas.getContext('webgl2', {
    alpha: true, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true
  });
  if (!context) throw new Error('WebGL 2 unavailable');
  T = await import('./three.min.js');
  const { signal } = controller;
  const load = async name => new T.GLTFLoader().parseAsync(await unpack(name, signal), '');
  const [house, ground, environment] = await Promise.all([
    load('house.glb.gz'), load('site.glb.gz'), unpack('forest.exr.gz', signal)
  ]);
  if (signal.aborted) return;

  renderer = new T.WebGLRenderer({ canvas, context, alpha: true });
  renderer.debug.onShaderError = () => { throw new Error('Shader compilation failed'); };
  renderer.toneMapping = T.NeutralToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  scene = new T.Scene();
  camera = new T.PerspectiveCamera(26, 1, .1, 180);
  site = ground.scene;
  lightScene(new T.EXRLoader().parse(environment));

  const visited = new Set();
  for (const model of [house.scene, site]) {
    scene.add(model);
    model.traverse(mesh => {
      if (!mesh.isMesh) return;
      mesh.castShadow = mesh.receiveShadow = true;
      if (visited.has(mesh.material)) return;
      visited.add(mesh.material);
      finishMaterial(mesh.material, scene.environment);
    });
  }
  $('#note').textContent = copy.controls;
  document.body.classList.remove('loading');
  document.body.classList.add('interactive');
  ready = true;
  manageSite(terrain);
  resize();
  pose = viewPose(current);
  draw();
  clearTimeout(timeout);
  $('#loading').classList.add('ready');
}

function resize() {
  if (!ready) return posterDrop();
  width = Math.max(1, stage.clientWidth);
  height = Math.max(1, stage.clientHeight);
  topPad = $('.top').getBoundingClientRect().bottom;
  bottomPad = height - $('footer').getBoundingClientRect().top;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(5800000 / (width * height))));
  renderer.setSize(width, height, false);
  if (!moving && current === 0) pose = viewPose(0);
  schedule();
}

function draw() {
  const p = pose;
  const angle = p.a * rad, tilt = p.b * rad;
  const a = Math.cos(angle), b = Math.sin(angle), c = Math.cos(tilt), s = Math.sin(tilt);
  const distance = terrain ? 43 : 29;
  const centerY = terrain ? 1.12 : 3.58;
  let left = Infinity, top = -Infinity, right = -Infinity, bottom = Infinity;

  // Fit the projected corners of the house, chimney and terrain to the current viewport.
  function include(x, y, z) {
    const u = x * a - z * b, depth = x * b + z * a;
    const v = (y - centerY) * c - depth * s, q = distance - (y - centerY) * s - depth * c;
    left = Math.min(left, u / q);
    right = Math.max(right, u / q);
    bottom = Math.min(bottom, v / q);
    top = Math.max(top, v / q);
  }
  for (const z of [-7.40, 7.40]) {
    for (const x of [-2.64, 2.64]) {
      include(x, 6.31, z);
      include(x, -.47, z);
    }
    include(0, 8.225, z);
  }
  for (const y of [1.32, 7.39]) include(3.045, y, .92);
  if (terrain) {
    for (const x of [-7.55, 7.23]) {
      for (const z of [-13.36, 13.0275]) {
        for (const y of (z > 0 ? [-5.66, -2.91] : [-1.81, 0])) include(x, y, z);
      }
      include(x, 0, 3.25);
    }
    for (const x of [-4.04, 2.63]) include(x, 4.10, -12.48);
  }
  const available = Math.max(height * .42, height - topPad - bottomPad);
  const scale = Math.min(width * (width < 720 ? .89 : .837) / (right - left), available / (top - bottom));
  const midX = (right + left) / 2, midY = (top + bottom) / 2;
  // k interpolates from a whole-site fit (0) to a detail camera (1).
  const k = p.k, dist = (1 - k) * distance + k * p.d;
  const narrow = width < height * .76 ? (p.fw < 7 ? .839 : .71) : 1;
  const detail = Math.min(width * .94 / (p.fw * narrow), (available + .13 * topPad + .18 * bottomPad) / p.fh);
  const u = p.dx * k, v = (1 - k) * centerY + p.dy * k, z = p.dz * k;
  const aim = ((1 - k) * scale / distance + k * detail) * p.z;
  camera.fov = 2 * Math.atan(height / (aim * 2 * dist)) / rad;
  camera.aspect = width / height;
  camera.position.set(u + dist * b * c, v + dist * s, z + dist * a * c);
  camera.lookAt(u, v, z);
  camera.setViewOffset(width, height,
    midX * scale * p.z * (1 - k) - p.x * width,
    -midY * scale * p.z * (1 - k) + (bottomPad - topPad) / 2 * (1 - k * .7) - p.y * height,
    width, height);
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
  showDrop();
  document.body.classList.toggle('detail', k > .38 || p.z > 1.3 || Math.abs(p.y) > .15 || Math.abs(p.x) > .15);
}

function showDrop() {
  heightMark.style.display = 'none';
  if (!terrain || current !== 1 || pose.k < .999 || moving) return;
  const foot = new T.Vector3(-2.611, -1.2, 7.3675).project(camera);
  const deck = new T.Vector3(-2.611, 0, 7.3675).project(camera);
  setRule(width * (1 + deck.x) / 2, height * (1 - deck.y) / 2,
    width * (1 + foot.x) / 2, height * (1 - foot.y) / 2);
}

function posterDrop() {
  if (ready || !terrain || current !== 1) return;
  const box = poster.getBoundingClientRect();
  const scale = Math.min(box.width / 1280, box.height / 850);
  const x = box.left + (box.width - 1280 * scale) / 2;
  const y = box.top + (box.height - 850 * scale) / 2;
  setRule(x + 488 * scale, y + 556 * scale, x + 485 * scale, y + 624 * scale);
}

function setRule(x0, y0, x1, y1) {
  heightMark.style.display = 'none';
  const x = Math.round(Math.min(x0, x1) - Math.min(innerWidth < 540 ? 15 : 28, Math.max(7, x0 - 66)));
  const limit = $('footer').getBoundingClientRect().top;
  if (x < 10 || x > innerWidth - 10 || y0 < 20 || y1 > limit) return;
  $('#rule').setAttribute('d', `M${x0} ${y0} H${x-6} M${x} ${y0} V${y1} M${x-6} ${y1} H${x1} M${x-4} ${y0+4} l8 -8 M${x-4} ${y1+4} l8 -8`);
  const tagX = x < 74 ? Math.max(x, 34) : x - 34;
  const tagY = x < 74 ? (y1 + 32 > limit ? y0 - 19 : y1 + 19) : (y0 + y1) / 2;
  $('#value').setAttribute('transform', `translate(${tagX} ${tagY})`);
  heightMark.style.display = 'block';
}

function cancel() {
  moving = null;
  spin = false;
  $('#spin').setAttribute('aria-pressed', false);
}

function tween(target, duration) {
  moving = { start: performance.now(), duration: reducedMotion ? 1 : duration, from: { ...pose }, target };
  schedule();
}

function schedule() {
  if (ready && !frame) frame = requestAnimationFrame(step);
}

function step(time) {
  frame = null;
  if (!ready) return;
  const dt = clamp((time - lastTime) / 1000, 0, .052);
  lastTime = time;
  if (moving) {
    const { start, duration, from, target } = moving;
    const t = clamp((time - start) / duration, 0, 1);
    const ease = t * t * (3 - 2 * t);
    for (const key of Object.keys(pose)) pose[key] = from[key] * (1 - ease) + target[key] * ease;
    const travel = Math.abs(target.dz - from.dz);
    if (from.k > .5 && target.k > .5 && travel > 2.35) {
      // Pull back between close-ups so the transition stays outside the building.
      const arc = Math.sin(ease * Math.PI) ** 2;
      pose.k *= 1 - Math.min(.99, travel * .12 + .30) * arc;
      pose.b += 15 * arc;
    }
    if (t === 1) {
      pose = target;
      moving = null;
    }
  } else if (spin) pose.a += dt * 12;
  try {
    draw();
    if (moving || spin) schedule();
  } catch (error) {
    fallback(error);
  }
}

function rotate(horizontal, vertical) {
  cancel();
  label(-1);
  pose.a += horizontal;
  pose.b = clamp(pose.b + vertical, pose.k > .5 && pose.fw < 10 ? 6 : -14, 89.5);
  if (pose.k >= .995) {
    const [center, limit, floor] = pose.dx > 1 ? [90, 51, 13]
      : pose.dz < -5.15 ? [-92, 81, 1]
      : pose.dx < -4 ? [-12, 41, 0]
      : pose.dx < -2 ? [-65, 63, 0] : [0, 89, -14];
    const delta = ((pose.a - center) % 360 + 540) % 360 - 180;
    pose.a += clamp(delta, -limit, limit) - delta;
    pose.b = Math.max(floor, pose.b);
  }
  schedule();
}

function zoom(factor, cx = 0, cy = 0, animate = false) {
  const start = animate && moving ? moving.target.z : pose.z;
  cancel();
  const z = clamp(start * factor, .65, 5), ratio = z / pose.z;
  const next = {
    ...pose, z,
    x: clamp(cx + (pose.x - cx) * ratio, -z * .47, z * .47),
    y: clamp(cy + (pose.y - cy) * ratio, -z * .47, z * .47)
  };
  if (z < 1.002) next.x = next.y = 0;
  if (animate) tween(next, 190);
  else pose = next;
  schedule();
}

const fingers = new Map();
function center() {
  const [a, b] = fingers.values();
  if (!b) return { ...a, d: 0 };
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
}

canvas.onpointerdown = event => {
  if (!ready) return;
  cancel();
  canvas.setPointerCapture(event.pointerId);
  fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
};
canvas.onpointermove = event => {
  if (!ready || !fingers.has(event.pointerId)) return;
  const old = center();
  fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  const point = center(), dx = point.x - old.x, dy = point.y - old.y;
  if (fingers.size > 1 || event.buttons === 2 || event.shiftKey) {
    if (old.d > 1) zoom(point.d / old.d, old.x / width - .5, old.y / height - .5);
    pose.x = clamp(pose.x + dx / width, -.45 * pose.z, .45 * pose.z);
    pose.y = clamp(pose.y + dy / height, -.45 * pose.z, .45 * pose.z);
    schedule();
  } else rotate(-dx * 210 / Math.min(width, height * 1.35), dy * 152 / height);
};
canvas.onpointerup = canvas.onlostpointercapture = canvas.onpointercancel = event => fingers.delete(event.pointerId);
canvas.oncontextmenu = event => event.preventDefault();
canvas.ondblclick = () => select(0);
canvas.addEventListener('wheel', event => {
  if (!ready) return;
  event.preventDefault();
  const factor = event.deltaMode ? .043 : event.ctrlKey ? .009 : .0016;
  zoom(Math.exp(clamp(-event.deltaY * factor, -.36, .36)), event.clientX / width - .5, event.clientY / height - .5);
}, { passive: false });

$('#home').onclick = () => select(0);
$('#site').onclick = () => {
  cancel();
  manageSite(!terrain);
  try { sessionStorage.setItem('kapellenhaus-terrain', terrain ? 'on' : 'off'); } catch {}
  if (current >= 0) {
    const index = buttons[current].hidden ? 0 : current;
    if (!ready) return select(index);
    label(index);
    pose = viewPose(index);
  } else {
    // Keep the user's orbit, but recenter if the previous target was on the site.
    pose = { ...viewPose(0), a: pose.a, b: Math.max(2, pose.b) };
  }
  resize();
};
$('#plus').onclick = () => zoom(1.25, 0, 0, true);
$('#minus').onclick = () => zoom(.8, 0, 0, true);
$('#spin').onclick = () => {
  if (!ready) return;
  if (spin) return cancel();
  label(-1);
  spin = true;
  $('#spin').setAttribute('aria-pressed', true);
  tween({ ...pose, z: 1, x: 0, y: 0, b: clamp(pose.b, 8, 24), k: 0 }, 550);
};

addEventListener('keydown', event => {
  if (event.ctrlKey || event.altKey || event.metaKey) return;
  const key = event.key;
  if (/^[1-9]$/.test(key)) return select(Number(key) - 1);
  if (key === 'Home' || key === 'Escape' || key === '0') return select(0);
  if (key === 'End') return select(9);
  if (!ready) return;
  if (key === '+' || key === '=') zoom(1.2, 0, 0, true);
  if (key === '-') zoom(1 / 1.2, 0, 0, true);
  if (key.startsWith('Arrow')) {
    event.preventDefault();
    rotate(key === 'ArrowRight' ? 6 : key === 'ArrowLeft' ? -6 : 0,
      key === 'ArrowUp' ? 5 : key === 'ArrowDown' ? -5 : 0);
  }
});

function fallback(error) {
  if (controller.signal.aborted) return;
  clearTimeout(timeout);
  controller.abort();
  ready = false;
  document.body.classList.remove('interactive', 'loading', 'detail');
  document.body.classList.add('still');
  $('#loading').classList.add('ready');
  $('#note').textContent = copy.still;
  select(Math.max(0, current));
  console.warn('Using rendered views', error);
}

addEventListener('resize', resize);
canvas.addEventListener('webglcontextlost', fallback);
document.body.classList.add('loading');
let initialTerrain = params.get('terrain');
if (!initialTerrain) {
  try { initialTerrain = sessionStorage.getItem('kapellenhaus-terrain'); } catch {}
}
manageSite(initialTerrain !== 'off');
select(0);
const timeout = setTimeout(() => fallback(new Error('Model load timed out')), 45000);
start().catch(fallback);
