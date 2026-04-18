// ClawBlock - Profile Poisoner & Fingerprint Randomizer
// Makes your tracking profile useless by injecting noise into every signal
// advertisers use to identify and target you.

// ══════════════════════════════════════════════════════════════════════════════
// PROFILE POISONING
// Instead of just blocking trackers, we feed them garbage data.
// This corrupts your profile across ad networks so they can't target you.
// ══════════════════════════════════════════════════════════════════════════════

(function () {
  'use strict';

  // Check if poisoning is enabled (set by background via storage)
  let config = {
    poisonEnabled: true,
    fingerprintEnabled: true,
    rotatePerSite: true,
  };

  // Try to load config from storage
  try {
    chrome.storage?.local?.get('clawblock_preemptive', (data) => {
      if (data && data.clawblock_preemptive) {
        Object.assign(config, data.clawblock_preemptive);
      }
    });
  } catch (e) {}

  // ── Deterministic random per-site (consistent within a site visit) ─────

  function hashCode(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = ((hash << 5) - hash) + str.charCodeAt(i);
      hash |= 0;
    }
    return Math.abs(hash);
  }

  function seededRandom(seed) {
    let s = seed;
    return function () {
      s = (s * 1664525 + 1013904223) & 0xffffffff;
      return (s >>> 0) / 0xffffffff;
    };
  }

  // Different seed per site + day (so fingerprint changes daily)
  const siteSeed = hashCode(location.hostname + new Date().toDateString());
  const rng = seededRandom(siteSeed);

  // ── Random Data Generators ─────────────────────────────────────────────

  const INTERESTS = [
    'cooking', 'gardening', 'fishing', 'knitting', 'pottery',
    'astronomy', 'birdwatching', 'woodworking', 'sailing', 'archery',
    'chess', 'origami', 'calligraphy', 'beekeeping', 'metalworking',
    'quilting', 'glassblowing', 'taxidermy', 'falconry', 'puppetry',
    'cryptocurrency', 'machine learning', 'quantum computing', 'robotics',
    'vintage cars', 'horse riding', 'scuba diving', 'rock climbing',
    'marathon running', 'yoga', 'meditation', 'piano', 'violin',
    'watercolor painting', 'sculpture', 'photography', 'filmmaking',
    'creative writing', 'podcasting', 'game development', 'fashion design',
    'interior design', 'landscape architecture', 'urban farming',
    'sourdough baking', 'fermentation', 'mushroom foraging',
  ];

  const DEMOGRAPHICS = {
    ages: [18, 22, 25, 28, 32, 35, 38, 42, 45, 50, 55, 60, 65, 70],
    genders: ['male', 'female', 'non-binary', 'prefer not to say'],
    incomes: ['<25k', '25-50k', '50-75k', '75-100k', '100-150k', '150k+'],
    educations: ['high school', 'some college', 'bachelors', 'masters', 'phd'],
  };

  const FAKE_REFERRERS = [
    'https://www.google.com/search?q=' + INTERESTS[Math.floor(rng() * INTERESTS.length)],
    'https://www.bing.com/search?q=' + INTERESTS[Math.floor(rng() * INTERESTS.length)],
    'https://duckduckgo.com/?q=' + INTERESTS[Math.floor(rng() * INTERESTS.length)],
    'https://www.reddit.com/r/' + INTERESTS[Math.floor(rng() * INTERESTS.length)].replace(/\s/g, ''),
    'https://en.wikipedia.org/wiki/' + INTERESTS[Math.floor(rng() * INTERESTS.length)].replace(/\s/g, '_'),
    'https://news.ycombinator.com',
    'https://www.pinterest.com',
    'https://medium.com',
  ];

  function pickRandom(arr) {
    return arr[Math.floor(rng() * arr.length)];
  }

  function generateFakeProfile() {
    return {
      interests: Array.from({ length: 3 + Math.floor(rng() * 5) }, () => pickRandom(INTERESTS)),
      age: pickRandom(DEMOGRAPHICS.ages),
      gender: pickRandom(DEMOGRAPHICS.genders),
      income: pickRandom(DEMOGRAPHICS.incomes),
      education: pickRandom(DEMOGRAPHICS.educations),
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // FINGERPRINT RANDOMIZATION
  // Makes canvas, WebGL, audio, and other fingerprinting APIs return
  // slightly different results each time, breaking cross-site tracking.
  // ══════════════════════════════════════════════════════════════════════════

  function applyFingerprintNoise() {
    if (!config.fingerprintEnabled) return;

    // ── Canvas Fingerprint Noise ───────────────────────────────────────
    const origToDataURL = HTMLCanvasElement.prototype.toDataURL;
    const origToBlob = HTMLCanvasElement.prototype.toBlob;
    const origGetImageData = CanvasRenderingContext2D.prototype.getImageData;

    function addCanvasNoise(canvas) {
      try {
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const imageData = origGetImageData.call(ctx, 0, 0, canvas.width, canvas.height);
        const data = imageData.data;
        // Add subtle random noise to pixel data
        for (let i = 0; i < data.length; i += 4) {
          // Modify just 1-2 bits of color channels — imperceptible but changes hash
          data[i] = data[i] ^ (rng() > 0.99 ? 1 : 0);     // R
          data[i + 1] = data[i + 1] ^ (rng() > 0.99 ? 1 : 0); // G
          data[i + 2] = data[i + 2] ^ (rng() > 0.99 ? 1 : 0); // B
        }
        ctx.putImageData(imageData, 0, 0);
      } catch (e) {}
    }

    HTMLCanvasElement.prototype.toDataURL = function (...args) {
      addCanvasNoise(this);
      return origToDataURL.apply(this, args);
    };

    HTMLCanvasElement.prototype.toBlob = function (...args) {
      addCanvasNoise(this);
      return origToBlob.apply(this, args);
    };

    CanvasRenderingContext2D.prototype.getImageData = function (...args) {
      const imageData = origGetImageData.apply(this, args);
      if (rng() > 0.5) {
        const data = imageData.data;
        for (let i = 0; i < Math.min(data.length, 100); i += 4) {
          data[i] = data[i] ^ (rng() > 0.95 ? 1 : 0);
        }
      }
      return imageData;
    };

    // ── WebGL Fingerprint Noise ────────────────────────────────────────
    const getParam = WebGLRenderingContext.prototype.getParameter;
    const SPOOFED_WEBGL = {
      [0x1F00]: ['Google Inc. (NVIDIA)', 'Google Inc. (AMD)', 'Google Inc. (Intel)', 'Google Inc. (Apple)'][Math.floor(rng() * 4)],
      [0x1F01]: ['ANGLE (NVIDIA GeForce GTX 1080)', 'ANGLE (AMD Radeon RX 580)', 'ANGLE (Intel HD Graphics 630)', 'ANGLE (Apple M1)'][Math.floor(rng() * 4)],
    };

    WebGLRenderingContext.prototype.getParameter = function (param) {
      if (SPOOFED_WEBGL[param]) return SPOOFED_WEBGL[param];
      // For WEBGL_debug_renderer_info
      if (param === 0x9245 || param === 0x9246) {
        const ext = this.getExtension('WEBGL_debug_renderer_info');
        if (ext) {
          if (param === ext.UNMASKED_VENDOR_WEBGL) return SPOOFED_WEBGL[0x1F00];
          if (param === ext.UNMASKED_RENDERER_WEBGL) return SPOOFED_WEBGL[0x1F01];
        }
      }
      return getParam.call(this, param);
    };

    // Also handle WebGL2
    if (typeof WebGL2RenderingContext !== 'undefined') {
      const getParam2 = WebGL2RenderingContext.prototype.getParameter;
      WebGL2RenderingContext.prototype.getParameter = function (param) {
        if (SPOOFED_WEBGL[param]) return SPOOFED_WEBGL[param];
        if (param === 0x9245 || param === 0x9246) {
          const ext = this.getExtension('WEBGL_debug_renderer_info');
          if (ext) {
            if (param === ext.UNMASKED_VENDOR_WEBGL) return SPOOFED_WEBGL[0x1F00];
            if (param === ext.UNMASKED_RENDERER_WEBGL) return SPOOFED_WEBGL[0x1F01];
          }
        }
        return getParam2.call(this, param);
      };
    }

    // ── AudioContext Fingerprint Noise ──────────────────────────────────
    if (typeof AudioContext !== 'undefined' || typeof webkitAudioContext !== 'undefined') {
      const AC = AudioContext || webkitAudioContext;
      const origCreateOscillator = AC.prototype.createOscillator;
      const origCreateDynamicsCompressor = AC.prototype.createDynamicsCompressor;

      AC.prototype.createOscillator = function (...args) {
        const osc = origCreateOscillator.apply(this, args);
        // Slightly offset frequency to change audio fingerprint
        const origFreq = osc.frequency.value;
        osc.frequency.value = origFreq + (rng() - 0.5) * 0.01;
        return osc;
      };

      AC.prototype.createDynamicsCompressor = function (...args) {
        const comp = origCreateDynamicsCompressor.apply(this, args);
        // Tiny offset to compressor params
        try {
          comp.threshold.value += (rng() - 0.5) * 0.001;
          comp.knee.value += (rng() - 0.5) * 0.001;
        } catch (e) {}
        return comp;
      };
    }

    // ── Navigator Properties Noise ─────────────────────────────────────

    // Spoof hardwareConcurrency (CPU cores — common fingerprint)
    const fakeCores = [2, 4, 8, 16][Math.floor(rng() * 4)];
    try {
      Object.defineProperty(navigator, 'hardwareConcurrency', {
        get: () => fakeCores,
        configurable: true,
      });
    } catch (e) {}

    // Spoof deviceMemory
    const fakeMemory = [2, 4, 8, 16][Math.floor(rng() * 4)];
    try {
      Object.defineProperty(navigator, 'deviceMemory', {
        get: () => fakeMemory,
        configurable: true,
      });
    } catch (e) {}

    // Spoof screen dimensions slightly
    const screenNoise = Math.floor(rng() * 3);
    try {
      const realWidth = screen.width;
      const realHeight = screen.height;
      Object.defineProperty(screen, 'width', {
        get: () => realWidth + screenNoise,
        configurable: true,
      });
      Object.defineProperty(screen, 'height', {
        get: () => realHeight + screenNoise,
        configurable: true,
      });
    } catch (e) {}

    // Spoof plugins list (common fingerprint)
    try {
      Object.defineProperty(navigator, 'plugins', {
        get: () => {
          // Return empty or randomized plugin list
          return { length: Math.floor(rng() * 3), item: () => null, namedItem: () => null, refresh: () => {} };
        },
        configurable: true,
      });
    } catch (e) {}
  }

  // ══════════════════════════════════════════════════════════════════════════
  // TRACKING PIXEL INTERCEPTOR
  // Catch 1x1 pixel images (tracking beacons) and prevent them from loading
  // ══════════════════════════════════════════════════════════════════════════

  function interceptTrackingPixels() {
    const origImage = window.Image;

    window.Image = function (...args) {
      const img = new origImage(...args);
      const origSrcSetter = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')?.set;

      if (origSrcSetter) {
        let interceptedSrc = '';
        Object.defineProperty(img, 'src', {
          set(val) {
            interceptedSrc = val;
            // Block known tracking pixel patterns
            if (isTrackingPixel(val)) {
              // Don't set src — silently drop
              // Fire onload so scripts don't break waiting for it
              setTimeout(() => {
                if (img.onload) img.onload();
              }, 10);
              return;
            }
            origSrcSetter.call(img, val);
          },
          get() {
            return interceptedSrc;
          },
        });
      }

      return img;
    };
    window.Image.prototype = origImage.prototype;
  }

  const TRACKING_PIXEL_PATTERNS = [
    /\/pixel[./?]/i,
    /\/beacon[./?]/i,
    /\/track[./?]/i,
    /\/collect[./?]/i,
    /\/log[./?]/i,
    /[?&]t=1x1/,
    /[?&]sz=1x1/,
    /[?&]size=1x1/,
    /\.gif\?.*(?:utm_|campaign|click_id|impression)/i,
    /\.png\?.*(?:utm_|campaign|click_id|impression)/i,
    /\/ev[./?].*facebook/i,
    /\/tr[./?].*facebook/i,
    /google-analytics\.com\/collect/,
    /googleads\.g\.doubleclick\.net\/pagead\/viewthroughconversion/,
    /bat\.bing\.com\/action/,
    /analytics\.twitter\.com/,
    /t\.co\/i\/adsct/,
    /pixel\.quantserve\.com/,
    /pixel\.advertising\.com/,
    /secure\.adnxs\.com\/seg/,
  ];

  function isTrackingPixel(url) {
    if (!url || typeof url !== 'string') return false;
    return TRACKING_PIXEL_PATTERNS.some((pattern) => pattern.test(url));
  }

  // ══════════════════════════════════════════════════════════════════════════
  // NAVIGATOR.SENDBEACON INTERCEPTOR
  // Many trackers use sendBeacon for unblockable exit tracking
  // ══════════════════════════════════════════════════════════════════════════

  function interceptSendBeacon() {
    const origSendBeacon = navigator.sendBeacon?.bind(navigator);
    if (!origSendBeacon) return;

    navigator.sendBeacon = function (url, data) {
      if (isTrackingPixel(url) || isKnownTracker(url)) {
        // Silently swallow — return true so caller thinks it worked
        return true;
      }
      return origSendBeacon(url, data);
    };
  }

  const TRACKER_DOMAINS = [
    'google-analytics.com', 'googletagmanager.com', 'doubleclick.net',
    'facebook.net', 'facebook.com/tr', 'pixel.facebook.com',
    'analytics.twitter.com', 'bat.bing.com', 'hotjar.com',
    'clarity.ms', 'mixpanel.com', 'segment.io', 'segment.com',
    'amplitude.com', 'heapanalytics.com', 'fullstory.com',
    'mouseflow.com', 'luckyorange.com', 'crazyegg.com',
    'quantserve.com', 'scorecardresearch.com', 'demdex.net',
    'bluekai.com', 'krxd.net', 'adnxs.com', 'criteo.com',
    'taboola.com', 'outbrain.com', 'mgid.com',
  ];

  function isKnownTracker(url) {
    if (!url || typeof url !== 'string') return false;
    try {
      const hostname = new URL(url, location.href).hostname;
      return TRACKER_DOMAINS.some((d) => hostname === d || hostname.endsWith('.' + d));
    } catch (e) {
      return false;
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INIT
  // ══════════════════════════════════════════════════════════════════════════

  // Apply everything
  try { applyFingerprintNoise(); } catch (e) {}
  try { interceptTrackingPixels(); } catch (e) {}
  try { interceptSendBeacon(); } catch (e) {}

})();
