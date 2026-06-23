(function () {
  var TIER_REDIRECTS = {
    "Tier 1": "https://go.oncehub.com/pompa-consultation-t1",
    "Tier 2": "https://go.oncehub.com/pompa-consultation-t2",
    "Tier 3": "https://go.oncehub.com/pompa-consultation-t3",
  };

  // GHL stores the query key as the select's name attribute
  var FIELD_QUERY_KEY = "lead-quality_129pi";

  // ── Helpers ──────────────────────────────────────────────────────────────

  function findDropdown() {
    var sel =
      document.querySelector('select[name="' + FIELD_QUERY_KEY + '"]') ||
      document.querySelector('select[id="' + FIELD_QUERY_KEY + '"]');

    if (!sel) {
      // Fallback: any select whose options contain "Tier 1"
      document.querySelectorAll("select").forEach(function (s) {
        if (!sel) {
          for (var i = 0; i < s.options.length; i++) {
            if (/^Tier [123]$/.test(s.options[i].text.trim())) {
              sel = s;
              break;
            }
          }
        }
      });
    }
    return sel;
  }

  function getSelectedTier() {
    var sel = findDropdown();
    if (!sel || sel.selectedIndex < 0) return null;
    var text = sel.options[sel.selectedIndex].text.trim();
    return TIER_REDIRECTS[text] ? text : null;
  }

  function getRedirectUrl() {
    var tier =
      getSelectedTier() || sessionStorage.getItem("ghl_lead_type_tier");
    return tier ? TIER_REDIRECTS[tier] : null;
  }

  function redirect() {
    var url = getRedirectUrl();
    if (url) window.location.href = url;
  }

  // ── Save tier on change ───────────────────────────────────────────────────

  function attachDropdownListener() {
    var sel = findDropdown();
    if (sel) {
      sel.addEventListener("change", function () {
        var text = this.options[this.selectedIndex].text.trim();
        if (TIER_REDIRECTS[text]) {
          sessionStorage.setItem("ghl_lead_type_tier", text);
        }
      });
    } else {
      setTimeout(attachDropdownListener, 400);
    }
  }

  // ── XHR interception (GHL uses XHR for order submission) ─────────────────

  var _open = XMLHttpRequest.prototype.open;
  var _send = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function (method, url) {
    this._ghlUrl = url;
    _open.apply(this, arguments);
  };

  XMLHttpRequest.prototype.send = function () {
    var xhr = this;
    xhr.addEventListener("load", function () {
      if (xhr.status !== 200 || !xhr._ghlUrl) return;
      if (!/\/(order|checkout|purchase|payment)/i.test(xhr._ghlUrl)) return;
      try {
        var data = JSON.parse(xhr.responseText);
        var ok =
          data.status === "success" ||
          data.success === true ||
          (data.data && data.data.orderId) ||
          (data.order && data.order.id);
        if (ok) setTimeout(redirect, 300);
      } catch (e) {}
    });
    _send.apply(this, arguments);
  };

  // ── Fetch interception ────────────────────────────────────────────────────

  var _fetch = window.fetch;
  window.fetch = function (input, init) {
    var url = typeof input === "string" ? input : input && input.url ? input.url : "";
    return _fetch.apply(this, arguments).then(function (response) {
      if (response.ok && /\/(order|checkout|purchase|payment)/i.test(url)) {
        response
          .clone()
          .json()
          .then(function (data) {
            var ok =
              data.status === "success" ||
              data.success === true ||
              (data.data && data.data.orderId) ||
              (data.order && data.order.id);
            if (ok) setTimeout(redirect, 300);
          })
          .catch(function () {});
      }
      return response;
    });
  };

  // ── GHL custom order-success event ───────────────────────────────────────
  // GHL dispatches "orderFormSubmitSuccess" on the document after payment

  document.addEventListener(
    "orderFormSubmitSuccess",
    function (e) {
      var url = getRedirectUrl();
      if (!url) return;
      e.stopImmediatePropagation();
      setTimeout(function () {
        window.location.href = url;
      }, 150);
    },
    true // capture phase — runs before GHL's own handler
  );

  // ── location.href override (last-resort safety net) ───────────────────────
  // Catches GHL doing window.location.href = "/thank-you" directly

  try {
    var _locDesc = Object.getOwnPropertyDescriptor(Location.prototype, "href");
    if (_locDesc && _locDesc.set) {
      Object.defineProperty(Location.prototype, "href", {
        get: _locDesc.get,
        set: function (url) {
          var tierUrl = getRedirectUrl();
          if (
            tierUrl &&
            /thank|confirmation|success|order-confirmed/i.test(url)
          ) {
            _locDesc.set.call(this, tierUrl);
          } else {
            _locDesc.set.call(this, url);
          }
        },
        configurable: true,
      });
    }
  } catch (e) {}

  // ── Init ──────────────────────────────────────────────────────────────────

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", attachDropdownListener);
  } else {
    attachDropdownListener();
  }
})();
