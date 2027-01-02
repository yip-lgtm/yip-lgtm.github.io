(function () {
  // Only rewrite MiniMax / openrouter/free. Do not force-rewrite valid free models.
  var BLOCK = /minimax|openrouter\/free/i;
  var FALLBACK = [
    "nvidia/nemotron-3-ultra-550b-a55b:free",
    "google/gemma-4-31b-it:free",
    "inclusionai/ling-3.2-flash:free",
    "nvidia/nemotron-3.5-lightning:free",
    "baidu/ernie-5.5-flash-preview:free",
    "google/gemma-4-26b-a4b-it:free"
  ];
  var orig = window.fetch;
  window.fetch = function (url, opt) {
    opt = opt || {};
    var u = String(url || "");
    if (u.indexOf("openrouter.ai") === -1) return orig.call(this, url, opt);

    // Always clone headers so Authorization is not lost on rewrite/retry
    var headers = Object.assign({}, opt.headers || {});
    // Normalize Authorization if present as bare key
    if (headers.Authorization && String(headers.Authorization).indexOf("Bearer ") !== 0) {
      headers.Authorization = "Bearer " + String(headers.Authorization).replace(/^Bearer\s+/i, "");
    }
    if (headers.authorization && !headers.Authorization) {
      headers.Authorization = headers.authorization;
      delete headers.authorization;
    }

    if (opt.body && typeof opt.body === "string") {
      try {
        var b = JSON.parse(opt.body);
        var m = String(b.model || "");
        if (!m || BLOCK.test(m)) {
          b.model = FALLBACK[0];
          opt = Object.assign({}, opt, { headers: headers, body: JSON.stringify(b) });
        } else {
          opt = Object.assign({}, opt, { headers: headers });
        }
      } catch (e) {
        opt = Object.assign({}, opt, { headers: headers });
      }
    } else {
      opt = Object.assign({}, opt, { headers: headers });
    }

    return orig.call(this, url, opt).then(function (res) {
      return res.clone().json().then(function (j) {
        var msg = (j && j.error && j.error.message) || "";
        if (/unavailable for free|minimax|Missing Authentication/i.test(msg)) {
          var b2;
          try { b2 = JSON.parse(opt.body || "{}"); } catch (e) { b2 = {}; }
          var cur = b2.model || "";
          var idx = FALLBACK.indexOf(cur);
          b2.model = FALLBACK[(idx + 1) % FALLBACK.length];
          // Retry with same headers (Authorization included)
          return orig.call(window, url, Object.assign({}, opt, { headers: headers, body: JSON.stringify(b2) }));
        }
        return res;
      }).catch(function () { return res; });
    });
  };
})();
