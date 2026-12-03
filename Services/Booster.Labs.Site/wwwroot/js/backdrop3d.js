/* Block Boosters sitesi: sahnenin canli arka plani (oyunun Visual/BackdropLook + BackdropPaint + SkyLife + StageDecor'undan
   uyarlandi). Dunya basina: gok gradyani (9 durak), boyali bulut bantlari (kayar), uc kat uzak silüet halkasi (dag, tepe, ada,
   koni, mesa, kumul, karst), denizli dunyada turkuaz deniz ve kiyi kopugu, zemin rengi, dekor (oyunun agaclari, yel degirmeni,
   evi, palmiyesi, feneri, volkani...), kuslar ve ucusan yaprak/kar/kivilcim. Hepsi isiksiz ya da ucuz; collider yok.
   Dunya gecisi: renkler lerp, silüetler iki takim arasinda capraz solma, dekor kuculup buyuyerek degisir. */

const DEG = Math.PI / 180;
const C = (r, g, b) => (r << 16) | (g << 8) | b;

// ---------------------------------------------------------------- dunya gorunumleri (BackdropLook.Make ile ayni sayilar)
// ramp: ufuktan tepeye 9 renk. ridges: [tur, tohum, R, tabanDeg, tepeDeg, low, high, tepeRengi, etekRengi, fade, ek]
export const LOOKS = [
    { // 1 Koy
        ramp: [C(243, 229, 188), C(211, 226, 221), C(185, 220, 235), C(166, 213, 234), C(149, 203, 233), C(133, 192, 231), C(116, 179, 225), C(99, 164, 215), C(83, 147, 204)],
        haze: C(241, 229, 191), ground: C(126, 192, 78), sun: 0xfff0d2,
        ridges: [["mountains", 11, 175, -1.6, 3.4, 0.30, 0.96, C(150, 182, 220), C(214, 222, 214), 0.30, { snow: 0.78 }],
            ["hills", 12, 135, -4.0, 1.7, 0.50, 0.90, C(126, 180, 146), C(206, 222, 184), 0.30, { tufts: 0.035, count: 96 }],
            ["hills", 13, 98, -5.0, -0.4, 0.42, 0.84, C(104, 168, 96), C(204, 222, 164), 0, { tufts: 0.06, count: 70 }]],
        cloud: [7, 1, 0.65, C(255, 255, 255), C(204, 222, 244)], bands: [5, 4, 3], speed: 1, birds: true, motes: "petal",
    },
    { // 2 Liman
        ramp: [C(192, 229, 218), C(178, 225, 216), C(162, 218, 215), C(142, 207, 215), C(122, 192, 216), C(107, 178, 216), C(95, 165, 211), C(85, 151, 203), C(78, 137, 193)],
        haze: C(191, 229, 218), ground: C(240, 216, 160), sun: 0xfff3dc, sea: true,
        ridges: [["islands", 21, 175, -0.8, 2.2, 0, 0.86, C(150, 198, 208), C(176, 214, 214), 0, { tufts: 0.02, count: 60 }],
            ["islands", 24, 135, -0.66, 2.6, 0, 0.80, C(96, 172, 140), C(226, 212, 160), 0, { tufts: 0.05, count: 84 }]],
        cloud: [8, 1.3, 1, C(255, 255, 255), C(196, 224, 238)], bands: [5, 4, 2], speed: 1, birds: true, motes: "",
    },
    { // 3 Volkan
        ramp: [C(242, 187, 133), C(221, 162, 144), C(201, 145, 154), C(183, 135, 164), C(165, 128, 172), C(149, 121, 173), C(134, 114, 171), C(121, 107, 165), C(108, 101, 155)],
        haze: C(241, 185, 134), ground: C(118, 84, 78), sun: 0xffc48a,
        ridges: [["mountains", 31, 175, -1.6, 2.8, 0.30, 0.90, C(168, 112, 132), C(232, 168, 136), 0.30, {}],
            ["cones", 32, 135, -4.0, 4.6, 0.20, 1, C(120, 78, 104), C(214, 142, 124), 0.26, { glow: C(255, 176, 92) }],
            ["mountains", 33, 98, -5.0, -1.0, 0.40, 0.90, C(92, 62, 84), C(196, 132, 120), 0, {}]],
        cloud: [8, 2.2, 0.5, C(255, 208, 164), C(200, 124, 150)], bands: [4, 4, 2], speed: 0.7, birds: false, motes: "ember",
    },
    { // 4 Cam Ormani
        ramp: [C(211, 231, 203), C(194, 222, 212), C(179, 214, 216), C(164, 207, 217), C(150, 200, 217), C(136, 191, 217), C(120, 180, 213), C(105, 168, 206), C(89, 155, 198)],
        haze: C(210, 231, 204), ground: C(104, 168, 70), sun: 0xfff1d6,
        ridges: [["mountains", 41, 175, -1.6, 3.8, 0.30, 0.96, C(146, 182, 206), C(206, 226, 212), 0.30, { snow: 0.62 }],
            ["hills", 42, 135, -4.0, 1.9, 0.50, 0.88, C(84, 144, 130), C(186, 216, 190), 0.30, { tufts: 0.05, count: 110, pines: true }],
            ["hills", 43, 98, -5.0, -0.3, 0.42, 0.80, C(58, 116, 96), C(184, 214, 172), 0, { tufts: 0.09, count: 80, pines: true }]],
        cloud: [7, 1.15, 0.7, C(246, 251, 255), C(188, 212, 226)], bands: [5, 4, 2], speed: 1, birds: true, motes: "leaf",
    },
    { // 5 Col Kervani
        ramp: [C(244, 220, 171), C(216, 220, 202), C(192, 220, 217), C(173, 216, 221), C(157, 207, 223), C(141, 198, 223), C(127, 187, 220), C(114, 173, 214), C(102, 158, 206)],
        haze: C(242, 220, 174), ground: C(244, 200, 118), sun: 0xffe2b0,
        ridges: [["mesas", 51, 175, -1.6, 2.6, 0.30, 0.92, C(204, 158, 136), C(238, 208, 170), 0.30, {}],
            ["dunes", 52, 135, -4.0, 0.8, 0.50, 0.90, C(228, 182, 118), C(240, 212, 160), 0.30, {}],
            ["dunes", 53, 98, -5.0, -1.2, 0.42, 0.86, C(236, 190, 110), C(246, 226, 178), 0, {}]],
        cloud: [6, 2.4, 0.8, C(255, 247, 228), C(238, 214, 184)], bands: [3, 2, 1], speed: 0.45, birds: true, motes: "",
    },
    { // 6 Buzul Vadisi
        ramp: [C(233, 218, 233), C(209, 221, 238), C(190, 222, 239), C(175, 217, 237), C(162, 208, 233), C(149, 199, 228), C(136, 190, 223), C(123, 179, 217), C(110, 168, 211)],
        haze: C(231, 219, 234), ground: C(226, 236, 250), sun: 0xe6f4ff,
        ridges: [["mountains", 61, 175, -1.6, 4.4, 0.30, 0.96, C(156, 178, 224), C(222, 220, 238), 0.30, { snow: 0.35 }],
            ["mountains", 62, 135, -4.0, 2.0, 0.48, 0.92, C(138, 168, 220), C(214, 218, 238), 0.30, { snow: 0.45 }],
            ["hills", 63, 98, -5.0, -0.8, 0.42, 0.84, C(214, 226, 248), C(234, 232, 246), 0, {}]],
        cloud: [9, 3.2, 0.2, C(250, 253, 255), C(208, 222, 246)], bands: [4, 3, 0], speed: 0.5, birds: false, motes: "snow",
    },
    { // 7 Bambu Bahcesi
        ramp: [C(239, 231, 200), C(213, 230, 206), C(192, 227, 208), C(176, 221, 203), C(163, 213, 194), C(149, 204, 187), C(135, 196, 182), C(122, 187, 176), C(110, 177, 171)],
        haze: C(237, 231, 201), ground: C(128, 186, 86), sun: 0xfff4e0,
        ridges: [["karst", 71, 175, -1.6, 4.2, 0.30, 0.96, C(150, 198, 180), C(222, 228, 200), 0.30, {}],
            ["karst", 72, 135, -4.0, 2.4, 0.48, 0.92, C(112, 180, 150), C(210, 224, 190), 0.30, {}],
            ["hills", 73, 98, -5.0, -0.6, 0.42, 0.80, C(92, 164, 112), C(210, 226, 172), 0, { tufts: 0.08, count: 130, pines: true }]],
        cloud: [8, 2, 0.6, C(255, 250, 236), C(216, 226, 204)], bands: [4, 3, 2], speed: 0.8, birds: true, motes: "petal",
    },
];

