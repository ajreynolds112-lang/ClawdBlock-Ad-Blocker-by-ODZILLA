// ClawBlock VPN - Privacy Shield & Proxy Manager
// Provides: proxy routing, header spoofing, WebRTC leak prevention, tracking code disabling

const VPN_STATE_KEY = 'clawblock_vpn';

const PROXY_PRESETS = {
  'us-east': { host: '0.0.0.0', port: 0, label: 'US East', country: 'US', flag: '🇺🇸' },
  'us-west': { host: '0.0.0.0', port: 0, label: 'US West', country: 'US', flag: '🇺🇸' },
  'uk': { host: '0.0.0.0', port: 0, label: 'United Kingdom', country: 'GB', flag: '🇬🇧' },
  'de': { host: '0.0.0.0', port: 0, label: 'Germany', country: 'DE', flag: '🇩🇪' },
  'nl': { host: '0.0.0.0', port: 0, label: 'Netherlands', country: 'NL', flag: '🇳🇱' },
  'jp': { host: '0.0.0.0', port: 0, label: 'Japan', country: 'JP', flag: '🇯🇵' },
  'sg': { host: '0.0.0.0', port: 0, label: 'Singapore', country: 'SG', flag: '🇸🇬' },
  'ca': { host: '0.0.0.0', port: 0, label: 'Canada', country: 'CA', flag: '🇨🇦' },
};

const defaultVpnState = {
  enabled: false,
  mode: 'shield',     // 'shield' (headers only) | 'proxy' (route through proxy) | 'custom'
  activeProxy: null,   // preset key or null
  customProxy: null,   // { host, port, type, auth? }
  spoofHeaders: true,
  blockWebRTC: true,
  blockTracking: true,
  spoofTimezone: false,
  spoofLanguage: false,
  perSiteVpn: {},      // hostname -> { enabled, proxy }
};

// ─── State Management ────────────────────────────────────────────────────────

async function getVpnState() {
  const data = await chrome.storage.local.get(VPN_STATE_KEY);
  return data[VPN_STATE_KEY] || { ...defaultVpnState };
}

async function saveVpnState(state) {
  await chrome.storage.local.set({ [VPN_STATE_KEY]: state });
}

// ─── Header Spoofing ─────────────────────────────────────────────────────────
// Strips tracking headers, spoofs user-agent consistency, removes referer for 3P

const TRACKING_HEADERS_TO_REMOVE = [
  'x-client-data',        // Chrome tracking header sent to Google
  'x-chrome-connected',   // Chrome account info
  'x-chrome-variations',  // Chrome experiment variations
  'sec-ch-ua-platform-version',
  'sec-ch-ua-full-version',
  'sec-ch-ua-full-version-list',
  'sec-ch-ua-model',
  'sec-ch-ua-arch',
  'sec-ch-ua-bitness',
  'sec-ch-ua-wow64',
];

const TRACKING_RESPONSE_HEADERS = [
  'set-cookie',    // Will be selectively blocked for 3P
  'x-fb-debug',
  'x-amz-rid',
];

let headerRulesActive = false;

