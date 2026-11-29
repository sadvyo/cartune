import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { PLUG_PAGES } from '../../content/plugs';
import type { PlugCondition } from '../../sim/plugs';
import { Modal, Seg } from '../common';

interface Look {
  nose: string;
  noseRough: number;
  shellSoot: number;
  specks: { n: number; colors: string[]; metal: number; size: number };
  worn: boolean;
  bent: number;
}

const LOOKS: Record<PlugCondition, Look> = {
  healthy: { nose: '#c9a982', noseRough: 0.85, shellSoot: 0.1, specks: { n: 0, colors: [], metal: 0, size: 0 }, worn: false, bent: 0 },
  soot: { nose: '#161514', noseRough: 1, shellSoot: 0.85, specks: { n: 60, colors: ['#0d0d0d', '#1e1c1a'], metal: 0, size: 0.16 }, worn: false, bent: 0 },
  wet: { nose: '#2a2216', noseRough: 0.08, shellSoot: 0.6, specks: { n: 0, colors: [], metal: 0, size: 0 }, worn: false, bent: 0 },
  oil: { nose: '#121110', noseRough: 0.22, shellSoot: 0.75, specks: { n: 26, colors: ['#3a2a18', '#1a1410'], metal: 0, size: 0.32 }, worn: false, bent: 0 },
  lean: { nose: '#f3f1ea', noseRough: 1, shellSoot: 0, specks: { n: 34, colors: ['#ffffff', '#e8e4da'], metal: 0, size: 0.22 }, worn: false, bent: 0 },
  detonation: { nose: '#bba486', noseRough: 0.8, shellSoot: 0.2, specks: { n: 110, colors: ['#151515', '#d9dde2', '#9aa0a8'], metal: 0.9, size: 0.13 }, worn: false, bent: 0.35 },
  worn: { nose: '#b7a58c', noseRough: 0.9, shellSoot: 0.25, specks: { n: 0, colors: [], metal: 0, size: 0 }, worn: true, bent: -0.35 },
};

