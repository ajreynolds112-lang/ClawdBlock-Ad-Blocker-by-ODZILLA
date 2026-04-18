// ClawBlock - Predictive Ad Pathway Blocker
// Maps the full ad delivery chain and blocks entire pipelines preemptively
// DSP → SSP → Ad Exchange → CDN → Creative delivery

// ══════════════════════════════════════════════════════════════════════════════
// AD DELIVERY CHAIN DATABASE
// Each entry maps: who initiates → who they call → who serves the creative
// Blocking the root kills the entire downstream chain
// ══════════════════════════════════════════════════════════════════════════════

const AD_CHAINS = {
  // ── Google Ad Stack (the biggest one) ──────────────────────────────────
  google: {
    // Step 1: Tag/auction initiation
    entry: [
      'securepubads.g.doubleclick.net',
      'pagead2.googlesyndication.com',
      'adservice.google.com',
      'www.googletagservices.com',
      'partner.googleadservices.com',
      'tpc.googlesyndication.com',
      'fundingchoicesmessages.google.com',
    ],
    // Step 2: Auction/bidding
    auction: [
      'googleads.g.doubleclick.net',
      'googleads4.g.doubleclick.net',
      'bid.g.doubleclick.net',
      'cm.g.doubleclick.net',
      'ade.googlesyndication.com',
      'csi.gstatic.com',
      'id.google.com',
    ],
    // Step 3: Creative delivery
    delivery: [
      'pagead2.googlesyndication.com',
      'ad.doubleclick.net',
      'static.doubleclick.net',
      's0.2mdn.net',
      's1.2mdn.net',
      'creative.2mdn.net',
      'tg1.google.com',
      'gg.google.com',
    ],
    // Step 4: Tracking/conversion pixels
    tracking: [
      'www.googleadservices.com',
      'googleads.g.doubleclick.net',
      'www.google-analytics.com',
      'ssl.google-analytics.com',
      'stats.g.doubleclick.net',
      'fls.doubleclick.net',
    ],
  },

  // ── Meta/Facebook Ad Stack ─────────────────────────────────────────────
  meta: {
    entry: [
      'an.facebook.com',
      'www.facebook.com/tr',
      'connect.facebook.net',
    ],
    auction: [
      'an.facebook.com',
      'pixel.facebook.com',
      'ad.atdmt.com',
    ],
    delivery: [
      'external.xx.fbcdn.net',
      'scontent.xx.fbcdn.net',
      'z-m-scontent.xx.fbcdn.net',
    ],
    tracking: [
      'pixel.facebook.com',
      'www.facebook.com/tr',
      'tr.snapchat.com',
      'analytics.facebook.com',
    ],
  },

  // ── Programmatic / Header Bidding Stack ────────────────────────────────
  prebid: {
    entry: [
      'prebid.adnxs.com',
      'ib.adnxs.com',
      'acdn.adnxs.com',
      'hb.adscale.de',
      'prebid.a-mo.net',
      'prebid-server.rubiconproject.com',
      'htlb.casalemedia.com',
      'hbopenbid.pubmatic.com',
      'prebid.districtm.io',
    ],
    auction: [
      'ib.adnxs.com',
      'fastlane.rubiconproject.com',
      'hbopenbid.pubmatic.com',
      'htlb.casalemedia.com',
      'ads.pubmatic.com',
      'bidder.criteo.com',
      'gum.criteo.com',
      'ssp.yahoo.com',
      'c.amazon-adsystem.com',
      'aax.amazon-adsystem.com',
      'btlr.sharethrough.com',
      'ad.360yield.com',
      'ads.yieldmo.com',
      'e.serverbid.com',
      'bid.openx.net',
      'rtb.openx.net',
    ],
    delivery: [
      'secure-assets.rubiconproject.com',
      'creative.ad.smaato.net',
      'gads.pubmatic.com',
      'image2.pubmatic.com',
      'image6.pubmatic.com',
      'simage2.pubmatic.com',
      'cdn.smaato.net',
    ],
    tracking: [
      'us-u.openx.net',
      'sync.search.spotxchange.com',
      'match.sharethrough.com',
      'x.bidswitch.net',
      'u.openx.net',
      'sync.mathtag.com',
    ],
  },

  // ── Native Ad Networks ─────────────────────────────────────────────────
  native: {
    entry: [
      'cdn.taboola.com',
      'trc.taboola.com',
      'api.taboola.com',
      'widgets.outbrain.com',
      'odb.outbrain.com',
      'log.outbrain.com',
      'cdn.mgid.com',
      'jsc.mgid.com',
      'servicer.mgid.com',
      'assets.revcontent.com',
      'trends.revcontent.com',
      'labs-cdn.revcontent.com',
      'cdn.content-ad.net',
      'api.content-ad.net',
    ],
    auction: [
      'trc.taboola.com',
      'odb.outbrain.com',
      'servicer.mgid.com',
      'trends.revcontent.com',
    ],
    delivery: [
      'images.taboola.com',
      'img.taboola.com',
      'vidstat.taboola.com',
      'images.outbrain.com',
      'widgets.outbrain.com',
      'img.mgid.com',
    ],
    tracking: [
      'trc.taboola.com',
      'log.outbrain.com',
      'cm.mgid.com',
      'pixel.taboola.com',
    ],
  },

  // ── Video Ad Stack ─────────────────────────────────────────────────────
  video: {
    entry: [
      'vid.springserve.com',
      'search.spotxchange.com',
      'sync.search.spotxchange.com',
      'js.spotx.tv',
      'get.s-onetag.com',
      'onetag-sys.com',
      'cdn.vidible.tv',
      'delivery.vidible.tv',
      'static.adsafeprotected.com',
      'fw.adsafeprotected.com',
      'pixel.adsafeprotected.com',
    ],
    auction: [
      'search.spotxchange.com',
      'bid.contextweb.com',
    ],
    delivery: [
      'cdn.springserve.com',
      'cdn.spotxcdn.com',
      'vid.springserve.com',
      'ad.vidible.tv',
    ],
    tracking: [
      'sb.scorecardresearch.com',
      'b.scorecardresearch.com',
      'pixel.adsafeprotected.com',
    ],
  },

  // ── Retargeting / Data Brokers ─────────────────────────────────────────
  retargeting: {
    entry: [
      'tags.bluekai.com',
      'stags.bluekai.com',
      'bcp.crwdcntrl.net',
      'tags.crwdcntrl.net',
      'cdn.krxd.net',
      'beacon.krxd.net',
      'usermatch.krxd.net',
      'consumer.krxd.net',
      'dpm.demdex.net',
      'cm.everesttech.net',
      'loadus.exelator.com',
      'loadm.exelator.com',
      'pixel.advertising.com',
      'ad.turn.com',
      'cdn.segment.com',
      'api.segment.io',
      'cdn.mxpnl.com',
      'api-js.mixpanel.com',
    ],
    auction: [],
    delivery: [],
    tracking: [
      'tags.bluekai.com',
      'bcp.crwdcntrl.net',
      'beacon.krxd.net',
      'dpm.demdex.net',
      'loadus.exelator.com',
      'match.adsrvr.org',
      'i.liadm.com',
      'tlx.3lift.com',
      'eb2.3lift.com',
      'idsync.rlcdn.com',
      'x.bidswitch.net',
      'us-u.openx.net',
      'ssp.yahoo.com',
      'ups.analytics.yahoo.com',
    ],
  },

  // ── Cookie Sync / ID Bridging ──────────────────────────────────────────
  // These are the glue that lets different ad networks share your identity
  cookieSync: {
    entry: [
      'match.adsrvr.org',
      'cm.g.doubleclick.net',
      'x.bidswitch.net',
      'us-u.openx.net',
      'idsync.rlcdn.com',
      'i.liadm.com',
      'sync.outbrain.com',
      'sync.mathtag.com',
      'match.sharethrough.com',
      'pixel.rubiconproject.com',
      'sync.search.spotxchange.com',
      'csync.loopme.com',
      'sync.1rx.io',
      'tg.socdm.com',
      'rtd-tm.everesttech.net',
      'usersync.pubmatic.com',
      'image4.pubmatic.com',
      'cookie.pubmatic.com',
      'ssum-sec.casalemedia.com',
      'ssum.casalemedia.com',
      'dis.criteo.com',
    ],
    auction: [],
    delivery: [],
    tracking: [
      'match.adsrvr.org',
      'cm.g.doubleclick.net',
      'x.bidswitch.net',
      'idsync.rlcdn.com',
      'dis.criteo.com',
    ],
  },
};

