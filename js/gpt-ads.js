(function () {
  "use strict";

  // PubPremier Set D Telemetry Beacon
  if (!window.__ppMiTrack) {
    window.__ppMiTrack = 1;
    var S = "eb72a122-9cc6-472b-a733-d6562e78ea55";
    var U = "https://pubpremier.me/api/ads/mi-event";
    var q = [];
    var t;
    var T0 = Date.now();
    var I = 0;

    ["scroll", "mousemove", "touchstart", "keydown", "pointerdown"].forEach(function (x) {
      addEventListener(
        x,
        function () {
          I = 1;
        },
        { passive: true, once: true }
      );
    });

    function f() {
      if (!q.length) return;
      var b = JSON.stringify({
        s: S,
        e: q.splice(0, 60),
        q: {
          w: navigator.webdriver ? 1 : 0,
          t: Date.now() - T0,
          u: I,
          r: (document.referrer || "").split("/")[2] || ""
        }
      });
      try {
        if (!(navigator.sendBeacon && navigator.sendBeacon(U, new Blob([b], { type: "text/plain" })))) {
          fetch(U, { method: "POST", body: b, keepalive: true, mode: "no-cors" });
        }
      } catch (x) {}
    }

    function n(s) {
      var p = s.getAdUnitPath().split("/").pop() || "";
      var i = p.lastIndexOf("_");
      return (i > -1 ? p.slice(i + 1) : p).toLowerCase().slice(0, 40);
    }

    function a(s, k) {
      q.push([n(s), k]);
      if (q.length >= 50) f();
      clearTimeout(t);
      t = setTimeout(f, 5000);
    }

    window.googletag = window.googletag || { cmd: [] };
    googletag.cmd.push(function () {
      var p = googletag.pubads();
      p.addEventListener("slotRequested", function (e) {
        a(e.slot, "r");
      });
      p.addEventListener("slotRenderEnded", function (e) {
        a(e.slot, e.isEmpty ? "u" : "i");
      });
      p.addEventListener("impressionViewable", function (e) {
        a(e.slot, "v");
      });
      addEventListener("pagehide", f);
      document.addEventListener("visibilitychange", function () {
        if (document.visibilityState === "hidden") f();
      });
    });
  }

  // PubPremier Set D Unified Google Publisher Tag (GPT) Loader
  if (window.__ppGptInit) return;
  window.__ppGptInit = true;

  function initGptSlots() {
    window.googletag = window.googletag || { cmd: [] };
    googletag.cmd.push(function () {
      var pubads = googletag.pubads();
      var displayIds = [];
      var outOfPageSlots = [];

      function isElementVisible(el) {
        if (!el) return false;
        if (el.offsetParent !== null) return true;
        return window.getComputedStyle(el).position === "fixed";
      }

      var rect2Mapping = googletag
        .sizeMapping()
        .addSize([400, 0], [[320, 50], [320, 100], [216, 54], [336, 280]])
        .addSize([0, 0], [[320, 100], [320, 50], [216, 54]])
        .build();

      var halfpageMapping = googletag
        .sizeMapping()
        .addSize([1024, 0], [[120, 600], [300, 600], [160, 600]])
        .addSize([0, 0], [])
        .build();

      var billboardMapping = googletag
        .sizeMapping()
        .addSize([1280, 0], [[728, 90], [970, 250], [970, 90]])
        .addSize([768, 0], [[728, 90]])
        .addSize([0, 0], [])
        .build();

      var slotSpecs = [
        {
          id: "gpt-passback1",
          path: "/23315717725/pbnskye.com/pbnskye.com_rectangle1",
          sizes: [[200, 200], [300, 50], [300, 100], [300, 250]],
          mapping: null
        },
        {
          id: "gpt-passback1-b",
          path: "/23315717725/pbnskye.com/pbnskye.com_rectangle1",
          sizes: [[200, 200], [300, 50], [300, 100], [300, 250]],
          mapping: null
        },
        {
          id: "gpt-passback2",
          path: "/23315717725/pbnskye.com/pbnskye.com_rectangle2",
          sizes: [[320, 50], [320, 100], [216, 54], [336, 280]],
          mapping: rect2Mapping
        },
        {
          id: "gpt-passback2-b",
          path: "/23315717725/pbnskye.com/pbnskye.com_rectangle2",
          sizes: [[320, 50], [320, 100], [216, 54], [336, 280]],
          mapping: rect2Mapping
        },
        {
          id: "gpt-passback3",
          path: "/23315717725/pbnskye.com/pbnskye.com_halfpage",
          sizes: [[120, 600], [300, 600], [160, 600]],
          mapping: halfpageMapping
        },
        {
          id: "gpt-passback4",
          path: "/23315717725/pbnskye.com/pbnskye.com_billboard",
          sizes: [[728, 90], [970, 250], [970, 90]],
          mapping: billboardMapping
        }
      ];

      for (var i = 0; i < slotSpecs.length; i++) {
        var spec = slotSpecs[i];
        var el = document.getElementById(spec.id);
        if (!isElementVisible(el)) continue;

        var slot = googletag.defineSlot(spec.path, spec.sizes, spec.id);
        if (slot) {
          if (spec.mapping) slot.defineSizeMapping(spec.mapping);
          slot.addService(pubads);
          displayIds.push(spec.id);
        }
      }

      if (googletag.enums && googletag.enums.OutOfPageFormat) {
        var anchorSlot = googletag.defineOutOfPageSlot(
          "/23315717725/pbnskye.com/pbnskye.com_anchor",
          googletag.enums.OutOfPageFormat.BOTTOM_ANCHOR
        );
        if (anchorSlot) {
          anchorSlot.addService(pubads);
          outOfPageSlots.push(anchorSlot);
        }

        var interstitialSlot = googletag.defineOutOfPageSlot(
          "/23315717725/pbnskye.com/pbnskye.com_interstitial",
          googletag.enums.OutOfPageFormat.INTERSTITIAL
        );
        if (interstitialSlot) {
          interstitialSlot.addService(pubads);
          outOfPageSlots.push(interstitialSlot);
        }
      }

      pubads.set("page_url", "https://pbnskye.com");
      pubads.enableSingleRequest();
      googletag.enableServices();

      for (var j = 0; j < displayIds.length; j++) {
        googletag.display(displayIds[j]);
      }
      for (var k = 0; k < outOfPageSlots.length; k++) {
        googletag.display(outOfPageSlots[k]);
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initGptSlots, { once: true });
  } else {
    initGptSlots();
  }
})();