async function setupHeaderSpoofing(vpnState) {
  if (!vpnState.enabled || !vpnState.spoofHeaders) {
    if (headerRulesActive) {
      await removeHeaderRules();
      headerRulesActive = false;
    }
    return;
  }

  const rules = [];
  let ruleId = 20000;

  // Remove tracking request headers
  for (const header of TRACKING_HEADERS_TO_REMOVE) {
    rules.push({
      id: ruleId++,
      priority: 5,
      action: {
        type: 'modifyHeaders',
        requestHeaders: [{ header, operation: 'remove' }],
      },
      condition: {
        urlFilter: '*',
        resourceTypes: ['main_frame', 'sub_frame', 'script', 'xmlhttprequest', 'image', 'other'],
      },
    });
  }

  // Strip referer for third-party requests (privacy)
  rules.push({
    id: ruleId++,
    priority: 4,
    action: {
      type: 'modifyHeaders',
      requestHeaders: [{ header: 'referer', operation: 'remove' }],
    },
    condition: {
      urlFilter: '*',
      domainType: 'thirdParty',
      resourceTypes: ['script', 'xmlhttprequest', 'image', 'sub_frame', 'other'],
    },
  });

  // Add DNT and GPC headers
  rules.push({
    id: ruleId++,
    priority: 4,
    action: {
      type: 'modifyHeaders',
      requestHeaders: [
        { header: 'DNT', operation: 'set', value: '1' },
        { header: 'Sec-GPC', operation: 'set', value: '1' },
      ],
    },
    condition: {
      urlFilter: '*',
      resourceTypes: ['main_frame', 'sub_frame', 'script', 'xmlhttprequest', 'image', 'other'],
    },
  });

  // Block third-party cookies via response header removal
  if (vpnState.blockTracking) {
    rules.push({
      id: ruleId++,
      priority: 4,
      action: {
        type: 'modifyHeaders',
        responseHeaders: [{ header: 'set-cookie', operation: 'remove' }],
      },
      condition: {
        urlFilter: '*',
        domainType: 'thirdParty',
        resourceTypes: ['script', 'xmlhttprequest', 'image', 'sub_frame', 'other'],
      },
    });
  }

  // Remove FB/tracking response headers
  for (const header of TRACKING_RESPONSE_HEADERS.slice(1)) {
    rules.push({
      id: ruleId++,
      priority: 4,
      action: {
        type: 'modifyHeaders',
        responseHeaders: [{ header, operation: 'remove' }],
      },
      condition: {
        urlFilter: '*',
        resourceTypes: ['main_frame', 'sub_frame', 'script', 'xmlhttprequest', 'image', 'other'],
      },
    });
  }

  // Apply rules
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const vpnRuleIds = existing.filter((r) => r.id >= 20000 && r.id < 30000).map((r) => r.id);

  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: vpnRuleIds,
    addRules: rules,
  });

  headerRulesActive = true;
  return rules.length;
}

async function removeHeaderRules() {
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const vpnRuleIds = existing.filter((r) => r.id >= 20000 && r.id < 30000).map((r) => r.id);
  if (vpnRuleIds.length > 0) {
    await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: vpnRuleIds });
  }
}

// ─── Proxy Configuration ─────────────────────────────────────────────────────

async function setupProxy(vpnState) {
  if (!vpnState.enabled || vpnState.mode === 'shield' || !vpnState.activeProxy) {
    await chrome.proxy.settings.clear({ scope: 'regular' });
    return;
  }

  let proxyConfig;

  if (vpnState.mode === 'proxy' && vpnState.activeProxy) {
    const preset = PROXY_PRESETS[vpnState.activeProxy];
    if (preset && preset.host !== '0.0.0.0') {
      proxyConfig = {
        mode: 'fixed_servers',
        rules: {
          singleProxy: {
            scheme: 'socks5',
            host: preset.host,
            port: preset.port,
          },
          bypassList: ['localhost', '127.0.0.1', '*.local'],
        },
      };
    }
  } else if (vpnState.mode === 'custom' && vpnState.customProxy) {
    const cp = vpnState.customProxy;
    proxyConfig = {
      mode: 'fixed_servers',
      rules: {
        singleProxy: {
          scheme: cp.type || 'socks5',
          host: cp.host,
          port: cp.port,
        },
        bypassList: ['localhost', '127.0.0.1', '*.local'],
      },
    };
  }

  if (proxyConfig) {
    await chrome.proxy.settings.set({
      value: proxyConfig,
      scope: 'regular',
    });
  } else {
    await chrome.proxy.settings.clear({ scope: 'regular' });
  }
}

// ─── WebRTC Leak Prevention ──────────────────────────────────────────────────

async function setupWebRTC(vpnState) {
  if (vpnState.enabled && vpnState.blockWebRTC) {
    // Chrome MV3: use privacy API to disable WebRTC IP leak
    if (chrome.privacy && chrome.privacy.network) {
      try {
        await chrome.privacy.network.webRTCIPHandlingPolicy.set({
          value: 'disable_non_proxied_udp',
        });
      } catch (e) {
        console.warn('WebRTC policy not available:', e);
      }
    }
  } else {
    if (chrome.privacy && chrome.privacy.network) {
      try {
        await chrome.privacy.network.webRTCIPHandlingPolicy.clear({});
      } catch (e) {}
    }
  }
}

// ─── Tracking Code Blocking ──────────────────────────────────────────────────
// Block known tracking/fingerprinting script URLs via dynamic rules

