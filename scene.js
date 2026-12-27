// 3D scenes: a loss surface with gradient descent (hero) and a vector search view (RAG section)
{
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const rnd = (seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647)(42);

// Shared set-up: size to the canvas, drag to turn, draw only while visible
function stage(canvas, fov, look, onFrame) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(fov, 1, .1, 200), pivot = new THREE.Group();
  scene.add(pivot);
  const s = { scene, camera, pivot, turn: 0, visible: false };
  const draw = () => renderer.render(scene, camera);
  const sizes = new ResizeObserver(() => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; look(camera, w, h, s); camera.updateProjectionMatrix(); draw();
  });
  sizes.observe(canvas);
  let last = null;
  canvas.addEventListener('pointerdown', e => { last = e.clientX; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => { if (last === null) return; s.turn += (e.clientX - last) * .006; last = e.clientX; if (still) { onFrame(s, 0, 0); draw(); } });
  for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, () => last = null);
  let prev = 0;
  const tick = now => { if (!s.visible) return; onFrame(s, now / 1000, Math.min(.05, (now - prev) / 1000)); prev = now; draw(); requestAnimationFrame(tick); };
  const seen = new IntersectionObserver(([e]) => { const was = s.visible; s.visible = e.isIntersecting && !still; if (s.visible && !was) { prev = performance.now(); requestAnimationFrame(tick); } });
  seen.observe(canvas);
  s.draw = draw;
  return s;
}