// ---------------------------------------------------------------- yardimcilar
function rng(seed) { let s = seed * 9301 + 49297; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }
const smooth = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
const rgb = (c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];

function hills(u, ph) {
    return 0.5 + 0.5 * (0.5 * Math.sin(Math.PI * 2 * 2 * u + ph[0]) + 0.3 * Math.sin(Math.PI * 2 * 5 * u + ph[1]) + 0.2 * Math.sin(Math.PI * 2 * 9 * u + ph[2]));
}
function profile(kind, u, ph, feat) {
    switch (kind) {
        case "mountains": {
            let m = 0.5 * (1 - Math.abs(Math.sin(Math.PI * 3 * u + ph[0]))) + 0.27 * (1 - Math.abs(Math.sin(Math.PI * 5 * u + ph[1])))
                + 0.15 * (1 - Math.abs(Math.sin(Math.PI * 8 * u + ph[2]))) + 0.08 * (1 - Math.abs(Math.sin(Math.PI * 13 * u + ph[3])));
            return Math.min(Math.pow(m, 1.2) * 1.25, 1);
        }
        case "islands": return Math.pow(Math.min(Math.max((hills(u, ph) - 0.56) / 0.44, 0), 1), 0.7);
        case "mesas": {
            const b = 0.5 + 0.5 * (0.6 * Math.sin(Math.PI * 2 * 3 * u + ph[0]) + 0.4 * Math.sin(Math.PI * 2 * 5 * u + ph[1]));
            const q = Math.min(Math.max((b - 0.42) * 6, 0), 1);
            const level = 0.55 + 0.45 * ((Math.sin(Math.floor(u * 5 + ph[2]) * 12.9898) * 43758.5453) % 1 + 1) % 1;
            return Math.min(0.16 * hills(u, ph) + 0.84 * q * level, 1);
        }
        case "cones": case "karst": {
            let best = 0;
            for (let i = 0; i < feat.length; i += 3) {
                let d = Math.abs(u - feat[i]); d = Math.min(d, 1 - d);
                const x = d / feat[i + 1];
                if (x >= 1) continue;
                let y = kind === "cones" ? 1 - x : 1 - Math.pow(x, 2.4);
                if (kind === "cones" && x < 0.12) y = 0.88; // krater agzi
                best = Math.max(best, y * feat[i + 2]);
            }
            return Math.max(best, (kind === "cones" ? 0.16 : 0.22) * hills(u, ph));
        }
        case "dunes": {
            const dune = (x) => { const f = x - Math.floor(x); return f < 0.7 ? Math.sin(f / 0.7 * Math.PI / 2) : Math.cos((f - 0.7) / 0.3 * Math.PI / 2); };
            return 0.55 * dune(2 * u + ph[0]) + 0.3 * dune(5 * u + ph[1]) + 0.15 * dune(9 * u + ph[2]);
        }
        default: return hills(u, ph);
    }
}