// ══════════════════════════════════════════════════════════════════════════════
// PREDICTIVE ENGINE
// Extracts all unique domains from the chain database and generates
// preemptive blocking rules
// ══════════════════════════════════════════════════════════════════════════════

function getAllChainDomains() {
  const domains = new Set();
  for (const [chain, stages] of Object.entries(AD_CHAINS)) {
    for (const [stage, hostnames] of Object.entries(stages)) {
      for (const h of hostnames) {
        // Extract the registrable domain (last 2 parts)
        const parts = h.split('.');
        if (parts.length >= 2) {
          // Add both the full hostname and the base domain
          domains.add(h);
          domains.add(parts.slice(-2).join('.'));
        }
      }
    }
  }
  return [...domains];
}

// Generate declarativeNetRequest rules for the entire chain
function generateChainRules(startId) {
  const domains = getAllChainDomains();
  const rules = [];
  let id = startId;

  for (const domain of domains) {
    rules.push({
      id: id++,
      priority: 1,
      action: { type: 'block' },
      condition: {
        urlFilter: `||${domain}`,
        resourceTypes: [
          'script', 'image', 'sub_frame', 'xmlhttprequest',
          'media', 'font', 'stylesheet', 'other', 'ping',
        ],
      },
    });
  }

  return rules;
}

