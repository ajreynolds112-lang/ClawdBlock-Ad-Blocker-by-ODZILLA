// ClawBlock - Popup Controller v2
// Handles tabs, dynamic filtering UI, request log, custom rules

document.addEventListener('DOMContentLoaded', async () => {
  // ─── Element References ──────────────────────────────────────────────────
  const toggleEnabled = document.getElementById('toggleEnabled');
  const filterMode = document.getElementById('filterMode');
  const blockedCount = document.getElementById('blockedCount');
  const customRulesCount = document.getElementById('customRulesCount');
  const toggleSite = document.getElementById('toggleSite');
  const siteStatus = document.getElementById('siteStatus');
  const resetCount = document.getElementById('resetCount');
  const quickBlockInput = document.getElementById('quickBlockInput');
  const quickBlockBtn = document.getElementById('quickBlockBtn');

  // Requests tab
  const tabBlocked = document.getElementById('tabBlocked');
  const tabAllowed = document.getElementById('tabAllowed');
  const refreshRequests = document.getElementById('refreshRequests');
  const domainSearch = document.getElementById('domainSearch');
  const requestFilter = document.getElementById('requestFilter');
  const requestList = document.getElementById('requestList');

  // Rules tab
  const ruleInput = document.getElementById('ruleInput');
  const ruleAction = document.getElementById('ruleAction');
  const ruleLabel = document.getElementById('ruleLabel');
  const addRuleBtn = document.getElementById('addRuleBtn');
  const rulesList = document.getElementById('rulesList');
  const importRules = document.getElementById('importRules');
  const exportRules = document.getElementById('exportRules');
  const importFile = document.getElementById('importFile');
  const clearAllRules = document.getElementById('clearAllRules');

  let currentTab = null;
  let currentHostname = '';
  let requestData = { domains: [], totalBlocked: 0, totalAllowed: 0 };

  // ─── Get Current Tab ─────────────────────────────────────────────────────
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    currentTab = tab;
    if (tab && tab.url) {
      currentHostname = new URL(tab.url).hostname;
    }
  } catch (e) {}

  // ─── Tab Navigation ──────────────────────────────────────────────────────
  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach((c) => c.classList.remove('active'));
      tab.classList.add('active');
      document.getElementById(`tab-${tab.dataset.tab}`).classList.add('active');

      // Load data for the tab
      if (tab.dataset.tab === 'requests') loadRequests();
      if (tab.dataset.tab === 'rules') loadRules();
      if (tab.dataset.tab === 'vpn') loadVpn();
    });
  });

  // ─── Helper: Send Message ────────────────────────────────────────────────
  function send(msg) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(msg, resolve);
    });
  }

  // ─── Overview Tab ────────────────────────────────────────────────────────
  async function loadOverview() {
    const state = await send({ action: 'getState' });
    if (!state) return;

    toggleEnabled.checked = state.enabled;
    filterMode.value = state.filterMode || 'standard';
    blockedCount.textContent = state.blockedCount.toLocaleString();
    customRulesCount.textContent = state.customRulesCount || 0;
    document.body.classList.toggle('disabled', !state.enabled);

    if (currentHostname) {
      const isDisabled = state.disabledSites.includes(currentHostname);
      siteStatus.textContent = isDisabled
        ? `Enable for ${truncHost(currentHostname)}`
        : `Disable for ${truncHost(currentHostname)}`;
    } else {
      toggleSite.style.display = 'none';
    }
  }

  function truncHost(h) {
    return h.length > 28 ? h.slice(0, 26) + '…' : h;
  }

  loadOverview();

  // Global toggle
  toggleEnabled.addEventListener('change', async () => {
    const state = await send({ action: 'toggleEnabled' });
    if (state) {
      document.body.classList.toggle('disabled', !state.enabled);
    }
  });

  // Filter mode
  filterMode.addEventListener('change', async () => {
    await send({ action: 'setFilterMode', mode: filterMode.value });
  });

  // Per-site toggle
  toggleSite.addEventListener('click', async () => {
    if (!currentHostname) return;
    const state = await send({ action: 'toggleSite', hostname: currentHostname });
    if (state) {
      const isDisabled = state.disabledSites.includes(currentHostname);
      siteStatus.textContent = isDisabled
        ? `Enable for ${truncHost(currentHostname)}`
        : `Disable for ${truncHost(currentHostname)}`;
    }
  });

  // Reset counter
  resetCount.addEventListener('click', async () => {
    await send({ action: 'resetCount' });
    blockedCount.textContent = '0';
  });

  // Quick block
  quickBlockBtn.addEventListener('click', async () => {
    const domain = quickBlockInput.value.trim().toLowerCase();
    if (!domain) return;
    await send({ action: 'blockDomain', domain });
    quickBlockInput.value = '';
    showToast(`Blocked ${domain}`);
    loadOverview();
  });

  quickBlockInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') quickBlockBtn.click();
  });

  // ─── Requests Tab ────────────────────────────────────────────────────────
  async function loadRequests() {
    if (!currentTab) {
      requestList.innerHTML = '<div class="empty-state">No active tab</div>';
      return;
    }

    const data = await send({ action: 'getTabRequests', tabId: currentTab.id });
    if (!data) return;

    requestData = data;
    tabBlocked.textContent = `${data.totalBlocked} blocked`;
    tabAllowed.textContent = `${data.totalAllowed} allowed`;
    renderRequests();
  }

  function renderRequests() {
    const search = domainSearch.value.toLowerCase();
    const filter = requestFilter.value;

    let domains = requestData.domains || [];

    // Filter
    if (search) {
      domains = domains.filter((d) => d.hostname.includes(search));
    }
    if (filter === 'blocked') {
      domains = domains.filter((d) => d.blocked > 0);
    } else if (filter === 'allowed') {
      domains = domains.filter((d) => d.allowed > 0 && d.blocked === 0);
    } else if (filter === 'third-party') {
      domains = domains.filter((d) => {
        if (!currentHostname) return true;
        return !d.hostname.endsWith(currentHostname) && d.hostname !== currentHostname;
      });
    }

    if (domains.length === 0) {
      requestList.innerHTML = '<div class="empty-state">No requests to show.<br>Browse a page and come back.</div>';
      return;
    }

    requestList.innerHTML = domains
      .map((d) => {
        const statusClass = d.blocked > 0 && d.allowed > 0 ? 'mixed' : d.blocked > 0 ? 'blocked' : 'allowed';
        const isFirstParty = currentHostname && (d.hostname === currentHostname || d.hostname.endsWith('.' + currentHostname));
        const typesStr = d.types.slice(0, 3).join(', ') + (d.types.length > 3 ? '…' : '');

        return `
          <div class="req-item" data-domain="${esc(d.hostname)}">
            <div class="req-status ${statusClass}"></div>
            <div class="req-info">
              <div class="req-domain">${esc(d.hostname)}</div>
              <div class="req-meta">
                ${d.blocked ? `<span style="color:#e74c3c">${d.blocked}×</span> ` : ''}
                ${d.allowed ? `<span style="color:#2ecc71">${d.allowed}×</span> ` : ''}
                · ${typesStr}${isFirstParty ? ' · 1P' : ' · 3P'}
              </div>
            </div>
            <div class="req-actions">
              ${d.blocked === 0 ? `<button class="req-btn block-btn" data-action="block" data-domain="${esc(d.hostname)}" title="Block this domain">✕</button>` : ''}
              ${d.blocked > 0 ? `<button class="req-btn allow-btn" data-action="allow" data-domain="${esc(d.hostname)}" title="Allow on this site">✓</button>` : ''}
              ${!isFirstParty && d.blocked === 0 ? `<button class="req-btn block-btn" data-action="block3p" data-domain="${esc(d.hostname)}" title="Block as 3rd party">3P</button>` : ''}
            </div>
          </div>
        `;
      })
      .join('');

    // Bind actions
    requestList.querySelectorAll('.req-btn').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        const domain = btn.dataset.domain;
        const action = btn.dataset.action;

        if (action === 'block') {
          await send({ action: 'blockDomain', domain });
          showToast(`Blocked ${domain}`);
        } else if (action === 'allow') {
          await send({ action: 'allowDomainForSite', domain, siteHostname: currentHostname });
          showToast(`Allowed ${domain} here`);
        } else if (action === 'block3p') {
          await send({ action: 'blockDomainThirdParty', domain });
          showToast(`Blocked ${domain} (3P)`);
        }

        loadOverview();
      });
    });
  }

  domainSearch.addEventListener('input', renderRequests);
  requestFilter.addEventListener('change', renderRequests);
  refreshRequests.addEventListener('click', loadRequests);

  // ─── Rules Tab ───────────────────────────────────────────────────────────
  async function loadRules() {
    const data = await send({ action: 'getCustomRules' });
    if (!data || !data.rules) {
      rulesList.innerHTML = '<div class="empty-state">No custom rules yet</div>';
      return;
    }

    const rules = data.rules;
    if (rules.length === 0) {
      rulesList.innerHTML = '<div class="empty-state">No custom rules yet</div>';
      return;
    }

    rulesList.innerHTML = rules
      .map((r) => {
        const actionClass = r.action === 'allow' ? 'allow' : 'block';
        const label = r.label || r.domain || r.urlFilter || 'Custom rule';
        const detail = [];
        if (r.domain) detail.push(r.domain);
        if (r.urlFilter && !r.domain) detail.push(r.urlFilter);
        if (r.initiatorDomains) detail.push(`on: ${r.initiatorDomains.join(', ')}`);
        if (r.excludedInitiatorDomains) detail.push(`3P only`);
        detail.push(r.source || 'user');

        return `
          <div class="rule-item ${r.enabled === false ? 'disabled' : ''}" data-id="${esc(r.id)}">
            <span class="rule-badge ${actionClass}">${r.action || 'block'}</span>
            <div class="rule-info">
              <div class="rule-label">${esc(label)}</div>
              <div class="rule-detail">${esc(detail.join(' · '))}</div>
            </div>
            <div class="rule-controls">
              <button class="rule-btn toggle" data-id="${esc(r.id)}" title="${r.enabled === false ? 'Enable' : 'Disable'}">
                ${r.enabled === false ? '○' : '●'}
              </button>
              <button class="rule-btn delete" data-id="${esc(r.id)}" title="Delete">✕</button>
            </div>
          </div>
        `;
      })
      .join('');

    // Bind toggle/delete
    rulesList.querySelectorAll('.rule-btn.toggle').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await send({ action: 'toggleCustomRule', ruleId: btn.dataset.id });
        loadRules();
        loadOverview();
      });
    });

    rulesList.querySelectorAll('.rule-btn.delete').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await send({ action: 'removeCustomRule', ruleId: btn.dataset.id });
        loadRules();
        loadOverview();
      });
    });
  }

  // Add custom rule
  addRuleBtn.addEventListener('click', async () => {
    const input = ruleInput.value.trim();
    if (!input) return;

    const action = ruleAction.value;
    const label = ruleLabel.value.trim();

    // Detect if it's a domain or URL pattern
    const isDomain = /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(input);

    const filter = {
      action,
      label: label || `${action === 'allow' ? 'Allow' : 'Block'} ${input}`,
    };

    if (isDomain) {
      filter.domain = input.toLowerCase();
    } else {
      filter.urlFilter = input;
    }

    await send({ action: 'addCustomFilter', filter });
    ruleInput.value = '';
    ruleLabel.value = '';
    showToast(`Rule added: ${filter.label}`);
    loadRules();
    loadOverview();
  });

  ruleInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') addRuleBtn.click();
  });

  // Import
  importRules.addEventListener('click', () => importFile.click());
  importFile.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const rules = JSON.parse(text);
      const result = await send({ action: 'importRules', rules });
      if (result.success) {
        showToast(`Imported ${result.count} rules`);
        loadRules();
        loadOverview();
      } else {
        showToast(result.error || 'Import failed');
      }
    } catch (err) {
      showToast('Invalid JSON file');
    }
    importFile.value = '';
  });

  // Export
  exportRules.addEventListener('click', async () => {
    const data = await send({ action: 'exportRules' });
    if (!data || !data.rules) return;
    const blob = new Blob([JSON.stringify(data.rules, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `clawblock-rules-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Rules exported');
  });

  // Clear all
  clearAllRules.addEventListener('click', async () => {
    if (!confirm('Delete all custom rules?')) return;
    await send({ action: 'clearCustomRules' });
    loadRules();
    loadOverview();
    showToast('All custom rules cleared');
  });

  // ─── VPN / Privacy Shield Tab ─────────────────────────────────────────────

  const vpnToggle = document.getElementById('vpnToggle');
  const vpnIcon = document.getElementById('vpnIcon');
  const vpnTitle = document.getElementById('vpnTitle');
  const vpnSubtitle = document.getElementById('vpnSubtitle');
  const proxyLocations = document.getElementById('proxyLocations');
  const proxyGrid = document.getElementById('proxyGrid');
  const customProxyForm = document.getElementById('customProxyForm');
  const applyCustomProxy = document.getElementById('applyCustomProxy');
  const proxyHelp = document.getElementById('proxyHelp');

  let vpnState = null;

  async function loadVpn() {
    vpnState = await send({ action: 'vpn:getState' });
    if (!vpnState) return;
    renderVpn();
  }

  function renderVpn() {
    if (!vpnState) return;

    vpnToggle.checked = vpnState.enabled;
    vpnIcon.textContent = vpnState.enabled ? '🔒' : '🛡️';
    vpnSubtitle.textContent = vpnState.enabled
      ? (vpnState.mode === 'shield' ? 'Shield Active'
        : vpnState.mode === 'proxy' ? `Proxy: ${vpnState.activeProxy || 'none'}`
        : 'Custom Proxy')
      : 'Off';
    vpnSubtitle.className = 'vpn-subtitle' + (vpnState.enabled ? ' active' : '');

    // Mode buttons
    document.querySelectorAll('.vpn-mode').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === vpnState.mode);
    });

    // Show/hide proxy sections
    proxyLocations.style.display = vpnState.mode === 'proxy' ? 'block' : 'none';
    customProxyForm.style.display = vpnState.mode === 'custom' ? 'block' : 'none';

    // Proxy grid
    if (vpnState.proxyPresets) {
      proxyGrid.innerHTML = Object.entries(vpnState.proxyPresets)
        .map(([key, p]) => `
          <button class="proxy-btn ${vpnState.activeProxy === key ? 'active' : ''}" data-proxy="${key}">
            <span class="proxy-flag">${p.flag}</span>
            <span>${p.label}</span>
          </button>
        `).join('');

      proxyGrid.querySelectorAll('.proxy-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          vpnState = await send({ action: 'vpn:setProxy', proxy: btn.dataset.proxy });
          renderVpn();
        });
      });
    }

    // Feature toggles
    const features = ['spoofHeaders', 'blockWebRTC', 'blockTracking'];
    features.forEach((feat) => {
      const el = document.getElementById(`feat-${feat}`);
      if (el) el.checked = vpnState[feat] !== false;
    });
  }

  // VPN toggle
  vpnToggle?.addEventListener('change', async () => {
    vpnState = await send({ action: 'vpn:toggle' });
    renderVpn();
    showToast(vpnState.enabled ? 'Privacy Shield ON' : 'Privacy Shield OFF');
  });

  // Mode buttons
  document.querySelectorAll('.vpn-mode').forEach((btn) => {
    btn.addEventListener('click', async () => {
      vpnState = await send({ action: 'vpn:setMode', mode: btn.dataset.mode });
      renderVpn();
    });
  });

  // Feature toggles
  ['spoofHeaders', 'blockWebRTC', 'blockTracking'].forEach((feat) => {
    const el = document.getElementById(`feat-${feat}`);
    el?.addEventListener('change', async () => {
      vpnState = await send({ action: 'vpn:toggleFeature', feature: feat });
      renderVpn();
    });
  });

  // Custom proxy
  applyCustomProxy?.addEventListener('click', async () => {
    const type = document.getElementById('proxyType').value;
    const host = document.getElementById('proxyHost').value.trim();
    const port = parseInt(document.getElementById('proxyPort').value);
    if (!host || !port) { showToast('Enter host and port'); return; }
    vpnState = await send({
      action: 'vpn:setCustomProxy',
      proxy: { type, host, port },
    });
    renderVpn();
    showToast(`Custom proxy set: ${host}:${port}`);
  });

  // Proxy help link
  proxyHelp?.addEventListener('click', (e) => {
    e.preventDefault();
    chrome.tabs.create({ url: 'https://www.google.com/search?q=free+socks5+proxy+list' });
  });

  // ─── Utilities ───────────────────────────────────────────────────────────
  function esc(str) {
    const el = document.createElement('span');
    el.textContent = str;
    return el.innerHTML;
  }

  function showToast(msg) {
    const existing = document.querySelector('.toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = msg;
    toast.style.cssText = `
      position: fixed; bottom: 12px; left: 50%; transform: translateX(-50%);
      background: rgba(255,255,255,0.12); color: #eee; padding: 6px 14px;
      border-radius: 6px; font-size: 11px; font-weight: 600;
      backdrop-filter: blur(8px); z-index: 100; transition: opacity 0.3s;
    `;
    document.body.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      setTimeout(() => toast.remove(), 300);
    }, 1800);
  }
});