// Silüet seridi (BackdropPaint.Ridge): sirtin alti dolu, ustu saydam; dorukta tepe rengi, etekte etek rengi; saga bakan yamac acik;
// kar kepi; tepecik (agac/cam) dizisi; etek saydamlasir.
function paintRidge(spec, w = 1024, h = 128) {
    const [kind, seed, , , , low, high, top, base, fade, ex] = spec;
    const r = rng(seed);
    const ph = [r() * 6.283, r() * 6.283, r() * 6.283, r() * 6.283];
    let feat = [];
    if (kind === "cones" || kind === "karst") {
        const n = kind === "cones" ? 5 : 12;
        for (let i = 0; i < n; i++) feat.push((i + 0.2 + 0.6 * r()) / n, kind === "cones" ? 0.05 + 0.06 * r() : 0.018 + 0.022 * r(), 0.42 + 0.58 * r());
    }
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d");
    const img = g.createImageData(w, h); const px = img.data;
    const T = rgb(top), B = rgb(base);
    const range = Math.max(0.01, high - low);
    const prof = new Float32Array(w);
    for (let x = 0; x < w; x++) prof[x] = profile(kind, (x + 0.5) / w, ph, feat);
    const tufts = Math.max(1, ex.count || 1), tufts2 = Math.round(tufts * 1.7);
    const hash = (i, s) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
    const snowC = [250, 252, 255];
    for (let x = 0; x < w; x++) {
        const u = (x + 0.5) / w, p01 = prof[x];
        const land = kind !== "islands" || p01 > 0.001;
        let p = low + range * p01;
        if (ex.tufts && land) {
            const a1 = u * tufts, a2 = u * tufts2 + 0.37;
            const f1 = a1 - Math.floor(a1), f2 = a2 - Math.floor(a2);
            let b1, b2;
            if (ex.pines) { b1 = 1 - Math.abs(2 * f1 - 1); b2 = 1 - Math.abs(2 * f2 - 1); }
            else { b1 = Math.sqrt(Math.max(0, 1 - (2 * f1 - 1) ** 2)); b2 = Math.sqrt(Math.max(0, 1 - (2 * f2 - 1) ** 2)); }
            b1 *= 0.45 + 0.55 * hash(Math.floor(a1) % tufts, seed + 5);
            b2 *= 0.7 * (0.45 + 0.55 * hash(Math.floor(a2) % tufts2, seed + 9));
            p += ex.tufts * Math.max(b1, b2) * (kind === "islands" ? smooth(0, 0.12, p01) : 1);
        }
        const crestPx = p * (h - 1);
        let cap = 0;
        if (ex.snow && p01 > ex.snow) { const zig = Math.abs(((u * 37 + ph[3]) % 1) * 2 - 1); cap = (p01 - ex.snow) / (1 - ex.snow) * 0.45 * range * (0.7 + 0.6 * zig); }
        const xa = (x + 6) % w, xb = (x - 6 + w) % w;
        const light = Math.max(-1, Math.min(1, -(prof[xa] - prof[xb]) * 9));
        for (let y = 0; y < h; y++) {
            const i = ((h - 1 - y) * w + x) * 4; // y yukari
            const edge = land ? Math.min(Math.max(crestPx - y + 0.5, 0), 1) : 0;
            if (edge <= 0) { px[i + 3] = 0; continue; }
            const v = y / (h - 1);
            const tone = smooth(0, 1, v / Math.max(0.01, high));
            const below = Math.max(0, (p - v) / range);
            const crest = 1 - smooth(0, 0.7, below);
            const k = 1 + 0.06 * light * crest;
            let R = (B[0] + (T[0] - B[0]) * tone) * k, G = (B[1] + (T[1] - B[1]) * tone) * k, Bl = (B[2] + (T[2] - B[2]) * tone) * k;
            if (cap > 0) { const s = 0.92 * Math.min(Math.max((v - (p - cap)) * (h - 1) + 0.5, 0), 1); R += (snowC[0] - R) * s; G += (snowC[1] - G) * s; Bl += (snowC[2] - Bl) * s; }
            let a = edge; if (fade > 0) a *= smooth(0, fade, v);
            px[i] = R; px[i + 1] = G; px[i + 2] = Bl; px[i + 3] = a * 255;
        }
    }
    g.putImageData(img, 0, 0);
    if (ex.glow) { // krater isiltisi
        const G2 = rgb(ex.glow);
        for (let i = 0; i < feat.length; i += 3) {
            if (feat[i + 2] < 0.55) continue;
            const cx = feat[i] * w, cy = h - (low + range * 0.88 * feat[i + 2]) * (h - 1);
            const gr = g.createRadialGradient(cx, cy, 0, cx, cy, feat[i + 1] * w * 0.5);
            gr.addColorStop(0, `rgba(${G2[0]},${G2[1]},${G2[2]},0.85)`); gr.addColorStop(1, `rgba(${G2[0]},${G2[1]},${G2[2]},0)`);
            g.globalCompositeOperation = "source-atop"; g.fillStyle = gr; g.fillRect(cx - 80, cy - 40, 160, 80); g.globalCompositeOperation = "source-over";
        }
    }
    return c;
}