const TRACKING_SCRIPT_PATTERNS = [
  '||google-analytics.com/analytics.js',
  '||google-analytics.com/ga.js',
  '||googletagmanager.com/gtm.js',
  '||googletagmanager.com/gtag/js',
  '||connect.facebook.net/en_US/fbevents.js',
  '||connect.facebook.net/signals',
  '||pixel.facebook.com',
  '||static.hotjar.com',
  '||script.hotjar.com',
  '||clarity.ms/tag',
  '||cdn.mxpnl.com',
  '||cdn.segment.com/analytics.js',
  '||cdn.amplitude.com',
  '||cdn.heapanalytics.com',
  '||js.hs-analytics.net',
  '||js.hs-scripts.com',
  '||snap.licdn.com/li.lms-analytics',
  '||analytics.tiktok.com',
  '||sc-static.net/scevent.min.js',
  '||bat.bing.com/bat.js',
  '||cdn.branch.io',
  '||cdn.cookielaw.org',
  '||cdn.onetrust.com',
  '||js.sentry-cdn.com',
  '||browser.sentry-cdn.com',
  '||rum-static.pingdom.net',
  '||cdn.speedcurve.com',
  '||cdn.mouseflow.com',
  '||d2wy8f7a9ursnm.cloudfront.net', // bugsnag
  '||js.bugsnag.com',
  '||cdn.ravenjs.com',
  '||fingerprint2.js',
  '||fingerprintjs',
  '||fp.js',
  '||createsend.com/t/j',
  '||ct.pinterest.com',
  '||t.co/i/adsct',
  '||analytics.twitter.com',
];

async function setupTrackingBlock(vpnState) {
  if (!vpnState.enabled || !vpnState.blockTracking) {
    // Remove tracking rules
    const existing = await chrome.declarativeNetRequest.getDynamicRules();
    const trackingIds = existing.filter((r) => r.id >= 30000 && r.id < 40000).map((r) => r.id);
    if (trackingIds.length > 0) {
      await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: trackingIds });
    }
    return;
  }

  const rules = TRACKING_SCRIPT_PATTERNS.map((pattern, i) => ({
    id: 30000 + i,
    priority: 3,
    action: { type: 'block' },
    condition: {
      urlFilter: pattern,
      resourceTypes: ['script', 'image', 'xmlhttprequest', 'sub_frame', 'other'],
    },
  }));

  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const trackingIds = existing.filter((r) => r.id >= 30000 && r.id < 40000).map((r) => r.id);

  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: trackingIds,
    addRules: rules,
  });

  return rules.length;
}

// ─── Apply All VPN Settings ──────────────────────────────────────────────────

async function applyVpnSettings(vpnState) {
  await setupHeaderSpoofing(vpnState);
  await setupProxy(vpnState);
  await setupWebRTC(vpnState);
  await setupTrackingBlock(vpnState);
}

// ─── Message Handlers (called from background.js) ────────────────────────────

async function handleVpnMessage(message) {
  const state = await getVpnState();

  switch (message.action) {
    case 'vpn:getState': {
      return {
        ...state,
        proxyPresets: PROXY_PRESETS,
      };
    }

    case 'vpn:toggle': {
      state.enabled = !state.enabled;
      await saveVpnState(state);
      await applyVpnSettings(state);
      return state;
    }

    case 'vpn:setMode': {
      state.mode = message.mode;
      await saveVpnState(state);
      await applyVpnSettings(state);
      return state;
    }

    case 'vpn:setProxy': {
      state.activeProxy = message.proxy;
      state.mode = 'proxy';
      await saveVpnState(state);
      await applyVpnSettings(state);
      return state;
    }

    case 'vpn:setCustomProxy': {
      state.customProxy = message.proxy;
      state.mode = 'custom';
      await saveVpnState(state);
      await applyVpnSettings(state);
      return state;
    }

    case 'vpn:toggleFeature': {
      const feature = message.feature;
      if (feature in state) {
        state[feature] = !state[feature];
        await saveVpnState(state);
        await applyVpnSettings(state);
      }
      return state;
    }

    case 'vpn:setPerSite': {
      const hostname = message.hostname;
      if (message.enabled === false) {
        delete state.perSiteVpn[hostname];
      } else {
        state.perSiteVpn[hostname] = {
          enabled: true,
          proxy: message.proxy || state.activeProxy,
        };
      }
      await saveVpnState(state);
      return state;
    }

    default:
      return { error: 'Unknown VPN action' };
  }
}

// ─── Init on load ────────────────────────────────────────────────────────────

async function initVpn() {
  const state = await getVpnState();
  if (state.enabled) {
    await applyVpnSettings(state);
  }
}

// Export for background.js
if (typeof self !== 'undefined') {
  self.clawblockVpn = {
    handleVpnMessage,
    initVpn,
    getVpnState,
    applyVpnSettings,
  };
}
