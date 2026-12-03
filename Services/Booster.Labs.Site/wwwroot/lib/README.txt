Ucuncu taraf kutuphaneler (CDN YOK: CSP script-src 'self'). npm'den sabit surum; yalnizca gereken ES modul dosyalari.

three-0.170.0/   three@0.170.0 (MIT, LICENSE)  build/three.module.min.js, examples/jsm/loaders/GLTFLoader.js,
                 examples/jsm/utils/BufferGeometryUtils.js, environments/RoomEnvironment.js, geometries/RoundedBoxGeometry.js,
                 postprocessing/{EffectComposer,RenderPass,Pass,ShaderPass,MaskPass,UnrealBloomPass,OutputPass}.js,
                 shaders/{CopyShader,LuminosityHighPassShader,OutputShader}.js (hepsi bu klasorde duz)
                 Degisiklik: GLTFLoader ve BufferGeometryUtils icindeki 'three', '../utils/...' ve '../shaders/...' importlari
                 import map gerekmesin diye goreli yola ('./three.module.min.js', './BufferGeometryUtils.js') cevrildi.
cannon-es-0.20.0/ cannon-es@0.20.0 (MIT, LICENSE)  dist/cannon-es.js (degistirilmedi)

Fontlar (../fonts): Paytone One (oyunun yazi tipi) ve Lexend, @fontsource 5.3.0, SIL OFL 1.1 (lisanslar yaninda).
Modeller (../models/kit.glb: cam kup, masa, top) ve gorseller (../img/bb): Block Boosters oyununun kendi varliklari; dokular 256 px webp.