// Boyali bulut: puf daireleri; ust aydinlik, alt golgeli; "flat" tabani duzlestirir.
function paintCloud(spec, seed) {
    const [puffs, stretch, flat, lit, shade] = spec;
    const w = 256, h = 128, c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d"); const r = rng(seed);
    const L = rgb(lit), S = rgb(shade);
    const gr = g.createLinearGradient(0, 20, 0, h - 14);
    gr.addColorStop(0, `rgb(${L})`); gr.addColorStop(0.55, `rgb(${L})`); gr.addColorStop(1, `rgb(${S})`);
    g.fillStyle = gr;
    const base = h - 18;
    g.beginPath();
    for (let i = 0; i < puffs; i++) {
        const t = (i + 0.5) / puffs;
        const cx = 24 + t * (w - 48);
        const bump = Math.sin(t * Math.PI);
        const rad = (14 + 30 * bump * (0.7 + 0.3 * r())) / Math.max(0.8, stretch * 0.75);
        const cy = base - rad * (0.45 + 0.6 * bump) + 6;
        g.moveTo(cx + rad, cy); g.arc(cx, cy, rad, 0, Math.PI * 2);
    }
    g.fill();
    // taban: duz bulutta keskin, digerinde yumusak
    g.globalCompositeOperation = "destination-out";
    const cut = g.createLinearGradient(0, base - 4 - (1 - flat) * 8, 0, base + 6);
    cut.addColorStop(0, "rgba(0,0,0,0)"); cut.addColorStop(1, "rgba(0,0,0,1)");
    g.fillStyle = cut; g.fillRect(0, base - 12, w, h);
    g.globalCompositeOperation = "source-over";
    return c;
}

function paintDot() {
    const c = document.createElement("canvas"); c.width = c.height = 32;
    const g = c.getContext("2d"); const gr = g.createRadialGradient(16, 16, 0, 16, 16, 15);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.6, "rgba(255,255,255,0.9)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 32, 32); return c;
}

// Zemin dokusu (acik tonlu ayrinti; renk dunyadan): buyuk acik/koyu lekeler + yonca benekleri + ince cim cizgileri.
export function paintGround() {
    const c = document.createElement("canvas"); c.width = c.height = 512;
    const g = c.getContext("2d");
    g.fillStyle = "#e4e4e4"; g.fillRect(0, 0, 512, 512);
    const r = rng(7);
    for (let i = 0; i < 40; i++) { // buyuk lekeler (oyundaki acik-koyu cim adalari)
        const x = r() * 512, y = r() * 512, rad = 30 + r() * 70, l = r() > 0.5 ? 255 : 200;
        const gr = g.createRadialGradient(x, y, 0, x, y, rad);
        gr.addColorStop(0, `rgba(${l},${l},${l},0.55)`); gr.addColorStop(1, `rgba(${l},${l},${l},0)`);
        g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, rad, rad * 0.7, r() * 3, 0, Math.PI * 2); g.fill();
    }
    for (let i = 0; i < 160; i++) { // kucuk lekeler
        const x = r() * 512, y = r() * 512, rad = 3 + r() * 9, l = r() > 0.4 ? 248 : 190;
        g.fillStyle = `rgba(${l},${l},${l},${0.3 + r() * 0.3})`;
        g.beginPath(); g.ellipse(x, y, rad, rad * 0.6, r() * 3, 0, Math.PI * 2); g.fill();
    }
    for (let i = 0; i < 70; i++) { // yonca
        const x = r() * 512, y = r() * 512;
        g.fillStyle = "rgba(160,160,160,0.55)";
        for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(x + Math.cos(k * 2.1) * 3, y + Math.sin(k * 2.1) * 3, 2.8, 0, Math.PI * 2); g.fill(); }
    }
    g.strokeStyle = "rgba(255,255,255,0.35)"; g.lineWidth = 1.2;
    for (let i = 0; i < 260; i++) { const x = r() * 512, y = r() * 512; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 3, y - 4 - r() * 4); g.stroke(); }
    return c;
}

