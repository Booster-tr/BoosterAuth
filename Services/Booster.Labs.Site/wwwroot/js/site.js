/* Boosters Labs / Block Boosters site — ilerlemeli zenginlestirme. JS kapaliysa site tam calisir. */
(function () {
    "use strict";
    var root = document.documentElement;
    root.classList.remove("no-js");
    var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var finePointer = window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches;

    // Mobil menu
    var header = document.querySelector("[data-header]");
    var burger = document.querySelector("[data-burger]");
    var menu = document.querySelector("[data-mobile]");
    if (header && burger && menu) {
        burger.addEventListener("click", function () {
            var open = header.classList.toggle("open");
            burger.setAttribute("aria-expanded", open ? "true" : "false");
            menu.hidden = !open;
        });
        menu.addEventListener("click", function (e) {
            if (e.target.closest("a")) {
                header.classList.remove("open");
                burger.setAttribute("aria-expanded", "false");
                menu.hidden = true;
            }
        });
    }

    // Kahraman ustundeki saydam baslik: kaydirinca beyazlasir ve logo gorunur.
    // Kaydirmaya bagli isler tek rAF'te toplanir (parallax dahil); pasif dinleyici, layout okumasi az.
    var floaties = reduced ? [] : Array.prototype.slice.call(document.querySelectorAll(".floaty[data-depth]"));
    var ticking = false;
    function onScroll() {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(function () {
            ticking = false;
            var y = window.scrollY || window.pageYOffset;
            if (header && header.classList.contains("top-over")) header.classList.toggle("scrolled", y > 40);
            var vh = window.innerHeight;
            for (var i = 0; i < floaties.length; i++) {
                var el = floaties[i], r = el.parentNode.getBoundingClientRect();
                if (r.bottom < 0 || r.top > vh) continue;
                var d = parseFloat(el.getAttribute("data-depth")) || 0;
                var off = (r.top + r.height / 2 - vh / 2) * d;
                el.style.transform = "translate3d(0," + off.toFixed(1) + "px,0) rotate(" + (off * 0.08).toFixed(1) + "deg)";
            }
        });
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    // Kartlara 2.5D egim (yalnizca fare; dokunmatikte ve azaltilmis hareket tercihinde yok).
    if (finePointer && !reduced) {
        document.querySelectorAll("[data-tilt]").forEach(function (el) {
            el.addEventListener("pointermove", function (e) {
                var r = el.getBoundingClientRect();
                var x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
                el.style.transform = "perspective(800px) rotateY(" + (x * 12).toFixed(2) + "deg) rotateX(" + (-y * 10).toFixed(2) + "deg) translateZ(0)";
            });
            el.addEventListener("pointerleave", function () { el.style.transform = ""; });
        });
    }

    // 3D kahraman sahnesi: yalnizca uygun cihazda, sayfa yuklendikten sonra ertelenerek yuklenir.
    // Dusuk cihaz / veri tasarrufu / azaltilmis hareket / WebGL yok -> poster gorseli kalir.
    var hero = document.querySelector("[data-hero]");
    if (hero) {
        var nav = navigator, conn = nav.connection || {};
        var lowEnd = (nav.hardwareConcurrency && nav.hardwareConcurrency < 4) || (nav.deviceMemory && nav.deviceMemory < 3) || conn.saveData;
        var webgl = (function () {
            try { var c = document.createElement("canvas"); return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl"))); }
            catch (e) { return false; }
        })();
        if (!reduced && !lowEnd && webgl) {
            var load = function () {
                import(hero.getAttribute("data-module")).then(function (m) { m.start(hero); })
                    .catch(function (e) { if (window.console) console.warn("3D sahne yuklenemedi", e); });
            };
            var later = function () { ("requestIdleCallback" in window) ? requestIdleCallback(load, { timeout: 1500 }) : setTimeout(load, 300); };
            if (document.readyState === "complete") later(); else window.addEventListener("load", later);
        }
    }

    // Reveal (IntersectionObserver). Desteklenmiyorsa hepsini gorunur yap.
    var items = document.querySelectorAll(".reveal");
    if (!("IntersectionObserver" in window) || !items.length) {
        items.forEach(function (el) { el.classList.add("in"); });
        return;
    }
    var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
            if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); }
        });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    items.forEach(function (el) { io.observe(el); });

    // Emniyet: 2.5 sn sonra ekranda/ustunde kalip acilmamis olanlari ac (gec yuklenen icerik).
    // Asagidakiler kaydirildikca acilsin diye dokunulmaz (giris animasyonu korunur).
    setTimeout(function () {
        var limit = window.innerHeight * 1.1;
        document.querySelectorAll(".reveal:not(.in)").forEach(function (el) {
            if (el.getBoundingClientRect().top < limit) el.classList.add("in");
        });
    }, 2500);
})();
