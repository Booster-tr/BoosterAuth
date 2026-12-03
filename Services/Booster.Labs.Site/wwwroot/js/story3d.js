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

// Dunyalar (oyundaki config.json renkleri; gok tepesi, ufuk, zemin).
const WORLDS = [
    { sky: 0x2f93e0, hor: 0xc6ebff, ground: 0x78c25e, hill: 0x4f9e44, leaf: 0x4aa03c, trees: 1 },
    { sky: 0x2a95dd, hor: 0xd2f1ff, ground: 0xf0d49a, hill: 0x6fb98a, leaf: 0x56ad48, trees: 0.8 },
    { sky: 0xc4583a, hor: 0xf4b98e, ground: 0x6a554c, hill: 0x4a3a35, leaf: 0x3f5a30, trees: 0.6 },
    { sky: 0x2690dc, hor: 0xbfe8f7, ground: 0x6b983f, hill: 0x3c7638, leaf: 0x2f7a35, trees: 1.15 },
    { sky: 0x34a3ea, hor: 0xffeac0, ground: 0xf3be5c, hill: 0xd4934a, leaf: 0x8aa34a, trees: 0 },
    { sky: 0x58b4ea, hor: 0xeaf7ff, ground: 0xdbedfb, hill: 0xb2d0ea, leaf: 0xe9f5ff, trees: 0.9 },
    { sky: 0x44b0a8, hor: 0xdff6ea, ground: 0x7fb65a, hill: 0x4f9a52, leaf: 0x67bd46, trees: 1 },
];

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
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();
    const fogColor = new THREE.Color(WORLDS[0].hor);
    scene.fog = new THREE.Fog(fogColor, 55, 230);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    scene.environment = pmrem.fromScene(room, 0.04).texture;
    scene.environmentIntensity = 0.5;
    room.dispose(); pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 400);
    const hemi = new THREE.HemisphereLight(0xe2f4ff, 0x6aa457, 0.85);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff1d6, 2.7);
    sun.position.set(9, 20, 12);
    sun.target.position.set(0, TABLE_Y, 2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
    Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 14, bottom: -8, near: 4, far: 60 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    scene.add(sun, sun.target);

    // ---------------------------------------------------------------- gok kubbe (gradyan shader) ve zemin
    const skyU = { top: { value: new THREE.Color(WORLDS[0].sky) }, hor: { value: new THREE.Color(WORLDS[0].hor) } };
    const sky = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 16), new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
        vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
        fragmentShader: "uniform vec3 top; uniform vec3 hor; varying vec3 vP; void main(){ float h = clamp(vP.y*1.6+0.04,0.0,1.0); vec3 c = mix(hor, top, pow(h,0.75)); gl_FragColor = vec4(c,1.0); \n#include <colorspace_fragment>\n }",
    }));
    sky.renderOrder = -1;
    scene.add(sky);

    // Zemin: oyunun cimeni gibi lekeli; doku acik gri, rengi dunya verir.
    const groundTex = new THREE.CanvasTexture(paintGround());
    groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping;
    groundTex.repeat.set(14, 14);
    groundTex.colorSpace = THREE.SRGBColorSpace;
    groundTex.anisotropy = 4;
    const groundMat = new THREE.MeshStandardMaterial({ color: WORLDS[0].ground, map: groundTex, roughness: 1, metalness: 0 });
    const ground = new THREE.Mesh(new THREE.CircleGeometry(150, 48), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // Uzak tepeler + agaclar (dekor, collider yok). Renkler dunyaya gore degisir.
    const hillMat = new THREE.MeshStandardMaterial({ color: WORLDS[0].hill, roughness: 1 });
    const hillGeo = new THREE.SphereGeometry(1, 32, 16);
    for (let i = 0; i < 11; i++) {
        const ang = Math.PI + (i - 5) * 0.27;
        const r = 70 + (i % 3) * 12;
        const h = new THREE.Mesh(hillGeo, hillMat);
        h.position.set(Math.sin(ang) * r, -2, Math.cos(ang) * r);
        h.scale.set(18 + (i % 4) * 6, 9 + (i % 3) * 4, 14);
        scene.add(h);
    }
    const treeTrunk = new THREE.MeshStandardMaterial({ color: 0x8a5a33, roughness: 0.9 });
    const treeLeaf = new THREE.MeshStandardMaterial({ color: 0x4f9e3f, roughness: 0.85, flatShading: true });
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.26, 1.4, 7);
    const crownGeo = new THREE.IcosahedronGeometry(1.15, 0);
    const pineGeo = new THREE.ConeGeometry(1.1, 2.6, 7);
    // Agaclar masanin arkasinda ve yanlarda (on-solda yazinin altinda kalmasin).
    const trees = [[-21, -17, 1.4, 1], [-17, -27, 1.6, 0], [12, -6, 1.3, 1], [15, 3, 1.1, 0], [5, -25, 1.7, 1], [9, -15, 1.3, 0],
        [-24, -30, 1.8, 0], [22, -14, 1.5, 1], [3, -34, 1.9, 0], [-13, -38, 1.8, 1], [27, -3, 1.4, 1], [18, -30, 1.7, 0], [-30, -16, 1.6, 1]];
    const treeGroups = [];
    for (const [x, z, s, pine] of trees) {
        const g = new THREE.Group();
        const t = new THREE.Mesh(trunkGeo, treeTrunk); t.position.y = 0.7; t.castShadow = true;
        const c = new THREE.Mesh(pine ? pineGeo : crownGeo, treeLeaf);
        c.position.y = pine ? 2.4 : 2.1; c.castShadow = true;
        if (!pine) c.scale.set(1, 0.9, 1);
        g.add(t, c); g.position.set(x, 0, z); g.scale.setScalar(s); g.rotation.y = x * 0.7; g.userData.s = s;
        scene.add(g); treeGroups.push(g);
    }

    // Bulutlar: yumusak kure kumeleri, yavasca kayar.
    const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, emissive: 0xe8f4ff, emissiveIntensity: 0.62, flatShading: false });
    const cloudGeo = new THREE.SphereGeometry(1, 14, 10);
    const clouds = [];
    // Alcak bulutlar kahraman kadrajinin gogunde, yuksekler son durakta (kamera goge bakar).
    const cloudSpots = [[-34, 14, -85, 3], [8, 16, -100, 3.6], [38, 13, -75, 2.7], [-62, 15, -70, 3.2], [64, 17, -95, 3.4], [-22, 22, -40, 2.4], [18, 26, -50, 3], [-6, 30, -70, 3.4], [34, 18, -30, 2], [-38, 20, -24, 2.2], [8, 34, -22, 2.6], [-14, 40, -6, 2.8], [22, 44, 2, 2.4]];
    for (const [x, y, z, s] of cloudSpots) {
        const g = new THREE.Group();
        for (let i = 0; i < 5; i++) {
            const p = new THREE.Mesh(cloudGeo, cloudMat);
            p.position.set((i - 2) * 1.25, (i % 2) * 0.35 + (i === 2 ? 0.7 : 0), (i % 3) * 0.3);
            p.scale.setScalar(i === 2 ? 1.7 : 1.15 + (i % 2) * 0.2);
            g.add(p);
        }
        g.position.set(x, y, z); g.scale.setScalar(s);
        scene.add(g); clouds.push(g);
    }

    // ---------------------------------------------------------------- kit (oyunun GLB'leri)
    const gltf = await new GLTFLoader().loadAsync(root.dataset.kit);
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
        boom(tmpV, 0xc040ff, 1.7);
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
        hero: { p: [0, 6.2, 23.5], t: [0, 4.0, 0], fov: 35 },
        how: { p: [8, 10.5, 25], t: [0, 3.0, 4], fov: 38 },
        materials: { p: [-4.8, 5.0, 10.5], t: [0, 3.6, 0], fov: 38, far: 1.45 },
        boosters: { p: [0, 7.2, 16.5], t: [0, 3.8, 0], fov: 40 },
        obstacles: { p: [5.5, 7.5, 22], t: [0, 4.0, 1.5], fov: 38 },
        launchers: { p: [3.6, 3.4, 17.6], t: [0, 2.2, SLING_Z], fov: 34, far: 1.3 },
        castle: { p: [-9.5, 8.0, 13.5], t: [0, 3.8, 0], fov: 40, far: 1.1 },
        worlds: { p: [0, 13, 27], t: [0, 2.5, 0], fov: 42 },
        download: { p: [0, 28, 34], t: [0, 26, -30], fov: 44 },
    };
    const cam = { px: 0, py: 40, pz: 30, tx: 0, ty: 3, tz: 0, fov: 40, far: 1 };
    const lookAt = new THREE.Vector3();
    const chapters = Array.from(root.querySelectorAll("[data-ch]"));
    let current = "";
    // far: dik (telefon) ekranda kameranin hedeften ne kadar geri cekilecegi (yakin cekimler tasmasin).
    const asCam = (s) => ({ px: s.p[0], py: s.p[1], pz: s.p[2], tx: s.t[0], ty: s.t[1], tz: s.t[2], fov: s.fov, far: s.far || 1 });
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
    const wc = { sky: new THREE.Color(), hor: new THREE.Color(), ground: new THREE.Color(), hill: new THREE.Color(), leaf: new THREE.Color() };
    const c1 = new THREE.Color(), c2 = new THREE.Color();
    const WP = { pos: 0 };
    let worldShown = -1, lastTf = 1;
    if (worldEl) ScrollTrigger.create({
        trigger: worldEl, start: "top 60%", end: "bottom 40%",
        onUpdate: (s) => { if (s.isActive) { gsap.killTweensOf(WP); WP.pos = s.progress * (WORLDS.length - 1); } },
        // Dunyalardan cikinca (son durak / geri kaydirma) koy renklerine yumusakca donulur.
        onLeave: () => gsap.to(WP, { pos: 0, duration: 1.6, ease: "power2.inOut" }),
        onLeaveBack: () => gsap.to(WP, { pos: 0, duration: 0.8 }),
    });
    function applyWorld() {
        const worldPos = WP.pos;
        const i = Math.min(Math.floor(worldPos), WORLDS.length - 2);
        const f = smooth(Math.min(Math.max(worldPos - i, 0), 1));
        for (const key of ["sky", "hor", "ground", "hill", "leaf"]) wc[key].copy(c1.set(WORLDS[i][key])).lerp(c2.set(WORLDS[i + 1][key]), f);
        skyU.top.value.copy(wc.sky); skyU.hor.value.copy(wc.hor); fogColor.copy(wc.hor);
        groundMat.color.copy(wc.ground); hillMat.color.copy(wc.hill); treeLeaf.color.copy(wc.leaf);
        // Agac yogunlugu dunyaya gore (colde agac yok): agaclar kuculup kaybolur.
        const tf = WORLDS[i].trees + (WORLDS[i + 1].trees - WORLDS[i].trees) * f;
        if (tf !== lastTf) { lastTf = tf; for (const g of treeGroups) { g.scale.setScalar(Math.max(g.userData.s * tf, 0.001)); g.visible = tf > 0.02; } }
        const shown = Math.round(worldPos);
        if (shown !== worldShown) {
            worldShown = shown;
            worldNames.forEach((n, k) => n.classList.toggle("is-on", k === shown));
        }
    }

    function activate(name) {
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
        // Kadraj: masaustunde yazi solda -> sahne saga kayar; mobilde yazi altta -> sahne yukari kayar.
        const wide = vw >= 900 && vw / vh > 1.1;
        const offX = wide ? -vw * 0.17 : 0;
        const offY = wide ? 0 : vh * 0.1;
        camera.setViewOffset(vw, vh, offX, offY, vw, vh);
        // Kazanma yazisi ve bildirim sahnedeki yapinin ustunde dursun (masaustunde yapi saga kayik).
        const cx = wide ? "67%" : "50%";
        stage.querySelector("[data-win]").style.left = cx;
        stage.querySelector("[data-toast]").style.left = cx;
        fovBoost = vw / vh < 0.75 ? 1.28 : vw / vh < 1.1 ? 1.12 : 1;
        portrait = vw / vh < 0.9;
        camera.updateProjectionMatrix();
    }
    let fovBoost = 1, portrait = false;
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
        for (let i = 0; i < clouds.length; i++) { const c = clouds[i]; c.position.x += dt * (0.25 + (i % 3) * 0.12); if (c.position.x > 60) c.position.x = -60; }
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
    // Ekran goruntusu testleri icin: bloklarin ekran konumu (yalniz okuma).
    root.bbBlocks = () => blocks.map((b) => { tmpV.set(b.body.position.x, b.body.position.y, b.body.position.z + 0.45).project(camera); const r = canvas.getBoundingClientRect(); return { k: b.k, x: r.left + (tmpV.x + 1) / 2 * r.width, y: r.top + (1 - tmpV.y) / 2 * r.height }; });
    return { scene };

    // ---------------------------------------------------------------- kucuk yardimcilar
    function dist2(a, b) { const x = a.x - b.x, y = a.y - b.y, z = a.z - b.z; return x * x + y * y + z * z; }
}

