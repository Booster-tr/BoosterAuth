/* Block Boosters ana sayfa 3D sahnesi (three.js + cannon-es, yerel kopyalar; CDN yok).
   Masanin ustunde oyunun gercek blok modelleriyle kurulmus bir yapi; ziyaretci dokununca (bas-cek-birak)
   ya da kendiliginden birkac saniyede bir top firlar, yapi fizikle yikilir, yikilinca yenisi kurulur.
   Performans: sahne gorunur degilken render ve fizik durur; piksel orani sinirli; golge tek isik. */
import * as THREE from "/lib/three-0.170.0/three.module.min.js";
import { GLTFLoader } from "/lib/three-0.170.0/GLTFLoader.js";
import * as CANNON from "/lib/cannon-es-0.20.0/cannon-es.js";

const MATS = ["Wood", "Stone", "Glass", "Metal", "Ice", "Tin"];
// Oyundaki gibi malzemeye gore yogunluk (agirlik) ve kirilma esigi (carpma hizi, m/s). Tas/metal kirilmaz, devrilir.
const DENSITY = { Wood: 0.7, Stone: 2.2, Glass: 1.1, Metal: 2.6, Ice: 0.9, Tin: 0.45 };
const BREAK_AT = { Glass: 4.5, Ice: 6, Wood: 13, Tin: 10 };
const GRAVITY = 20;
const TABLE_SCALE = 1.5;
const SLING_Z = 15; // sapan masanin 15 m onunde (oyunda yapi namludan hep ayni uzaklikta)