function buildPlug(look: Look, timing: number) {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: '#c9ced4', metalness: 1, roughness: 0.32 });
  const zinc = new THREE.MeshStandardMaterial({ color: '#b8bcc2', metalness: 1, roughness: 0.45 });
  const ceramic = new THREE.MeshPhysicalMaterial({ color: '#f4f2ec', roughness: 0.25, clearcoat: 0.6 });
  const soot = new THREE.Color('#1a1816');

  // threads: a stack of rings via lathe
  const tp: THREE.Vector2[] = [];
  for (let i = 0; i <= 24; i++) tp.push(new THREE.Vector2(i % 2 ? 6.2 : 6.9, -6 + (i / 24) * 12));
  const threads = new THREE.Mesh(new THREE.LatheGeometry(tp, 48), zinc.clone());
  (threads.material as THREE.MeshStandardMaterial).color.lerp(soot, look.shellSoot * 0.35);
  g.add(threads);
  // shell end face (dark ring with the bore)
  const endRing = new THREE.Mesh(new THREE.RingGeometry(3.2, 6.6, 48), new THREE.MeshStandardMaterial({ color: new THREE.Color('#8e9399').lerp(soot, look.shellSoot), metalness: 0.7, roughness: 0.6, side: THREE.DoubleSide }));
  endRing.rotation.x = Math.PI / 2;
  endRing.position.y = -6;
  g.add(endRing);
  // seat + hex
  const seat = new THREE.Mesh(new THREE.TorusGeometry(7.4, 0.8, 12, 48), metal);
  seat.rotation.x = Math.PI / 2;
  seat.position.y = 6.6;
  g.add(seat);
  const hex = new THREE.Mesh(new THREE.CylinderGeometry(10.4, 10.4, 9, 6), metal);
  hex.position.y = 12;
  g.add(hex);
  const crimp = new THREE.Mesh(new THREE.CylinderGeometry(7.6, 9, 3, 48), metal);
  crimp.position.y = 18;
  g.add(crimp);
  // insulator with ribs
  const ip: THREE.Vector2[] = [new THREE.Vector2(0, 19), new THREE.Vector2(6.2, 19)];
  for (let i = 0; i < 5; i++) {
    const y = 21 + i * 4;
    ip.push(new THREE.Vector2(6.2, y), new THREE.Vector2(5.4, y + 1.2), new THREE.Vector2(5.4, y + 2.6), new THREE.Vector2(6.2, y + 3.4));
  }
  ip.push(new THREE.Vector2(5.2, 42), new THREE.Vector2(3.4, 44), new THREE.Vector2(0, 44));
  g.add(new THREE.Mesh(new THREE.LatheGeometry(ip, 48), ceramic));
  const term = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 6, 24), metal);
  term.position.y = 47;
  g.add(term);
  const termTop = new THREE.Mesh(new THREE.SphereGeometry(2.8, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), metal);
  termTop.position.y = 50;
  g.add(termTop);

  // insulator nose: the part that tells the story
  const np: THREE.Vector2[] = [new THREE.Vector2(3.15, -5.8), new THREE.Vector2(2.6, -7.4), new THREE.Vector2(1.7, -9.2), new THREE.Vector2(1.15, -9.6), new THREE.Vector2(0, -9.6)];
  const noseMat = new THREE.MeshPhysicalMaterial({ color: look.nose, roughness: look.noseRough, clearcoat: look.noseRough < 0.3 ? 1 : 0, clearcoatRoughness: 0.1 });
  const nose = new THREE.Mesh(new THREE.LatheGeometry(np, 48), noseMat);
  g.add(nose);
  // dark cavity between nose and shell
  const cav = new THREE.Mesh(new THREE.RingGeometry(3.1, 3.3, 48), new THREE.MeshBasicMaterial({ color: '#050505', side: THREE.DoubleSide }));
  cav.rotation.x = Math.PI / 2;
  cav.position.y = -6.02;
  g.add(cav);

  // centre electrode
  const ceLen = look.worn ? 1.0 : 1.7;
  const ce = new THREE.Mesh(new THREE.CylinderGeometry(look.worn ? 0.75 : 0.62, look.worn ? 0.75 : 0.62, ceLen, 20), metal);
  ce.position.y = -9.6 - ceLen / 2;
  g.add(ce);
  if (look.worn) {
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.75, 20, 10), metal);
    tip.position.y = -9.6 - ceLen;
    g.add(tip);
  }

  // ground strap: welded to the shell, down, then bent over the centre electrode.
  // colour change ("timing line") sits at the bend when the timing is right.
  const gap = look.worn ? 1.9 : 1.0;
  const tipY = -9.6 - ceLen - gap - 0.5 + look.bent * 0.6;
  const path: THREE.Vector3[] = [];
  const vSeg = 14;
  for (let i = 0; i <= vSeg; i++) path.push(new THREE.Vector3(5.6, -6 - ((-6 - tipY) * i) / vSeg - 0.01 * i, 0));
  const bend = 5;
  for (let i = 1; i <= bend; i++) {
    const a = (i / bend) * (Math.PI / 2);
    path.push(new THREE.Vector3(5.6 - 1.2 * (1 - Math.cos(a)), tipY - 1.2 * Math.sin(a) + 1.2 * Math.sin(a) * 0.5, 0));
  }
  const hSeg = 10;
  const sx = path[path.length - 1].x;
  const sy = path[path.length - 1].y;
  for (let i = 1; i <= hSeg; i++) path.push(new THREE.Vector3(sx - (sx + 0.9) * (i / hSeg), sy + look.bent * (i / hSeg) * 1.2, 0));
  const total = path.length - 1;
  const bendS = (vSeg + bend / 2) / total;
  const lineS = Math.max(0.12, Math.min(0.95, bendS - timing * 0.085));
  const cool = new THREE.Color('#c4c7cc');
  const hot = new THREE.Color('#4a3a33').lerp(new THREE.Color('#2b3550'), 0.35);
  for (let i = 0; i < total; i++) {
    const a = path[i];
    const b = path[i + 1];
    const len = a.distanceTo(b) + 0.05;
    const s = (i + 0.5) / total;
    const col = s > lineS ? hot.clone().lerp(soot, look.shellSoot * 0.6) : cool.clone().lerp(soot, look.shellSoot * 0.5);
    const seg = new THREE.Mesh(new THREE.BoxGeometry(1.6, len, 1.0), new THREE.MeshStandardMaterial({ color: col, metalness: 0.85, roughness: 0.45 }));
    seg.position.copy(a.clone().add(b).multiplyScalar(0.5));
    seg.lookAt(b);
    seg.rotateX(Math.PI / 2);
    g.add(seg);
  }

  // deposits and specks on the nose
  if (look.specks.n) {
    const geo = new THREE.SphereGeometry(look.specks.size, 8, 6);
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    look.specks.colors.forEach((c, ci) => {
      const per = Math.ceil(look.specks.n / look.specks.colors.length);
      const mat = new THREE.MeshStandardMaterial({ color: c, metalness: ci > 0 ? look.specks.metal : 0, roughness: ci > 0 ? 0.25 : 0.8 });
      const inst = new THREE.InstancedMesh(geo, mat, per);
      const m = new THREE.Matrix4();
      for (let k = 0; k < per; k++) {
        const t = rnd();
        const y = -6 - t * 3.5;
        const r = 3.1 - t * 1.9 + 0.05;
        const a = rnd() * Math.PI * 2;
        const sc = 0.6 + rnd() * 0.9;
        m.compose(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), new THREE.Quaternion(), new THREE.Vector3(sc, sc, sc));
        inst.setMatrixAt(k, m);
      }
      g.add(inst);
    });
  }
  return g;
}

