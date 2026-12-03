/* Block Boosters site — ilerlemeli zenginlestirme. JS kapaliysa site tam calisir (3D'siz duz sayfa). */
(function () {
    "use strict";
    var root = document.documentElement;
    root.classList.remove("no-js");
    var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Mobil menu
    var header = document.querySelector("[data-header]");
    var burger = document.querySelector("[data-burger]");
    var menu = document.querySelector("[data-mobile]");
    if (header && burger && menu) {
        var setOpen = function (open) {
            header.classList.toggle("open", open);
            burger.setAttribute("aria-expanded", open ? "true" : "false");
            menu.hidden = !open;
        };
        burger.addEventListener("click", function () { setOpen(!header.classList.contains("open")); });
        menu.addEventListener("click", function (e) { if (e.target.closest("a")) setOpen(false); });
    }

    // Ana sayfada saydam ust bar: kaydirinca zemin kazanir.
    var story = document.querySelector("[data-story]");
    if (header && document.body.classList.contains("is-home")) {
        var ticking = false;
        var onScroll = function () {
            if (ticking) return;
            ticking = true;
            requestAnimationFrame(function () {
                ticking = false;
                // Kahramandan sonra buzlu zemin: sahne ustunden akan paneller menunun arkasinda karismasin.
                var solid = window.scrollY > 40;
                header.classList.toggle("scrolled", solid);
            });
        };
        window.addEventListener("scroll", onScroll, { passive: true });
        onScroll();
    }

    // Kaydirmali 3D sahne: uygun cihazda, sayfa yuklendikten sonra ertelenerek yuklenir (poster hemen gorunur).
    // Hareket azaltma / veri tasarrufu / cok zayif cihaz / WebGL yok -> "no-3d": duraklar duz bolum olur.
    if (!story) return;
    var nav = navigator, conn = nav.connection || {};
    var lowEnd = (nav.hardwareConcurrency && nav.hardwareConcurrency < 3) || (nav.deviceMemory && nav.deviceMemory < 2) || conn.saveData;
    var webgl = (function () {
        try { var c = document.createElement("canvas"); return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl"))); }
        catch (e) { return false; }
    })();
    var fallback = function (why) {
        root.classList.remove("has-3d");
        root.classList.add("no-3d");
        if (why && window.console) console.warn("3D sahne kapali:", why);
    };
    if (reduced || lowEnd || !webgl) { fallback(reduced ? "" : lowEnd ? "dusuk cihaz" : "WebGL yok"); return; }
    root.classList.add("has-3d");

    var script = function (src) {
        return new Promise(function (ok, fail) {
            var s = document.createElement("script");
            s.src = src; s.onload = ok; s.onerror = fail;
            document.head.appendChild(s);
        });
    };
    var load = function () {
        script("/lib/gsap-3.13.0/gsap.min.js")
            .then(function () { return script("/lib/gsap-3.13.0/ScrollTrigger.min.js"); })
            .then(function () { window.gsap.registerPlugin(window.ScrollTrigger); return import(story.getAttribute("data-module")); })
            .then(function (m) { return m.start(story); })
            .catch(function (e) { fallback(e); });
    };
    var later = function () { ("requestIdleCallback" in window) ? requestIdleCallback(load, { timeout: 1200 }) : setTimeout(load, 200); };
    if (document.readyState === "complete") later(); else window.addEventListener("load", later);
})();