// ---------------------------------------------------------------- dekor yerlesimi (StageDecor kurallari: yapinin arkasi ve iki yani bos,
// simge cok arkada ve kucuk, uzun parcalar kenarlarda/arkada, kucukler on sahada kenarlarda)
const DECOR = [
    [["Windmill", -30, -62, 1.7, 0.4], ["House", 26, -46, 1.3, -0.6], ["Tree_Round", -12, -17, 1.6], ["Tree_Round", 14, -13, 1.5], ["Tree_Round", 24, -4, 1.7],
        ["Tree_Round", -25, -8, 1.8], ["Tree_Blossom", -8, -26, 1.6], ["Tree_Blossom", 10, -27, 1.5], ["Tree_Blossom", -16, 2, 1.3], ["Tree_Poplar", 4, -44, 2.1],
        ["Tree_Poplar", -31, -27, 2.2], ["Tree_Poplar", 29, -21, 2.1], ["Bush", -7, -6, 1.5], ["Bush", 8, -7, 1.4], ["Bush", -10, 5, 1.3], ["Bush", 11, 4, 1.4],
        ["Fence", -19, -12, 1.3, 0.25], ["Fence", -21.4, -12.6, 1.3, 0.2], ["Fence", 12, -9, 1.3, -0.25], ["Fence", 14.4, -9.6, 1.3, -0.2]],
    [["Lighthouse", 18, -50, 2.0], ["Palm", -12, -14, 1.9, 0.3], ["Palm", 12, -12, 1.8, 2.4], ["Palm", -21, -27, 2.1, 1.2], ["Palm", 22, -25, 2, 4],
        ["Palm", -6, -36, 1.7, 5], ["Basalt", 9, 4, 0.8], ["Basalt", -10, 2, 0.7], ["Bush", -8, -5, 1.2]],
    [["Volcano", -26, -58, 2.6], ["DeadTree", -12, -14, 1.6], ["DeadTree", 14, -16, 1.5, 2], ["DeadTree", -21, -31, 1.8, 1], ["DeadTree", 24, -30, 1.7, 3],
        ["Basalt", -7, -5, 1.3], ["Basalt", 8, -6, 1.5, 1], ["Basalt", 18, -1, 1.2, 2], ["Basalt", -16, 4, 1.1, 3]],
    [["Pine", -11, -14, 2.2], ["Pine", 12, -12, 2], ["Pine", -18, -24, 2.6], ["Pine", 19, -22, 2.5], ["Pine", -6, -32, 2.8], ["Pine", 7, -34, 2.7],
        ["Pine", -26, -8, 2.3], ["Pine", 26, -6, 2.2], ["Tree_Poplar", -30, -36, 2.3], ["Tree_Poplar", 31, -34, 2.2], ["Bush", -8, -5, 1.4], ["Bush", 9, -6, 1.3], ["Bush", 12, 4, 1.2]],
    [["Cactus", -10, -12, 1.4], ["Cactus", 12, -14, 1.6], ["Cactus", -20, -26, 1.8], ["Cactus", 21, -24, 1.7], ["Palm", -28, -34, 2.1], ["Palm", -24, -38, 1.8, 2],
        ["Cactus", -7, -5, 0.9], ["Cactus", 9, -6, 1.0, 2], ["Cactus", 16, 3, 1.1, 1], ["DeadTree", 26, -12, 1.4]],
    [["SnowPine", -11, -14, 2.1], ["SnowPine", 12, -12, 2], ["SnowPine", -18, -25, 2.6], ["SnowPine", 19, -23, 2.5], ["SnowPine", -7, -33, 2.8], ["SnowPine", 8, -35, 2.6],
        ["SnowPine", -27, -8, 2.2], ["SnowPine", 27, -6, 2.3], ["SnowPine", -8, -6, 1.0], ["SnowPine", 9, -7, 0.9]],
    [["Bamboo", -11, -13, 1.9], ["Bamboo", 12, -12, 2], ["Bamboo", -19, -24, 2.3], ["Bamboo", 20, -23, 2.2], ["Bamboo", -27, -6, 2], ["Bamboo", 27, -5, 2.1],
        ["Tree_Blossom", -8, -28, 1.8], ["Tree_Blossom", 9, -30, 1.7], ["Tree_Round", 3, -42, 1.9], ["Bush", -8, -5, 1.4], ["Bush", 9, -6, 1.3], ["Bush", 12, 4, 1.2]],
];

