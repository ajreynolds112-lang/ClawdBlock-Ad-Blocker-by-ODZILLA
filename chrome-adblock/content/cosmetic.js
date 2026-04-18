// ClawBlock - Dynamic Cosmetic Filter v2
// Catches ads, floating videos, newsletter popups, and modals injected after page load

(function () {
  'use strict';

  // ─── Selectors ─────────────────────────────────────────────────────────────

  const AD_SELECTORS = [
    // Google Ads
    '.adsbygoogle', 'ins.adsbygoogle', '[id^="google_ads_"]', '[id^="div-gpt-ad"]',
    '[data-ad-slot]', '[data-ad-client]',
    // Generic ad containers
    '[class*="ad-banner"]', '[class*="ad-container"]', '[class*="ad-wrapper"]',
    '[class*="ad-slot"]', '[class*="ad-unit"]',
    '[class*="sponsored-content"]', '[class*="sponsored-post"]',
    // Native ad widgets
    '[class*="taboola"]', '[id^="taboola-"]', '.OUTBRAIN', '[class*="outbrain"]',
    '[class*="revcontent"]', '[id*="mgid"]',
    '[class*="popup-ad"]', '[class*="interstitial-ad"]', '[class*="overlay-ad"]',
    '[class*="sticky-ad"]', '[class*="floating-ad"]', '[class*="adhesion-ad"]',
    // YouTube
    'ytd-display-ad-renderer', 'ytd-promoted-sparkles-web-renderer',
    'ytd-promoted-sparkles-text-search-renderer', 'ytd-compact-promoted-video-renderer',
    'ytd-in-feed-ad-layout-renderer', 'ytd-banner-promo-renderer',
    '#masthead-ad', '.video-ads', '.ytp-ad-module', '.ytp-ad-overlay-container',
  ];

  const ANNOYANCE_SELECTORS = [
    // Newsletter popups
    '[class*="newsletter-popup"]', '[class*="newsletter-modal"]', '[class*="newsletter-overlay"]',
    '[class*="newsletter-cta"]', '[class*="newsletter-signup"]', '[class*="newsletter-flyout"]',
    '[class*="subscribe-popup"]', '[class*="subscribe-modal"]', '[class*="subscribe-overlay"]',
    '[class*="subscribe-widget"]', '[class*="subscribe-banner"]', '[class*="subscribe-slide"]',
    '[class*="subscription-popup"]', '[class*="subscription-modal"]',
    '[class*="email-capture"]', '[class*="email-popup"]', '[class*="email-modal"]',
    '[class*="email-signup"]', '[class*="email-overlay"]',
    '[class*="signup-modal"]', '[class*="signup-popup"]',
    '[id*="newsletter-popup"]', '[id*="newsletter-modal"]', '[id*="subscribe-popup"]',
    '[id*="email-popup"]', '[id*="signup-popup"]',
    '.optinmonster-campaign', '[id^="om-"]', '.sumo-overlay',
    '.hustle-modal-overlay', '.hustle-popup', '.mailmunch-popup',
    '.bloom_popup', '.icegram', '[class*="klaviyo-popup"]', '[class*="sleeknote"]',
    '[class*="wisepops"]', '[class*="justuno"]', '[class*="convertflow"]', '[class*="privy-popup"]',

    // Floating / sticky / autoplay videos
    '[class*="floating-video"]', '[class*="floating-player"]', '[class*="floating_video"]',
    '[class*="sticky-video"]', '[class*="sticky-player"]', '[class*="sticky_video"]',
    '[class*="corner-video"]', '[class*="corner-player"]',
    '[class*="pip-video"]', '[class*="pip-player"]',
    '[class*="video-float"]', '[class*="video-sticky"]', '[class*="video-corner"]',
    '[class*="video-pip"]', '[class*="video-overlay"]', '[class*="video-popup"]',
    '[class*="fixed-video"]', '[class*="fixed-player"]',
    '[class*="autoplay-video"]',
    '[class*="jw-float"]', '[class*="jw-flag-floating"]',
    '[class*="connatix-float"]', '[class*="primis-float"]',
    '[id*="floating-video"]', '[id*="floating-player"]', '[id*="sticky-video"]',
    '[data-floating="true"]', '[data-sticky-video]',
    '.is-floating-player', '.is-sticky-player', '.powa-sticky', '.vidible-sticky',
    '[class*="anyclip"]', '[class*="primis-"]', '[class*="connatix-"]', '.ex-co-player',

    // Cookie consent
    '[class*="cookie-consent"]', '[class*="cookie-banner"]', '[class*="cookie-notice"]',
    '[class*="cookie-bar"]', '[class*="cookie-popup"]', '[class*="cookie-modal"]',
    '[id*="cookie-notice"]', '[id*="cookie-consent"]', '[id*="cookie-banner"]',
    '[class*="consent-banner"]', '[class*="consent-bar"]', '[class*="consent-popup"]',
    '[class*="gdpr-banner"]', '[class*="gdpr-popup"]', '[class*="gdpr-modal"]',
    '[class*="privacy-banner"]', '[class*="privacy-popup"]',
    '.cc-banner', '.cc-window', '.cc-dialog',
    '#CybotCookiebotDialog', '#CybotCookiebotDialogOverlay',
    '#onetrust-consent-sdk', '#onetrust-banner-sdk',
    '[class*="osano-cm"]', '[class*="iubenda-cs"]', '[class*="complianz"]',
    '[class*="termly-consent"]', '[class*="cookieyes"]', '[class*="cky-consent"]',

    // Chat widgets
    '.intercom-lightweight-app', '.intercom-app',
    '[class*="tawk-widget"]', '[id*="tawk-"]',
    '[class*="drift-widget"]', '[id*="drift-"]',
    '.fb-customerchat', '[class*="crisp-client"]',
    '[class*="zendesk-widget"]', '[class*="freshchat"]',
    '[class*="tidio-chat"]', '[class*="gorgias-chat"]',
    '[class*="hubspot-messages"]', '[class*="olark-"]',
    '[class*="smartsupp-widget"]', '[class*="livechat-widget"]',

    // Push notification prompts
    '[class*="push-notification"]', '[class*="push-prompt"]', '[class*="web-push"]',
    '[class*="webpush"]', '[class*="notification-prompt"]', '[class*="notification-popup"]',
    '[class*="onesignal-slidedown"]', '[id*="onesignal"]',

    // Anti-adblock
    '[class*="adblock-notice"]', '[class*="adblock-message"]', '[class*="adblocker-notice"]',
    '[class*="adblock-overlay"]', '[class*="adblock-modal"]',
    '[id*="adblock-notice"]', '[id*="adblocker"]',

    // App install banners
    '[class*="app-banner"]', '[class*="smart-banner"]', '[class*="app-download"]',
    '[class*="app-install"]', '[class*="open-in-app"]', '[id*="branch-banner"]',

    // Exit intent / promo popups
    '[class*="exit-intent"]', '[class*="exit_intent"]', '[class*="exitintent"]',
    '[class*="welcome-popup"]', '[class*="welcome-modal"]',
    '[class*="discount-popup"]', '[class*="discount-modal"]',
    '[class*="promo-popup"]', '[class*="promo-modal"]',
    '[class*="coupon-popup"]', '[class*="coupon-modal"]',
    '[class*="spin-wheel"]', '[class*="spin-to-win"]',

    // Surveys
    '[class*="survey-popup"]', '[class*="survey-modal"]',
    '[class*="feedback-widget"]', '[class*="feedback-popup"]',
    '[class*="nps-survey"]', '[class*="nps-widget"]',
    '[class*="qualaroo"]', '[class*="usabilla"]',

    // Paywalls
    '[class*="paywall-overlay"]', '[class*="paywall-modal"]',
    '[class*="meter-wall"]', '[class*="registration-wall"]',
    '[class*="subscribe-wall"]', '[id*="paywall"]',
  ];

  const ALL_SELECTORS = [...AD_SELECTORS, ...ANNOYANCE_SELECTORS];
  const COMBINED = ALL_SELECTORS.join(', ');

  // ─── Hide Logic ────────────────────────────────────────────────────────────

  function hideElement(el) {
    if (el && !el.dataset.clawblockHidden) {
      el.style.setProperty('display', 'none', 'important');
      el.style.setProperty('visibility', 'hidden', 'important');
      el.style.setProperty('height', '0', 'important');
      el.style.setProperty('min-height', '0', 'important');
      el.style.setProperty('max-height', '0', 'important');
      el.style.setProperty('overflow', 'hidden', 'important');
      el.style.setProperty('pointer-events', 'none', 'important');
      el.dataset.clawblockHidden = 'true';
    }
  }

  function scanAndHide(root) {
    if (!root || !root.querySelectorAll) return;
    try {
      root.querySelectorAll(COMBINED).forEach(hideElement);
    } catch (e) {}
  }

  // ─── Floating Video Detection (heuristic) ─────────────────────────────────
  // Some floating videos don't have obvious class names. Detect by behavior:
  // fixed/absolute positioned video/iframe elements that are small and in corners.

  function detectFloatingMedia() {
    const media = document.querySelectorAll('video, iframe[src*="youtube"], iframe[src*="player"], iframe[src*="embed"]');
    media.forEach((el) => {
      if (el.dataset.clawblockChecked) return;
      el.dataset.clawblockChecked = 'true';

      const checkFloat = () => {
        const style = window.getComputedStyle(el.parentElement || el);
        const pos = style.position;
        const zIndex = parseInt(style.zIndex) || 0;
        const rect = el.getBoundingClientRect();

        // Heuristic: fixed/absolute + high z-index + small size + near corner = floating
        if ((pos === 'fixed' || pos === 'sticky') && zIndex > 100) {
          const isSmall = rect.width < 450 && rect.height < 350;
          const isCorner = (rect.right > window.innerWidth - 50 || rect.left < 50) &&
                           (rect.bottom > window.innerHeight - 50 || rect.top < 50);
          if (isSmall || isCorner) {
            hideElement(el.parentElement || el);
          }
        }
      };

      // Check now and again after a delay (videos often become floating after scroll)
      checkFloat();
      setTimeout(checkFloat, 3000);
      setTimeout(checkFloat, 8000);
    });
  }

  // ─── Scroll-lock fix ───────────────────────────────────────────────────────
  // When we hide modals, the page might still have scroll locked.

  function fixScrollLock() {
    const html = document.documentElement;
    const body = document.body;
    const htmlStyle = window.getComputedStyle(html);
    const bodyStyle = window.getComputedStyle(body);

    if (htmlStyle.overflow === 'hidden' || bodyStyle.overflow === 'hidden') {
      // Check if there's actually a visible modal. If not, unlock.
      const visibleModals = document.querySelectorAll(
        '[class*="modal"]:not([data-clawblock-hidden]), [class*="overlay"]:not([data-clawblock-hidden])'
      );
      let hasRealModal = false;
      visibleModals.forEach((m) => {
        const s = window.getComputedStyle(m);
        if (s.display !== 'none' && s.visibility !== 'hidden' && s.opacity !== '0') {
          // Check if it looks like a UI modal (not an ad/newsletter we hid)
          if (!m.dataset.clawblockHidden) hasRealModal = true;
        }
      });

      if (!hasRealModal) {
        html.style.setProperty('overflow', 'auto', 'important');
        body.style.setProperty('overflow', 'auto', 'important');
        html.style.setProperty('position', 'static', 'important');
        body.style.setProperty('position', 'static', 'important');
      }
    }
  }

  // ─── Init ──────────────────────────────────────────────────────────────────

  // Wait for body
  function init() {
    if (!document.body) {
      requestAnimationFrame(init);
      return;
    }

    // Initial scan
    scanAndHide(document.body);
    detectFloatingMedia();

    // MutationObserver for dynamically injected elements
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (node.nodeType === Node.ELEMENT_NODE) {
            if (node.matches && (() => { try { return node.matches(COMBINED); } catch(e) { return false; } })()) {
              hideElement(node);
            }
            scanAndHide(node);

            // Check if a new video/iframe was added
            if (node.tagName === 'VIDEO' || node.tagName === 'IFRAME' ||
                node.querySelector && node.querySelector('video, iframe')) {
              setTimeout(detectFloatingMedia, 500);
            }
          }
        }
      }
    });

    observer.observe(document.body, { childList: true, subtree: true });

    // Periodic scans — catch delayed/lazy-loaded annoyances
    setInterval(() => {
      scanAndHide(document.body);
      detectFloatingMedia();
      fixScrollLock();
    }, 2500);

    // Also check on scroll (floating videos often appear on scroll)
    let scrollTimeout;
    window.addEventListener('scroll', () => {
      clearTimeout(scrollTimeout);
      scrollTimeout = setTimeout(() => {
        detectFloatingMedia();
      }, 500);
    }, { passive: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
