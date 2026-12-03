/* Block Boosters ana sayfa: kaydirmayla anlatilan TEK 3D sahne (three.js r170 + cannon-es 0.20 + GSAP ScrollTrigger; yerel kopyalar).
   Oyundaki gibi DOKUN-VUR: ziyaretci masadaki bir bloga dokunur, top sapandan oraya firlar; yapi gercek fizikle yikilir.
   Cam ve buz kirilir; tahta, tas, metal itilip masadan duser. Kaydirdikca kamera yolu (scrub) ve masadaki yapi degisir:
   hero -> nasil oynanir -> malzemeler -> guclendiriciler -> engeller -> aticilar -> boss/Kale -> dunyalar -> indir.
   Isik: RoomEnvironment (IBL) + tek gunes (PCF yumusak golge) + ACES; masaustunde hafif bloom. Mobilde: DPR siniri, kucuk
   golge haritasi, post-process yok. Sahne gorunmezken / sekme arkadayken dongu durur. Dongude bellek ayirma yok. */
import * as THREE from "/lib/three-0.170.0/three.module.min.js";
import { GLTFLoader } from "/lib/three-0.170.0/GLTFLoader.min.js";
import { RoomEnvironment } from "/lib/three-0.170.0/RoomEnvironment.js";
import { RoundedBoxGeometry } from "/lib/three-0.170.0/RoundedBoxGeometry.js";
import { EffectComposer } from "/lib/three-0.170.0/EffectComposer.js";
import { RenderPass } from "/lib/three-0.170.0/RenderPass.js";
import { UnrealBloomPass } from "/lib/three-0.170.0/UnrealBloomPass.js";
import { OutputPass } from "/lib/three-0.170.0/OutputPass.js";
import * as CANNON from "/lib/cannon-es-0.20.0/cannon-es.min.js";
import { MeshoptDecoder } from "/lib/meshoptimizer-0.22.0/meshopt_decoder.module.js";
import { createBackdrop, LOOKS, paintGround } from "./backdrop3d.js";

const gsap = window.gsap;
const ScrollTrigger = window.ScrollTrigger;

// ---------------------------------------------------------------- oyun olculeri (oyundaki oranlar, birim = 1 blok)
const G = 25;                 // oyunun "cs" profili: 25 m/s^2
const TABLE_Y = 2.3;          // masa ustu (oyun: 2,3 m)
const TABLE_W = 7.2, TABLE_D = 3.6, TABLE_T = 0.34;
const SLING_Z = 11.5;         // atici masanin onunde
const BALL_R = 0.36;
const SHOT_SPEED = 27;
const COUNT_FLOOR = TABLE_Y - 0.9; // bunun altina dusen blok "masadan dustu" sayilir

// Malzeme davranisi (oyun: kutle = yogunluk x hacim; cam/buz kirilgan, digerleri itilir).
const MATS = {
    Wood: { density: 1.0 },
    Glass: { density: 0.9, brittle: 3.2 },
    Ice: { density: 0.8, brittle: 2.8 },
    Stone: { density: 2.2 },
    Metal: { density: 4.2 },
    Tnt: { density: 1.0, tnt: true },
    Core: { density: 2.0, core: true },
};
// Blok turleri: kit dugumu, malzeme, boyut (x, y, z), sekil.
const KINDS = {
    W: { node: "Wood_Cube", mat: "Wood", size: [1, 1, 1] },
    G: { node: "Glass_Cube", mat: "Glass", size: [1, 1, 1] },
    S: { node: "Stone_Cube", mat: "Stone", size: [1, 1, 1] },
    M: { node: "Metal_Cube", mat: "Metal", size: [1, 1, 1] },
    I: { node: "Ice_Cube", mat: "Ice", size: [1, 1, 1] },
    T: { node: "Tnt", mat: "Tnt", size: [1, 1, 1] },
    C: { node: "Core", mat: "Core", size: [1, 1, 1] },
    WP: { node: "Wood_Plank", mat: "Wood", size: [4, 0.4, 1] },
    SP: { node: "Stone_Plank", mat: "Stone", size: [4, 0.4, 1] },
    L: { node: "Wood_Log", mat: "Wood", size: [4, 0.5, 0.5], log: true },
};

// Satir bazli yerlesim yardimcisi: harfler soldan saga; "." bos. y = satirin alt kenari (masa ustune gore).
function rows(spec, { z = 0, step = 1 } = {}) {
    const out = [];
    for (const [y, line, x0 = null] of spec) {
        const cells = line.split(" ");
        const start = x0 ?? -((cells.length - 1) * step) / 2;
        cells.forEach((k, i) => { if (k !== ".") out.push({ k, x: start + i * step, y, z }); });
    }
    return out;
}

// Her duragin masadaki yapisi (oyunun bolum mantigi: masadaki hepsi temizlenince "masa temiz").
const SETS = {
    hero: () => rows([[0, "W G S G W"], [1, "S W G W S"], [2, "G M M G"], [3, "W G W"], [4, "S S"], [5, "G"]].map(([y, l]) => [y, l])),
    how: () => rows([[0, "W W W W"], [1, "G S S G"], [2, "W G W"], [3, "G G"]]),
    materials: () => [
        ...[0, 1, 2, 3].map((y) => ({ k: "G", x: -2.55, y, z: 0 })),
        ...[0, 1, 2].map((y) => ({ k: "I", x: -0.85, y, z: 0 })),
        ...[0, 1, 2].map((y) => ({ k: "W", x: 0.85, y, z: 0 })),
        ...[0, 1].map((y) => ({ k: "M", x: 2.55, y, z: 0 })),
        { k: "S", x: 2.55, y: 2, z: 0 },
    ],
    boosters: () => rows([[0, "S W G W S"], [1, "W G T G W"], [2, "G S W S G"], [3, "W G W"]]),
    obstacles: () => [...rows([[0, "W G W"], [1, "G W G"], [2, "W G W"]]), { k: "L", x: 0, y: 3, z: 0 }],
    launchers: () => rows([[0, "W G S G W"], [1, "S W G W S"], [2, "G M M G"], [3, "W G W"]]),
    castle: () => [
        ...rows([[0, "S S S S S"], [1, "S M C M S"]]),
        { k: "SP", x: 0, y: 2, z: 0 },
        { k: "S", x: -1.5, y: 2.4, z: 0 }, { k: "G", x: 0, y: 2.4, z: 0 }, { k: "S", x: 1.5, y: 2.4, z: 0 },
        { k: "M", x: -1.5, y: 3.4, z: 0 }, { k: "M", x: 1.5, y: 3.4, z: 0 },
    ],
    worlds: () => rows([[0, "W G W G"], [1, "G I G"], [2, "W W"], [3, "I"]]),
    download: () => rows([[0, "W G S G W"], [1, "S W G W S"], [2, "G M M G"], [3, "W G W"], [4, "S S"], [5, "G"]]),
};