// ---------------------------------------------------------------- kurulum
export function createBackdrop(THREE, scene, opts) {
    const small = opts.small;
    const camBase = 6; // kahraman kamerasinin yuksekligi: silüet acilari buna gore
    const group = new THREE.Group(); scene.add(group);

    // Gok: dunyanin 9 duraklik rampasi, iki dunya arasinda karisim.
    const U = { a: { value: [] }, b: { value: [] }, f: { value: 0 } };
    for (let i = 0; i < 9; i++) { U.a.value.push(new THREE.Color()); U.b.value.push(new THREE.Color()); }
    const sky = new THREE.Mesh(new THREE.SphereGeometry(220, 32, 20), new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false, uniforms: U,
        vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
        fragmentShader: `uniform vec3 a[9]; uniform vec3 b[9]; uniform float f; varying vec3 vP;
            vec3 ramp(vec3 r[9], float t){ t = clamp(t,0.0,1.0)*8.0; int i = int(floor(t)); float k = fract(t); vec3 c0 = r[0]; vec3 c1 = r[0];
              for(int j=0;j<9;j++){ if(j==i) c0 = r[j]; if(j==min(i+1,8)) c1 = r[j]; } return mix(c0,c1,k); }
            void main(){ vec3 d = normalize(vP); float e = asin(clamp(d.y,-1.0,1.0)) * 57.2958; float t = pow(clamp((e+2.0)/55.0,0.0,1.0),0.8);
              vec3 c = mix(ramp(a,t), ramp(b,t), f); gl_FragColor = vec4(c,1.0);
              #include <colorspace_fragment>
            }`,
    }));
    sky.renderOrder = -10; sky.frustumCulled = false; group.add(sky);

    // Silüet halkalari: iki takim (A: bu dunya, B: siradaki), capraz solma.
    const ringCache = new Map();
    function ringTex(w, k) {
        const key = w + ":" + k;
        if (!ringCache.has(key)) {
            const t = new THREE.CanvasTexture(paintRidge(LOOKS[w].ridges[k], small ? 768 : 1024, small ? 96 : 128));
            t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.repeat.x = 2; t.anisotropy = 2;
            ringCache.set(key, t);
        }
        return ringCache.get(key);
    }
    const ringSets = [[], []];
    for (let s = 0; s < 2; s++) for (let k = 0; k < 3; k++) {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 72, 1, true), new THREE.MeshBasicMaterial({ transparent: true, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false }));
        m.renderOrder = -9 + (2 - k); m.frustumCulled = false; m.visible = false;
        group.add(m); ringSets[s].push(m);
    }
    function placeRing(m, spec) {
        const [, , R, baseDeg, topDeg] = spec;
        const y0 = camBase + Math.tan(baseDeg * DEG) * R, y1 = camBase + Math.tan(topDeg * DEG) * R * 1.6;
        m.scale.set(R, y1 - y0, R); m.position.y = (y0 + y1) / 2;
    }
    let ringW = [-1, -1];
    function setRings(s, w) {
        if (ringW[s] === w) return; ringW[s] = w;
        const L = LOOKS[w];
        ringSets[s].forEach((m, k) => {
            const spec = L.ridges[k];
            m.visible = !!spec;
            if (!spec) return;
            m.material.map = ringTex(w, k); m.material.needsUpdate = true; placeRing(m, spec);
        });
    }

    // Deniz (Liman): kiyida beyaz kopuk -> turkuaz -> derin mavi; gunes parlamasi kipirdar.
    const seaU = { t: { value: 0 }, o: { value: 0 }, haze: { value: new THREE.Color() } };
    const sea = new THREE.Mesh(new THREE.RingGeometry(52, 210, 96, 4), new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, fog: false, uniforms: seaU,
        vertexShader: "varying vec2 vW; void main(){ vW = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
        fragmentShader: `uniform float t; uniform float o; uniform vec3 haze; varying vec2 vW;
            void main(){ float r = length(vW); float k = clamp((r-52.0)/150.0,0.0,1.0);
              vec3 c = mix(vec3(0.97,1.0,0.99), vec3(0.57,0.89,0.85), smoothstep(0.0,0.03,k));
              c = mix(c, vec3(0.33,0.80,0.81), smoothstep(0.03,0.14,k)); c = mix(c, vec3(0.22,0.60,0.78), smoothstep(0.14,0.5,k));
              float sp = sin(vW.x*1.7+t*1.3)*sin(vW.y*1.9-t*1.1)*sin((vW.x+vW.y)*0.6+t*0.7);
              c += vec3(1.0) * smoothstep(0.82,0.97,sp) * 0.35 * (1.0-k*0.6);
              float foam = 1.0 - smoothstep(0.0, 0.018 + 0.006*sin(vW.x*0.4+t*1.6), k);
              c = mix(c, vec3(1.0), foam*0.8); c = mix(c, haze, smoothstep(0.55,1.0,k)*0.7);
              gl_FragColor = vec4(c, o * smoothstep(0.0,0.004,k+0.002));
              #include <colorspace_fragment>
            }`,
    }));
    sea.rotation.x = -Math.PI / 2; sea.position.y = 0.04; sea.renderOrder = -5; sea.visible = false;
    group.add(sea);

    // Bulutlar: uc bant (uzak: kucuk, alcak, soluk, yavas; yakin: iri, yuksek, hizli). Sprite, isiksiz.
    const cloudTex = new Map();
    function cTex(w, v) {
        const key = w + ":" + v;
        if (!cloudTex.has(key)) { const t = new THREE.CanvasTexture(paintCloud(LOOKS[w].cloud, 11 + v * 7)); t.colorSpace = THREE.SRGBColorSpace; cloudTex.set(key, t); }
        return cloudTex.get(key);
    }
    const BANDS = [[3.3, 5.3, 10, 15, 0.85, 0.03], [7.2, 10.6, 16, 22, 0.95, 0.05], [13.5, 18.5, 22, 30, 1, 0.08]];
    const clouds = [];
    const cr = rng(3);
    for (let bi = 0; bi < 3; bi++) for (let i = 0; i < 6; i++) {
        const [e0, e1, w0, w1, alpha, spd] = BANDS[bi];
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, fog: false, opacity: alpha, toneMapped: false }));
        const wdt = w0 + (w1 - w0) * cr();
        s.scale.set(wdt, wdt * 0.5, 1);
        s.renderOrder = -8;
        s.userData = { az: -1.5 + (i + cr() * 0.7) * 0.55, el: (e0 + (e1 - e0) * cr()) * DEG, R: 165 - bi * 35, spd: spd * (0.7 + 0.6 * cr()), band: bi, i, a: alpha, v: i % 3 };
        group.add(s); clouds.push(s);
    }

    // Kuslar: iki kanatli kucuk siluet, kanat cirpar, gokte suzulur.
    const birdMat = new THREE.MeshBasicMaterial({ color: 0x4d5d80, side: THREE.DoubleSide, fog: false, transparent: true, opacity: 0.75 });
    const wingGeo = new THREE.PlaneGeometry(1.1, 0.22); wingGeo.translate(0.55, 0, 0);
    const birds = [];
    for (let i = 0; i < (small ? 3 : 5); i++) {
        const b = new THREE.Group();
        const l = new THREE.Mesh(wingGeo, birdMat), r = new THREE.Mesh(wingGeo, birdMat);
        r.scale.x = -1; b.add(l, r);
        b.userData = { l, r, ph: i * 1.7, sp: 3 + i * 0.6, y: 19 + (i % 3) * 3, z: -70 - i * 8, x: -60 + i * 25 };
        b.scale.setScalar(0.6 + (i % 2) * 0.2);
        group.add(b); birds.push(b);
    }

    // Ucusan kucukler: yaprak/kar/kivilcim (Points, ucuz).
    const MOTES = small ? 40 : 80;
    const mPos = new Float32Array(MOTES * 3), mVel = new Float32Array(MOTES * 3);
    const mr = rng(19);
    for (let i = 0; i < MOTES; i++) { mPos[i * 3] = (mr() - 0.5) * 34; mPos[i * 3 + 1] = mr() * 14; mPos[i * 3 + 2] = -14 + mr() * 30; mVel[i * 3] = 0.4 + mr() * 0.6; mVel[i * 3 + 1] = -0.3 - mr() * 0.5; mVel[i * 3 + 2] = (mr() - 0.5) * 0.4; }
    const mGeo = new THREE.BufferGeometry(); mGeo.setAttribute("position", new THREE.BufferAttribute(mPos, 3));
    const dotTex = new THREE.CanvasTexture(paintDot());
    const mMat = new THREE.PointsMaterial({ map: dotTex, size: 0.22, transparent: true, depthWrite: false, opacity: 0, color: 0xffc0d8 });
    const motes = new THREE.Points(mGeo, mMat); motes.frustumCulled = false; group.add(motes);
    const MOTE = { petal: [0xffb8d2, 0.24, 1, -0.35], snow: [0xffffff, 0.2, 0.25, -0.9], ember: [0xffa040, 0.16, 0.3, 0.7], leaf: [0x9ad06a, 0.2, 0.9, -0.4], "": [0xffffff, 0.1, 0, 0] };

    // Dekor: oyunun GLB'leri yuklenince kurulur; once usulden agaclar (yedek).
    const decorGroups = new Array(LOOKS.length).fill(null);
    let kit = null;
    const proto = {};
    function procedural(name) {
        if (proto[name]) return proto[name].clone();
        const g = new THREE.Group();
        const mat = (c, r = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: r, flatShading: true });
        if (name === "Pine" || name === "SnowPine") {
            const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 0.9, 6), mat(0x7a5232)); trunk.position.y = 0.45; g.add(trunk);
            const leaf = mat(name === "Pine" ? 0x3f8a3c : 0x3f7a62);
            for (let i = 0; i < 3; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.95 - i * 0.22, 1.3, 8), leaf); c.position.y = 1.2 + i * 0.62; g.add(c); }
            if (name === "SnowPine") for (let i = 0; i < 3; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.55 - i * 0.13, 0.55, 8), mat(0xf4f8ff, 0.6)); c.position.y = 1.62 + i * 0.62; g.add(c); }
        } else if (name === "Cactus") {
            const m = mat(0x5f9a48);
            const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 1.6, 4, 8), m); body.position.y = 1.1; g.add(body);
            for (const s of [-1, 1]) { const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.6, 4, 8), m); arm.position.set(s * 0.45, 1.25 + s * 0.15, 0); g.add(arm); const j = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.3, 4, 8), m); j.rotation.z = Math.PI / 2; j.position.set(s * 0.3, 0.95 + s * 0.15, 0); g.add(j); }
        } else if (name === "Bamboo") {
            const m = mat(0x7cbf4e, 0.6), lf = mat(0x5aa543);
            for (let i = 0; i < 5; i++) {
                const h = 2.6 + (i % 3) * 0.7, x = (i - 2) * 0.32, z = (i % 2) * 0.3;
                const st = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, h, 6), m); st.position.set(x, h / 2, z); st.rotation.z = (i - 2) * 0.05; g.add(st);
                const top = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 0), lf); top.position.set(x + (i - 2) * 0.08, h, z); top.scale.set(1, 0.6, 1); g.add(top);
            }
        } else { // yuvarlak agac (yedek)
            const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 1.2, 7), mat(0x8a5a33)); trunk.position.y = 0.6; g.add(trunk);
            const c = new THREE.Mesh(new THREE.IcosahedronGeometry(0.95, 1), mat(0x5aac44)); c.position.y = 1.8; g.add(c);
        }
        g.traverse((o) => { if (o.isMesh) { o.castShadow = !small; o.receiveShadow = false; } });
        proto[name] = g;
        return g.clone();
    }
    function piece(name) {
        if (kit && kit[name]) return kit[name].clone();
        return procedural(name);
    }
    function buildDecor(w) {
        const g = new THREE.Group();
        for (const [name, x, z, s, ry = 0] of DECOR[w]) {
            if (!kit && (name === "Bush" || name === "Fence" || name === "Basalt" || name === "House" || name === "Windmill" || name === "Lighthouse" || name === "Volcano")) continue;
            const o = piece(name);
            o.position.set(x, 0, z); o.rotation.y = ry || (x * 0.37); o.scale.setScalar(s); o.userData.s = s;
            g.add(o);
        }
        g.visible = false;
        group.add(g);
        return g;
    }
    function decorFor(w) { if (!decorGroups[w]) decorGroups[w] = buildDecor(w); return decorGroups[w]; }
    let decorShown = -1;
    function showDecor(w, gsap) {
        if (w === decorShown) return;
        const old = decorShown >= 0 ? decorGroups[decorShown] : null;
        decorShown = w;
        const g = decorFor(w);
        if (old && old !== g) {
            if (gsap) gsap.to(old.children.map((o) => o.scale), { x: 0.001, y: 0.001, z: 0.001, duration: 0.3, ease: "back.in(2)", onComplete: () => { old.visible = false; } });
            else old.visible = false;
        }
        g.visible = true;
        g.children.forEach((o, i) => {
            if (gsap) { gsap.killTweensOf(o.scale); o.scale.setScalar(0.001); gsap.to(o.scale, { x: o.userData.s, y: o.userData.s, z: o.userData.s, duration: 0.55, delay: 0.15 + i * 0.03, ease: "back.out(1.8)" }); }
            else o.scale.setScalar(o.userData.s);
        });
    }
    function setKit(gltfScene) {
        kit = {};
        for (const n of gltfScene.children) kit[n.name] = n;
        gltfScene.traverse((o) => { if (o.isMesh) { o.castShadow = !small; o.receiveShadow = false; } });
        for (let w = 0; w < decorGroups.length; w++) if (decorGroups[w]) { group.remove(decorGroups[w]); decorGroups[w] = null; }
        const cur = decorShown; decorShown = -1; showDecor(Math.max(cur, 0), null);
    }

    // ---------------------------------------------------------------- dunya renkleri ve kare guncellemesi
    const ca = new THREE.Color(), cb = new THREE.Color();
    let lastI = -1, cloudW = -1, moteKind = null, t = 0;
    function lerpHex(out, h1, h2, f) { return out.set(h1).lerp(cb.set(h2), f); }

    function update(dt, pos, gsap, camera) {
        t += dt;
        const n = LOOKS.length;
        const i = Math.min(Math.floor(pos), n - 2), f = smooth(0, 1, Math.min(Math.max(pos - i, 0), 1));
        const A = LOOKS[i], B = LOOKS[i + 1];
        if (i !== lastI) {
            lastI = i;
            for (let k = 0; k < 9; k++) { U.a.value[k].set(A.ramp[k]); U.b.value[k].set(B.ramp[k]); }
            setRings(0, i); setRings(1, i + 1);
        }
        U.f.value = f;
        for (let k = 0; k < 3; k++) {
            const a = ringSets[0][k], b = ringSets[1][k];
            a.material.opacity = 1 - f; b.material.opacity = f;
            a.visible = !!A.ridges[k] && f < 0.999; b.visible = !!B.ridges[k] && f > 0.001;
        }
        // deniz
        const seaO = (A.sea ? 1 - f : 0) + (B.sea ? f : 0);
        sea.visible = seaO > 0.01; seaU.o.value = seaO; seaU.t.value = t;
        // gosterilen dunya (yuvarlanmis): bulut dokusu, dekor, ucusanlar
        const shown = Math.round(pos);
        if (shown !== cloudW) {
            cloudW = shown;
            const L = LOOKS[shown];
            for (const s of clouds) { s.material.map = cTex(shown, s.userData.v); s.material.needsUpdate = true; s.visible = s.userData.i < L.bands[s.userData.band]; }
            for (const b of birds) b.visible = !!L.birds;
            showDecor(shown, gsap);
            const M = MOTE[L.motes];
            mMat.color.set(M[0]); mMat.size = M[1]; mMat.blending = L.motes === "ember" ? THREE.AdditiveBlending : THREE.NormalBlending; mMat.needsUpdate = true;
            moteKind = M;
        }
        // bulutlar kayar
        const spd = LOOKS[shown].speed;
        for (const s of clouds) {
            const u = s.userData;
            u.az += u.spd * spd * dt * 0.02;
            if (u.az > 1.9) u.az -= 3.8;
            const R = u.R, ce = Math.cos(u.el);
            s.position.set(Math.sin(u.az) * R * ce, camBase + Math.tan(u.el * 0.8) * R, -Math.cos(u.az) * R * ce);
        }
        // kuslar
        for (const b of birds) {
            if (!b.visible) continue;
            const u = b.userData;
            u.x += u.sp * dt; if (u.x > 70) u.x = -70;
            b.position.set(u.x, u.y + Math.sin(t * 0.7 + u.ph) * 1.2, u.z);
            const fl = Math.sin(t * 9 + u.ph) * 0.55;
            u.l.rotation.z = 0.35 + fl; u.r.rotation.z = -0.35 - fl;
            if (camera) b.quaternion.copy(camera.quaternion);
        }
        // ucusanlar
        if (moteKind) {
            const [, , op, vy] = moteKind;
            mMat.opacity += (op - mMat.opacity) * Math.min(1, dt * 2);
            if (mMat.opacity > 0.01) {
                for (let k = 0; k < MOTES; k++) {
                    const j = k * 3;
                    mPos[j] += (mVel[j] * 0.8 + Math.sin(t + k) * 0.3) * dt;
                    mPos[j + 1] += (vy + mVel[j + 1] * 0.3) * dt;
                    mPos[j + 2] += mVel[j + 2] * dt;
                    if (mPos[j] > 17) mPos[j] = -17;
                    if (mPos[j + 1] < 0) mPos[j + 1] = 14; else if (mPos[j + 1] > 14) mPos[j + 1] = 0;
                }
                mGeo.attributes.position.needsUpdate = true;
            }
        }
        return { haze: lerpHex(ca, A.haze, B.haze, f), groundA: A.ground, groundB: B.ground, sunA: A.sun, sunB: B.sun, skyTopA: A.ramp[8], skyTopB: B.ramp[8], f };
    }

    return { update, setKit, group };
}