// ══════════════════════════════════════════════════════════════════════════════
// PREDICTIVE CHAIN ANALYSIS
// Given a page URL, predict which ad chains are likely and pre-block
// ══════════════════════════════════════════════════════════════════════════════

// Sites known to use specific ad stacks
const SITE_AD_PROFILES = {
  // News sites → Google + Prebid + Native
  'cnn.com': ['google', 'prebid', 'native', 'retargeting'],
  'nytimes.com': ['google', 'prebid', 'native', 'retargeting'],
  'washingtonpost.com': ['google', 'prebid', 'native', 'retargeting'],
  'foxnews.com': ['google', 'prebid', 'native', 'video', 'retargeting'],
  'bbc.com': ['google', 'prebid'],
  'reuters.com': ['google', 'prebid', 'native'],
  'forbes.com': ['google', 'prebid', 'native', 'retargeting', 'video'],
  'dailymail.co.uk': ['google', 'prebid', 'native', 'video', 'retargeting'],
  'theguardian.com': ['google', 'prebid', 'native'],
  'usatoday.com': ['google', 'prebid', 'native', 'retargeting'],
  'huffpost.com': ['google', 'prebid', 'native', 'retargeting'],

  // Tech sites
  'theverge.com': ['google', 'prebid', 'native'],
  'arstechnica.com': ['google', 'prebid'],
  'wired.com': ['google', 'prebid', 'native', 'retargeting'],
  'cnet.com': ['google', 'prebid', 'native', 'video'],
  'techcrunch.com': ['google', 'prebid'],

  // Social
  'reddit.com': ['google', 'meta'],
  'twitter.com': ['google', 'meta'],
  'x.com': ['google', 'meta'],

  // Video
  'youtube.com': ['google', 'video'],
  'twitch.tv': ['google', 'video', 'prebid'],

  // Shopping
  'amazon.com': ['google', 'meta', 'retargeting'],
  'ebay.com': ['google', 'prebid', 'retargeting'],
  'walmart.com': ['google', 'meta', 'retargeting'],

  // Default: assume all chains
  '_default': ['google', 'prebid', 'native', 'retargeting', 'cookieSync'],
};

function predictAdChains(hostname) {
  // Find matching profile
  for (const [site, chains] of Object.entries(SITE_AD_PROFILES)) {
    if (hostname === site || hostname.endsWith('.' + site)) {
      return chains;
    }
  }
  return SITE_AD_PROFILES['_default'];
}

function getDomainsForChains(chainNames) {
  const domains = new Set();
  for (const name of chainNames) {
    const chain = AD_CHAINS[name];
    if (!chain) continue;
    for (const stage of Object.values(chain)) {
      for (const h of stage) {
        domains.add(h);
      }
    }
  }
  return [...domains];
}

// Export
if (typeof self !== 'undefined') {
  self.clawblockPredictor = {
    AD_CHAINS,
    getAllChainDomains,
    generateChainRules,
    predictAdChains,
    getDomainsForChains,
    SITE_AD_PROFILES,
  };
}
