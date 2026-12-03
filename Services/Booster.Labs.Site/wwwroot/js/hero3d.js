/* Block Boosters ana sayfa 3D sahnesi (three.js r170 + cannon-es 0.20; yerel kopyalar, CDN yok).
   Masada logonun "B" harfinden bir blok mozaigi: renkli parlak kupler harfi, oyunun cam kupleri zemini olusturur.
   Ziyaretci bas-cek-birak ile (ya da sahne kendiliginden) top firlatir; cam kirilir, kupler fizikle devrilir.
   Sonra parcalar ucarak yerlerine doner ve duvar yeniden kurulur.
   Isik: RoomEnvironment (IBL) + tek gunes (PCF yumusak golge) + ACES ton eslemesi; masaustunde hafif bloom.
   Performans: gorunmezken dongu durur, piksel orani sinirli, dongude bellek ayirma yok, mobilde post-process yok. */
import * as THREE from "/lib/three-0.170.0/three.module.min.js";
import { GLTFLoader } from "/lib/three-0.170.0/GLTFLoader.js";
import { RoomEnvironment } from "/lib/three-0.170.0/RoomEnvironment.js";
import { RoundedBoxGeometry } from "/lib/three-0.170.0/RoundedBoxGeometry.js";
import { EffectComposer } from "/lib/three-0.170.0/EffectComposer.js";
import { RenderPass } from "/lib/three-0.170.0/RenderPass.js";
import { UnrealBloomPass } from "/lib/three-0.170.0/UnrealBloomPass.js";
import { OutputPass } from "/lib/three-0.170.0/OutputPass.js";
import * as CANNON from "/lib/cannon-es-0.20.0/cannon-es.js";

const GRAVITY = 22;
const TABLE_SCALE = 1.5;
// Logodaki "B" (5x7, ustten alta). X = renkli kup, . = cam kup.
const LETTER = ["XXXX.", "X...X", "X...X", "XXXX.", "X...X", "X...X", "XXXX."];
const COLORS = [0xef3b44, 0xffc93c, 0x59b947, 0x2f8cff, 0x8a4fd8, 0xff7a1a]; // logo kupleri