function lossSurface() {
  const bump = (x, z, cx, cz, h, r) => h * Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (r * r));
  const f = (x, z) => 1.5 + bump(x, z, 6, -3.2, 1.7, 3) + bump(x, z, -8.5, -4, 1.5, 3) + bump(x, z, -1.5, 3.6, .9, 2.4) + bump(x, z, 11, 2, 1.5, 3)
    + bump(x, z, -10, 4, 1.2, 2.6) - bump(x, z, -4, -.6, 1.9, 2.5) - bump(x, z, 3.2, .9, 2.3, 2.6) - bump(x, z, 9, -7, .7, 3) + bump(x, z, 19, -2, 1.7, 4) + bump(x, z, -19, -1, 1.6, 4) - bump(x, z, 15, 1, 1.2, 3) - bump(x, z, -14.5, 0, 1.3, 3) + .1 * Math.sin(x * 1.3) * Math.cos(z * 1.6);
  const slope = (x, z) => [(f(x + .02, z) - f(x - .02, z)) / .04, (f(x, z + .02) - f(x, z - .02)) / .04];

  const s = stage(document.getElementById('loss'), 32, (cam, w, h) => {
    const narrow = w < 760;
    cam.position.set(0, narrow ? 8 : 6.4, narrow ? 17 : 13.5); cam.lookAt(0, narrow ? .9 : 1.1, 0);
  }, (s, t, dt) => {
    s.pivot.rotation.y = s.turn + Math.sin(t * .22) * .1;
    for (const b of balls) step(b, dt);
  });

  const geo = new THREE.PlaneGeometry(64, 20, 420, 130).rotateX(-Math.PI / 2).translate(0, 0, 3), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, f(p.getX(i), p.getZ(i)));
  geo.computeVertexNormals();
  s.pivot.add(new THREE.Mesh(geo, new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: 'varying float h;varying vec3 n;void main(){h=position.y;n=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying float h;varying vec3 n;
      void main(){
        vec3 lo=vec3(.04,.10,.20),a=vec3(.05,.22,.34),b=vec3(.06,.40,.48),c=vec3(.20,.66,.66),hi=vec3(.72,.95,.90);
        float t=clamp((h+.55)/3.5,0.,1.);
        vec3 k=mix(lo,a,smoothstep(0.,.28,t));k=mix(k,b,smoothstep(.28,.52,t));k=mix(k,c,smoothstep(.52,.72,t));k=mix(k,hi,smoothstep(.72,1.,t));
        float l=.62+.5*max(dot(normalize(n),normalize(vec3(-.5,.8,.45))),0.);
        float g=h*5.,w=fwidth(g),d=abs(fract(g-.5)-.5);
        k=mix(k,vec3(1.),(1.-smoothstep(w*.5,w*1.5,d))*.38);
        gl_FragColor=vec4(k*l,1.);
      }`
  })));

  s.scene.add(new THREE.HemisphereLight(0xffffff, 0x406050, 2.4));
  const sun = new THREE.DirectionalLight(0xffffff, 2.4); sun.position.set(-4, 9, 6); s.scene.add(sun);
  const starts = [[6, -2.4], [-8, -3.2], [-1.4, 3], [9.6, 2.2], [-8.8, 3.2], [1, -4]], N = 200, balls = starts.map((at, i) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(.24, 32, 20), new THREE.MeshStandardMaterial({ color: 0xffb64d, emissive: 0x5a3000, roughness: .25, metalness: .1 }));
    const buf = new Float32Array(N * 3), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(buf, 3));
    const dots = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffc266, size: .12 })); dots.frustumCulled = false;
    s.pivot.add(mesh, dots);
    const b = { at, mesh, buf, g, wait: i * .7 }; reset(b); return b;
  });
  function reset(b) { b.x = b.at[0] + (rnd() - .5); b.z = b.at[1] + (rnd() - .5) * .8; b.vx = b.vz = 0; b.n = 0; b.age = 0; b.g.setDrawRange(0, 0); place(b); }
  function place(b) { b.mesh.position.set(b.x, f(b.x, b.z) + .22, b.z); }
  function step(b, dt) {
    if ((b.wait -= dt) > 0) return;
    const [gx, gz] = slope(b.x, b.z);
    b.vx = (b.vx - gx * dt * 3.2) * Math.exp(-dt * 1.7); b.vz = (b.vz - gz * dt * 3.2) * Math.exp(-dt * 1.7);
    b.x += b.vx * dt; b.z += b.vz * dt; b.age += dt; place(b);
    if (b.n < N && b.age > b.n * .07) { b.buf.set([b.x, f(b.x, b.z) + .05, b.z], b.n * 3); b.g.setDrawRange(0, ++b.n); b.g.attributes.position.needsUpdate = true; }
    if (b.age > 13) { reset(b); b.wait = .4; }
  }
  if (still) { for (const b of balls) { b.wait = 0; for (let i = 0; i < 260; i++) step(b, .04); } s.draw(); }
}

function vectorSpace() {
  const colours = [0x3fd6c0, 0x5fb4e8, 0xdff3f5, 0x2c8f9e, 0x8fa8f0, 0x9be3b4], K = 5, count = 900, pts = [];
  const mids = colours.map((_, i) => { const a = i / colours.length * 6.283; return [Math.cos(a) * 2.9, (rnd() - .5) * 3, Math.sin(a) * 2.9]; });
  const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.2;
  for (let i = 0; i < count; i++) { const c = i % mids.length; pts.push({ c, v: new THREE.Vector3(...mids[c].map(m => m + gauss())) }); }

  const s = stage(document.getElementById('space'), 38, (cam, w, h, s) => {
    const wide = w > 860; cam.position.set(0, 1.2, wide ? 14.5 : 12.5); cam.lookAt(0, 0, 0);
    cam.setViewOffset(w, h, wide ? -w * .24 : 0, wide ? h * .14 : 0, w, h);
  }, (s, t, dt) => { s.pivot.rotation.y = s.turn += dt * .12; grow(dt); });

  s.scene.add(new THREE.HemisphereLight(0xffffff, 0x335544, 2.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2); sun.position.set(4, 8, 6); s.scene.add(sun);
  const cloud = new THREE.InstancedMesh(new THREE.SphereGeometry(.062, 12, 8), new THREE.MeshStandardMaterial({ roughness: .5 }), count), m = new THREE.Matrix4();
  pts.forEach((p, i) => { cloud.setMatrixAt(i, m.makeTranslation(p.v.x, p.v.y, p.v.z)); cloud.setColorAt(i, new THREE.Color(colours[p.c])); });
  s.pivot.add(cloud);
  const q = new THREE.Mesh(new THREE.SphereGeometry(.24, 32, 20), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x888888 })); s.pivot.add(q);
  const hits = Array.from({ length: K }, () => {
    const dot = new THREE.Mesh(new THREE.SphereGeometry(.16, 24, 16), new THREE.MeshStandardMaterial({ roughness: .4 }));
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, 1, 8).translate(0, .5, 0), new THREE.MeshBasicMaterial({ color: 0xffc266 }));
    s.pivot.add(dot, rod); return { dot, rod };
  });
  const up = new THREE.Vector3(0, 1, 0);
  let t = 0, target = null, from = new THREE.Vector3(), near = [], turnNo = 0;
  function ask() {
    const c = turnNo++ % mids.length; from.copy(q.position);
    target = new THREE.Vector3(...mids[c].map((v, i) => i === 1 ? 2.5 : v * .55 + gauss() * .3)); t = 0;
    near = pts.map(p => ({ p, d: p.v.distanceTo(target) })).sort((a, b) => a.d - b.d).slice(0, K);
    if (still) { grow(9); s.draw(); }
  }
  function grow(dt) {
    t += dt; const go = Math.min(1, t / .9), e = 1 - (1 - go) ** 3; q.position.lerpVectors(from, target, e);
    hits.forEach(({ dot, rod }, i) => {
      const k = Math.max(0, Math.min(1, (t - .95 - i * .16) / .35)), n = near[i]; dot.visible = k >= 1; rod.visible = k > 0;
      const d = n.p.v.clone().sub(target); rod.position.copy(target); rod.quaternion.setFromUnitVectors(up, d.clone().normalize()); rod.scale.set(1, Math.max(.001, n.d * k), 1);
      dot.position.copy(n.p.v); dot.material.color.setHex(0xffb64d);
    });
    if (t > 7 && !still) ask();
  }
  document.getElementById('ask').addEventListener('click', ask);
  ask();
}

// If a device has no WebGL the page still reads well without the scenes
for (const make of [lossSurface, vectorSpace]) try { make(); } catch (err) { console.warn('3D scene skipped', err); }

// Depth: the photo shifts a little with the pointer, screenshots turn to face it
if (!still && matchMedia('(hover: hover)').matches) {
  const me = document.querySelector('.me');
  document.querySelector('.hero').addEventListener('pointermove', e => { me.style.transform = `translate(${(.5 - e.clientX / innerWidth) * 22}px,${(.5 - e.clientY / innerHeight) * 10}px)`; });
  for (const fig of document.querySelectorAll('figure')) {
    const img = fig.querySelector('img');
    fig.addEventListener('pointermove', e => { const r = fig.getBoundingClientRect(); img.style.setProperty('--ry', ((e.clientX - r.left) / r.width - .5) * 14 + 'deg'); img.style.setProperty('--rx', (.5 - (e.clientY - r.top) / r.height) * 10 + 'deg'); });
    fig.addEventListener('pointerleave', () => { img.style.removeProperty('--ry'); img.style.removeProperty('--rx'); });
  }
}
}