export default function PlugViewer({ condition, fromPull, onClose }: { condition: PlugCondition; fromPull: boolean; onClose: () => void }) {
  const [cond, setCond] = useState<PlugCondition>(condition);
  const page = PLUG_PAGES.findIndex((p) => p.id === cond);
  const info = PLUG_PAGES[page];
  const [timing, setTiming] = useState(info.timing);
  const [view, setView] = useState<'end' | 'whole'>('end');
  const host = useRef<HTMLDivElement>(null);
  const three = useRef<{ r: THREE.WebGLRenderer; scene: THREE.Scene; cam: THREE.PerspectiveCamera; ctl: OrbitControls; plug?: THREE.Group; raf: number } | null>(null);
  const [glFail, setGlFail] = useState(false);
  const look = useMemo(() => LOOKS[cond], [cond]);

  useEffect(() => setTiming(PLUG_PAGES.find((p) => p.id === cond)!.timing), [cond]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let r: THREE.WebGLRenderer;
    try {
      r = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      setGlFail(true);
      return;
    }
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(r.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0e161b');
    const pm = new THREE.PMREMGenerator(r);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    const key = new THREE.DirectionalLight('#ffffff', 1.6);
    key.position.set(30, 20, 40);
    scene.add(key, new THREE.HemisphereLight('#bcd4ff', '#20160c', 0.6));
    const cam = new THREE.PerspectiveCamera(32, 1, 0.5, 600);
    const ctl = new OrbitControls(cam, r.domElement);
    ctl.enableDamping = true;
    ctl.enablePan = false;
    ctl.minDistance = 14;
    ctl.maxDistance = 220;
    const fit = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      r.setSize(w, h);
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    const st = { r, scene, cam, ctl, raf: 0 } as NonNullable<typeof three.current>;
    three.current = st;
    const loop = () => {
      ctl.update();
      r.render(scene, cam);
      st.raf = requestAnimationFrame(loop);
    };
    loop();
    return () => {
      cancelAnimationFrame(st.raf);
      ro.disconnect();
      ctl.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose?.();
      });
      pm.dispose();
      r.dispose();
      r.domElement.remove();
      three.current = null;
    };
  }, []);

  useEffect(() => {
    const t = three.current;
    if (!t) return;
    if (t.plug) {
      t.scene.remove(t.plug);
      t.plug.traverse((o) => (o as THREE.Mesh).geometry?.dispose?.());
    }
    const p = buildPlug(look, timing);
    t.plug = p;
    t.scene.add(p);
  }, [look, timing]);

  useEffect(() => {
    const t = three.current;
    if (!t) return;
    if (view === 'end') {
      t.ctl.target.set(0, -9.5, 0);
      t.cam.position.set(14, -24, 26);
    } else {
      t.ctl.target.set(0, 19, 0);
      t.cam.position.set(84, 44, 118);
    }
    t.ctl.update();
  }, [view]);

  const tText = timing > 0.6 ? 'The colour runs down past the bend toward the threads: too much timing. Take a degree or two out.' : timing < -0.6 ? 'The colour stops out toward the tip: there is timing left, if the fuel and knock allow it.' : 'The colour change sits right at the bend: the timing is where this plug wants it.';

  return (
    <Modal onClose={onClose} label="Reading spark plugs" wide>
      <div className="plug">
        <div className="reader-head">
          <span className="muted">
            Reading spark plugs · page {page + 1} of {PLUG_PAGES.length}
          </span>
          <div className="dots" aria-hidden="true">
            {PLUG_PAGES.map((p, k) => (
              <i key={p.id} className={k === page ? 'on' : k < page ? 'past' : ''} />
            ))}
          </div>
        </div>
        {fromPull && <p className="plug-from">Pulled from cylinder 1 after your last pull.</p>}
        <h2 className="reader-title">{info.title}</h2>
        <div className="plug-stage" ref={host}>
          {glFail && <p className="muted">3D needs WebGL, which this browser has turned off.</p>}
          <div className="plug-view">
            <Seg
              small
              label="View"
              value={view}
              onChange={setView}
              options={[
                { v: 'end', label: 'Firing end' },
                { v: 'whole', label: 'Whole plug' },
              ]}
            />
          </div>
        </div>
        <p>{info.body}</p>
        <p className="muted">{info.fix}</p>
        <div className="plug-conds" role="group" aria-label="Condition">
          {PLUG_PAGES.map((p) => (
            <button key={p.id} className={p.id === cond ? 'cond on' : 'cond'} onClick={() => setCond(p.id)} aria-pressed={p.id === cond}>
              {p.name}
            </button>
          ))}
        </div>
        <label className="timing-slider">
          <span>Timing vs right</span>
          <input type="range" min={-4} max={4} step={0.5} value={timing} onChange={(e) => setTiming(Number(e.target.value))} />
          <b>
            {timing > 0 ? '+' : ''}
            {timing}°
          </b>
        </label>
        <p className="muted small">The strap: {tText}</p>
      </div>
    </Modal>
  );
}
