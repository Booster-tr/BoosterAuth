Ucuncu taraf kutuphaneler (CDN YOK: CSP script-src 'self'). npm'den sabit surum; yalnizca gereken dosyalar.

three-0.170.0/   three@0.170.0 (MIT, LICENSE)  build/three.module.min.js, examples/jsm/loaders/GLTFLoader.js (esbuild ile
                 kucultuldu -> GLTFLoader.min.js), utils/BufferGeometryUtils.js, environments/RoomEnvironment.js,
                 geometries/RoundedBoxGeometry.js, postprocessing/{EffectComposer,RenderPass,Pass,ShaderPass,MaskPass,
                 UnrealBloomPass,OutputPass}.js, shaders/{CopyShader,LuminosityHighPassShader,OutputShader}.js (hepsi duz)
                 Degisiklik: importlar import map gerekmesin diye goreli yola ('./three.module.min.js') cevrildi.
cannon-es-0.20.0/ cannon-es@0.20.0 (MIT, LICENSE)  dist/cannon-es.js, esbuild ile kucultuldu (cannon-es.min.js); kod degismedi.
meshoptimizer-0.22.0/ meshoptimizer@0.22.0 (MIT, LICENSE.md)  meshopt_decoder.module.js (degistirilmedi): sikistirilmis modelleri
                 cozer (WebAssembly; CSP script-src icinde yalnizca wasm-unsafe-eval).
gsap-3.13.0/     gsap@3.13.0 (GreenSock Standard "no charge" lisansi, LICENSE.txt)  dist/gsap.min.js, dist/ScrollTrigger.min.js
                 (degistirilmedi; klasik betik, window.gsap / window.ScrollTrigger).

Fontlar (../fonts): Paytone One (oyunun yazi tipi) ve Lexend, @fontsource 5.3.0, SIL OFL 1.1 (lisanslar yaninda).
Modeller (../models): kit4.glb = oyunun blok, top, sapan ve turbin modelleri (dokular webp 256 px); decor4.glb = oyunun dunya
dekorlari (agaclar, yel degirmeni, ev, cit, palmiye, fener, volkan...; dokular webp 128 px). Ikisi de sadelestirildi ve
EXT_meshopt_compression ile sikistirildi.
