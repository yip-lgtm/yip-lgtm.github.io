(function () {
  var MEALS = ["早", "午", "晚", "加"];
  var CHIPS = ["白飯半碗", "白切鴿", "蒸魚", "蛋兩隻", "豆漿", "香蕉", "雞胸", "豆腐", "菜心", "麥皮", "熱小米粥"];
  var meal = "午";
  var MODELS = [
    "nvidia/nemotron-3-ultra-550b-a55b:free",
    "google/gemma-4-31b-it:free",
    "inclusionai/ling-3.2-flash:free",
    "nvidia/nemotron-3.5-lightning:free",
    "baidu/ernie-5.5-flash-preview:free",
    "google/gemma-4-26b-a4b-it:free"
  ];
  function hkDate() {
    return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Hong_Kong" });
  }
  function wd() {
    return new Date().toLocaleString("en-US", { timeZone: "Asia/Hong_Kong", weekday: "short" }).slice(0, 3);
  }
  function load() {
    try { return JSON.parse(localStorage.getItem("yipmma-v1") || "{}"); } catch (e) { return {}; }
  }
  function pack(s) {
    return { v: 1, at: Date.now(), date: hkDate(), profile: s.profile || {}, scans: s.scans || [], foods: s.foods || [], reports: s.reports || [], sessions: s.sessions || [], runs: s.runs || [], weights: s.weights || [], remarks: s.remarks || {}, lastKg: s.lastKg };
  }
  function save(s) {
    var e = pack(s);
    localStorage.setItem("yipmma-v1", JSON.stringify(e));
    return e;
  }
  function st() {
    var s = load();
    s.profile = s.profile || {}; s.foods = s.foods || []; s.reports = s.reports || []; s.runs = s.runs || []; s.scans = s.scans || []; s.weights = s.weights || []; s.remarks = s.remarks || {}; s.sessions = s.sessions || [];
    return s;
  }
  function latestScan(s) { var a = s.scans || []; return a.length ? a[a.length - 1] : null; }
  function todayFoods(s) { var d = hkDate(); return (s.foods || []).filter(function (x) { return x.date === d; }); }
  function num(id) {
    var raw = String(document.getElementById(id).value || "").replace(",", ".");
    var n = Number(raw);
    return Number.isFinite(n) && raw !== "" ? n : null;
  }
  function paintScan() {
    var s = st(), sc = latestScan(s), p = s.profile || {};
    document.getElementById("h").value = p.heightCm || 168;
    document.getElementById("t").value = p.targetKg || p.boxingTargetKg || 54.5;
    if (!sc) {
      document.getElementById("kg").textContent = "\u2014";
      document.getElementById("bf").textContent = "\u2014";
      document.getElementById("mk").textContent = "\u2014";
      document.getElementById("bmr").textContent = "\u2014";
      document.getElementById("sum").textContent = "\u672a\u6709\u78c5\u6578\u3002\u4e0b\u9762\u56db\u683c\u586b\u5b8c\u518d\u4fdd\u5b58\u3002";
      return;
    }
    document.getElementById("kg").textContent = (sc.kg || s.lastKg || "\u2014") + " kg";
    document.getElementById("bf").textContent = sc.bodyFatPct != null ? sc.bodyFatPct + "%" : "\u2014";
    document.getElementById("mk").textContent = sc.muscleKg != null ? sc.muscleKg + " kg" : "\u2014";
    document.getElementById("bmr").textContent = sc.bmr || "\u2014";
    var tgt = Number(p.targetKg || 54.5), kg = Number(sc.kg || 0), gap = kg && tgt ? (kg - tgt).toFixed(2) : "\u2014";
    document.getElementById("sum").textContent = sc.date + " \u00b7 \u9ad8\u904e\u76ee\u6a19 " + tgt + " kg " + gap + " kg\u3002BMI " + (sc.bmi || "?");
    if (!document.getElementById("inKg").value) {
      document.getElementById("inKg").value = sc.kg != null ? sc.kg : "";
      document.getElementById("inBf").value = sc.bodyFatPct != null ? sc.bodyFatPct : "";
      document.getElementById("inMk").value = sc.muscleKg != null ? sc.muscleKg : "";
      document.getElementById("inBmr").value = sc.bmr != null ? sc.bmr : "";
    }
  }
  function buildScan() {
    var kg = num("inKg"), bf = num("inBf"), mk = num("inMk"), bmr = num("inBmr"), h = num("h") || 168;
    if (kg == null) return { ok: false, error: "\u8981\u6709\u9ad4\u91cd kg" };
    var fatKg = bf != null ? Math.round(((kg * bf) / 100) * 100) / 100 : null;
    var leanKg = fatKg != null ? Math.round((kg - fatKg) * 100) / 100 : null;
    var musclePct = mk != null && kg > 0 ? Math.round((mk / kg) * 1000) / 10 : null;
    var hm = h / 100;
    var bmi = Math.round((kg / (hm * hm)) * 10) / 10;
    var prev = latestScan(st()) || {};
    return { ok: true, scan: Object.assign({}, prev, { date: hkDate(), kg: kg, bodyFatPct: bf, muscleKg: mk, bmr: bmr, fatKg: fatKg, leanKg: leanKg, musclePct: musclePct, bmi: bmi }) };
  }
  function saveScan() {
    var r = buildScan();
    if (!r.ok) { document.getElementById("scanOk").textContent = r.error; return; }
    var s = st(), d = hkDate();
    s.scans = (s.scans || []).filter(function (x) { return x.date !== d; });
    s.scans.push(r.scan);
    s.scans = s.scans.sort(function (a, b) { return a.date.localeCompare(b.date); }).slice(-60);
    s.weights = (s.weights || []).filter(function (x) { return x.date !== d; });
    s.weights.push({ date: d, kg: r.scan.kg });
    s.lastKg = r.scan.kg;
    s.profile = s.profile || {};
    s.profile.heightCm = num("h") || s.profile.heightCm || 168;
    s.profile.targetKg = num("t") || s.profile.targetKg || 54.5;
    var packed = save(s);
    document.getElementById("scanOk").textContent = "\u5df2\u4fdd\u5b58 " + d;
    paintScan();
    pushBackup(packed, true);
  }
  function b64(str) {
    var t = new TextEncoder().encode(str), n = "";
    t.forEach(function (e) { n += String.fromCharCode(e); });
    return btoa(n);
  }
  function ghCfg() {
    return {
      token: (document.getElementById("ghToken").value || localStorage.getItem("yipmma-gh-token") || "").trim(),
      repo: (document.getElementById("ghRepo").value || localStorage.getItem("yipmma-gh-repo") || "yip-lgtm/yipmma-data").trim(),
      path: (document.getElementById("ghPath").value || localStorage.getItem("yipmma-gh-path") || "backup/data.json").trim()
    };
  }
  function saveGhCfg() {
    var c = ghCfg();
    localStorage.setItem("yipmma-gh-token", c.token);
    localStorage.setItem("yipmma-gh-repo", c.repo);
    localStorage.setItem("yipmma-gh-path", c.path);
    return c;
  }
  async function pushBackup(data, quiet) {
    var c = saveGhCfg();
    var el = document.getElementById("ghStatus");
    if (!c.token) { if (!quiet) el.textContent = "\u672a\u8a2d GitHub token\uff0c\u53ea\u4fdd\u5b58\u5728\u9019\u90e8\u624b\u6a5f\u3002"; return { ok: false, error: "no token" }; }
    var parts = c.repo.split("/");
    if (parts.length !== 2) { el.textContent = "repo \u8981 owner/name"; return { ok: false }; }
    var url = "https://api.github.com/repos/" + parts[0] + "/" + parts[1] + "/contents/" + c.path.replace(/^\/+/, "");
    var headers = { Authorization: "Bearer " + c.token, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json" };
    el.textContent = "pushing\u2026";
    try {
      var get = await fetch(url, { headers: headers });
      var sha = null;
      if (get.ok) sha = (await get.json()).sha;
      else if (get.status !== 404) { el.textContent = "\u8b80\u6a94\u5931\u6557 " + get.status; return { ok: false }; }
      var payload = { message: "backup " + (data.date || hkDate()), content: b64(JSON.stringify(data, null, 2)), branch: "main" };
      if (sha) payload.sha = sha;
      var put = await fetch(url, { method: "PUT", headers: headers, body: JSON.stringify(payload) });
      if (!put.ok) { el.textContent = "git push \u5931\u6557 " + put.status; return { ok: false }; }
      el.textContent = "\u5df2 push " + new Date().toLocaleString("zh-HK");
      localStorage.setItem("yipmma-gh-status", el.textContent);
      return { ok: true };
    } catch (err) { el.textContent = "git push \u5931\u6557\uff1a\u7db2\u8def"; return { ok: false }; }
  }
  function renderMeals() {
    var box = document.getElementById("meals"); box.innerHTML = "";
    MEALS.forEach(function (m) {
      var b = document.createElement("button");
      b.className = "ghost chip" + (m === meal ? " on" : "");
      b.textContent = m;
      b.onclick = function () { meal = m; renderMeals(); };
      box.appendChild(b);
    });
  }
  function renderChips() {
    var box = document.getElementById("chips"); box.innerHTML = "";
    CHIPS.forEach(function (c) {
      var b = document.createElement("button");
      b.className = "ghost chip"; b.textContent = c;
      b.onclick = function () { addFood(c); };
      box.appendChild(b);
    });
  }
  function renderFood() {
    var s = st(), list = document.getElementById("foodList"), arr = todayFoods(s);
    list.innerHTML = "";
    if (!arr.length) { list.innerHTML = "<li class='muted'>\u672a\u8a18\u3002\u98df\u5b8c\u5373\u52a0\u3002</li>"; return; }
    arr.forEach(function (x) {
      var li = document.createElement("li");
      li.innerHTML = "<span><span class='muted'>" + x.meal + "</span> " + x.text + "</span>";
      var d = document.createElement("button"); d.className = "del"; d.textContent = "\u522a";
      d.onclick = function () { var s = st(); s.foods = (s.foods || []).filter(function (f) { return f.id !== x.id; }); save(s); renderFood(); };
      li.appendChild(d); list.appendChild(li);
    });
  }
  function addFood(text) {
    text = (text || document.getElementById("food").value || "").trim();
    if (!text) return;
    var s = st();
    s.foods.push({ id: Date.now() + "-" + Math.random().toString(16).slice(2), date: hkDate(), meal: meal, text: text });
    s.foods = s.foods.slice(-400); save(s);
    document.getElementById("food").value = ""; renderFood();
  }
  function payload() {
    var s = st(), sc = latestScan(s) || {}, p = s.profile || {};
    var day = { Sun: "\u6062\u5fa9", Mon: "\u6ed1\u6b65", Tue: "Pivot", Wed: "\u67b6\u52e2", Thu: "\u74b0\u7e5e", Fri: "\u523a\u62f3", Sat: "\u79fb\u52d5" }[wd()] || "";
    return { date: hkDate(), weekday: wd(), todaySkill: day, heightCm: Number(document.getElementById("h").value || p.heightCm || 168), boxingTargetKg: Number(document.getElementById("t").value || p.targetKg || 54.5), scan: sc, lastKg: s.lastKg || sc.kg, foodsToday: todayFoods(s), journeyRemark: (s.remarks || {})[hkDate()] || document.getElementById("remark").value || "", lastRun: (s.runs || []).slice(-1)[0] || null, program: "\u6bcf\u65e5\u6d1b\u99ac 10 + A-E 15\u3002\u7981\u6b62\u5e36\u6c27\u71b1\u8eab\u3002" };
  }
  function localReport(d) {
    var kg = d.lastKg, tgt = d.boxingTargetKg;
    var foods = d.foodsToday.map(function (x) { return x.meal + x.text; }).join("\u3001") || "\u672a\u8a18\u98df";
    var r = d.journeyRemark || "\u7121 remark";
    var gap = kg && tgt ? (Number(kg) - Number(tgt)).toFixed(2) : "?";
    return ["1) \u800c\u5bb6\u72c0\u614b", kg ? "\u9ad4\u91cd " + kg + " kg\uff0c\u8ddd\u76ee\u6a19 " + tgt + " kg \u5dee " + gap + " kg\u3002" : "\u4ecd\u672a\u5165\u4eca\u65e5\u78c5\u3002", "Remark\uff1a" + r, "", "2) \u76ee\u6a19", "\u5916\u570d\u578b\u5b88\u808c\u3001\u6162\u843d\u6c34\u3002\u9ad4\u8102\u4f4e\u5514\u597d\u731c\u9913\u3002", "", "3) \u98f2\u98df", "\u4eca\u65e5\uff1a" + foods + "\u3002\u7df4\u5b8c\u71b1\u5c0f\u7c73\u7ca5 + \u86cb\u767d\u3002", "", "4) 9 \u5206\u9418\u8003\u9a57", d.lastRun ? "\u5df2\u6709\u8ddd\u96e2\u3002\u53ea\u4fc2\u5206\u6790\u3002" : "\u672c\u9031\u6e2c\u4e00\u6b21\u5373\u53ef\u3002", "", "5) \u8a13\u7df4", "\u4eca\u65e5\uff1a" + d.todaySkill + " \u00b7 \u6d1b\u99ac 10 + A-E 15\u3002\u8d85\u54e5\u5514\u597d\u5e36\u6c27\u3002"].join("\n");
  }
  function orderModels() {
    var pick = (document.getElementById("model") && document.getElementById("model").value) || MODELS[0];
    var list = MODELS.slice();
    if (list.indexOf(pick) === -1) list.unshift(pick);
    else {
      list = list.filter(function (m) { return m !== pick; });
      list.unshift(pick);
    }
    return list;
  }
  function authHeader(key) {
    var k = String(key || "").trim();
    if (!k) return "";
    if (/^Bearer\s+/i.test(k)) return k;
    return "Bearer " + k;
  }
  async function llm(d) {
    var key = (document.getElementById("key").value || localStorage.getItem("yipmma-openrouter-key") || "").trim();
    if (key) localStorage.setItem("yipmma-openrouter-key", key);
    if (!key) return { ok: true, text: localReport(d), via: "local" };
    var auth = authHeader(key);
    var sys = "\u4f60\u662f\u9999\u6e2f\u79c1\u6559\u3002\u7e41\u4e2d\u53e3\u8a9e\u3002" + d.heightCm + "cm \u5916\u570d\u62f3\u64ca\u3002\u6bcf\u65e5\u6d1b\u99ac 10 + A-E 15\u3002\u7981\u6b62\u5e36\u6c27\u71b1\u8eab\u3002\u4e94\u6bb5\uff1a\u72c0\u614b(\u5305 remark)\u3001\u76ee\u6a19\u3001\u98f2\u98df\u30019\u5206\u9418\u3001\u8a13\u7df4\u3002\u5b88\u808c\u8089\u3002";
    var models = orderModels();
    var errors = [];
    try {
      for (var mi = 0; mi < models.length; mi++) {
        var res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": auth,
            "HTTP-Referer": "https://yip-lgtm.github.io/yipmma/",
            "X-Title": "outboxing stance"
          },
          body: JSON.stringify({ model: models[mi], max_tokens: 1200, temperature: 0.4, messages: [{ role: "system", content: sys }, { role: "user", content: JSON.stringify(d) }] })
        });
        var j = await res.json().catch(function () { return {}; });
        var text = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
        if (res.ok && text) return { ok: true, text: text.trim(), via: models[mi] };
        var msg = (j.error && (j.error.message || j.error.code)) || ("HTTP " + res.status);
        errors.push(models[mi].split("/").pop() + ": " + msg);
      }
      return { ok: false, error: errors.join("\n") || "all free models failed" };
    } catch (e) {
      return { ok: true, text: localReport(d) + "\n\n(\u7db2\u8def\u5931\u6557)", via: "local" };
    }
  }
  document.getElementById("saveProf").onclick = function () {
    var s = st(); s.profile = s.profile || {};
    s.profile.heightCm = num("h") || 168; s.profile.targetKg = num("t") || 54.5; s.profile.boxingTargetKg = s.profile.targetKg; save(s);
  };
  document.getElementById("saveScan").onclick = saveScan;
  document.getElementById("addFood").onclick = function () { addFood(); };
  document.getElementById("food").addEventListener("keydown", function (e) { if (e.key === "Enter") addFood(); });
  document.getElementById("saveRemark").onclick = function () {
    var s = st(); s.remarks = s.remarks || {}; s.remarks[hkDate()] = document.getElementById("remark").value.trim(); save(s);
    document.getElementById("remarkOk").textContent = "\u5df2\u4fdd\u5b58 " + hkDate();
  };
  document.getElementById("go").onclick = async function () {
    document.getElementById("err").textContent = ""; document.getElementById("go").textContent = "\u5206\u6790\u4e2d\u2026";
    var s = st(); s.remarks = s.remarks || {}; s.remarks[hkDate()] = document.getElementById("remark").value.trim(); save(s);
    var r = await llm(payload());
    document.getElementById("go").textContent = "\u7522\u751f\u4eca\u65e5\u5831\u544a";
    if (!r.ok) { document.getElementById("err").textContent = r.error; return; }
    document.getElementById("report").textContent = r.text + (r.via ? "\n\n\u2014 " + r.via : "");
    s = st(); s.reports = [{ date: hkDate(), text: r.text, via: r.via }].concat(s.reports || []).slice(0, 20); save(s);
  };
  document.getElementById("pushBtn").onclick = function () { pushBackup(pack(st()), false); };
  document.getElementById("key").value = localStorage.getItem("yipmma-openrouter-key") || "";
  document.getElementById("ghToken").value = localStorage.getItem("yipmma-gh-token") || "";
  document.getElementById("ghRepo").value = localStorage.getItem("yipmma-gh-repo") || "yip-lgtm/yipmma-data";
  document.getElementById("ghPath").value = localStorage.getItem("yipmma-gh-path") || "backup/data.json";
  document.getElementById("ghStatus").textContent = localStorage.getItem("yipmma-gh-status") || "";
  var s0 = st();
  document.getElementById("remark").value = (s0.remarks || {})[hkDate()] || "";
  var lastR = (s0.reports || [])[0];
  if (lastR && lastR.date === hkDate()) document.getElementById("report").textContent = lastR.text;
  renderMeals(); renderChips(); renderFood(); paintScan();
})();
