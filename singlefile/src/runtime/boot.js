/*
 * GameDeck single-file runtime: runs first inside each game's sandboxed frame.
 *
 * The frame has an opaque origin (sandbox without allow-same-origin), so a game can never
 * read GameDeck's own storage. GameDeck sends the game's files in a message; this script:
 *   - keeps them in an in-memory file system under a virtual root URL (https://game.gamedeck.invalid/)
 *   - patches fetch, XMLHttpRequest, Worker, Audio and the src/href setters of media, script,
 *     image and link elements so that requests for the game's files are served from memory
 *   - rewrites static references in the entry HTML and in CSS files
 *   - replaces localStorage, sessionStorage and document.cookie with copies that GameDeck
 *     saves for the game (the real ones are unavailable on an opaque origin)
 *   - reports loading, errors and missing files, and handles volume, pause and screenshots
 * Then it writes the game's HTML into the document.
 */
(function () {
  "use strict";
  var PARENT = window.parent;
  var ROOT = "https://game.gamedeck.invalid/";
  var vfs = Object.create(null);
  var aliases = Object.create(null);
  var aliasPrefixes = [];
  var reported = Object.create(null);
  var state = { volume: 1, muted: false, hiddenMute: false };
  // Hosted edition only (--allow-external): games may keep their own https <base> and load files from the web.
  var allowExternal = false;

  function post(msg) {
    msg.source = "gamedeck-game";
    try { PARENT.postMessage(msg, "*"); } catch (e) {}
  }

  /* ── virtual file system ─────────────────────────────── */
  function normalize(path) {
    var out = [];
    path.split("/").forEach(function (seg) {
      if (!seg || seg === ".") return;
      if (seg === "..") out.pop();
      else out.push(seg);
    });
    return out.join("/");
  }
  function toPath(url) {
    if (url == null) return null;
    url = String(url);
    if (!url || /^(blob:|data:|javascript:|mailto:|#)/i.test(url)) return null;
    // Some games build URLs from location, which inside the player is about:srcdoc.
    var m = /^about:(?:\/\/)?srcdoc\/?/i.exec(url);
    if (m) url = url.slice(m[0].length);
    else if (/^about:/i.test(url)) return null;
    var abs;
    try { abs = new URL(url, document.baseURI).href; } catch (e) { return null; }
    if (abs.indexOf(ROOT) !== 0) return null;
    var p = abs.slice(ROOT.length).split(/[?#]/)[0];
    try { p = decodeURIComponent(p); } catch (e) {}
    return normalize(p);
  }
  function entryFor(path) {
    if (path == null) return null;
    if (vfs[path]) return vfs[path];
    var a = aliases[path] || aliases[path.toLowerCase()];
    if (a && vfs[a]) return vfs[a];
    for (var i = 0; i < aliasPrefixes.length; i++) {
      var from = aliasPrefixes[i][0];
      if (path.indexOf(from) === 0) {
        var alt = aliasPrefixes[i][1] + path.slice(from.length);
        if (vfs[alt]) return vfs[alt];
      }
    }
    // Case-insensitive match (games written on Windows or macOS sometimes get the case wrong).
    var lower = path.toLowerCase();
    for (var k in vfs) if (k.toLowerCase() === lower) return vfs[k];
    return null;
  }
  function missing(path) {
    if (reported[path]) return;
    reported[path] = 1;
    post({ type: "gamedeck:missing", path: path });
  }
  function lookup(url) {
    var path = toPath(url);
    if (path == null) return null;
    var e = entryFor(path);
    if (!e) missing(path);
    return e;
  }
  var decoder = new TextDecoder();
  function text(e) { return decoder.decode(e.bytes); }
  function blobUrl(e) {
    if (!e.url) {
      var body = e.bytes;
      if (e.mime === "text/css") body = rewriteCss(text(e), e.path);
      e.url = URL.createObjectURL(new Blob([body], { type: e.mime }));
    }
    return e.url;
  }
  function mapUrl(url) {
    var e = lookup(url);
    return e ? blobUrl(e) : url;
  }
  function resolveFrom(ref, basePath) {
    try { return new URL(ref, ROOT + basePath).href; } catch (e) { return ref; }
  }
  function rewriteCss(css, cssPath) {
    css = css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, function (m, q, ref) {
      if (/^(data:|blob:|#)/i.test(ref)) return m;
      var e = lookup(resolveFrom(ref.trim(), cssPath));
      return e ? 'url("' + blobUrl(e) + '")' : m;
    });
    return css.replace(/@import\s+(['"])([^'"]+)\1/gi, function (m, q, ref) {
      var e = lookup(resolveFrom(ref, cssPath));
      return e ? '@import "' + blobUrl(e) + '"' : m;
    });
  }

  var REWRITE_TAGS = /^(script|img|link|audio|video|source|track|embed|input|image|object|use)$/i;
  function rewriteHtml(html, htmlPath) {
    html = html.replace(/<([a-zA-Z][\w:-]*)(\s[^<>]*?)?(\/?)>/g, function (tag, name, attrs, close) {
      if (!attrs) return tag;
      var lname = name.toLowerCase();
      if (lname === "base") return allowExternal ? tag : ""; // the runtime sets its own base, unless hosted with external scripts allowed
      // Icons, web app manifests and preconnect hints mean nothing inside the player.
      if (lname === "link" && /\srel\s*=\s*["']?[^"'>]*(icon|apple-touch|manifest|preconnect|dns-prefetch|prefetch)/i.test(attrs)) return "";
      attrs = attrs.replace(/\sstyle\s*=\s*(["'])([\s\S]*?)\1/gi, function (m, q, css) {
        return " style=" + q + rewriteCss(css, htmlPath).replace(new RegExp(q, "g"), q === '"' ? "&quot;" : "&#39;") + q;
      });
      if (!REWRITE_TAGS.test(lname)) return "<" + name + attrs + close + ">";
      attrs = attrs.replace(/(\s(?:src|href|xlink:href|poster|data)\s*=\s*)(?:(["'])([^"']*)\2|([^\s>"']+))/gi, function (m, pre, q, v1, v2) {
        var v = v1 != null ? v1 : v2;
        var e = lookup(resolveFrom(v.replace(/&amp;/g, "&"), htmlPath));
        return e ? pre + '"' + blobUrl(e) + '"' : m;
      });
      return "<" + name + attrs + close + ">";
    });
    return html.replace(/(<style[^>]*>)([\s\S]*?)(<\/style>)/gi, function (m, a, css, b) {
      return a + rewriteCss(css, htmlPath) + b;
    });
  }

  /* ── loaders ─────────────────────────────── */
  function patchUrlProperty(proto, prop) {
    if (!proto) return;
    var d = Object.getOwnPropertyDescriptor(proto, prop);
    if (!d || !d.set) return;
    Object.defineProperty(proto, prop, {
      configurable: true,
      enumerable: d.enumerable,
      get: d.get,
      set: function (v) { d.set.call(this, mapUrl(v)); },
    });
  }
  function installLoaders() {
    patchUrlProperty(window.HTMLImageElement && HTMLImageElement.prototype, "src");
    patchUrlProperty(window.HTMLScriptElement && HTMLScriptElement.prototype, "src");
    patchUrlProperty(window.HTMLMediaElement && HTMLMediaElement.prototype, "src");
    patchUrlProperty(window.HTMLSourceElement && HTMLSourceElement.prototype, "src");
    patchUrlProperty(window.HTMLTrackElement && HTMLTrackElement.prototype, "src");
    patchUrlProperty(window.HTMLLinkElement && HTMLLinkElement.prototype, "href");
    patchUrlProperty(window.HTMLEmbedElement && HTMLEmbedElement.prototype, "src");
    patchUrlProperty(window.HTMLInputElement && HTMLInputElement.prototype, "src");
    patchUrlProperty(window.HTMLVideoElement && HTMLVideoElement.prototype, "poster");

    var URL_ATTRS = { src: 1, href: 1, "xlink:href": 1, poster: 1, data: 1 };
    var setAttr = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (name, value) {
      var n = String(name).toLowerCase();
      if (URL_ATTRS[n] && REWRITE_TAGS.test(this.localName || "")) value = mapUrl(value);
      return setAttr.call(this, name, value);
    };
    var setAttrNS = Element.prototype.setAttributeNS;
    Element.prototype.setAttributeNS = function (ns, name, value) {
      var n = String(name).toLowerCase();
      if ((n === "href" || n === "xlink:href") && REWRITE_TAGS.test(this.localName || "")) value = mapUrl(value);
      return setAttrNS.call(this, ns, name, value);
    };

    // Inside the player, document.URL and location.href are "about:srcdoc", which can't be a base for
    // new URL(...) (Unity's loader does new URL(streamingAssetsUrl, document.URL)). Use the game's base instead.
    var RealURL = window.URL;
    if (RealURL && !RealURL.__gamedeck) {
      var GameURL = class extends RealURL {
        constructor(url, base) {
          if (base !== undefined && /^about:(srcdoc|blank)/i.test(String(base))) base = document.baseURI;
          if (base === undefined) super(url);
          else super(url, base);
        }
      };
      GameURL.__gamedeck = true;
      try { window.URL = GameURL; } catch (e) {}
    }

    var realFetch = window.fetch;
    window.fetch = function (input, init) {
      var url = typeof input === "string" || input instanceof URL ? String(input) : input && input.url;
      var e = lookup(url);
      if (e) {
        var css = e.mime === "text/css";
        var body = css ? rewriteCss(text(e), e.path) : e.bytes;
        var headers = { "Content-Type": e.mime };
        // Loaders such as Unity's read Content-Length to show progress.
        if (!css) headers["Content-Length"] = String(e.bytes.length);
        return Promise.resolve(new Response(body, { status: 200, headers: headers }));
      }
      return realFetch.apply(this, arguments);
    };

    var open = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, url) {
      var args = Array.prototype.slice.call(arguments);
      var e = lookup(url);
      if (e) args[1] = blobUrl(e);
      return open.apply(this, args);
    };

    if (window.Worker) {
      var RealWorker = window.Worker;
      var W = function (url, opts) { return new RealWorker(mapUrl(url), opts); };
      W.prototype = RealWorker.prototype;
      window.Worker = W;
    }
    if (window.Audio) {
      var RealAudio = window.Audio;
      var A = function (src) {
        var a = new RealAudio();
        if (src !== undefined) a.src = src;
        return a;
      };
      A.prototype = RealAudio.prototype;
      window.Audio = A;
    }
    if (window.FontFace) {
      var RealFontFace = window.FontFace;
      var F = function (family, source, desc) {
        if (typeof source === "string") source = rewriteCss(source, "");
        return new RealFontFace(family, source, desc);
      };
      F.prototype = RealFontFace.prototype;
      window.FontFace = F;
    }
    // Inline styles set from scripts, e.g. el.style.backgroundImage = "url(img/x.png)".
    var CSSD = window.CSSStyleDeclaration && CSSStyleDeclaration.prototype;
    if (CSSD) {
      var setProperty = CSSD.setProperty;
      CSSD.setProperty = function (prop, value, prio) {
        if (typeof value === "string" && value.indexOf("url(") >= 0) value = rewriteCss(value, "");
        return setProperty.call(this, prop, value, prio);
      };
      ["background", "backgroundImage", "listStyleImage", "borderImage", "cursor", "content"].forEach(function (p) {
        var d = Object.getOwnPropertyDescriptor(CSSD, p);
        if (!d || !d.set) return;
        Object.defineProperty(CSSD, p, {
          configurable: true,
          get: d.get,
          set: function (v) { d.set.call(this, typeof v === "string" && v.indexOf("url(") >= 0 ? rewriteCss(v, "") : v); },
        });
      });
    }
    // Service workers need a real origin; games that register one keep working without it.
    try {
      if (navigator.serviceWorker) {
        Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: undefined });
      }
    } catch (e) {}
  }

  /* ── storage ─────────────────────────────── */
  var saved = { local: {}, cookies: {} };
  var idbSnapshot = null; // set by the IndexedDB stand-in: returns its databases, serialized, for saving
  var saveTimer = null;
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushSave, 400);
  }
  function flushSave() {
    clearTimeout(saveTimer);
    var data = { local: saved.local, cookies: saved.cookies };
    if (idbSnapshot) {
      var idb = idbSnapshot();
      if (idb !== undefined) data.idb = idb;
    }
    post({ type: "gamedeck:save", data: data });
  }
  function makeStorage(data, persist) {
    var api = {
      getItem: function (k) { k = String(k); return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
      setItem: function (k, v) { data[String(k)] = String(v); if (persist) scheduleSave(); },
      removeItem: function (k) { delete data[String(k)]; if (persist) scheduleSave(); },
      clear: function () { for (var k in data) delete data[k]; if (persist) scheduleSave(); },
      key: function (i) { var ks = Object.keys(data); return i >= 0 && i < ks.length ? ks[i] : null; },
    };
    return new Proxy(api, {
      get: function (t, p) {
        if (p === "length") return Object.keys(data).length;
        if (typeof p === "symbol" || p in api) return api[p];
        // Like real Storage: a missing key read as a property is undefined (getItem gives null).
        return Object.prototype.hasOwnProperty.call(data, p) ? data[p] : undefined;
      },
      set: function (t, p, v) { api.setItem(p, v); return true; },
      deleteProperty: function (t, p) { api.removeItem(p); return true; },
      has: function (t, p) { return p in api || Object.prototype.hasOwnProperty.call(data, p); },
      ownKeys: function () { return Object.keys(data); },
      getOwnPropertyDescriptor: function (t, p) {
        if (Object.prototype.hasOwnProperty.call(data, p)) return { value: data[p], writable: true, enumerable: true, configurable: true };
        return undefined;
      },
    });
  }
  function installStorage(initial) {
    saved.local = (initial && initial.local) || {};
    saved.cookies = (initial && initial.cookies) || {};
    var local = makeStorage(saved.local, true);
    var session = makeStorage({}, false);
    try { Object.defineProperty(window, "localStorage", { configurable: true, get: function () { return local; } }); } catch (e) {}
    try { Object.defineProperty(window, "sessionStorage", { configurable: true, get: function () { return session; } }); } catch (e) {}
    try {
      Object.defineProperty(document, "cookie", {
        configurable: true,
        get: function () {
          return Object.keys(saved.cookies).map(function (k) { return k + "=" + saved.cookies[k]; }).join("; ");
        },
        set: function (v) {
          var first = String(v).split(";")[0];
          var i = first.indexOf("=");
          if (i < 1) return;
          var k = first.slice(0, i).trim();
          var val = first.slice(i + 1).trim();
          if (/expires=Thu, 01 Jan 1970|max-age=0/i.test(v)) delete saved.cookies[k];
          else saved.cookies[k] = val;
          scheduleSave();
        },
      });
    } catch (e) {}
  }

  /* ── IndexedDB (denied on opaque origins): an in-memory stand-in, kept with the game's save ───── */
  // Covers what games and engines use: object stores, indexes (Emscripten's IDBFS for Unity saves,
  // Unity's build cache), cursors and key ranges. Databases are saved with the game's other storage,
  // except Unity's download cache, which would only duplicate the build.
  var IDB_SKIP = /^(UnityCache|__gamedeck_probe)$/;
  var IDB_MAX_CHARS = 4000000;
  function installIndexedDB(initial) {
    // Cache Storage throws on opaque origins; report it as missing so engines (Unity) skip their download cache.
    try { void window.caches; } catch (e) {
      try { Object.defineProperty(window, "caches", { configurable: true, get: function () { return undefined; } }); } catch (e2) {}
    }
    try {
      var probe = window.indexedDB && window.indexedDB.open("__gamedeck_probe");
      if (probe) return; // real IndexedDB works
    } catch (e) {}
    var dbs = Object.create(null);
    var tooBig = false;
    function later(fn) { setTimeout(fn, 0); }
    function fire(target, type, extra) {
      var ev = { type: type, target: target, currentTarget: target, preventDefault: function () {}, stopPropagation: function () {} };
      for (var k in extra || {}) ev[k] = extra[k];
      if (typeof target["on" + type] === "function") target["on" + type](ev);
      (target._l && target._l[type] || []).forEach(function (fn) { fn(ev); });
      return ev;
    }
    function Target() { this._l = {}; }
    Target.prototype.addEventListener = function (t, fn) { (this._l[t] = this._l[t] || []).push(fn); };
    Target.prototype.removeEventListener = function (t, fn) { this._l[t] = (this._l[t] || []).filter(function (f) { return f !== fn; }); };
    function names(obj) {
      var list = Object.keys(obj || {}).sort();
      list.contains = function (n) { return list.indexOf(n) >= 0; };
      list.item = function (i) { return list[i]; };
      return list;
    }
    function keyStr(k) { return typeof k + ":" + (k instanceof Date ? k.getTime() : Array.isArray(k) ? JSON.stringify(k) : String(k)); }
    function clone(v) { try { return structuredClone(v); } catch (e) { return v; } }
    function prop(v, path) { return String(path).split(".").reduce(function (o, k) { return o == null ? undefined : o[k]; }, v); }
    function keyOf(v, keyPath) { return Array.isArray(keyPath) ? keyPath.map(function (p) { return prop(v, p); }) : prop(v, keyPath); }
    function rank(k) { return typeof k === "number" ? 1 : k instanceof Date ? 2 : typeof k === "string" ? 3 : k instanceof ArrayBuffer || ArrayBuffer.isView(k) ? 4 : Array.isArray(k) ? 5 : 6; }
    function cmp(a, b) {
      var ra = rank(a), rb = rank(b);
      if (ra !== rb) return ra - rb;
      if (ra === 2) { a = a.getTime(); b = b.getTime(); }
      if (ra === 5) { for (var i = 0; i < Math.min(a.length, b.length); i++) { var c = cmp(a[i], b[i]); if (c) return c; } return a.length - b.length; }
      if (ra === 4) { a = String(new Uint8Array(a.buffer || a)); b = String(new Uint8Array(b.buffer || b)); }
      return a < b ? -1 : a > b ? 1 : 0;
    }
    function inRange(key, range) {
      if (range === undefined || range === null) return true;
      if (range && typeof range.includes === "function") { try { return range.includes(key); } catch (e) { return false; } }
      if (range && ("lower" in range || "upper" in range)) {
        if (range.lower !== undefined) { var lo = cmp(key, range.lower); if (lo < 0 || (lo === 0 && range.lowerOpen)) return false; }
        if (range.upper !== undefined) { var hi = cmp(key, range.upper); if (hi > 0 || (hi === 0 && range.upperOpen)) return false; }
        return true;
      }
      return cmp(key, range) === 0;
    }
    function Request(tx, source) { Target.call(this); this.transaction = tx; this.source = source; this.readyState = "pending"; this.result = undefined; this.error = null; }
    Request.prototype = Object.create(Target.prototype);
    function Tx(db, stores, mode) { Target.call(this); this.db = db; this.mode = mode || "readonly"; this.error = null; this._pending = 0; this._done = false; this.objectStoreNames = names(stores.reduce(function (o, n) { o[n] = 1; return o; }, {})); var self = this; later(function () { self._maybeComplete(); }); }
    Tx.prototype = Object.create(Target.prototype);
    Tx.prototype.objectStore = function (name) {
      var data = this.db._stores[name];
      if (!data) throw new DOMException("No object store named " + name, "NotFoundError");
      return new Store(this, name, data);
    };
    Tx.prototype._req = function (source, fn) {
      var req = new Request(this, source);
      var self = this;
      this._pending++;
      later(function () {
        try { req.result = fn(); req.readyState = "done"; fire(req, "success"); }
        catch (err) { req.error = err; req.readyState = "done"; fire(req, "error"); }
        self._pending--;
        self._maybeComplete();
      });
      return req;
    };
    Tx.prototype._maybeComplete = function () {
      var self = this;
      if (this._done || this._pending) return;
      later(function () {
        if (!self._done && !self._pending) {
          self._done = true;
          fire(self, "complete");
          if (self.mode !== "readonly") changed();
        }
      });
    };
    Tx.prototype.abort = function () { this._done = true; fire(this, "abort"); };
    Tx.prototype.commit = function () {};
    function Store(tx, name, data) { this.transaction = tx; this.name = name; this._d = data; this.keyPath = data.keyPath; this.autoIncrement = data.autoIncrement; this.indexNames = names(data.indexes); }
    Store.prototype._key = function (value, key) {
      if (key !== undefined) return key;
      if (this.keyPath) {
        var k = keyOf(value, this.keyPath);
        if (k === undefined && this.autoIncrement) { k = ++this._d.seq; if (typeof this.keyPath === "string") value[this.keyPath] = k; }
        return k;
      }
      if (this.autoIncrement) return ++this._d.seq;
      throw new DOMException("A key is required", "DataError");
    };
    Store.prototype._rows = function () { var r = this._d.rows; return Object.keys(r).map(function (k) { return r[k]; }).sort(function (a, b) { return cmp(a.k, b.k); }); };
    Store.prototype.put = function (value, key) { var s = this; return this.transaction._req(this, function () { var k = s._key(value, key); if (typeof k === "number" && k > s._d.seq) s._d.seq = Math.floor(k); s._d.rows[keyStr(k)] = { k: k, v: clone(value) }; return k; }); };
    Store.prototype.add = function (value, key) { var s = this; return this.transaction._req(this, function () { var k = s._key(value, key); if (s._d.rows[keyStr(k)]) throw new DOMException("Key already exists", "ConstraintError"); s._d.rows[keyStr(k)] = { k: k, v: clone(value) }; return k; }); };
    Store.prototype.get = function (key) { var s = this; return this.transaction._req(this, function () { var hit = s._rows().find(function (r) { return inRange(r.k, key); }); return hit ? clone(hit.v) : undefined; }); };
    Store.prototype.getKey = function (key) { var s = this; return this.transaction._req(this, function () { var hit = s._rows().find(function (r) { return inRange(r.k, key); }); return hit ? hit.k : undefined; }); };
    Store.prototype.delete = function (key) { var s = this; return this.transaction._req(this, function () { s._rows().forEach(function (r) { if (inRange(r.k, key)) delete s._d.rows[keyStr(r.k)]; }); }); };
    Store.prototype.clear = function () { var s = this; return this.transaction._req(this, function () { s._d.rows = {}; }); };
    Store.prototype.count = function (q) { var s = this; return this.transaction._req(this, function () { return s._rows().filter(function (r) { return inRange(r.k, q); }).length; }); };
    Store.prototype.getAll = function (q, n) { var s = this; return this.transaction._req(this, function () { return s._rows().filter(function (r) { return inRange(r.k, q); }).slice(0, n || undefined).map(function (r) { return clone(r.v); }); }); };
    Store.prototype.getAllKeys = function (q, n) { var s = this; return this.transaction._req(this, function () { return s._rows().filter(function (r) { return inRange(r.k, q); }).slice(0, n || undefined).map(function (r) { return r.k; }); }); };
    function cursor(store, source, entries, keysOnly, dir) {
      var tx = store.transaction;
      if (/^prev/.test(dir || "")) entries.reverse();
      var i = 0;
      var req = new Request(tx, source);
      tx._pending++;
      function step() {
        later(function () {
          if (i < entries.length) {
            var e = entries[i++];
            req.result = {
              source: source, direction: dir || "next", key: e.key, primaryKey: e.row.k, value: keysOnly ? undefined : clone(e.row.v),
              continue: step,
              advance: function (n) { i += n - 1; step(); },
              delete: function () { return tx._req(store, function () { delete store._d.rows[keyStr(e.row.k)]; }); },
              update: function (v) { return tx._req(store, function () { store._d.rows[keyStr(e.row.k)] = { k: e.row.k, v: clone(v) }; return e.row.k; }); },
            };
          } else {
            req.result = null;
            tx._pending--;
            tx._maybeComplete();
          }
          req.readyState = "done";
          fire(req, "success");
        });
      }
      step();
      return req;
    }
    Store.prototype.openCursor = function (range, dir, keysOnly) {
      var entries = this._rows().filter(function (r) { return inRange(r.k, range); }).map(function (r) { return { key: r.k, row: r }; });
      return cursor(this, this, entries, keysOnly, dir);
    };
    Store.prototype.openKeyCursor = function (range, dir) { return this.openCursor(range, dir, true); };
    Store.prototype.createIndex = function (name, keyPath, opts) {
      this._d.indexes = this._d.indexes || {};
      this._d.indexes[name] = { keyPath: keyPath, unique: !!(opts && opts.unique), multiEntry: !!(opts && opts.multiEntry) };
      this.indexNames = names(this._d.indexes);
      return new Index(this, name, this._d.indexes[name]);
    };
    Store.prototype.deleteIndex = function (name) { if (this._d.indexes) delete this._d.indexes[name]; this.indexNames = names(this._d.indexes); };
    Store.prototype.index = function (name) {
      var def = this._d.indexes && this._d.indexes[name];
      if (!def) throw new DOMException("No index named " + name, "NotFoundError");
      return new Index(this, name, def);
    };
    function Index(store, name, def) { this.objectStore = store; this.name = name; this.keyPath = def.keyPath; this.unique = def.unique; this.multiEntry = def.multiEntry; }
    Index.prototype._entries = function (range) {
      var kp = this.keyPath;
      return this.objectStore._rows()
        .map(function (r) { return { key: keyOf(r.v, kp), row: r }; })
        .filter(function (e) { return e.key !== undefined && inRange(e.key, range); })
        .sort(function (a, b) { return cmp(a.key, b.key) || cmp(a.row.k, b.row.k); });
    };
    Index.prototype._req = function (fn) { return this.objectStore.transaction._req(this, fn); };
    Index.prototype.get = function (q) { var x = this; return this._req(function () { var e = x._entries(q)[0]; return e ? clone(e.row.v) : undefined; }); };
    Index.prototype.getKey = function (q) { var x = this; return this._req(function () { var e = x._entries(q)[0]; return e ? e.row.k : undefined; }); };
    Index.prototype.getAll = function (q, n) { var x = this; return this._req(function () { return x._entries(q).slice(0, n || undefined).map(function (e) { return clone(e.row.v); }); }); };
    Index.prototype.getAllKeys = function (q, n) { var x = this; return this._req(function () { return x._entries(q).slice(0, n || undefined).map(function (e) { return e.row.k; }); }); };
    Index.prototype.count = function (q) { var x = this; return this._req(function () { return x._entries(q).length; }); };
    Index.prototype.openCursor = function (range, dir, keysOnly) { return cursor(this.objectStore, this, this._entries(range), keysOnly, dir); };
    Index.prototype.openKeyCursor = function (range, dir) { return this.openCursor(range, dir, true); };
    function DB(name, rec) { Target.call(this); this.name = name; this._rec = rec; this._stores = rec.stores; this.version = rec.version; this.objectStoreNames = names(rec.stores); }
    DB.prototype = Object.create(Target.prototype);
    DB.prototype.createObjectStore = function (name, opts) { this._stores[name] = { rows: {}, seq: 0, keyPath: opts && opts.keyPath || null, autoIncrement: !!(opts && opts.autoIncrement), indexes: {} }; this.objectStoreNames = names(this._stores); return new Store(this._upgradeTx, name, this._stores[name]); };
    DB.prototype.deleteObjectStore = function (name) { delete this._stores[name]; this.objectStoreNames = names(this._stores); };
    DB.prototype.transaction = function (stores, mode) { return new Tx(this, typeof stores === "string" ? [stores] : Array.prototype.slice.call(stores), mode); };
    DB.prototype.close = function () {};
    var factory = {
      open: function (name, version) {
        var req = new Request(null, null);
        later(function () {
          var rec = dbs[name] || (dbs[name] = { version: 0, stores: {} });
          var db = new DB(name, rec);
          req.result = db;
          var want = version || rec.version || 1;
          if (want < rec.version) {
            req.error = new DOMException("The requested version is lower than the existing version", "VersionError");
            req.readyState = "done";
            fire(req, "error");
            return;
          }
          if (want > rec.version) {
            var old = rec.version;
            rec.version = db.version = want;
            var tx = new Tx(db, Object.keys(rec.stores), "versionchange");
            db._upgradeTx = tx;
            req.transaction = tx;
            fire(req, "upgradeneeded", { oldVersion: old, newVersion: want });
            db.objectStoreNames = names(rec.stores);
            req.transaction = null;
            changed();
          }
          req.readyState = "done";
          later(function () { fire(req, "success"); });
        });
        return req;
      },
      deleteDatabase: function (name) {
        var req = new Request(null, null);
        later(function () { delete dbs[name]; req.readyState = "done"; fire(req, "success"); changed(); });
        return req;
      },
      databases: function () { return Promise.resolve(Object.keys(dbs).map(function (n) { return { name: n, version: dbs[n].version }; })); },
      cmp: cmp,
    };

    /* Saving: binary values (IDBFS keeps files as Uint8Array) are written as base64. */
    var TYPED = ["Int8Array", "Uint8Array", "Uint8ClampedArray", "Int16Array", "Uint16Array", "Int32Array", "Uint32Array", "Float32Array", "Float64Array"];
    function b64(u8) { var s = ""; for (var i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
    function unb64(s) { var bin = atob(s); var u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
    function encode(key, value) {
      var raw = this[key];
      if (raw instanceof Date) return { "\u0000t": "Date", v: raw.getTime() };
      if (raw instanceof ArrayBuffer) return { "\u0000t": "ArrayBuffer", b: b64(new Uint8Array(raw)) };
      if (ArrayBuffer.isView(raw) && !(raw instanceof DataView)) return { "\u0000t": raw.constructor.name, b: b64(new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength)) };
      return value;
    }
    function decode(key, value) {
      if (!value || typeof value !== "object" || !value["\u0000t"]) return value;
      var t = value["\u0000t"];
      if (t === "Date") return new Date(value.v);
      var u8 = unb64(value.b);
      if (t === "ArrayBuffer") return u8.buffer;
      return TYPED.indexOf(t) >= 0 ? new window[t](u8.buffer) : u8;
    }
    function changed() { if (idbSnapshot) scheduleSave(); }
    idbSnapshot = function () {
      var out = {};
      var any = false;
      for (var name in dbs) {
        if (IDB_SKIP.test(name)) continue;
        var rec = dbs[name];
        var stores = {};
        for (var sn in rec.stores) {
          var st = rec.stores[sn];
          stores[sn] = { keyPath: st.keyPath, autoIncrement: st.autoIncrement, seq: st.seq, indexes: st.indexes || {}, rows: Object.keys(st.rows).map(function (k) { return st.rows[k]; }) };
        }
        out[name] = { version: rec.version, stores: stores };
        any = true;
      }
      if (!any) return null;
      var json = JSON.stringify(out, encode);
      if (json.length > IDB_MAX_CHARS) {
        if (!tooBig) post({ type: "gamedeck:error", kind: "storage", message: "This game's saved data is too large to keep between visits." });
        tooBig = true;
        return undefined; // keep what was saved before
      }
      return json;
    };
    if (initial) {
      try {
        var restored = JSON.parse(initial, decode);
        for (var dn in restored) {
          var r = restored[dn];
          var recStores = {};
          for (var sname in r.stores) {
            var s0 = r.stores[sname];
            var rows = {};
            (s0.rows || []).forEach(function (row) { rows[keyStr(row.k)] = row; });
            recStores[sname] = { rows: rows, seq: s0.seq || 0, keyPath: s0.keyPath, autoIncrement: !!s0.autoIncrement, indexes: s0.indexes || {} };
          }
          dbs[dn] = { version: r.version, stores: recStores };
        }
      } catch (e) {
        post({ type: "gamedeck:error", kind: "storage", message: "Saved IndexedDB data couldn't be restored." });
      }
    }
    try { Object.defineProperty(window, "indexedDB", { configurable: true, get: function () { return factory; } }); } catch (e) {}
  }

  /* ── audio volume ─────────────────────────────── */
  var gains = new WeakMap();
  var contexts = [];
  function effectiveVolume() { return state.muted || state.hiddenMute ? 0 : state.volume; }
  function installAudio() {
    var Base = window.BaseAudioContext || window.AudioContext || window.webkitAudioContext;
    if (Base) {
      var desc = Object.getOwnPropertyDescriptor(Base.prototype, "destination");
      if (desc && desc.get) {
        var realGet = desc.get;
        Object.defineProperty(Base.prototype, "destination", {
          configurable: true,
          enumerable: true,
          get: function () {
            var real = realGet.call(this);
            if (typeof OfflineAudioContext !== "undefined" && this instanceof OfflineAudioContext) return real;
            var g = gains.get(this);
            if (!g) {
              try {
                g = this.createGain();
                g.gain.value = effectiveVolume();
                g.connect(real);
                try { Object.defineProperty(g, "maxChannelCount", { get: function () { return real.maxChannelCount; } }); } catch (e) {}
                gains.set(this, g);
                contexts.push(this);
              } catch (e) { return real; }
            }
            return g;
          },
        });
      }
    }
    if (window.HTMLMediaElement) {
      var play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        try { this.volume = effectiveVolume(); } catch (e) {}
        return play.apply(this, arguments);
      };
    }
  }
  function applyVolume() {
    var v = effectiveVolume();
    contexts.forEach(function (c) {
      var g = gains.get(c);
      if (!g) return;
      try { g.gain.setTargetAtTime(v, c.currentTime, 0.02); } catch (e) { g.gain.value = v; }
    });
    var media = document.querySelectorAll("audio,video");
    for (var j = 0; j < media.length; j++) {
      try { media[j].volume = Math.max(0, Math.min(1, v)); } catch (e) {}
    }
  }

  /* ── screenshots ─────────────────────────────── */
  function capture() {
    var canvases = Array.prototype.slice.call(document.querySelectorAll("canvas"));
    canvases.sort(function (a, b) { return b.width * b.height - a.width * a.height; });
    for (var i = 0; i < canvases.length; i++) {
      var c = canvases[i];
      if (c.width < 64 || c.height < 64) continue;
      try {
        var out = document.createElement("canvas");
        var scale = c.width < 400 ? Math.floor(960 / c.width) : Math.min(1, 1600 / c.width);
        out.width = Math.round(c.width * scale);
        out.height = Math.round(c.height * scale);
        var ctx = out.getContext("2d");
        ctx.imageSmoothingEnabled = c.width >= 400;
        ctx.drawImage(c, 0, 0, out.width, out.height);
        var data = out.toDataURL("image/png");
        if (data.length > 2000) return data;
      } catch (e) {}
    }
    return null;
  }

  /* ── listeners (added again after document.open(), which removes them) ───── */
  var errors = 0;
  function installListeners() {
    window.addEventListener("message", onMessage);
    window.addEventListener("error", function (e) {
      var t = e.target;
      if (t && t !== window && (t.src || t.href)) {
        var ref = t.getAttribute("src") || t.getAttribute("href") || "";
        // Requests to other websites are blocked on purpose and reported separately.
        if (/^(https?:)?\/\//i.test(ref) && toPath(ref) == null) return post({ type: "gamedeck:blocked", url: ref });
        if (/^blob:/i.test(ref) || toPath(ref) != null) {
          if (errors++ > 20) return;
          return post({ type: "gamedeck:error", kind: "resource", message: "Failed to load " + ref });
        }
        return;
      }
      if (errors++ > 20) return;
      post({ type: "gamedeck:error", kind: "script", message: String(e.message || "Script error") });
    }, true);
    document.addEventListener("securitypolicyviolation", function (e) {
      if (e.blockedURI && !/^(blob|data)/.test(e.blockedURI) && e.blockedURI.indexOf(ROOT) !== 0) post({ type: "gamedeck:blocked", url: e.blockedURI });
    });
    window.addEventListener("unhandledrejection", function (e) {
      if (errors++ > 20) return;
      post({ type: "gamedeck:error", kind: "promise", message: String((e.reason && e.reason.message) || e.reason || "Unhandled rejection") });
    });
    window.addEventListener("load", function () { post({ type: "gamedeck:loaded" }); });
    document.addEventListener("DOMContentLoaded", function () { post({ type: "gamedeck:ready" }); });
    window.addEventListener("pagehide", flushSave);
    document.addEventListener("pointerdown", function () {
      contexts.forEach(function (c) { if (c.state === "suspended") { try { c.resume(); } catch (e) {} } });
    }, true);
    // Links: pages of the game open inside the player, other sites open in a new tab.
    document.addEventListener("click", function (e) {
      var a = e.target && e.target.closest && e.target.closest("a[href]");
      if (!a || e.defaultPrevented) return;
      var href = a.getAttribute("href");
      if (!href || href.charAt(0) === "#" || /^javascript:/i.test(href)) return;
      var path = toPath(href);
      if (path != null) {
        e.preventDefault();
        if (entryFor(path) && /\.html?$/i.test(path)) post({ type: "gamedeck:navigate", path: path });
        return;
      }
      if (/^https?:/i.test(href) && a.target !== "_blank") {
        e.preventDefault();
        window.open(href, "_blank", "noopener");
      }
    }, true);
  }

  function onMessage(e) {
    if (e.source !== PARENT) return;
    var d = e.data || {};
    if (d.source !== "gamedeck-player") return;
    switch (d.type) {
      case "load": return start(d);
      case "set-volume":
        state.volume = Math.max(0, Math.min(1, Number(d.volume)));
        state.muted = !!d.muted;
        applyVolume();
        break;
      case "visibility":
        state.hiddenMute = !!d.hidden;
        applyVolume();
        if (d.hidden) flushSave();
        window.dispatchEvent(new CustomEvent("gamedeck:visibility", { detail: { hidden: !!d.hidden } }));
        break;
      case "capture":
        post({ type: "gamedeck:capture", requestId: d.requestId, dataUrl: capture() });
        break;
      case "touch":
        window.dispatchEvent(new CustomEvent("gamedeck:touch", { detail: { show: !!d.show } }));
        break;
      case "focus":
        try { window.focus(); } catch (err) {}
        break;
      case "flush":
        flushSave();
        break;
    }
  }

  var started = false;
  function start(d) {
    if (started) return;
    started = true;
    var view = new Uint8Array(d.buffer);
    d.files.forEach(function (f) {
      // f = [path, mime, offset, length]
      vfs[f[0]] = { path: f[0], mime: f[1], bytes: view.subarray(f[2], f[2] + f[3]), url: null };
    });
    aliases = d.aliases || aliases;
    aliasPrefixes = d.aliasPrefixes || [];
    state.volume = typeof d.volume === "number" ? d.volume : 1;
    state.muted = !!d.muted;
    var entry = vfs[d.entry];
    if (!entry) return post({ type: "gamedeck:error", kind: "fatal", message: "The game's start page is missing from this file." });
    installStorage(d.storage);
    installIndexedDB(d.storage && d.storage.idb);
    installLoaders();
    installAudio();
    var dir = d.entry.indexOf("/") >= 0 ? d.entry.slice(0, d.entry.lastIndexOf("/") + 1) : "";
    allowExternal = !!d.allowExternal;
    var html = rewriteHtml(text(entry), d.entry);
    // A hosted page that keeps its own https <base> (e.g. gn-math pages on jsDelivr) uses that base.
    if (!(/<base\b/i.test(html))) {
      var base = '<base href="' + ROOT + dir + '">';
      if (/<head[^>]*>/i.test(html)) html = html.replace(/<head[^>]*>/i, function (m) { return m + base; });
      else if (/<html[^>]*>/i.test(html)) html = html.replace(/<html[^>]*>/i, function (m) { return m + "<head>" + base + "</head>"; });
      else html = base + html;
    }
    if (!/^\s*<!doctype/i.test(html)) html = "<!doctype html>" + html;
    var realWrite = document.write;
    var realWriteln = document.writeln;
    document.open();
    installListeners();
    // HTML that the game writes itself (e.g. a local fallback for a CDN script) is rewritten the same way.
    try {
      document.write = function () { return realWrite.call(document, rewriteHtml(Array.prototype.join.call(arguments, ""), d.entry)); };
      document.writeln = function () { return realWriteln.call(document, rewriteHtml(Array.prototype.join.call(arguments, ""), d.entry)); };
    } catch (e) {}
    realWrite.call(document, html);
    document.close();
  }

  window.addEventListener("message", onMessage);
  post({ type: "gamedeck:boot" });
})();
