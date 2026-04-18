// ClawBlock - Background Service Worker v2
// Dynamic filtering + per-tab request logging + custom rules + VPN/Privacy Shield

importScripts('vpn.js', 'predictor.js');

const STORAGE_KEY = 'clawblock_state';
const CUSTOM_RULES_KEY = 'clawblock_custom_rules';
const DYNAMIC_RULE_BASE_ID = 10000;

const defaultState = {
  enabled: true,
  blockedCount: 0,
  disabledSites: [],
  perTabStats: {},    // tabId -> { blocked: number, allowed: number, domains: {} }
  filterMode: 'standard', // 'standard' | 'aggressive' | 'relaxed'
};

// ─── Init ────────────────────────────────────────────────────────────────────

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get(STORAGE_KEY);
  if (!existing[STORAGE_KEY]) {
    await chrome.storage.local.set({ [STORAGE_KEY]: defaultState });
  }
  // Ensure custom rules store exists
  const rules = await chrome.storage.local.get(CUSTOM_RULES_KEY);
  if (!rules[CUSTOM_RULES_KEY]) {
    await chrome.storage.local.set({ [CUSTOM_RULES_KEY]: [] });
  }
  console.log('ClawBlock v2 installed.');
});

// ─── Per-Tab Request Tracking ────────────────────────────────────────────────

// In-memory request log per tab (not persisted — too noisy)
const tabRequests = {}; // tabId -> { domains: { hostname: { blocked: n, allowed: n, types: Set } } }

function getTabLog(tabId) {
  if (!tabRequests[tabId]) {
    tabRequests[tabId] = { domains: {}, totalBlocked: 0, totalAllowed: 0 };
  }
  return tabRequests[tabId];
}

function recordRequest(tabId, hostname, blocked, resourceType) {
  const log = getTabLog(tabId);
  if (!log.domains[hostname]) {
    log.domains[hostname] = { blocked: 0, allowed: 0, types: [] };
  }
  const entry = log.domains[hostname];
  if (blocked) {
    entry.blocked++;
    log.totalBlocked++;
  } else {
    entry.allowed++;
    log.totalAllowed++;
  }
  if (!entry.types.includes(resourceType)) {
    entry.types.push(resourceType);
  }
}

// Clear tab data on navigation
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'loading') {
    tabRequests[tabId] = { domains: {}, totalBlocked: 0, totalAllowed: 0 };
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  delete tabRequests[tabId];
});

// ─── Track Blocked Requests ──────────────────────────────────────────────────

if (chrome.declarativeNetRequest.onRuleMatchedDebug) {
  chrome.declarativeNetRequest.onRuleMatchedDebug.addListener(async (info) => {
    const { request, rule } = info;
    const tabId = request.tabId;

    // Update global counter
    const data = await chrome.storage.local.get(STORAGE_KEY);
    const state = data[STORAGE_KEY] || defaultState;
    state.blockedCount++;
    await chrome.storage.local.set({ [STORAGE_KEY]: state });
    updateBadge(state, tabId);

    // Record per-tab
    if (tabId > 0) {
      try {
        const url = new URL(request.url);
        recordRequest(tabId, url.hostname, true, request.type);
      } catch (e) {}
    }
  });
}

// ─── Track Allowed Requests (via webRequest if available) ────────────────────

// We use webRequest in read-only mode to see what gets through
if (chrome.webRequest) {
  chrome.webRequest.onCompleted.addListener(
    (details) => {
      if (details.tabId > 0) {
        try {
          const url = new URL(details.url);
          recordRequest(details.tabId, url.hostname, false, details.type);
        } catch (e) {}
      }
    },
    { urls: ['<all_urls>'] }
  );
}

// ─── Badge ───────────────────────────────────────────────────────────────────

function updateBadge(state, tabId) {
  const log = tabId && tabId > 0 ? tabRequests[tabId] : null;
  const count = log ? log.totalBlocked : state.blockedCount;
  let text = '';
  if (count > 0) {
    if (count >= 10000) text = `${Math.floor(count / 1000)}k`;
    else if (count >= 1000) text = `${(count / 1000).toFixed(1)}k`;
    else text = String(count);
  }
  const opts = { text };
  if (tabId && tabId > 0) opts.tabId = tabId;
  chrome.action.setBadgeText(opts);
  chrome.action.setBadgeBackgroundColor({ color: state.enabled ? '#e74c3c' : '#95a5a6' });
}