export async function start(root) {
    const stage = root.querySelector("[data-stage]");
    const canvas = stage.querySelector("canvas");
    const T = root.dataset; // ceviri metinleri (data-t-*)
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    const small = coarse || Math.min(window.innerWidth, window.innerHeight) < 700;
    // Durum (fonksiyonlar kurulumdan once cagrilabildigi icin en basta).
    let now = 0, running = false, visible = true, shake = 0, demoArmed = false, tableT = 0, firstFrame = false;
    let lastShotAt = -10, lastUserAt = -10, everTapped = false;
    let armed = null; // "tnt" | "lightning" | "giant" | "triple"

    // ---------------------------------------------------------------- renderer, sahne, isik
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: !small || (window.devicePixelRatio || 1) < 2, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Notr ton esleme: oyunun doygun renkleri korunur (ACES pastellestiriyordu).
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();
    const fogColor = new THREE.Color(LOOKS[0].haze);
    scene.fog = new THREE.Fog(fogColor, 45, 170);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    scene.environment = pmrem.fromScene(room, 0.04).texture;
    scene.environmentIntensity = 0.5;
    room.dispose(); pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 400);
    const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x7aa44f, 0.95);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(LOOKS[0].sun, 3.0);
    sun.position.set(9, 20, 12);
    sun.target.position.set(0, TABLE_Y, 2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
    Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 14, bottom: -8, near: 4, far: 60 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    scene.add(sun, sun.target);

    // ---------------------------------------------------------------- canli arka plan (oyunun BackdropLook'undan): gok, bulut,
    // silüet halkalari, deniz, dekor, kuslar, ucusanlar. Zemin burada: dokusu acik tonlu, rengi dunyadan.
    const backdrop = createBackdrop(THREE, scene, { small });
    const groundTex = new THREE.CanvasTexture(paintGround());
    groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping;
    groundTex.repeat.set(16, 16);
    groundTex.colorSpace = THREE.SRGBColorSpace;
    groundTex.anisotropy = 4;
    const groundMat = new THREE.MeshStandardMaterial({ color: LOOKS[0].ground, map: groundTex, roughness: 1, metalness: 0 });
    const ground = new THREE.Mesh(new THREE.CircleGeometry(150, 64), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // ---------------------------------------------------------------- kit (oyunun GLB'leri)
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.loadAsync(root.dataset.kit);
    const kit = {};
    for (const n of gltf.scene.children) kit[n.name] = n;
    const kitMats = new Map();
    gltf.scene.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true; o.receiveShadow = true;
        const m = o.material;
        if (!kitMats.has(m)) kitMats.set(m, true);
    });
    // mr dokusu kitten atildi: puruzluluk/metallik degerleri burada (oyundaki gorunuse yakin).
    const tune = (node, rough, metal) => kit[node].traverse((o) => { if (o.isMesh) { o.material.roughness = rough; o.material.metalness = metal; } });
    tune("Wood_Cube", 0.7, 0); tune("Wood_Plank", 0.7, 0); tune("Wood_Log", 0.75, 0);
    tune("Stone_Cube", 0.85, 0); tune("Stone_Plank", 0.85, 0);
    tune("Metal_Cube", 0.38, 0.85);
    tune("Glass_Cube", 0.08, 0); tune("Ice_Cube", 0.15, 0);
    tune("Ball", 0.35, 0);
    tune("Slingshot", 0.7, 0); tune("Pouch", 0.8, 0);
    tune("TurbineBlades", 0.5, 0.5); tune("TurbineHub", 0.45, 0.7); tune("TurbinePole", 0.5, 0.6);
    for (const k of ["Glass_Cube", "Ice_Cube"]) kit[k].traverse((o) => { if (o.isMesh) { o.material.depthWrite = false; o.material.envMapIntensity = 1.6; } });
    const iceMat = firstMat(kit.Ice_Cube);
    const matOf = { Wood: firstMat(kit.Wood_Cube), Glass: firstMat(kit.Glass_Cube), Ice: iceMat, Stone: firstMat(kit.Stone_Cube), Metal: firstMat(kit.Metal_Cube), Tnt: firstMat(kit.Tnt), Core: firstMat(kit.Core) };

    // ---------------------------------------------------------------- fizik dunyasi
    const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -G, 0) });
    world.broadphase = new CANNON.SAPBroadphase(world);
    world.allowSleep = true;
    world.defaultContactMaterial.friction = 0.5;
    world.defaultContactMaterial.restitution = 0.05;
    world.solver.iterations = 12;
    const groundBody = new CANNON.Body({ type: CANNON.Body.STATIC, shape: new CANNON.Plane() });
    groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    world.addBody(groundBody);

    // Masa: oyundaki gibi tek ayakli, koseleri yuvarlak tahta masa (koddan cizilir).
    const woodTex = firstMat(kit.Wood_Plank).map;
    const tableMat = new THREE.MeshStandardMaterial({ color: 0xfff1e0, map: woodTex, roughness: 0.62 });
    const tableTrim = new THREE.MeshStandardMaterial({ color: 0x9c5a2c, roughness: 0.7 });
    const table = new THREE.Group();
    const top = new THREE.Mesh(new RoundedBoxGeometry(TABLE_W, TABLE_T, TABLE_D, 4, 0.14), tableMat);
    top.position.y = TABLE_Y - TABLE_T / 2;
    const lip = new THREE.Mesh(new RoundedBoxGeometry(TABLE_W - 0.3, 0.14, TABLE_D - 0.3, 2, 0.05), tableTrim);
    lip.position.y = TABLE_Y - TABLE_T - 0.06;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, TABLE_Y - TABLE_T - 0.1, 14), tableTrim);
    leg.position.y = (TABLE_Y - TABLE_T) / 2;
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 0.2, 24), tableTrim);
    foot.position.y = 0.1;
    for (const o of [top, lip, leg, foot]) { o.castShadow = true; o.receiveShadow = true; table.add(o); }
    scene.add(table);
    const tableBody = new CANNON.Body({ type: CANNON.Body.KINEMATIC, shape: new CANNON.Box(new CANNON.Vec3(TABLE_W / 2, TABLE_T / 2, TABLE_D / 2)) });
    tableBody.position.set(0, TABLE_Y - TABLE_T / 2, 0);
    tableBody.addShape(new CANNON.Cylinder(0.3, 0.3, TABLE_Y - TABLE_T, 8), new CANNON.Vec3(0, -(TABLE_Y) / 2, 0));
    world.addBody(tableBody);

    // Atici: oyunun sapani bir tepecigin ustunde; top torbada bekler.
    const mound = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8c6a44, roughness: 1 }));
    mound.scale.set(1.25, 0.6, 1.1); mound.position.set(0, 0, SLING_Z); mound.receiveShadow = true;
    scene.add(mound);
    const sling = new THREE.Group();
    const slingModel = kit.Slingshot.clone();
    const SLING_S = 1.8;
    slingModel.scale.setScalar(SLING_S);
    slingModel.position.y = 0.48 * SLING_S;
    sling.add(slingModel);
    const pouch = kit.Pouch.clone();
    pouch.scale.setScalar(0.82);
    pouch.position.set(0, 1.95 * SLING_S / 2.3, 0.13);
    sling.add(pouch);
    sling.position.set(0, 0.55, SLING_Z);
    scene.add(sling);
    const ballRest = new THREE.Vector3(0, 0.55 + 2.0 * SLING_S / 2.3, SLING_Z + 0.05);
    const restBall = makeBallMesh(1);
    restBall.position.copy(ballRest);
    scene.add(restBall);

    // Turbin (engel): direk + gobek + doner kanat; kanat fizikte kinematik.
    const turbine = new THREE.Group();
    const tPole = kit.TurbinePole.clone(); tPole.scale.set(0.8, 0.95, 0.8);
    const tHub = kit.TurbineHub.clone(); tHub.position.y = 4.4 * 0.95; tHub.rotation.y = Math.PI;
    const tBlades = kit.TurbineBlades.clone(); tBlades.scale.setScalar(0.95);
    const bladePivot = new THREE.Group(); bladePivot.position.y = 4.4 * 0.95; bladePivot.add(tBlades); tBlades.position.z = 0.3;
    turbine.add(tPole, tHub, bladePivot);
    turbine.position.set(0, 0, 3.2);
    turbine.visible = false;
    scene.add(turbine);
    const bladeBody = new CANNON.Body({ type: CANNON.Body.KINEMATIC });
    bladeBody.addShape(new CANNON.Box(new CANNON.Vec3(2.15, 0.16, 0.16)));
    bladeBody.position.set(0, 4.4 * 0.95, 3.5);
    const poleBody = new CANNON.Body({ type: CANNON.Body.STATIC, shape: new CANNON.Box(new CANNON.Vec3(0.2, 2.1, 0.2)) });
    poleBody.position.set(0, 2.1, 3.2);

    // ---------------------------------------------------------------- yardimcilar: efektler
    const fxGroup = new THREE.Group(); scene.add(fxGroup);
    // Kirilma parcalari (fiziksiz parcacik; zemin/masa ustunde seker). Havuz: bellek ayirma yok.
    const SHARDS = small ? 70 : 140;
    const shardGeo = new THREE.TetrahedronGeometry(0.5, 0);
    const shardBox = new THREE.BoxGeometry(1, 1, 1);
    const shards = [];
    for (let i = 0; i < SHARDS; i++) {
        const m = new THREE.Mesh(i % 2 ? shardGeo : shardBox, matOf.Glass);
        m.visible = false; m.castShadow = !small; fxGroup.add(m);
        shards.push({ m, v: new THREE.Vector3(), w: new THREE.Vector3(), life: 0, s: 1 });
    }
    let shardIdx = 0;
    function burst(pos, mat, n, dir, power = 1) {
        for (let i = 0; i < n; i++) {
            const p = shards[shardIdx]; shardIdx = (shardIdx + 1) % SHARDS;
            p.m.material = mat; p.m.visible = true;
            p.m.position.set(pos.x + (Math.random() - 0.5) * 0.7, pos.y + (Math.random() - 0.5) * 0.7, pos.z + (Math.random() - 0.5) * 0.6);
            p.s = 0.16 + Math.random() * 0.26;
            p.m.scale.setScalar(p.s);
            p.v.set((Math.random() - 0.5) * 7, Math.random() * 6 + 2, (Math.random() - 0.5) * 6).multiplyScalar(power);
            if (dir) p.v.addScaledVector(dir, 5 * power);
            p.w.set(Math.random() * 10 - 5, Math.random() * 10 - 5, Math.random() * 10 - 5);
            p.life = 2.2 + Math.random() * 0.8;
        }
    }
    function updateShards(dt) {
        for (const p of shards) {
            if (p.life <= 0) continue;
            p.life -= dt;
            const o = p.m.position;
            p.v.y -= G * dt;
            o.addScaledVector(p.v, dt);
            const onTable = Math.abs(o.x - tableBody.position.x) < TABLE_W / 2 && Math.abs(o.z) < TABLE_D / 2 && o.y > TABLE_Y - 0.3;
            const floor = onTable ? TABLE_Y : 0;
            if (o.y < floor + p.s * 0.3) { o.y = floor + p.s * 0.3; p.v.y *= -0.3; p.v.x *= 0.6; p.v.z *= 0.6; p.w.multiplyScalar(0.6); }
            p.m.rotation.x += p.w.x * dt; p.m.rotation.y += p.w.y * dt; p.m.rotation.z += p.w.z * dt;
            if (p.life < 0.5) p.m.scale.setScalar(p.s * Math.max(p.life / 0.5, 0.001));
            if (p.life <= 0) p.m.visible = false;
        }
    }

    // Isik patlamasi / duman (TNT, kalp tasi, yildirim carpmasi). Basit kure + sprite havuzu.
    const puffTex = new THREE.CanvasTexture(paintPuff());
    puffTex.colorSpace = THREE.SRGBColorSpace;
    const puffs = [];
    for (let i = 0; i < 18; i++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false, opacity: 0 }));
        s.visible = false; fxGroup.add(s); puffs.push({ s, v: new THREE.Vector3(), life: 0, max: 1, grow: 1 });
    }
    let puffIdx = 0;
    function smoke(pos, n, color, size = 1.4, speed = 3) {
        for (let i = 0; i < n; i++) {
            const p = puffs[puffIdx]; puffIdx = (puffIdx + 1) % puffs.length;
            p.s.material.color.set(color); p.s.visible = true;
            p.s.position.set(pos.x + (Math.random() - 0.5), pos.y + (Math.random() - 0.5), pos.z + (Math.random() - 0.5));
            p.v.set((Math.random() - 0.5) * speed, Math.random() * speed * 0.7 + 0.6, (Math.random() - 0.5) * speed);
            p.max = p.life = 0.9 + Math.random() * 0.6; p.grow = size * (0.8 + Math.random() * 0.6);
        }
    }
    function updatePuffs(dt) {
        for (const p of puffs) {
            if (p.life <= 0) continue;
            p.life -= dt;
            const k = 1 - p.life / p.max;
            p.s.position.addScaledVector(p.v, dt);
            p.v.multiplyScalar(1 - dt * 1.8);
            p.s.scale.setScalar(p.grow * (0.6 + k * 1.6));
            p.s.material.opacity = Math.max(0, (1 - k) * 0.85);
            if (p.life <= 0) p.s.visible = false;
        }
    }
    const flash = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.62, 0.2).multiplyScalar(small ? 1 : 3), transparent: true, opacity: 0, toneMapped: false, depthWrite: false, blending: THREE.AdditiveBlending }));
    flash.visible = false; fxGroup.add(flash);
    const flashLight = new THREE.PointLight(0xffa040, 0, 18, 1.6);
    scene.add(flashLight);
    function boom(pos, color = 0xffa040, radius = 2.6) {
        flash.material.color.set(color).multiplyScalar(small ? 1 : 3);
        flash.position.copy(pos); flash.visible = true; flash.scale.setScalar(0.2); flash.material.opacity = 1;
        gsap.to(flash.scale, { x: radius, y: radius, z: radius, duration: 0.32, ease: "power2.out" });
        gsap.to(flash.material, { opacity: 0, duration: 0.42, ease: "power1.in", onComplete: () => { flash.visible = false; } });
        flashLight.color.set(color); flashLight.position.copy(pos); flashLight.intensity = 60;
        gsap.to(flashLight, { intensity: 0, duration: 0.6, ease: "power2.out" });
        shake = 0.35;
    }

    // Yildirim: gokten hedefe kirik cizgili parlak serit (+ zincir).
    const boltMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.75, 0.9, 1).multiplyScalar(small ? 1.2 : 4), toneMapped: false, transparent: true, opacity: 1, depthWrite: false });
    const boltGlow = new THREE.MeshBasicMaterial({ color: 0x7fc4ff, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending });
    function bolt(from, to) {
        const pts = [];
        const n = 10;
        for (let i = 0; i <= n; i++) {
            const p = new THREE.Vector3().lerpVectors(from, to, i / n);
            if (i > 0 && i < n) p.add(new THREE.Vector3((Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.6));
            pts.push(p);
        }
        const curve = new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.1);
        const core = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.045, 5, false), boltMat);
        const glow = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.13, 6, false), boltGlow);
        fxGroup.add(core, glow);
        const obj = { o: 1 };
        gsap.to(obj, {
            o: 0, duration: 0.45, ease: "steps(4)", onUpdate: () => { core.visible = glow.visible = Math.random() > 0.2; },
            onComplete: () => { fxGroup.remove(core, glow); core.geometry.dispose(); glow.geometry.dispose(); },
        });
    }

    // Ipucu halkasi: henuz dokunmayan ziyaretciye bir blogun ustunde nabiz atar.
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.56, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false, toneMapped: false }));
    ring.renderOrder = 10; ring.visible = false; scene.add(ring);

    // ---------------------------------------------------------------- bloklar
    const blocks = [];          // { body, mesh, kind, mat, cleared, frozen, drop }
    const pickables = [];
    const breakQueue = [];
    const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpQ = new THREE.Quaternion();
    let setName = "", setBuiltAt = 0, shotsThisSet = 0, winShown = false, rebuildTimer = null, winCall = null;

    function makeBlock(spec, delay) {
        const kind = KINDS[spec.k];
        const mat = MATS[kind.mat];
        const [sx, sy, sz] = kind.size;
        const holder = new THREE.Group();
        const model = kit[kind.node].clone();
        model.position.y = -sy / 2;
        holder.add(model);
        holder.traverse((o) => { if (o.isMesh) { o.userData.block = null; pickables.push(o); } });
        scene.add(holder);
        const body = new CANNON.Body({ mass: mat.density * sx * sy * sz, linearDamping: 0.04, angularDamping: 0.06, allowSleep: true, sleepSpeedLimit: 0.2, sleepTimeLimit: 0.4 });
        if (kind.log) {
            const cyl = new CANNON.Cylinder(sy / 2, sy / 2, sx, 12);
            const q = new CANNON.Quaternion(); q.setFromEuler(0, 0, Math.PI / 2);
            body.addShape(cyl, new CANNON.Vec3(), q);
        } else body.addShape(new CANNON.Box(new CANNON.Vec3(sx / 2, sy / 2, sz / 2)));
        body.position.set(spec.x + tableBody.position.x, TABLE_Y + spec.y + sy / 2 + 0.002, spec.z);
        const b = { body, mesh: holder, kind, mat, k: spec.k, cleared: false, frozen: false, drop: 3.2, alive: true };
        holder.traverse((o) => { if (o.isMesh) o.userData.block = b; });
        body.userData = b;
        body.addEventListener("collide", (e) => onBlockHit(b, e));
        world.addBody(body);
        body.sleep();
        blocks.push(b);
        holder.scale.setScalar(0.001);
        gsap.to(b, { drop: 0, duration: 0.55, delay, ease: "bounce.out" });
        gsap.to(holder.scale, { x: 1, y: 1, z: 1, duration: 0.25, delay, ease: "back.out(2)" });
        syncBlock(b);
        return b;
    }
    function syncBlock(b) {
        b.mesh.position.set(b.body.position.x, b.body.position.y + b.drop, b.body.position.z);
        b.mesh.quaternion.set(b.body.quaternion.x, b.body.quaternion.y, b.body.quaternion.z, b.body.quaternion.w);
    }
    function removeBlock(b, animate) {
        if (!b.alive) return;
        b.alive = false;
        world.removeBody(b.body);
        for (let i = pickables.length - 1; i >= 0; i--) if (pickables[i].userData.block === b) pickables.splice(i, 1);
        const i = blocks.indexOf(b); if (i >= 0) blocks.splice(i, 1);
        if (animate) gsap.to(b.mesh.scale, { x: 0.001, y: 0.001, z: 0.001, duration: 0.25, ease: "back.in(2)", onComplete: () => scene.remove(b.mesh) });
        else scene.remove(b.mesh);
    }

    function buildSet(name) {
        clearTimeout(rebuildTimer);
        if (winCall) { winCall.kill(); winCall = null; }
        setName = name;
        for (const b of blocks.slice()) removeBlock(b, true);
        for (const ball of balls.slice()) removeBall(ball);
        const specs = SETS[name]();
        specs.sort((a, b) => a.y - b.y || a.x - b.x);
        specs.forEach((s, i) => makeBlock(s, 0.12 + i * 0.035));
        setBuiltAt = now; shotsThisSet = 0; winShown = false;
        // Hareketli durak: masa kayar, turbin doner (obstacles); digerlerinde masa ortada durur.
        const moving = name === "obstacles";
        if (moving) for (const b of blocks) b.body.allowSleep = false;
        hud.hideWin();
    }

    // Carpisma: kirilgan blok esigi gecerse kirilir; TNT blogu/topu patlar; kalp tasi kirilinca kale coker.
    function onBlockHit(b, e) {
        if (!b.alive || b.cleared) return;
        const other = e.body;
        const impact = Math.abs(e.contact.getImpactVelocityAlongNormal());
        const isBall = other.userData && other.userData.isBall;
        if (isBall && other.userData.tnt) { breakQueue.push({ type: "tnt", pos: other.position, ball: other.userData }); return; }
        if (isBall && b.mat.tnt) { breakQueue.push({ type: "tntBlock", b }); return; }
        if (b.mat.core && (isBall || impact > 6)) { breakQueue.push({ type: "core", b }); return; }
        const thr = b.frozen ? 2.2 : b.mat.brittle;
        if (thr && impact > thr) breakQueue.push({ type: "break", b, dir: isBall ? other.velocity : null });
        if (other === groundBody && (b.mat.brittle || b.frozen) && impact > 2) breakQueue.push({ type: "break", b, dir: null });
    }
    function shatter(b, dir) {
        if (!b.alive) return;
        tmpV.set(b.body.position.x, b.body.position.y, b.body.position.z);
        const d = dir ? tmpV2.set(dir.x, dir.y, dir.z).normalize() : null;
        const mat = b.frozen ? iceMat : matOf[b.kind.mat];
        burst(tmpV, mat, small ? 6 : 9, d, 1);
        b.cleared = true;
        removeBlock(b, false);
    }
    function explode(pos, radius = 2.9, power = 24) {
        tmpV.set(pos.x, pos.y, pos.z);
        boom(tmpV, 0xffa040, radius * 0.8);
        smoke(tmpV, 6, 0xe6ddd2, 1.6, 4);
        burst(tmpV, matOf.Tnt, 6, null, 1.2);
        for (const b of blocks.slice()) {
            const bp = b.body.position;
            tmpV2.set(bp.x - pos.x, bp.y - pos.y, bp.z - pos.z);
            const d = tmpV2.length();
            if (d > radius) continue;
            if ((b.mat.brittle || b.frozen) && d < radius * 0.75) { shatter(b, tmpV2); continue; }
            if (b.mat.tnt && d > 0.2) { breakQueue.push({ type: "tntBlock", b }); continue; }
            const f = power * (1 - d / radius) * Math.max(1, b.body.mass * 0.7);
            tmpV2.normalize();
            b.body.wakeUp();
            b.body.applyImpulse(new CANNON.Vec3(tmpV2.x * f, (tmpV2.y + 0.6) * f, tmpV2.z * f));
        }
    }
    function processQueue() {
        while (breakQueue.length) {
            const q = breakQueue.shift();
            if (q.type === "break") shatter(q.b, q.dir);
            else if (q.type === "tnt") { if (q.ball.alive) { explode(q.pos); removeBall(q.ball); } }
            else if (q.type === "tntBlock") { if (q.b.alive) { const p = q.b.body.position.clone(); q.b.cleared = true; removeBlock(q.b, false); explode(p); } }
            else if (q.type === "core") coreBreak(q.b);
        }
    }
    function coreBreak(b) {
        if (!b.alive) return;
        const p = b.body.position.clone();
        tmpV.set(p.x, p.y, p.z);
        burst(tmpV, matOf.Core, small ? 10 : 16, null, 1.4);
        boom(tmpV, 0xc040ff, 0.8);
        smoke(tmpV, 6, 0xd9a6ff, 1.6, 4);
        b.cleared = true; removeBlock(b, false);
        // Kalp kirildi: kale coker (oyunda boss'ta zayif nokta yeter).
        for (const o of blocks) {
            o.body.wakeUp();
            const bp = o.body.position;
            tmpV2.set(bp.x - p.x, 0.5, bp.z - p.z + 0.8).normalize();
            o.body.applyImpulse(new CANNON.Vec3(tmpV2.x * 9 * o.body.mass, 6 * o.body.mass, (tmpV2.z - 0.5) * 9 * o.body.mass));
        }
        win(true);
    }

    // ---------------------------------------------------------------- toplar ve atis
    const balls = [];
    function makeBallMesh(scale) {
        const m = kit.Ball.clone();
        m.children.forEach((c) => { c.position.y -= 0.28; });
        const g = new THREE.Group(); g.add(m);
        g.scale.setScalar((BALL_R / 0.28) * scale);
        return g;
    }
    function removeBall(ball) {
        if (!ball.alive) return;
        ball.alive = false;
        world.removeBody(ball.body); scene.remove(ball.mesh);
        const i = balls.indexOf(ball); if (i >= 0) balls.splice(i, 1);
    }
    function fire(target, opts = {}) {
        const scale = opts.giant ? 2.1 : 1;
        const r = BALL_R * scale;
        const body = new CANNON.Body({ mass: 3 * scale * scale * scale, shape: new CANNON.Sphere(r), linearDamping: 0.0, angularDamping: 0.2, allowSleep: false });
        const from = ballRest;
        body.position.set(from.x, from.y, from.z);
        // Dokun-vur: top dokunulan noktaya duz ve tam hizla gider (yercekimi payi eklenir, tam oraya carpar).
        const dx = target.x - from.x, dy = target.y - from.y, dz = target.z - from.z;
        const dist = Math.hypot(dx, dy, dz);
        const t = dist / SHOT_SPEED;
        body.velocity.set(dx / t, dy / t + 0.5 * G * t, dz / t);
        const ball = { body, mesh: makeBallMesh(scale), isBall: true, tnt: !!opts.tnt, alive: true, born: now };
        if (opts.tnt) ball.mesh.traverse((o) => { if (o.isMesh) o.material = matOf.Tnt; });
        body.userData = ball;
        world.addBody(body); scene.add(ball.mesh); balls.push(ball);
        if (balls.length > 7) removeBall(balls[0]);
        // Sapan geri teper; bekleyen top kisa sure kaybolur ve geri gelir.
        restBall.visible = false;
        gsap.killTweensOf(sling.rotation);
        sling.rotation.y = Math.atan2(dx, -dz) * -0.6;
        gsap.fromTo(pouch.position, { z: 0.6 }, { z: 0.16, duration: 0.4, ease: "elastic.out(1.2,0.4)" });
        gsap.to(sling.rotation, { y: 0, duration: 0.9, delay: 0.3, ease: "power2.inOut" });
        gsap.delayedCall(0.45, () => { restBall.visible = true; restBall.scale.setScalar(0.001); gsap.to(restBall.scale, { x: BALL_R / 0.28, y: BALL_R / 0.28, z: BALL_R / 0.28, duration: 0.3, ease: "back.out(2)" }); });
        shotsThisSet++;
        lastShotAt = now;
        return ball;
    }

    // Hedef secimi (oyundaki TryTargetForScreen'in sade hali): bloga ya da masaya dokunduysa orasi; yapinin
    // dikdortgeni yakinindaysa yapinin ortasindan gecen dusey duzlem; gercekten uzaksa atis yok ("bloklara dokun").
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    function targetAt(clientX, clientY, out) {
        const r = canvas.getBoundingClientRect();
        ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(ndc, camera);
        const hits = ray.intersectObjects(pickables, false);
        if (hits.length) { out.copy(hits[0].point); return hits[0].object.userData.block; }
        const th = ray.intersectObject(top, false);
        if (th.length) { out.copy(th[0].point); out.y += 0.5; return true; }
        if (ray.ray.intersectPlane(plane, out) && Math.abs(out.x - tableBody.position.x) < TABLE_W / 2 + 1.2 && out.y > TABLE_Y - 0.5 && out.y < TABLE_Y + 7) return true;
        return false;
    }

    // ---------------------------------------------------------------- guclendiriciler (oyundaki cubuk gibi)
    const boosterBtns = Array.from(root.querySelectorAll("[data-booster]"));
    function setArmed(kind) {
        armed = kind;
        for (const btn of boosterBtns) btn.setAttribute("aria-pressed", btn.dataset.booster === kind ? "true" : "false");
        if (kind) hud.toast(T.tArmed);
    }
    for (const btn of boosterBtns) btn.addEventListener("click", () => {
        const k = btn.dataset.booster;
        userActed();
        // Buz ve +top dokununca hemen; digerleri yuklenir, siradaki dokunusta kullanilir (oyundaki gibi).
        if (k === "freeze") { freezeAll(); return; }
        if (k === "extra") { hud.toast(T.tExtra); popBalls(); return; }
        setArmed(armed === k ? null : k);
    });
    function freezeAll() {
        hud.toast(T.tFreeze);
        for (const b of blocks) {
            if (b.mat.tnt || b.mat.core) continue;
            b.frozen = true;
            b.mesh.traverse((o) => { if (o.isMesh) { o.userData.origMat = o.userData.origMat || o.material; o.material = iceMat; } });
        }
        smoke(new THREE.Vector3(tableBody.position.x, TABLE_Y + 2, 0), 6, 0xdff4ff, 2.2, 2);
        gsap.delayedCall(7, () => {
            for (const b of blocks) {
                b.frozen = false;
                b.mesh.traverse((o) => { if (o.isMesh && o.userData.origMat) o.material = o.userData.origMat; });
            }
        });
    }
    function popBalls() {
        for (let i = 0; i < 3; i++) {
            const m = makeBallMesh(0.6);
            m.position.set(ballRest.x + (i - 1) * 0.9, ballRest.y - 0.5, ballRest.z + 0.4);
            scene.add(m);
            gsap.fromTo(m.position, { y: ballRest.y - 1.2 }, { y: ballRest.y + 1.2, duration: 0.45, delay: i * 0.08, ease: "power2.out", yoyo: true, repeat: 1, onComplete: () => scene.remove(m) });
        }
    }
    function lightning(target, hitBlock) {
        const sky = new THREE.Vector3(target.x + 0.8, target.y + 14, target.z - 1);
        bolt(sky, target);
        boom(target, 0x9fd4ff, 1.4);
        // Bloktan bloga sicrar: en yakin uc blok.
        const struck = [];
        if (hitBlock && hitBlock !== true) struck.push(hitBlock);
        const near = blocks.filter((b) => !struck.includes(b)).sort((a, b) => dist2(a.body.position, target) - dist2(b.body.position, target)).slice(0, 3);
        let prev = target.clone();
        near.forEach((b, i) => {
            const p = new THREE.Vector3(b.body.position.x, b.body.position.y, b.body.position.z);
            const from = prev.clone();
            gsap.delayedCall(0.09 * (i + 1), () => { bolt(from, p); if (b.alive) { b.mat.tnt ? breakQueue.push({ type: "tntBlock", b }) : b.mat.core ? breakQueue.push({ type: "core", b }) : shatter(b, null); } });
            prev = p;
        });
        for (const b of struck) { if (b.mat.tnt) breakQueue.push({ type: "tntBlock", b }); else if (b.mat.core) breakQueue.push({ type: "core", b }); else shatter(b, null); }
        shotsThisSet++; lastShotAt = now;
    }
    function shoot(target, hitBlock) {
        const kind = armed;
        if (kind) setArmed(null);
        if (kind === "lightning") { lightning(target, hitBlock); return; }
        if (kind === "triple") {
            fire(target);
            gsap.delayedCall(0.07, () => fire(tmpV.set(target.x - 1.15, target.y + 0.2, target.z), {}));
            gsap.delayedCall(0.14, () => fire(new THREE.Vector3(target.x + 1.15, target.y + 0.2, target.z), {}));
            return;
        }
        fire(target, { giant: kind === "giant", tnt: kind === "tnt" });
        // Nisan noktasi: dokunulan yerde kisa beyaz halka (oyundaki ImpactRing gibi).
        pulseAt(target);
    }
    const tapRing = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 36), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthTest: false, toneMapped: false }));
    tapRing.renderOrder = 11; scene.add(tapRing);
    function pulseAt(p) {
        tapRing.position.copy(p); tapRing.lookAt(camera.position); tapRing.scale.setScalar(0.6); tapRing.material.opacity = 0.95;
        gsap.to(tapRing.scale, { x: 1.6, y: 1.6, z: 1.6, duration: 0.45, ease: "power2.out" });
        gsap.to(tapRing.material, { opacity: 0, duration: 0.45, ease: "power1.in" });
    }

    // ---------------------------------------------------------------- dokunma (oyundaki gibi: kisa, kipirdamayan tek dokunus)
    let tap = null;
    const tapTarget = new THREE.Vector3();
    function userActed() { lastUserAt = now; }
    canvas.addEventListener("pointerdown", (e) => {
        if (!e.isPrimary) { tap = null; return; }
        tap = { x: e.clientX, y: e.clientY, t: performance.now() };
    });
    canvas.addEventListener("pointercancel", () => { tap = null; });
    canvas.addEventListener("pointerup", (e) => {
        if (!tap) return;
        const moved = Math.hypot(e.clientX - tap.x, e.clientY - tap.y);
        const dur = performance.now() - tap.t;
        tap = null;
        if (moved > 12 || dur > 600) return; // kaydirma ya da uzun basis: atis degil
        if (now - lastShotAt < 0.22) return;
        userActed();
        const hit = targetAt(e.clientX, e.clientY, tapTarget);
        if (!hit) { hud.toast(T.tMiss); return; }
        everTapped = true;
        ring.visible = false;
        hud.hint(false);
        shoot(tapTarget.clone(), hit);
    });

    // ---------------------------------------------------------------- HUD (HTML katmani: kazanma, kisa bildirim, ipucu)
    const hud = (() => {
        const toastEl = stage.querySelector("[data-toast]");
        const winEl = stage.querySelector("[data-win]");
        const winText = winEl.querySelector("[data-win-text]");
        const hintEl = root.querySelector("[data-hint]");
        let toastT = null, winT = null;
        return {
            toast(text) {
                if (!text) return;
                toastEl.textContent = text; toastEl.classList.add("is-on");
                clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove("is-on"), 1500);
            },
            win(stars, boss) {
                winText.textContent = boss ? T.tBoss : T.tWin;
                winEl.dataset.stars = String(stars);
                winEl.classList.add("is-on");
                clearTimeout(winT); winT = setTimeout(() => winEl.classList.remove("is-on"), 2400);
            },
            hideWin() { winEl.classList.remove("is-on"); },
            hint(on) { if (hintEl) hintEl.classList.toggle("is-off", !on); },
        };
    })();
    function win(boss) {
        if (winShown) return;
        winShown = true;
        // Oyundaki gibi yildiz atisa gore: az atis, cok yildiz.
        const stars = shotsThisSet <= 2 ? 3 : shotsThisSet <= 4 ? 2 : 1;
        winCall = gsap.delayedCall(boss ? 0.6 : 0.3, () => hud.win(stars, boss));
        rebuildTimer = setTimeout(() => { if (setName) buildSet(setName); }, boss ? 3600 : 3000);
    }
    function checkWin() {
        if (winShown || now - setBuiltAt < 1.5) return;
        let left = 0;
        for (const b of blocks) {
            if (!b.cleared && b.body.position.y < COUNT_FLOOR) b.cleared = true;
            if (!b.cleared) left++;
        }
        if (left === 0) win(false);
    }

    // ---------------------------------------------------------------- kamera yolu ve duraklar (GSAP ScrollTrigger)
    // Her durak: kamera konumu, bakis noktasi, gorus acisi. Kaydirma ilerledikce bir sonrakine yumusakca gecer (scrub).
    const STOPS = {
        // ox: masaustunde sahnenin yana kaymasi (ekran genisligine oran; + saga, yazi solda / - sola, yazi sagda).
        hero: { p: [0, 6.2, 23.5], t: [0, 4.0, 0], fov: 35, ox: 0.17 },
        how: { p: [8, 10.5, 25], t: [0, 3.0, 4], fov: 38, ox: 0.17 },
        materials: { p: [-4.8, 5.0, 10.5], t: [0, 3.6, 0], fov: 38, far: 1.45, ox: -0.17 },
        boosters: { p: [0, 7.6, 19.5], t: [0, 3.6, 0], fov: 40, ox: 0.04 },
        obstacles: { p: [-5.5, 7.5, 22], t: [0, 4.0, 1.5], fov: 38, ox: -0.17 },
        launchers: { p: [3.6, 3.4, 17.6], t: [0, 2.2, SLING_Z], fov: 34, far: 1.3, ox: 0.15 },
        castle: { p: [-9.5, 8.0, 13.5], t: [0, 3.8, 0], fov: 40, far: 1.1, ox: 0.17 },
        worlds: { p: [0, 10, 31], t: [0, 2.6, 0], fov: 46, ox: 0 },
        download: { p: [0, 28, 34], t: [0, 26, -30], fov: 44, ox: 0 },
    };
    const cam = { px: 0, py: 40, pz: 30, tx: 0, ty: 3, tz: 0, fov: 40, far: 1, ox: 0.17 };
    const lookAt = new THREE.Vector3();
    const chapters = Array.from(root.querySelectorAll("[data-ch]"));
    let current = "";
    // far: dik (telefon) ekranda kameranin hedeften ne kadar geri cekilecegi (yakin cekimler tasmasin).
    const asCam = (s) => ({ px: s.p[0], py: s.p[1], pz: s.p[2], tx: s.t[0], ty: s.t[1], tz: s.t[2], fov: s.fov, far: s.far || 1, ox: s.ox || 0 });
    function setCam(stop) { Object.assign(cam, asCam(stop)); }

    // Kamera gecisleri: her duragin basligi ekrana girerken onceki duraktan bu duraga.
    chapters.forEach((el, i) => {
        if (i === 0) return;
        const from = STOPS[chapters[i - 1].dataset.ch], to = STOPS[el.dataset.ch];
        gsap.fromTo(cam, asCam(from), {
            ...asCam(to), ease: "power1.inOut", immediateRender: false,
            scrollTrigger: { trigger: el, start: "top bottom", end: "top 20%", scrub: 0.9 },
        });
    });
    // Etkin durak (yapi degisir, ozel davranislar).
    chapters.forEach((el) => {
        ScrollTrigger.create({
            trigger: el, start: "top 55%", end: "bottom 55%",
            onToggle: (self) => { if (self.isActive) activate(el.dataset.ch); },
        });
    });
    // Dunyalar: kaydirdikca gok/zemin/tepe renkleri dunyadan dunyaya gecer; adi rozet gosterir.
    const worldEl = root.querySelector("[data-ch='worlds']");
    const worldNames = Array.from(root.querySelectorAll("[data-world]"));
    const c1 = new THREE.Color(), c2 = new THREE.Color();
    const WP = { pos: 0 };
    let worldShown = -1, lastDt = 0.016;
    if (worldEl) ScrollTrigger.create({
        trigger: worldEl, start: "top 60%", end: "bottom 40%",
        onUpdate: (s) => { if (s.isActive) { gsap.killTweensOf(WP); WP.pos = s.progress * (LOOKS.length - 1); } },
        // Dunyalardan cikinca (son durak / geri kaydirma) koy renklerine yumusakca donulur.
        onLeave: () => gsap.to(WP, { pos: 0, duration: 1.6, ease: "power2.inOut" }),
        onLeaveBack: () => gsap.to(WP, { pos: 0, duration: 0.8 }),
    });
    function applyWorld() {
        const worldPos = WP.pos;
        const w = backdrop.update(lastDt, worldPos, gsap, camera);
        fogColor.copy(w.haze);
        groundMat.color.copy(c1.set(w.groundA)).lerp(c2.set(w.groundB), w.f);
        sun.color.copy(c1.set(w.sunA)).lerp(c2.set(w.sunB), w.f);
        hemi.color.copy(c1.set(w.skyTopA)).lerp(c2.set(w.skyTopB), w.f).lerp(c2.set(0xffffff), 0.45);
        hemi.groundColor.copy(groundMat.color);
        const shown = Math.round(worldPos);
        if (shown !== worldShown) {
            worldShown = shown;
            worldNames.forEach((n, k) => n.classList.toggle("is-on", k === shown));
        }
    }

    function activate(name) {
        for (const o of root.querySelectorAll(".ch-docked")) if (o.dataset.ch !== name) o.classList.remove("ch-docked");
        if (name === current) return;
        current = name;
        root.dataset.active = name;
        turbineOn(name === "obstacles");
        if (name !== "boosters") setArmed(null);
        // Ayni yapiyi kullanan komsu duraklarda yeniden kurma (launchers: hero yapisinin benzeri; download: bos gecme).
        buildSet(name);
        demoArmed = true;
    }
    function turbineOn(on) {
        turbine.visible = on;
        if (on && !bladeBody.world) { world.addBody(bladeBody); world.addBody(poleBody); }
        if (!on && bladeBody.world) { world.removeBody(bladeBody); world.removeBody(poleBody); }
        bladeBody.angularVelocity.set(0, 0, on ? 1.7 : 0);
    }

    // Kendiliginden gosteri: ziyaretci bir sure dokunmazsa duragi anlatan bir atis yapilir (bir kez).
    const DEMOS = {
        hero: () => aimAt((b) => b.k === "G" && b.body.position.y > TABLE_Y + 2),
        how: () => aimAt((b) => b.k === "G"),
        materials: () => { aimAt((b) => b.k === "G" && b.body.position.y > TABLE_Y + 1.5); gsap.delayedCall(1.1, () => aimAt((b) => b.k === "M")); },
        boosters: () => { setArmed("tnt"); gsap.delayedCall(0.6, () => aimAt((b) => b.k === "T") ); },
        obstacles: () => aimAt((b) => b.k === "W"),
        castle: () => aimAt((b) => b.k === "C"),
        worlds: () => aimAt((b) => b.k === "G"),
    };
    function aimAt(pred) {
        const b = blocks.find((x) => x.alive && !x.cleared && pred(x)) || blocks.find((x) => x.alive && !x.cleared);
        if (!b) return;
        const p = new THREE.Vector3(b.body.position.x, b.body.position.y, b.body.position.z + 0.45);
        shoot(p, b);
    }

    // ---------------------------------------------------------------- boyut, kadraj
    let vw = 1, vh = 1;
    function resize() {
        vw = stage.clientWidth; vh = stage.clientHeight;
        renderer.setSize(vw, vh, false);
        if (composer) { composer.setSize(vw, vh); }
        camera.aspect = vw / vh;
        // Kadraj: masaustunde sahne duragin yazisinin karsi tarafina kayar (cam.ox); mobilde yazi altta -> sahne yukari kayar.
        wide = vw >= 900 && vw / vh > 1.1;
        lastOx = NaN;
        fovBoost = vw / vh < 0.75 ? 1.28 : vw / vh < 1.1 ? 1.12 : 1;
        portrait = vw / vh < 0.9;
        camera.updateProjectionMatrix();
    }
    let fovBoost = 1, portrait = false, wide = false, lastOx = NaN;
    const winEl = stage.querySelector("[data-win]"), toastEl = stage.querySelector("[data-toast]");
    function applyOffset() {
        const ox = wide ? cam.ox : 0;
        if (Math.abs(ox - lastOx) < 0.001) return false;
        lastOx = ox;
        camera.setViewOffset(vw, vh, -vw * ox, wide ? 0 : vh * 0.1, vw, vh);
        // Kazanma yazisi ve bildirim sahnedeki yapinin ustunde dursun.
        const cx = (50 + ox * 100).toFixed(1) + "%";
        winEl.style.left = cx; toastEl.style.left = cx;
        return true;
    }
    let composer = null;
    if (!small) {
        composer = new EffectComposer(renderer);
        composer.addPass(new RenderPass(scene, camera));
        composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.45, 0.92));
        composer.addPass(new OutputPass());
    }
    resize();
    window.addEventListener("resize", resize);

    // ---------------------------------------------------------------- dongu (gorunmezken durur)
    const clock = new THREE.Clock();
    new IntersectionObserver((es) => { visible = es[0].isIntersecting; loop(); }, { threshold: 0 }).observe(root);
    document.addEventListener("visibilitychange", loop);
    function loop() {
        const want = visible && !document.hidden;
        if (want && !running) { running = true; clock.getDelta(); renderer.setAnimationLoop(frame); }
        else if (!want && running) { running = false; renderer.setAnimationLoop(null); }
    }
    function frame() {
        const dt = Math.min(clock.getDelta(), 1 / 30);
        now += dt;
        // Hareketli masa (engeller duragi): saga sola kayar; bloklar surtunmeyle tasinir.
        if (current === "obstacles") { tableT += dt; tableBody.velocity.x = Math.cos(tableT * 0.9) * 1.4 * 0.9; }
        else { tableBody.velocity.x = -tableBody.position.x * 2.5; }
        world.step(1 / 120, dt, 8);
        processQueue();
        table.position.x = tableBody.position.x;
        for (const b of blocks) syncBlock(b);
        for (let i = balls.length - 1; i >= 0; i--) {
            const ball = balls[i];
            ball.mesh.position.set(ball.body.position.x, ball.body.position.y, ball.body.position.z);
            ball.mesh.quaternion.set(ball.body.quaternion.x, ball.body.quaternion.y, ball.body.quaternion.z, ball.body.quaternion.w);
            if (now - ball.born > 5 || ball.body.position.y < -2) removeBall(ball);
        }
        if (turbine.visible) {
            bladePivot.quaternion.set(bladeBody.quaternion.x, bladeBody.quaternion.y, bladeBody.quaternion.z, bladeBody.quaternion.w);
        }
        updateShards(dt); updatePuffs(dt);
        checkWin();
        lastDt = dt;
        applyWorld();

        // Ipucu ve gosteri.
        if (!everTapped && setName === "hero" && now - setBuiltAt > 2) {
            const g = blocks.find((b) => b.k === "G" && b.body.position.y > TABLE_Y + 2);
            if (g) {
                ring.visible = true;
                ring.position.set(g.body.position.x, g.body.position.y, g.body.position.z + 0.56);
                const s = 1 + Math.sin(now * 5) * 0.12; ring.scale.setScalar(s);
                ring.material.opacity = 0.6 + Math.sin(now * 5) * 0.3;
            }
        } else ring.visible = false;
        if (demoArmed && DEMOS[current] && now - setBuiltAt > (current === "hero" ? 6 : 1.8) && now - lastUserAt > 4) {
            demoArmed = false;
            DEMOS[current]();
        }

        lookAt.set(cam.tx, cam.ty, cam.tz);
        const back = portrait ? cam.far : 1;
        camera.position.set(cam.tx + (cam.px - cam.tx) * back, cam.ty + (cam.py - cam.ty) * back, cam.tz + (cam.pz - cam.tz) * back);
        if (shake > 0) { shake = Math.max(0, shake - dt); const s = shake * 0.35; camera.position.x += (Math.random() - 0.5) * s; camera.position.y += (Math.random() - 0.5) * s; }
        camera.lookAt(lookAt);
        if (applyOffset()) camera.updateProjectionMatrix();
        const f = cam.fov * fovBoost;
        if (Math.abs(camera.fov - f) > 0.01) { camera.fov = f; camera.updateProjectionMatrix(); }
        if (composer) composer.render(); else renderer.render(scene, camera);
        if (!firstFrame) { firstFrame = true; root.classList.add("is-live"); }
    }

    // ---------------------------------------------------------------- acilis
    await renderer.compileAsync(scene, camera).catch(() => {});
    const startStop = STOPS[chapters[0].dataset.ch];
    // Ilk etkin durak: sayfa ortadan acildiysa (yenileme, capa) ScrollTrigger onToggle zaten cagirir.
    ScrollTrigger.refresh();
    if (!current) activate(chapters[0].dataset.ch);
    if (window.scrollY < 40) {
        // Gokten masaya inen kamera (tek, kisa acilis hareketi; poster bu sirada sonuyor).
        setCam({ p: [0, 30, 34], t: [0, 8, 0], fov: 44 });
        gsap.to(cam, { ...asCam(startStop), duration: 1.8, ease: "power3.out" });
    } else ScrollTrigger.update();
    loop();
    // Dekor kiti (oyunun agaclari, degirmen, fener...) sahne acildiktan sonra, ilk yuku yavaslatmadan.
    setTimeout(() => { loader.loadAsync(root.dataset.decor).then((g) => backdrop.setKit(g.scene)).catch(() => {}); }, 400);
    // "Ilk kuleni yik" dugmesi: ziyaretci icin ilk atisi yapar (dokunmayi da ogretir).
    const tryBtn = root.querySelector("[data-try]");
    if (tryBtn) tryBtn.addEventListener("click", () => {
        dockCopy(tryBtn);
        userActed(); everTapped = true; ring.visible = false; hud.hint(false);
        aimAt((b) => b.k === "G" && b.body.position.y > TABLE_Y + 1.5);
    });
    // Duraklardaki yesil dugme: o duragi hemen gosterir (cam, turbin araligi, kalp tasi...).
    for (const b of root.querySelectorAll("[data-act]")) b.addEventListener("click", () => {
        dockCopy(b);
        userActed(); everTapped = true; ring.visible = false;
        if (DEMOS[current]) DEMOS[current]();
    });
    // Ekran goruntusu testleri icin: bloklarin ekran konumu (yalniz okuma).
    root.bbBlocks = () => blocks.map((b) => { tmpV.set(b.body.position.x, b.body.position.y, b.body.position.z + 0.45).project(camera); const r = canvas.getBoundingClientRect(); return { k: b.k, x: r.left + (tmpV.x + 1) / 2 * r.width, y: r.top + (1 - tmpV.y) / 2 * r.height }; });
    return { scene };

    // ---------------------------------------------------------------- kucuk yardimcilar
    // Dugmeye basilinca: o duragin yazisi ekranin altina iner, oyun sahnesi ustte acik kalir (ziyaretci atisi gorsun).
    // Sayfa, yazi blogunun alt kenari ekranin altina oturacak kadar kaydirilir; kamera ayni durakta kaldigi icin sahne degismez.
    // Mobilde liste/karo gibi ikincil ogeler gizlenir ki sahneye daha cok yer kalsin; baska duraga gecince eski haline doner.
    function dockCopy(btn) {
        const ch = btn.closest(".ch");
        if (!ch) return;
        for (const o of root.querySelectorAll(".ch-docked")) if (o !== ch) o.classList.remove("ch-docked");
        ch.classList.add("ch-docked");
        const box = btn.closest(".copy, .hero-copy") || btn;
        requestAnimationFrame(() => {
            const r = box.getBoundingClientRect();
            const target = window.scrollY + r.bottom - window.innerHeight + 16;
            // Durak sinirinin disina tasma: bir sonraki duraga gecmesin.
            const chR = ch.getBoundingClientRect();
            const maxY = window.scrollY + chR.bottom - window.innerHeight;
            const y = Math.max(window.scrollY + chR.top, Math.min(target, maxY));
            window.scrollTo({ top: y, behavior: reduceMotion() ? "auto" : "smooth" });
        });
    }
    function reduceMotion() { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; }
    function dist2(a, b) { const x = a.x - b.x, y = a.y - b.y, z = a.z - b.z; return x * x + y * y + z * z; }
}

function smooth(x) { return x * x * (3 - 2 * x); }
function firstMat(node) { let m = null; node.traverse((o) => { if (!m && o.isMesh) m = o.material; }); return m; }

function paintPuff() {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const g = c.getContext("2d");
    const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.5, "rgba(255,255,255,0.6)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return c;
}
