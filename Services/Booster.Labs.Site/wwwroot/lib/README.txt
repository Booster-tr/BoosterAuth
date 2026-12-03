Ucuncu taraf kutuphaneler (CDN YOK: CSP script-src 'self'). npm'den sabit surum; yalnizca gereken dosyalar.

three-0.170.0/   three@0.170.0 (MIT, LICENSE)  build/three.module.min.js, examples/jsm/loaders/GLTFLoader.js (esbuild ile
                 kucultuldu -> GLTFLoader.min.js), utils/BufferGeometryUtils.js, environments/RoomEnvironment.js,
                 geometries/RoundedBoxGeometry.js, postprocessing/{EffectComposer,RenderPass,Pass,ShaderPass,MaskPass,
                 UnrealBloomPass,OutputPass}.js, shaders/{CopyShader,LuminosityHighPassShader,OutputShader}.js (hepsi duz)
                 Degisiklik: importlar import map gerekmesin diye goreli yola ('./three.module.min.js') cevrildi.
cannon-es-0.20.0/ cannon-es@0.20.0 (MIT, LICENSE)  dist/cannon-es.js, esbuild ile kucultuldu (cannon-es.min.js); kod degismedi.
gsap-3.13.0/     gsap@3.13.0 (GreenSock Standard "no charge" lisansi, LICENSE.txt)  dist/gsap.min.js, dist/ScrollTrigger.min.js
                 (degistirilmedi; klasik betik, window.gsap / window.ScrollTrigger).

Fontlar (../fonts): Paytone One (oyunun yazi tipi) ve Lexend, @fontsource 5.3.0, SIL OFL 1.1 (lisanslar yaninda).
Model (../models/kit3.glb): Block Boosters oyununun kendi blok, top, sapan ve turbin modelleri; dokular webp 256 px,
geometri sadelestirildi ve nicemlendi (KHR_mesh_quantization).