// Update badge when tab changes
chrome.tabs.onActivated.addListener(async (activeInfo) => {
  const data = await chrome.storage.local.get(STORAGE_KEY);
  const state = data[STORAGE_KEY] || defaultState;
  updateBadge(state, activeInfo.tabId);
});

// ─── Dynamic Rule Management ─────────────────────────────────────────────────

async function getCustomRules() {
  const data = await chrome.storage.local.get(CUSTOM_RULES_KEY);
  return data[CUSTOM_RULES_KEY] || [];
}

async function saveCustomRules(rules) {
  await chrome.storage.local.set({ [CUSTOM_RULES_KEY]: rules });
}

async function syncDynamicRules() {
  const customRules = await getCustomRules();

  // Get existing dynamic rules to remove them
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const removeIds = existing.map((r) => r.id);

  // Build new dynamic rules from custom rules
  const addRules = customRules
    .filter((r) => r.enabled !== false)
    .map((r, i) => {
      const rule = {
        id: DYNAMIC_RULE_BASE_ID + i,
        priority: r.priority || 2, // Higher than static rules
        action: { type: r.action || 'block' },
        condition: {},
      };

      // URL pattern
      if (r.urlFilter) {
        rule.condition.urlFilter = r.urlFilter;
      } else if (r.domain) {
        rule.condition.urlFilter = `||${r.domain}`;
      }

      // Resource types
      if (r.resourceTypes && r.resourceTypes.length > 0) {
        rule.condition.resourceTypes = r.resourceTypes;
      } else {
        rule.condition.resourceTypes = [
          'script', 'image', 'sub_frame', 'xmlhttprequest',
          'media', 'font', 'stylesheet', 'other',
        ];
      }

      // Domain conditions (initiator domains)
      if (r.initiatorDomains && r.initiatorDomains.length > 0) {
        rule.condition.initiatorDomains = r.initiatorDomains;
      }
      if (r.excludedInitiatorDomains && r.excludedInitiatorDomains.length > 0) {
        rule.condition.excludedInitiatorDomains = r.excludedInitiatorDomains;
      }

      // Request domain conditions
      if (r.requestDomains && r.requestDomains.length > 0) {
        rule.condition.requestDomains = r.requestDomains;
      }

      // Tab conditions  
      if (r.tabIds) {
        rule.condition.tabIds = r.tabIds;
      }

      return rule;
    });

  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: removeIds,
    addRules: addRules,
  });

  return addRules.length;
}

// Allowlist a domain for the current site (creates an allow rule)
async function allowDomainForSite(domain, initiatorDomain) {
  const rules = await getCustomRules();
  // Check if rule already exists
  const exists = rules.find(
    (r) => r.domain === domain && r.action === 'allow' &&
    r.initiatorDomains && r.initiatorDomains.includes(initiatorDomain)
  );
  if (exists) return;

  rules.push({
    id: `allow_${domain}_on_${initiatorDomain}_${Date.now()}`,
    domain,
    action: 'allow',
    priority: 3, // Higher than block
    initiatorDomains: [initiatorDomain],
    resourceTypes: ['script', 'image', 'sub_frame', 'xmlhttprequest', 'media', 'font', 'stylesheet', 'other'],
    enabled: true,
    createdAt: Date.now(),
    source: 'user',
    label: `Allow ${domain} on ${initiatorDomain}`,
  });

  await saveCustomRules(rules);
  await syncDynamicRules();
}

// Block a specific domain globally
async function blockDomain(domain) {
  const rules = await getCustomRules();
  const exists = rules.find((r) => r.domain === domain && r.action === 'block');
  if (exists) return;

  rules.push({
    id: `block_${domain}_${Date.now()}`,
    domain,
    action: 'block',
    priority: 2,
    resourceTypes: ['script', 'image', 'sub_frame', 'xmlhttprequest', 'media', 'font', 'stylesheet', 'other'],
    enabled: true,
    createdAt: Date.now(),
    source: 'user',
    label: `Block ${domain}`,
  });

  await saveCustomRules(rules);
  await syncDynamicRules();
}

