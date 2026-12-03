/* Block Boosters site — ilerlemeli zenginlestirme. JS kapaliysa site tam calisir. */
(function () {
    "use strict";
    document.documentElement.classList.remove("no-js");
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
    if (header && document.body.classList.contains("is-home")) {
        var ticking = false;
        var onScroll = function () {
            if (ticking) return;
            ticking = true;
            requestAnimationFrame(function () { ticking = false; header.classList.toggle("scrolled", window.scrollY > 40); });
        };
        window.addEventListener("scroll", onScroll, { passive: true });
        onScroll();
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
                import(hero.getAttribute("data-module")).then(function (m) { return m.start(hero); })
                    .catch(function (e) { if (window.console) console.warn("3D sahne yuklenemedi", e); });
            };
            var later = function () { ("requestIdleCallback" in window) ? requestIdleCallback(load, { timeout: 1500 }) : setTimeout(load, 300); };
            if (document.readyState === "complete") later(); else window.addEventListener("load", later);
        }
    }
})();