export async function start(hero) {
    const canvas = hero.querySelector("[data-hero-canvas]");
    const small = Math.min(window.innerWidth, window.innerHeight) < 700 || window.matchMedia("(pointer: coarse)").matches;

    // ---------------------------------------------------------------- renderer, isik, ortam
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: small, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();
    const HORIZON = new THREE.Color(0xcfeaff);
    scene.fog = new THREE.Fog(HORIZON, 42, 130);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    scene.environment = pmrem.fromScene(room, 0.04).texture; // yumusak studyo yansimasi: parlak kupler canlanir
    scene.environmentIntensity = 0.55;
    room.dispose(); pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 400);
    scene.add(new THREE.HemisphereLight(0xdff3ff, 0x5c9a46, 0.7));
    const sun = new THREE.DirectionalLight(0xfff0d8, 2.6);
    sun.position.set(10, 18, 9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 13, bottom: -5, near: 2, far: 50 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.radius = 4;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    scene.add(sun);

    // Gok kubbesi: dikey gradyan (ton eslemesiz; CSS posterle ayni renkler)
    const sky = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 16), new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: { top: { value: new THREE.Color(0x2e8ef0) }, mid: { value: new THREE.Color(0x7fc4ff) }, bottom: { value: HORIZON } },
        vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
        fragmentShader: "uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; varying vec3 vP;" +
            "void main(){ float h = clamp(vP.y, 0.0, 1.0); vec3 c = mix(bottom, mid, smoothstep(0.0, 0.18, h)); c = mix(c, top, smoothstep(0.18, 0.7, h));" +
            " gl_FragColor = vec4(c, 1.0);\n#include <colorspace_fragment>\n}",
    }));
    scene.add(sky);

    // Zemin: cimen dokusu kanvasta uretilir (ag istegi yok)
    const grassTex = (() => {
        const c = document.createElement("canvas"); c.width = c.height = 128;
        const x = c.getContext("2d"); x.fillStyle = "#6dbb52"; x.fillRect(0, 0, 128, 128);
        for (let i = 0; i < 900; i++) { x.fillStyle = Math.random() < 0.5 ? "rgba(255,255,255,.05)" : "rgba(30,80,20,.07)"; x.fillRect(Math.random() * 128, Math.random() * 128, 2, 3); }
        const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(60, 60);
        t.anisotropy = 4; return t;
    })();
    const ground = new THREE.Mesh(new THREE.CircleGeometry(190, 48), new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
    const hillGeo = new THREE.SphereGeometry(1, 28, 14);
    [[-34, -70, 24, 6, 0x63ad4c], [12, -88, 34, 9, 0x6db85a], [44, -64, 20, 5, 0x58a345], [-70, -92, 30, 8, 0x77bf6a], [74, -96, 34, 10, 0x6cb48a]]
        .forEach(([x, z, r, h, c]) => { const m = new THREE.Mesh(hillGeo, new THREE.MeshStandardMaterial({ color: c, roughness: 1 })); m.position.set(x, 0, z); m.scale.set(r, h, r * 0.6); scene.add(m); });

    // Bulutlar: birkac kure kumesi, yavasca kayar
    const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, emissive: 0xffffff, emissiveIntensity: 0.35 });
    const puffGeo = new THREE.IcosahedronGeometry(1, 3);
    const clouds = [];
    [[-44, 15, -70, 1.5], [22, 26, -90, 2.2], [48, 13, -60, 1.3], [-70, 20, -95, 2], [8, 11, -50, 1]].forEach(([x, y, z, s]) => {
        const g = new THREE.Group();
        [[0, 0, 0, 2.2], [2.4, -0.4, 0.3, 1.7], [-2.3, -0.5, 0, 1.6], [1, 1.1, -0.2, 1.6], [-0.9, 0.9, 0.4, 1.4]].forEach(([a, b, c, r]) => {
            const p = new THREE.Mesh(puffGeo, cloudMat); p.position.set(a, b, c); p.scale.setScalar(r); g.add(p);
        });
        g.position.set(x, y, z); g.scale.setScalar(s); scene.add(g); clouds.push(g);
    });

    // ---------------------------------------------------------------- oyunun modelleri
    const gltf = await new GLTFLoader().loadAsync("/models/kit.glb");
    const proto = {};
    gltf.scene.children.forEach((n) => { n.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); proto[n.name] = n; });
    function centered(name, scale = 1) {
        const src = proto[name].clone();
        src.position.set(0, 0, 0); src.rotation.set(0, 0, 0); src.scale.setScalar(scale);
        const box = new THREE.Box3().setFromObject(src);
        const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
        src.position.sub(center);
        const g = new THREE.Group(); g.add(src);
        return { obj: g, size };
    }
    const table = centered("Table", TABLE_SCALE);
    const tableTop = table.size.y;
    table.obj.position.set(0, tableTop / 2, 0); scene.add(table.obj);
    // Atici yok: parmak sapandir. Top kadrajin altindan, izleyicinin bulundugu yerden cikar.
    const pouch = new THREE.Vector3(0.6, 1.4, 12);

    // ---------------------------------------------------------------- fizik
    const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -GRAVITY, 0) });
    world.broadphase = new CANNON.SAPBroadphase(world);
    world.allowSleep = true;
    world.solver.iterations = 14;
    world.defaultContactMaterial.friction = 0.5;
    world.defaultContactMaterial.restitution = 0.06;
    world.addBody(new CANNON.Body({ type: CANNON.Body.STATIC, shape: new CANNON.Plane(), quaternion: new CANNON.Quaternion().setFromEuler(-Math.PI / 2, 0, 0) }));
    const tw = table.size.x / 2, td = table.size.z / 2;
    const tableBody = new CANNON.Body({ type: CANNON.Body.STATIC });
    tableBody.addShape(new CANNON.Box(new CANNON.Vec3(tw, 0.12, td)), new CANNON.Vec3(0, tableTop - 0.12, 0));
    tableBody.addShape(new CANNON.Box(new CANNON.Vec3(0.4, (tableTop - 0.24) / 2, 0.4)), new CANNON.Vec3(0, (tableTop - 0.24) / 2, 0));
    world.addBody(tableBody);

    // ---------------------------------------------------------------- "B" duvari
    const cubeGeo = new RoundedBoxGeometry(0.97, 0.97, 0.97, 4, 0.13);
    const cubeMats = COLORS.map((c) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.32, clearcoat: 0.9, clearcoatRoughness: 0.18 }));
    const half = new CANNON.Vec3(0.485, 0.485, 0.485);
    const pieces = [];
    const ROWS = LETTER.length, COLS = LETTER[0].length;
    let colorIndex = 0;
    for (let r = 0; r < ROWS; r++) {
        const rowFromTop = LETTER[ROWS - 1 - r];
        for (let c = 0; c < COLS; c++) {
            const letter = rowFromTop[c] === "X";
            let obj;
            if (letter) { obj = new THREE.Mesh(cubeGeo, cubeMats[colorIndex++ % cubeMats.length]); obj.castShadow = obj.receiveShadow = true; }
            else { obj = centered("Glass_Cube", 0.97).obj; }
            const slot = new THREE.Vector3((c - (COLS - 1) / 2) * 1.0, tableTop + 0.5 + r * 1.0, 0);
            const body = new CANNON.Body({ mass: letter ? 1.3 : 0.8, shape: new CANNON.Box(half), sleepSpeedLimit: 0.15, sleepTimeLimit: 0.4, linearDamping: 0.03, angularDamping: 0.08 });
            body.allowSleep = true;
            const p = { obj, body, slot, glass: !letter, row: r, col: c, alive: true, inWorld: false,
                from: new THREE.Vector3(), fromQ: new THREE.Quaternion(), delay: 0, fromScale: 1 };
            body.addEventListener("collide", (e) => onHit(p, e));
            obj.position.copy(slot);
            scene.add(obj);
            pieces.push(p);
        }
    }
    const pickList = pieces.map((p) => p.obj);

    // ---------------------------------------------------------------- efektler
    const shardGeo = new THREE.TetrahedronGeometry(0.17);
    const glassMat = (() => { let m = null; proto["Glass_Cube"].traverse((o) => { if (!m && o.isMesh) m = o.material; }); return m; })();
    const shards = [];
    const dustTex = (() => {
        const c = document.createElement("canvas"); c.width = c.height = 64;
        const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 2, 32, 32, 30);
        g.addColorStop(0, "rgba(255,255,255,.95)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
        return new THREE.CanvasTexture(c);
    })();
    const dusts = [];
    function puff(pos, n) {
        for (let i = 0; i < n; i++) {
            const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dustTex, transparent: true, depthWrite: false, color: 0xf7f1e6 }));
            s.position.set(pos.x + (Math.random() - 0.5) * 0.6, pos.y + Math.random() * 0.4, pos.z + (Math.random() - 0.5) * 0.6);
            s.userData = { life: 0, max: 0.6 + Math.random() * 0.4, v: new THREE.Vector3((Math.random() - 0.5) * 1.4, 0.8 + Math.random(), (Math.random() - 0.5) * 1.4) };
            scene.add(s); dusts.push(s);
        }
    }
    function shatter(p) {
        const b = p.body.position;
        for (let i = 0; i < 10; i++) {
            const m = new THREE.Mesh(shardGeo, glassMat);
            m.position.set(b.x + (Math.random() - 0.5) * 0.9, b.y + (Math.random() - 0.5) * 0.9, b.z + (Math.random() - 0.5) * 0.9);
            const v = p.body.velocity;
            m.userData = { life: 0, max: 1 + Math.random() * 0.6, v: new THREE.Vector3(v.x * 0.4 + (Math.random() - 0.5) * 6, 2 + Math.random() * 5, v.z * 0.4 + (Math.random() - 0.5) * 6), r: new THREE.Vector2(Math.random() * 10, Math.random() * 10) };
            m.scale.setScalar(0.6 + Math.random() * 0.9);
            scene.add(m); shards.push(m);
        }
        puff(b, 4);
        shake = Math.min(0.3, shake + 0.1);
    }
    const toBreak = new Set();
    function onHit(p, e) {
        if (phase !== "live" || !p.alive) return;
        const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
        if (!hitAt && (e.body.userData === "ball")) hitAt = now;
        if (v > 7) { shake = Math.min(0.28, shake + v * 0.005); if (Math.random() < 0.4) puff(p.body.position, 2); }
        if (p.glass && v > 3) toBreak.add(p); // dusen kup alttaki cami da kirar: zincirleme cokus
    }

    // ---------------------------------------------------------------- top ve nisan
    const balls = [];
    const ballR = 0.42;
    const ballProto = centered("Ball", (ballR * 2) / 0.56);
    const aimDots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, fog: false }), 18);
    aimDots.visible = false; aimDots.frustumCulled = false; scene.add(aimDots);
    const tmpM = new THREE.Matrix4(), tmpV = new THREE.Vector3(), tmpD = new THREE.Vector3();

    function velocityTo(target, out) {
        tmpD.subVectors(target, pouch);
        const t = THREE.MathUtils.clamp(Math.hypot(tmpD.x, tmpD.z) / 25, 0.4, 0.8);
        return out.set(tmpD.x / t, (tmpD.y + 0.5 * GRAVITY * t * t) / t, tmpD.z / t);
    }
    function showAim(target) {
        velocityTo(target, tmpV);
        const t = Math.hypot(target.x - pouch.x, target.z - pouch.z) / Math.hypot(tmpV.x, tmpV.z);
        for (let i = 0; i < 18; i++) {
            const s = (t * (i + 1)) / 20;
            tmpM.makeTranslation(pouch.x + tmpV.x * s, pouch.y + tmpV.y * s - 0.5 * GRAVITY * s * s, pouch.z + tmpV.z * s);
            aimDots.setMatrixAt(i, tmpM);
        }
        aimDots.instanceMatrix.needsUpdate = true; aimDots.visible = true;
    }
    function shoot(target) {
        aimDots.visible = false; lastShot = now;
        velocityTo(target, tmpV);
        const body = new CANNON.Body({ mass: 16, shape: new CANNON.Sphere(ballR), position: new CANNON.Vec3(pouch.x, pouch.y, pouch.z), linearDamping: 0.01 });
        body.userData = "ball";
        body.velocity.set(tmpV.x, tmpV.y, tmpV.z); body.angularVelocity.set(-8, 0, 0);
        world.addBody(body);
        const obj = ballProto.obj.clone(); scene.add(obj);
        balls.push({ body, obj, born: now });
        if (balls.length > 3) removeBall(balls[0]);
        reloading = true; reloadAt = now + 0.6;
        for (const p of pieces) if (p.inWorld) p.body.wakeUp();
    }
    function removeBall(b) { world.removeBody(b.body); scene.remove(b.obj); balls.splice(balls.indexOf(b), 1); }

    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    function targetAt(x, y, out) {
        const r = canvas.getBoundingClientRect();
        ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(ndc, camera);
        const hits = ray.intersectObjects(pickList, true);
        if (hits.length) return out.copy(hits[0].point);
        if (!ray.ray.intersectPlane(plane, out)) return null;
        out.x = THREE.MathUtils.clamp(out.x, -tw, tw);
        out.y = THREE.MathUtils.clamp(out.y, tableTop + 0.4, tableTop + 7);
        return out;
    }

    // Etkilesim: bas (nisan) -> surukle (nisan izler) -> birak (atis). Metin/dugmeler atis yapmaz; dikey kaydirma bozulmaz.
    let pressing = false, hasTarget = false, userShots = 0;
    const pressTarget = new THREE.Vector3(), hoverT = new THREE.Vector3();
    const isUi = (e) => e.target.closest && e.target.closest("a,button,.stores,.hero-title,.hero-lead");
    hero.addEventListener("pointerdown", (e) => {
        if (isUi(e) || e.button > 0 || phase !== "live") return;
        pressing = true; hasTarget = !!targetAt(e.clientX, e.clientY, pressTarget);
        if (hasTarget) showAim(pressTarget);
    });
    hero.addEventListener("pointermove", (e) => {
        parT.set((e.clientX / window.innerWidth - 0.5) * 2, (e.clientY / window.innerHeight - 0.5) * 2);
        if (isUi(e) || phase !== "live") { if (!pressing) aimDots.visible = false; return; }
        const t = targetAt(e.clientX, e.clientY, hoverT);
        if (t && pressing) { pressTarget.copy(t); hasTarget = true; }
        if (t && (pressing || e.pointerType === "mouse") && !reloading) showAim(t);
    });
    hero.addEventListener("pointerup", () => {
        if (!pressing) return; pressing = false;
        if (hasTarget && !reloading && phase === "live") { shoot(pressTarget); hero.classList.add("played"); userShots++; }
    });
    hero.addEventListener("pointercancel", () => { pressing = false; aimDots.visible = false; });
    hero.addEventListener("pointerleave", () => { if (!pressing) aimDots.visible = false; });

    const par = new THREE.Vector2(), parT = new THREE.Vector2();
    window.addEventListener("deviceorientation", (e) => {
        if (e.gamma == null) return;
        parT.set(THREE.MathUtils.clamp(e.gamma / 25, -1, 1), THREE.MathUtils.clamp((e.beta - 45) / 30, -1, 1));
    }, { passive: true });

    // ---------------------------------------------------------------- post-process (yalniz masaustu)
    let composer = null;
    if (!small) {
        const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
        composer = new EffectComposer(renderer, rt);
        composer.addPass(new RenderPass(scene, camera));
        composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.18, 0.45, 0.93)); // yalniz parlak vurgular hafifce isir
        composer.addPass(new OutputPass());
    }

    // ---------------------------------------------------------------- kadraj
    const look = new THREE.Vector3(), camBase = new THREE.Vector3();
    function frame() {
        const w = hero.clientWidth, h = hero.clientHeight, a = w / h;
        renderer.setSize(w, h, false);
        if (composer) composer.setSize(w, h);
        camera.aspect = a;
        if (a >= 1) {
            // Genis ekran: yazi solda, duvar sagda; kamera hafif sagdan bakar (kuplerin yanlari gorunsun).
            const shift = w > 960 ? THREE.MathUtils.clamp((a - 0.95) * 4.6, 0, 5.5) : 0;
            camera.fov = 36;
            camBase.set(-shift + 4.2, 6.4, 19.5); look.set(-shift, 4.6, 0);
        } else {
            camera.fov = THREE.MathUtils.clamp(40 / a, 48, 70);
            camBase.set(2.6, 9.4, 17.5); look.set(0, 0.6, 0);
        }
        camera.updateProjectionMatrix();
    }

    // ---------------------------------------------------------------- yeniden kurulum (ve ilk kurulum)
    // Her parca bulundugu yerden (ya da kirildiysa yukaridan) kavisle yerine ucar; satir satir alttan uste.
    function reassemble(first) {
        phase = "build"; buildAt = now; hitAt = 0; toBreak.clear();
        while (balls.length) removeBall(balls[0]);
        for (const p of pieces) {
            if (p.inWorld) { world.removeBody(p.body); p.inWorld = false; }
            if (first || !p.alive) {
                p.from.set(p.slot.x + (Math.random() - 0.5) * 3, p.slot.y + 7 + Math.random() * 3, p.slot.z + (Math.random() - 0.5) * 2);
                p.fromQ.setFromEuler(new THREE.Euler(Math.random() * 3, Math.random() * 3, 0));
                p.fromScale = 0.001;
            } else {
                p.from.copy(p.obj.position); p.fromQ.copy(p.obj.quaternion); p.fromScale = 1;
            }
            p.delay = p.row * 0.09 + p.col * 0.025 + (first ? 0.15 : 0);
            p.alive = true; p.obj.visible = true;
        }
    }
    const Q0 = new THREE.Quaternion();
    function stepBuild() {
        let done = true;
        for (const p of pieces) {
            const k = THREE.MathUtils.clamp((now - buildAt - p.delay) / 0.75, 0, 1);
            if (k < 1) done = false;
            const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; // ease-in-out
            p.obj.position.lerpVectors(p.from, p.slot, e);
            p.obj.position.y += Math.sin(Math.PI * e) * 2.2;
            p.obj.quaternion.slerpQuaternions(p.fromQ, Q0, e);
            const s = p.fromScale + (1 - p.fromScale) * Math.min(1, k * 2.2);
            p.obj.scale.setScalar(Math.max(0.001, s));
        }
        if (done) {
            for (const p of pieces) {
                p.obj.position.copy(p.slot); p.obj.quaternion.identity(); p.obj.scale.setScalar(1);
                p.body.position.set(p.slot.x, p.slot.y, p.slot.z); p.body.quaternion.set(0, 0, 0, 1);
                p.body.velocity.setZero(); p.body.angularVelocity.setZero();
                world.addBody(p.body); p.inWorld = true; p.body.sleep();
            }
            phase = "live"; liveAt = now; shake = Math.max(shake, 0.06);
        }
    }

    // ---------------------------------------------------------------- dongu
    let now = 0, phase = "build", buildAt = 0, liveAt = 0, hitAt = 0, lastShot = 0, reloadAt = 0, reloading = false, shake = 0;
    let autoAt = 0, autoAim = false;
    const autoTarget = new THREE.Vector3();
    const clock = new THREE.Clock();
    frame();
    new ResizeObserver(frame).observe(hero);
    reassemble(true);

    function tick() {
        const dt = Math.min(clock.getDelta(), 1 / 20);
        now += dt;

        if (phase === "build") stepBuild();
        else {
            world.step(1 / 120, dt, 8);
            if (toBreak.size) {
                for (const p of pieces) if (p.inWorld) p.body.wakeUp(); // kirilanin ustundekiler havada kalmasin
                toBreak.forEach((p) => { if (p.alive) { p.alive = false; shatter(p); world.removeBody(p.body); p.inWorld = false; p.obj.visible = false; } });
                toBreak.clear();
            }
            let down = 0;
            for (const p of pieces) {
                if (!p.alive) { down++; continue; }
                p.obj.position.copy(p.body.position); p.obj.quaternion.copy(p.body.quaternion);
                const q = p.body.position;
                if (q.y < tableTop - 0.2 || Math.abs(q.x) > tw + 0.2 || Math.abs(q.z) > td + 0.2) down++;
            }
            for (const b of balls) { b.obj.position.copy(b.body.position); b.obj.quaternion.copy(b.body.quaternion); }
            for (let i = balls.length - 1; i >= 0; i--) if (now - balls[i].born > 5 || balls[i].body.position.y < -5) removeBall(balls[i]);

            // Yikildiysa (ya da vurulduktan bir sure sonra) yeniden kur
            if (hitAt && ((down >= pieces.length * 0.4 && now - hitAt > 2.4) || now - hitAt > 4.8)) reassemble(false);

            // Demo: kimse atmiyorsa nisan al ve at
            const idle = now - liveAt > 1.4 && now - lastShot > (userShots ? 6 : 2.4) && !pressing && !hitAt;
            if (phase === "live" && idle && !autoAim) {
                const cand = pieces.filter((p) => p.alive && p.row >= 1 && p.row <= 3); // alt-orta: ustu cokup gelsin
                const p = cand[Math.floor(Math.random() * cand.length)];
                autoTarget.copy(p.slot); autoAim = true; autoAt = now;
            }
            if (autoAim) {
                if (phase !== "live" || pressing) autoAim = false;
                else { showAim(autoTarget); if (now - autoAt > 0.8) { autoAim = false; shoot(autoTarget); } }
            }
        }

        if (reloading && now > reloadAt) reloading = false;

        // efektler
        for (let i = shards.length - 1; i >= 0; i--) {
            const m = shards[i], u = m.userData;
            u.life += dt; u.v.y -= GRAVITY * dt; m.position.addScaledVector(u.v, dt);
            if (m.position.y < 0.08) { m.position.y = 0.08; u.v.multiplyScalar(0.35); u.v.y = Math.abs(u.v.y) * 0.3; }
            m.rotation.x += u.r.x * dt; m.rotation.y += u.r.y * dt;
            if (u.life > u.max) { m.scale.multiplyScalar(0.86); if (m.scale.x < 0.05) { scene.remove(m); shards.splice(i, 1); } }
        }
        for (let i = dusts.length - 1; i >= 0; i--) {
            const s = dusts[i], u = s.userData;
            u.life += dt; s.position.addScaledVector(u.v, dt);
            const k = u.life / u.max; s.scale.setScalar(0.5 + k * 1.6); s.material.opacity = 0.8 * (1 - k);
            if (k >= 1) { scene.remove(s); s.material.dispose(); dusts.splice(i, 1); }
        }
        for (let i = 0; i < clouds.length; i++) { const g = clouds[i]; g.position.x += dt * (0.6 + i * 0.15); if (g.position.x > 110) g.position.x = -110; }

        // kamera: parallax + kaydirmaya bagli hafif yukselme (2.5D) + sarsinti
        par.lerp(parT, 0.05);
        shake *= 0.9;
        const sp = THREE.MathUtils.clamp(window.scrollY / Math.max(1, hero.clientHeight), 0, 1);
        camera.position.set(
            camBase.x + par.x * 0.9 + (Math.random() - 0.5) * shake,
            camBase.y - par.y * 0.45 + sp * 3.5 + (Math.random() - 0.5) * shake,
            camBase.z + sp * 5);
        tmpV.copy(look); tmpV.y -= sp * 1.2;
        camera.lookAt(tmpV);
        if (composer) composer.render(dt); else renderer.render(scene, camera);
    }

    // Gorunur degilken (kaydirildi / sekme arkada) dongu tamamen durur.
    let visible = true;
    const run = () => renderer.setAnimationLoop(visible && document.visibilityState === "visible" ? tick : null);
    new IntersectionObserver((en) => { visible = en[0].isIntersecting; clock.getDelta(); run(); }, { threshold: 0.01 }).observe(hero);
    document.addEventListener("visibilitychange", () => { clock.getDelta(); run(); });
    renderer.compile(scene, camera); // ilk karede golgelendirici derleme takilmasi olmasin
    run();
    requestAnimationFrame(() => hero.classList.add("is-3d"));
}