// Block domain only as third-party (when loaded by a different site)
async function blockDomainThirdParty(domain) {
  const rules = await getCustomRules();
  const exists = rules.find((r) => r.domain === domain && r.action === 'block' && r.excludedInitiatorDomains);
  if (exists) return;

  rules.push({
    id: `block3p_${domain}_${Date.now()}`,
    domain,
    action: 'block',
    priority: 2,
    excludedInitiatorDomains: [domain],
    resourceTypes: ['script', 'image', 'sub_frame', 'xmlhttprequest', 'media', 'font', 'stylesheet', 'other'],
    enabled: true,
    createdAt: Date.now(),
    source: 'user',
    label: `Block ${domain} (3rd party)`,
  });

  await saveCustomRules(rules);
  await syncDynamicRules();
}

// Add custom URL pattern filter
async function addCustomFilter(filter) {
  const rules = await getCustomRules();
  rules.push({
    ...filter,
    id: `custom_${Date.now()}`,
    enabled: true,
    createdAt: Date.now(),
    source: 'user',
  });
  await saveCustomRules(rules);
  await syncDynamicRules();
}

// Remove a custom rule
async function removeCustomRule(ruleId) {
  let rules = await getCustomRules();
  rules = rules.filter((r) => r.id !== ruleId);
  await saveCustomRules(rules);
  await syncDynamicRules();
}

// Toggle a custom rule
async function toggleCustomRule(ruleId) {
  const rules = await getCustomRules();
  const rule = rules.find((r) => r.id === ruleId);
  if (rule) {
    rule.enabled = !rule.enabled;
    await saveCustomRules(rules);
    await syncDynamicRules();
  }
}

// Per-site disable using dynamic allow-all rule
async function syncSiteDisableRules(disabledSites) {
  // These get special IDs in the 9000 range
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const siteRuleIds = existing.filter((r) => r.id >= 9000 && r.id < 10000).map((r) => r.id);

  const addRules = disabledSites.map((site, i) => ({
    id: 9000 + i,
    priority: 10, // Highest — overrides everything
    action: { type: 'allow' },
    condition: {
      initiatorDomains: [site],
      resourceTypes: ['script', 'image', 'sub_frame', 'xmlhttprequest', 'media', 'font', 'stylesheet', 'other', 'main_frame'],
    },
  }));

  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: siteRuleIds,
    addRules: addRules,
  });
}

// ─── Message Handler ─────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender).then(sendResponse).catch((e) => {
    console.error('Message handler error:', e);
    sendResponse({ error: e.message });
  });
  return true; // All responses are async
});