function smooth(x) { return x * x * (3 - 2 * x); }
function firstMat(node) { let m = null; node.traverse((o) => { if (!m && o.isMesh) m = o.material; }); return m; }

// Zemin dokusu: acik gri cimen lekeleri ve yonca benekleri (renk malzemeden gelir).
function paintGround() {
    const c = document.createElement("canvas"); c.width = c.height = 256;
    const g = c.getContext("2d");
    g.fillStyle = "#e9e9e9"; g.fillRect(0, 0, 256, 256);
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 90; i++) {
        const x = rnd() * 256, y = rnd() * 256, r = 4 + rnd() * 16, l = rnd() > 0.5 ? 255 : 200;
        g.fillStyle = `rgba(${l},${l},${l},${0.25 + rnd() * 0.3})`;
        g.beginPath(); g.ellipse(x, y, r, r * 0.6, rnd() * 3, 0, Math.PI * 2); g.fill();
    }
    for (let i = 0; i < 40; i++) {
        const x = rnd() * 256, y = rnd() * 256;
        g.fillStyle = "rgba(170,170,170,0.5)";
        for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(x + Math.cos(k * 2.1) * 2.6, y + Math.sin(k * 2.1) * 2.6, 2.4, 0, Math.PI * 2); g.fill(); }
    }
    return c;
}
function paintPuff() {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const g = c.getContext("2d");
    const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.5, "rgba(255,255,255,0.6)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return c;
}