export async function start(hero) {
    const canvas = hero.querySelector("[data-hero-canvas]");
    const small = Math.min(window.innerWidth, window.innerHeight) < 700;

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: !small, alpha: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xd9f3ff, 34, 95); // ufuk = CSS gokyuzunun alt rengi: zemin gokyuzune erir
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);

    scene.add(new THREE.HemisphereLight(0xcdeeff, 0x6aa84f, 1.15));
    const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
    sun.position.set(9, 18, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
    Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 14, bottom: -6, near: 1, far: 60 });
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    scene.add(sun);

    // Zemin + uzak tepeler (isiksiz degil ama dusuk poligon; derinlik hissi icin)
    const ground = new THREE.Mesh(new THREE.CircleGeometry(160, 48), new THREE.MeshLambertMaterial({ color: 0x86c96f }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    const hillGeo = new THREE.SphereGeometry(1, 20, 12);
    [[-30, -62, 20, 5, 0x6fb85c], [10, -78, 30, 7, 0x79c066], [40, -58, 18, 4, 0x5fa64f], [-8, -50, 12, 2.6, 0x8fd07a], [62, -84, 30, 8, 0x84c4a0], [-64, -80, 28, 7, 0x7fbf94]]
        .forEach(([x, z, r, h, c]) => {
            const m = new THREE.Mesh(hillGeo, new THREE.MeshLambertMaterial({ color: c }));
            m.position.set(x, 0, z); m.scale.set(r, h, r * 0.7); scene.add(m);
        });

    // ---------------------------------------------------------------- modeller (oyunun GLB'leri, tek kit)
    const gltf = await new GLTFLoader().loadAsync("/models/kit.glb");
    const proto = {};
    gltf.scene.children.forEach((n) => {
        n.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
        proto[n.name] = n;
    });

    // Bir modeli ortalanmis bir gruba sarar: grubun orijini = sinir kutusunun merkezi (fizik govdesi buraya oturur).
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
    table.obj.position.set(0, tableTop / 2, 0);
    scene.add(table.obj);
    // Atici, oyundaki gibi zeminden yukselen bir tepenin ustunde (tepe modeli dikeyde uzatilir).
    const mound = centered("Mound", 1.6);
    mound.obj.scale.y = 5.5; mound.size.y *= 5.5;
    mound.obj.position.set(0, mound.size.y / 2, SLING_Z);
    scene.add(mound.obj);
    const sling = centered("Slingshot", 2.0);
    sling.obj.position.set(0, mound.size.y + sling.size.y / 2, SLING_Z);
    scene.add(sling.obj);
    const pouch = new THREE.Vector3(0, mound.size.y + sling.size.y * 0.86, SLING_Z + 0.05);

    // ---------------------------------------------------------------- fizik
    const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -GRAVITY, 0) });
    world.broadphase = new CANNON.SAPBroadphase(world);
    world.allowSleep = true;
    world.solver.iterations = 14;
    world.defaultContactMaterial.friction = 0.55;
    world.defaultContactMaterial.restitution = 0.04;
    world.addBody(new CANNON.Body({ type: CANNON.Body.STATIC, shape: new CANNON.Plane(), quaternion: new CANNON.Quaternion().setFromEuler(-Math.PI / 2, 0, 0) }));
    const tw = table.size.x / 2, td = table.size.z / 2;
    const tableBody = new CANNON.Body({ type: CANNON.Body.STATIC });
    tableBody.addShape(new CANNON.Box(new CANNON.Vec3(tw, 0.12, td)), new CANNON.Vec3(0, tableTop - 0.12, 0));
    tableBody.addShape(new CANNON.Box(new CANNON.Vec3(0.35, (tableTop - 0.24) / 2, 0.35)), new CANNON.Vec3(0, (tableTop - 0.24) / 2, 0));
    world.addBody(tableBody);

    // ---------------------------------------------------------------- yapilar
    // put(tur, malzeme, x, altY, z): altY = masa ustunden blok tabanina yukseklik.
    const L = {
        castle(put) {
            const row = ["Wood", "Stone", "Glass", "Stone", "Wood"];
            [-2, -1, 0, 1, 2].forEach((x, i) => put("Cube", row[i], x, 0));
            put("Plank", "Wood", 0, 1);
            put("Cube", "Metal", -1.5, 1.4); put("Cube", "Ice", 0, 1.4); put("Cube", "Metal", 1.5, 1.4);
            put("Plank", "Stone", 0, 2.4);
            put("Pillar", "Stone", -1.6, 2.8); put("CylinderShort", "Tin", 0, 2.8); put("Pillar", "Stone", 1.6, 2.8);
            put("Cube", "Glass", 0, 3.8);
            put("Plank", "Wood", 0, 4.8);
            put("Cone", "Wood", -1.5, 5.2); put("Cube", "Metal", 0, 5.2); put("Cone", "Wood", 1.5, 5.2);
            put("Cone", "Glass", 0, 6.2);
        },
        pyramid(put) {
            const mats = ["Stone", "Wood", "Ice", "Wood", "Glass"];
            for (let r = 0; r < 5; r++)
                for (let i = 0; i < 5 - r; i++)
                    for (const z of [-0.5, 0.5]) put("Cube", mats[r], -2 + r / 2 + i, r, z);
            put("Cone", "Metal", 0, 5, 0);
        },
        towers(put) {
            for (const x of [-1.9, 1.9]) {
                put("Cube", "Stone", x, 0); put("Cube", "Wood", x, 1); put("CylinderShort", "Tin", x, 2); put("Cube", "Glass", x, 3);
                put("Cone", x < 0 ? "Wood" : "Ice", x, 4);
            }
            put("Pillar", "Wood", -0.6, 0); put("Pillar", "Wood", 0.6, 0);
            put("Plank", "Metal", 0, 2);
            put("Cube", "Ice", -0.5, 2.4); put("Cube", "Glass", 0.5, 2.4);
            put("Plank", "Wood", 0, 3.4);
            put("CylinderShort", "Stone", 0, 3.8); put("Cone", "Glass", 0, 4.8);
        },
    };
    const order = ["castle", "pyramid", "towers"];
    let layoutIndex = 0;

    const blocks = [];
    const geoCache = {};
    function shapeFor(kind, size) {
        if (kind === "CylinderShort") return new CANNON.Cylinder(size.x / 2, size.x / 2, size.y, 14);
        if (kind === "Cone") return new CANNON.Cylinder(0.06, size.x / 2, size.y, 14);
        return new CANNON.Box(new CANNON.Vec3(size.x / 2, size.y / 2, size.z / 2));
    }

    function build() {
        const items = [];
        L[order[layoutIndex % order.length]]((kind, mat, x, y, z = 0) => items.push({ kind, mat, x, y, z }));
        layoutIndex++;
        items.forEach((it, i) => {
            const name = `${it.mat}_${it.kind}`;
            const c = centered(name);
            geoCache[name] = c.size;
            const body = new CANNON.Body({
                mass: DENSITY[it.mat] * c.size.x * c.size.y * c.size.z * (it.kind === "Cone" ? 0.4 : 1),
                shape: shapeFor(it.kind, c.size),
                position: new CANNON.Vec3(it.x, tableTop + it.y + c.size.y / 2 + 0.002, it.z),
                sleepSpeedLimit: 0.12, sleepTimeLimit: 0.5, linearDamping: 0.02, angularDamping: 0.06,
            });
            body.allowSleep = true;
            world.addBody(body);
            body.sleep(); // kurulum boyunca uyusun: animasyon bitince top dokununca uyanir
            const b = { body, obj: c.obj, mat: it.mat, kind: it.kind, size: c.size, alive: true, born: now + i * 0.045, down: false };
            c.obj.position.copy(body.position);
            c.obj.scale.setScalar(0.001);
            scene.add(c.obj);
            body.addEventListener("collide", (e) => onHit(b, e));
            blocks.push(b);
        });
        builtAt = now; firstShotAt = 0; clearing = false;
    }

    // ---------------------------------------------------------------- efektler: kiymik ve toz
    const shardGeo = new THREE.TetrahedronGeometry(0.2);
    const shards = [];
    const dustTex = (() => {
        const c = document.createElement("canvas"); c.width = c.height = 64;
        const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 2, 32, 32, 30);
        g.addColorStop(0, "rgba(255,255,255,.95)"); g.addColorStop(1, "rgba(255,255,255,0)");
        x.fillStyle = g; x.fillRect(0, 0, 64, 64);
        return new THREE.CanvasTexture(c);
    })();
    const dusts = [];
    function puff(p, n = 4) {
        for (let i = 0; i < n; i++) {
            const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dustTex, transparent: true, depthWrite: false, color: 0xf6efe2 }));
            s.position.set(p.x + (Math.random() - 0.5) * 0.6, p.y + Math.random() * 0.4, p.z + (Math.random() - 0.5) * 0.6);
            s.userData = { life: 0, max: 0.7 + Math.random() * 0.4, v: new THREE.Vector3((Math.random() - 0.5) * 1.5, 1 + Math.random(), (Math.random() - 0.5) * 1.5) };
            scene.add(s); dusts.push(s);
        }
    }
    function shatter(b) {
        const mesh = firstMesh(b.obj);
        for (let i = 0; i < 9; i++) {
            const m = new THREE.Mesh(shardGeo, mesh ? mesh.material : undefined);
            m.castShadow = true;
            m.position.set(b.body.position.x + (Math.random() - 0.5) * b.size.x, b.body.position.y + (Math.random() - 0.5) * b.size.y, b.body.position.z + (Math.random() - 0.5) * b.size.z);
            const v = b.body.velocity;
            m.userData = { life: 0, max: 1.2 + Math.random() * 0.6, v: new THREE.Vector3(v.x * 0.4 + (Math.random() - 0.5) * 6, 3 + Math.random() * 5, v.z * 0.4 + (Math.random() - 0.5) * 6), r: new THREE.Vector3(Math.random() * 9, Math.random() * 9, 0) };
            m.scale.setScalar(0.6 + Math.random() * 0.8);
            scene.add(m); shards.push(m);
        }
        puff(b.body.position, 5);
        shake = Math.min(0.35, shake + 0.12);
    }
    function firstMesh(o) { let r = null; o.traverse((c) => { if (!r && c.isMesh) r = c; }); return r; }

    const toBreak = new Set();
    function onHit(b, e) {
        if (!b.alive) return;
        const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
        if (v > 7) { shake = Math.min(0.3, shake + v * 0.006); if (Math.random() < 0.5) puff(b.body.position, 2); }
        const t = BREAK_AT[b.mat];
        if (t && v > t && now - b.born > 0.6) toBreak.add(b);
    }

    // ---------------------------------------------------------------- top ve nisan
    const balls = [];
    const ballR = 0.32;
    const ballProto = centered("Ball", (ballR * 2) / 0.56);
    const aimDots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 }), 16);
    aimDots.visible = false;
    scene.add(aimDots);
    const loaded = centered("Ball", (ballR * 2) / 0.56).obj; // sapandaki top
    loaded.position.copy(pouch);
    scene.add(loaded);

    function velocityTo(target) {
        const d = new THREE.Vector3().subVectors(target, pouch);
        const horiz = Math.hypot(d.x, d.z);
        const t = THREE.MathUtils.clamp(horiz / 25, 0.4, 0.8);
        return new THREE.Vector3(d.x / t, (d.y + 0.5 * GRAVITY * t * t) / t, d.z / t);
    }
    const tmpM = new THREE.Matrix4();
    function showAim(target) {
        const v = velocityTo(target);
        const t = Math.hypot(target.x - pouch.x, target.z - pouch.z) / Math.hypot(v.x, v.z);
        for (let i = 0; i < 16; i++) {
            const s = (t * (i + 1)) / 18;
            tmpM.makeTranslation(pouch.x + v.x * s, pouch.y + v.y * s - 0.5 * GRAVITY * s * s, pouch.z + v.z * s);
            aimDots.setMatrixAt(i, tmpM);
        }
        aimDots.instanceMatrix.needsUpdate = true;
        aimDots.visible = true;
    }

    let pull = 0; // 0..1: sapan gerilmesi (gorsel)
    function shoot(target) {
        aimDots.visible = false;
        lastShot = now;
        if (!firstShotAt) firstShotAt = now;
        const v = velocityTo(target);
        const body = new CANNON.Body({ mass: 30, shape: new CANNON.Sphere(ballR), position: new CANNON.Vec3(pouch.x, pouch.y, pouch.z), linearDamping: 0.01 });
        body.velocity.set(v.x, v.y, v.z);
        body.angularVelocity.set(-8, 0, 0);
        world.addBody(body);
        const obj = ballProto.obj.clone();
        scene.add(obj);
        balls.push({ body, obj, born: now });
        if (balls.length > 3) removeBall(balls[0]);
        pull = 1; loaded.visible = false; reloading = true; reloadAt = now + 0.7;
        wakeAll(); // kurulumda uyutulan yapi atisla birlikte fizige doner
    }
    function removeBall(b) { world.removeBody(b.body); scene.remove(b.obj); balls.splice(balls.indexOf(b), 1); }

    // Hedef: isaretci altindaki blok; yoksa yapinin duzlemi (z=0) masa ustu sinirlarina kirpilir.
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    function targetAt(clientX, clientY) {
        const r = canvas.getBoundingClientRect();
        ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(ndc, camera);
        const hits = ray.intersectObjects(blocks.filter((b) => b.alive).map((b) => b.obj), true);
        if (hits.length) return hits[0].point;
        const p = new THREE.Vector3();
        if (!ray.ray.intersectPlane(plane, p)) return null;
        p.x = THREE.MathUtils.clamp(p.x, -tw, tw);
        p.y = THREE.MathUtils.clamp(p.y, tableTop + 0.3, tableTop + 7);
        return p;
    }

    // Etkilesim: bas (nisan gorunur) -> surukle (nisan izler) -> birak (atis). Fare ile gezinirken de nisan gosterilir.
    // Hero icindeki baglanti/dugmelere tiklama atis yapmaz; dikey kaydirma (touch-action: pan-y) bozulmaz.
    let pressing = false, pressTarget = null;
    const isUi = (e) => e.target.closest && e.target.closest("a,button,.stores,.lead,h1,.hero-logo");
    hero.addEventListener("pointerdown", (e) => {
        if (isUi(e) || e.button > 0) return;
        pressing = true; pressTarget = targetAt(e.clientX, e.clientY);
        if (pressTarget) { showAim(pressTarget); pull = 0.6; }
    });
    hero.addEventListener("pointermove", (e) => {
        parallax(e.clientX, e.clientY);
        if (isUi(e)) { if (!pressing) aimDots.visible = false; return; }
        const t = targetAt(e.clientX, e.clientY);
        if (pressing) pressTarget = t || pressTarget;
        if (t && (pressing || e.pointerType === "mouse") && reloadAt < now) showAim(t);
    });
    const release = () => {
        if (!pressing) return;
        pressing = false;
        if (pressTarget && reloadAt < now && !clearing) { shoot(pressTarget); hero.classList.add("played"); userShots++; }
    };
    hero.addEventListener("pointerup", release);
    hero.addEventListener("pointercancel", () => { pressing = false; aimDots.visible = false; });
    hero.addEventListener("pointerleave", () => { if (!pressing) aimDots.visible = false; });

    // Parallax: fare ya da (destekleniyorsa izin istemeden) jiroskop kamerayi hafifce kaydirir.
    const par = new THREE.Vector2(), parT = new THREE.Vector2();
    function parallax(x, y) { parT.set((x / window.innerWidth - 0.5) * 2, (y / window.innerHeight - 0.5) * 2); }
    window.addEventListener("deviceorientation", (e) => {
        if (e.gamma == null) return;
        parT.set(THREE.MathUtils.clamp(e.gamma / 25, -1, 1), THREE.MathUtils.clamp((e.beta - 45) / 30, -1, 1));
    }, { passive: true });

    // ---------------------------------------------------------------- kadraj
    // Dikey ekranda atici (sapan, tepe, yuklu top) gizli: metnin arkasinda kalip logoya binmesin; top yine oradan cikar.
    let showLauncher = true, reloading = false;
    const look = new THREE.Vector3(), camBase = new THREE.Vector3();
    function frame() {
        const w = hero.clientWidth, h = hero.clientHeight;
        renderer.setSize(w, h, false);
        const a = w / h;
        camera.aspect = a;
        if (a >= 1) {
            // Genis ekran: yazi solda, yapi sagda. Dar masaustunde kayma azalir.
            const shift = w > 920 ? -THREE.MathUtils.clamp((a - 0.95) * 4.2, 0, 5) : 0;
            camera.fov = 38;
            camBase.set(shift, 8.2, 26); look.set(shift, 4.4, 0);
        } else {
            // Telefon: yapi ustte, yazi altta (sapan yazinin arkasinda kalir).
            camera.fov = THREE.MathUtils.clamp(42 / a, 50, 72);
            camBase.set(0, 9.2, 17.5); look.set(0, -1.6, 0);
        }
        showLauncher = a >= 1;
        sling.obj.visible = mound.obj.visible = loaded.visible = showLauncher;
        camera.updateProjectionMatrix();
    }
    new ResizeObserver(frame).observe(hero);
    frame();

    // ---------------------------------------------------------------- dongu
    let now = 0, builtAt = 0, firstShotAt = 0, lastShot = 0, reloadAt = 0, clearing = false, userShots = 0, shake = 0, autoAimAt = 0, autoTarget = null;
    const clock = new THREE.Clock();
    build();

    function wakeAll() { for (const b of blocks) if (b.alive) b.body.wakeUp(); }
    function standing() { return blocks.filter((b) => b.alive && !b.down); }

    function tick() {
        const dt = Math.min(clock.getDelta(), 1 / 20);
        now += dt;
        world.step(1 / 120, dt, 8);

        // kirilmasi gerekenler
        // Kirilan blogun ustundekiler uyuyorsa havada kalir: kirilma olunca hepsi uyanir.
        if (toBreak.size) wakeAll();
        toBreak.forEach((b) => { if (b.alive) { b.alive = false; shatter(b); world.removeBody(b.body); scene.remove(b.obj); } });
        toBreak.clear();

        // bloklar: kurulum animasyonu + govde senkronu + masadan dustu mu
        for (const b of blocks) {
            if (!b.alive) continue;
            const k = THREE.MathUtils.clamp((now - b.born) / 0.35, 0, 1);
            if (k < 1) {
                const s = k === 0 ? 0.001 : 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2); // ease-out-back
                b.obj.scale.setScalar(Math.max(0.001, s));
            } else if (b.obj.scale.x !== 1 && !clearing) b.obj.scale.setScalar(1);
            b.obj.position.copy(b.body.position);
            b.obj.quaternion.copy(b.body.quaternion);
            const p = b.body.position;
            b.down = p.y < tableTop - 0.2 || Math.abs(p.x) > tw + 0.2 || Math.abs(p.z) > td + 0.2;
        }
        for (const b of balls) { b.obj.position.copy(b.body.position); b.obj.quaternion.copy(b.body.quaternion); }
        for (let i = balls.length - 1; i >= 0; i--) if (now - balls[i].born > 6 || balls[i].body.position.y < -5) removeBall(balls[i]);

        // sapan: topu yeniden yukle
        if (reloading && now > reloadAt) { reloading = false; loaded.visible = showLauncher; pull = 0; }
        pull = Math.max(0, pull - dt * 3);
        loaded.position.set(pouch.x, pouch.y - pull * 0.25, pouch.z + pull * 0.6);
        sling.obj.rotation.x = -pull * 0.08;

        // efektler
        for (let i = shards.length - 1; i >= 0; i--) {
            const m = shards[i], u = m.userData;
            u.life += dt; u.v.y -= GRAVITY * dt;
            m.position.addScaledVector(u.v, dt);
            if (m.position.y < 0.1) { m.position.y = 0.1; u.v.multiplyScalar(0.4); u.v.y = Math.abs(u.v.y) * 0.3; }
            m.rotation.x += u.r.x * dt; m.rotation.y += u.r.y * dt;
            if (u.life > u.max) { m.scale.multiplyScalar(0.85); if (m.scale.x < 0.05) { scene.remove(m); shards.splice(i, 1); } }
        }
        for (let i = dusts.length - 1; i >= 0; i--) {
            const s = dusts[i], u = s.userData;
            u.life += dt; s.position.addScaledVector(u.v, dt);
            const k = u.life / u.max; s.scale.setScalar(0.6 + k * 1.6); s.material.opacity = 0.8 * (1 - k);
            if (k >= 1) { scene.remove(s); s.material.dispose(); dusts.splice(i, 1); }
        }

        // demo dongusu: kimse atmiyorsa kendiliginden nisan al ve at; yapi yikilinca yenisini kur
        const left = standing();
        const total = blocks.filter((b) => b.alive || b.down).length || 1;
        const ready = now - builtAt > 1.2 + blocks.length * 0.045;
        if (!clearing && ready && (left.length <= total * 0.15 || (firstShotAt && now - firstShotAt > 16))) {
            clearing = true; clearAt = now + 1.8;
        }
        if (clearing && now > clearAt) {
            const k = THREE.MathUtils.clamp((now - clearAt) / 0.35, 0, 1);
            blocks.forEach((b) => { if (b.alive) b.obj.scale.setScalar(Math.max(0.001, 1 - k)); });
            if (k >= 1) {
                blocks.forEach((b) => { if (b.alive) { world.removeBody(b.body); scene.remove(b.obj); } });
                blocks.length = 0;
                build();
            }
        }
        if (!clearing && ready && !pressing && now - lastShot > (userShots ? 5 : 2.6) && left.length) {
            if (!autoTarget) {
                const pick = left.filter((b) => b.body.position.y > tableTop + 0.6);
                const b = (pick.length ? pick : left)[Math.floor(Math.random() * (pick.length || left.length))];
                autoTarget = new THREE.Vector3(b.body.position.x, b.body.position.y, b.body.position.z);
                autoAimAt = now; pull = 0.7;
            }
            showAim(autoTarget);
            if (now - autoAimAt > 0.7) { shoot(autoTarget); autoTarget = null; }
        }

        // kamera: parallax + sarsinti
        par.lerp(parT, 0.05);
        shake *= 0.9;
        camera.position.set(camBase.x + par.x * 0.9 + (Math.random() - 0.5) * shake, camBase.y - par.y * 0.5 + (Math.random() - 0.5) * shake, camBase.z);
        camera.lookAt(look);
        renderer.render(scene, camera);
    }
    let clearAt = 0;

    // Gorunur degilken (kaydirildi / sekme arkada) dongu tamamen durur.
    let visible = true;
    const run = () => renderer.setAnimationLoop(visible && document.visibilityState === "visible" ? tick : null);
    new IntersectionObserver((en) => { visible = en[0].isIntersecting; clock.getDelta(); run(); }, { threshold: 0.02 }).observe(hero);
    document.addEventListener("visibilitychange", () => { clock.getDelta(); run(); });
    run();
    requestAnimationFrame(() => hero.classList.add("is-3d"));
}