async function handleMessage(message, sender) {
  const data = await chrome.storage.local.get(STORAGE_KEY);
  const state = data[STORAGE_KEY] || defaultState;

  switch (message.action) {
    case 'getState': {
      const customRules = await getCustomRules();
      const dynamicRules = await chrome.declarativeNetRequest.getDynamicRules();
      return {
        ...state,
        customRulesCount: customRules.length,
        dynamicRulesCount: dynamicRules.length,
      };
    }

    case 'toggleEnabled': {
      state.enabled = !state.enabled;
      await chrome.storage.local.set({ [STORAGE_KEY]: state });
      if (state.enabled) {
        await chrome.declarativeNetRequest.updateEnabledRulesets({
          enableRulesetIds: ['ruleset_ads', 'ruleset_trackers', 'ruleset_privacy', 'ruleset_chains'],
        });
      } else {
        await chrome.declarativeNetRequest.updateEnabledRulesets({
          disableRulesetIds: ['ruleset_ads', 'ruleset_trackers', 'ruleset_privacy', 'ruleset_chains'],
        });
      }
      updateBadge(state);
      return state;
    }

    case 'toggleSite': {
      const hostname = message.hostname;
      const idx = state.disabledSites.indexOf(hostname);
      if (idx >= 0) {
        state.disabledSites.splice(idx, 1);
      } else {
        state.disabledSites.push(hostname);
      }
      await chrome.storage.local.set({ [STORAGE_KEY]: state });
      await syncSiteDisableRules(state.disabledSites);
      return state;
    }

    case 'resetCount': {
      state.blockedCount = 0;
      await chrome.storage.local.set({ [STORAGE_KEY]: state });
      updateBadge(state);
      return state;
    }

    case 'setFilterMode': {
      state.filterMode = message.mode;
      await chrome.storage.local.set({ [STORAGE_KEY]: state });
      // Adjust rulesets based on mode
      if (message.mode === 'relaxed') {
        await chrome.declarativeNetRequest.updateEnabledRulesets({
          enableRulesetIds: ['ruleset_ads'],
          disableRulesetIds: ['ruleset_trackers', 'ruleset_privacy', 'ruleset_chains'],
        });
      } else if (message.mode === 'aggressive') {
        await chrome.declarativeNetRequest.updateEnabledRulesets({
          enableRulesetIds: ['ruleset_ads', 'ruleset_trackers', 'ruleset_privacy', 'ruleset_chains'],
        });
      } else {
        await chrome.declarativeNetRequest.updateEnabledRulesets({
          enableRulesetIds: ['ruleset_ads', 'ruleset_trackers', 'ruleset_chains'],
          disableRulesetIds: ['ruleset_privacy'],
        });
      }
      return state;
    }

    // ── Dynamic filtering actions ──

    case 'getTabRequests': {
      const tabId = message.tabId;
      const log = tabRequests[tabId] || { domains: {}, totalBlocked: 0, totalAllowed: 0 };
      // Convert to serializable format sorted by request count
      const domains = Object.entries(log.domains)
        .map(([hostname, data]) => ({
          hostname,
          blocked: data.blocked,
          allowed: data.allowed,
          total: data.blocked + data.allowed,
          types: data.types,
        }))
        .sort((a, b) => b.total - a.total);
      return { domains, totalBlocked: log.totalBlocked, totalAllowed: log.totalAllowed };
    }

    case 'blockDomain': {
      await blockDomain(message.domain);
      return { success: true };
    }

    case 'blockDomainThirdParty': {
      await blockDomainThirdParty(message.domain);
      return { success: true };
    }

    case 'allowDomainForSite': {
      await allowDomainForSite(message.domain, message.siteHostname);
      return { success: true };
    }

    case 'addCustomFilter': {
      await addCustomFilter(message.filter);
      return { success: true };
    }

    case 'removeCustomRule': {
      await removeCustomRule(message.ruleId);
      return { success: true };
    }

    case 'toggleCustomRule': {
      await toggleCustomRule(message.ruleId);
      return { success: true };
    }

    case 'getCustomRules': {
      const rules = await getCustomRules();
      return { rules };
    }

    case 'importRules': {
      const imported = message.rules;
      if (!Array.isArray(imported)) return { error: 'Invalid format' };
      const existing = await getCustomRules();
      const merged = [...existing, ...imported.map((r) => ({
        ...r,
        id: `imported_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        createdAt: Date.now(),
        source: 'import',
        enabled: true,
      }))];
      await saveCustomRules(merged);
      const count = await syncDynamicRules();
      return { success: true, count };
    }

    case 'exportRules': {
      const rules = await getCustomRules();
      return { rules };
    }

    case 'clearCustomRules': {
      await saveCustomRules([]);
      await syncDynamicRules();
      return { success: true };
    }

    case 'testUrl': {
      // Test which rules match a URL
      const matched = await chrome.declarativeNetRequest.testMatchOutcome({
        url: message.url,
        type: message.resourceType || 'script',
        initiator: message.initiator,
      });
      return matched;
    }

    default: {
      // Route vpn: prefixed actions to VPN handler
      if (message.action && message.action.startsWith('vpn:')) {
        return await self.clawblockVpn.handleVpnMessage(message);
      }
      return { error: 'Unknown action' };
    }
  }
}

// ─── Startup ─────────────────────────────────────────────────────────────────

(async () => {
  const data = await chrome.storage.local.get(STORAGE_KEY);
  const state = data[STORAGE_KEY] || defaultState;
  updateBadge(state);

  // Sync dynamic rules on startup
  await syncDynamicRules();
  await syncSiteDisableRules(state.disabledSites);

  // Init VPN/Privacy Shield
  if (self.clawblockVpn) {
    await self.clawblockVpn.initVpn();
  }
})();
