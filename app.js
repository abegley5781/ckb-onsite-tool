/* CKB on-site estimate tool: the page (Lane B, B2/B4/B5).
   Andrew's view (measure, price, internal numbers) and the homeowner's view (ranges only).
   Everything saves on the tablet (IndexedDB) as you go; works offline once installed. */
(function () {
  'use strict';
  var E = window.CKBEngine, ROOMS = window.CKBRooms.ROOMS, migrateVisit = window.CKBRooms.migrateVisit;
  var S = {
    book: null, leads: [], visits: [], visit: null,
    mode: 'andrew', tab: 'client', step: 0, ver: 'A',
    open: {}, adding: {}, confirm: null, saved: '', persisted: null, storage: 'idb'
  };
  var app = document.getElementById('app');

  // ================= storage =================
  var DB = null, LS = 'ckbvisit:';
  function openDB() {
    return new Promise(function (res, rej) {
      if (!window.indexedDB) return rej(new Error('no indexedDB'));
      var r = indexedDB.open('ckb-visit-tool', 1);
      r.onupgradeneeded = function () {
        ['kv', 'visits', 'photos'].forEach(function (n) { if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n); });
      };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }
  function req(store, mode, fn) {
    if (!DB) return Promise.resolve(lsOp(store, fn));
    return new Promise(function (res, rej) {
      var t = DB.transaction(store, mode), q = fn(t.objectStore(store));
      t.oncomplete = function () { res(q ? q.result : undefined); };
      t.onerror = function () { rej(t.error); };
    });
  }
  // localStorage fallback with the same tiny API
  function lsOp(store, fn) {
    var fake = {
      get: function (k) { var v = localStorage.getItem(LS + store + ':' + k); return { result: v ? JSON.parse(v) : undefined }; },
      put: function (v, k) { localStorage.setItem(LS + store + ':' + k, JSON.stringify(v)); return { result: k }; },
      delete: function (k) { localStorage.removeItem(LS + store + ':' + k); return { result: undefined }; },
      getAll: function () {
        var out = [], p = LS + store + ':';
        for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k.indexOf(p) === 0) out.push(JSON.parse(localStorage.getItem(k))); }
        return { result: out };
      }
    };
    var q = fn(fake); return q ? q.result : undefined;
  }
  function dbGet(s, k) { return req(s, 'readonly', function (o) { return o.get(k); }); }
  function dbPut(s, k, v) { return req(s, 'readwrite', function (o) { return o.put(v, k); }); }
  function dbDel(s, k) { return req(s, 'readwrite', function (o) { return o.delete(k); }); }
  function dbAll(s) { return req(s, 'readonly', function (o) { return o.getAll(); }); }

  var saveTimer = null;
  function save() {
    if (!S.visit) return;
    S.visit.updated_at = new Date().toISOString();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      dbPut('visits', S.visit.id, S.visit).then(function () {
        S.saved = 'Saved ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
        var el = document.querySelector('[data-saved]'); if (el) el.textContent = S.saved;
      }).catch(function (e) { toast('NOT SAVED: ' + e.message); });
    }, 200);
  }
  // Don't lose the last tap if the tablet switches apps or closes the page inside the 200 ms wait.
  function flushSave() { if (saveTimer && S.visit) { clearTimeout(saveTimer); saveTimer = null; dbPut('visits', S.visit.id, S.visit).catch(function () {}); } }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') flushSave(); });
  window.addEventListener('pagehide', flushSave);

  // ================= helpers =================
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function money(n) { return '$' + E.fmtNum(n); }
  function rng(r) { return r && (r.low || r.high) ? money(r.low) + ' to ' + money(r.high) : '$0'; }
  function shortK(n) { return n >= 1000 ? '$' + (Math.round(n / 100) / 10).toString().replace(/\.0$/, '') + 'k' : '$' + Math.round(n); }
  function toast(t) { var el = document.getElementById('toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { el.hidden = true; }, 3200); }
  function setPath(obj, path, val) {
    var ks = path.split('.'), o = obj;
    for (var i = 0; i < ks.length - 1; i++) { if (o[ks[i]] === undefined || o[ks[i]] === null) o[ks[i]] = /^\d+$/.test(ks[i + 1]) ? [] : {}; o = o[ks[i]]; }
    o[ks[ks.length - 1]] = val;
  }
  function getPath(obj, path) { return path.split('.').reduce(function (o, k) { return o === undefined || o === null ? undefined : o[k]; }, obj); }
  function room(rid) { return (S.visit.rooms || []).filter(function (r) { return r.id === rid; })[0]; }
  function ver(key) { return (S.visit.versions || []).filter(function (v) { return v.key === (key || S.ver); })[0]; }
  function vroom(rid, key) { var v = ver(key); v.rooms = v.rooms || {}; v.rooms[rid] = v.rooms[rid] || { status: {} }; v.rooms[rid].status = v.rooms[rid].status || {}; return v.rooms[rid]; }
  function bookItem(id) { return S.book && (S.book.items || []).filter(function (i) { return i.id === id; })[0]; }
  function book() { return S.book || { settings: {}, items: [], shared_costs: [], finish_levels: {} }; }
  function pv(key) { return E.priceVersion(book(), S.visit, key || S.ver); }
  function finishOf(rid, key) { var r = vroom(rid, key); return r.finish_level || room(rid).finish_level || 'standard'; }
  function isDA() { return (S.visit.ending || 'design_agreement') === 'design_agreement'; }
  function clientName() { return S.visit && E.clientNames(S.visit.client) || ''; }

  function newVisit() {
    var now = new Date();
    return {
      id: 'v' + now.getTime(), created_at: now.toISOString(), updated_at: now.toISOString(),
      client: { names: ['', ''], phone: '', email: '', mailing_address: '', project_address: '', ghl_contact_id: null },
      story: { bugging: '', perfect: '', why_now: '', timing: '', budget_said: null, budget_max: null },
      rooms: [], versions: [{ key: 'A', name: 'Everything', rooms: {} }], chosen_version: 'A',
      max_budget: null, start_choice: { type: 'flexible', flexible_start_range: '', reserved_window: '' },
      agreement_date: E.isoLocal(now), project_description: '', ending: 'design_agreement', fields_version: 2
    };
  }

  // ================= render =================
  function render() {
    var y = window.scrollY;
    if (!S.visit) app.innerHTML = homeView();
    else if (S.overview) app.innerHTML = overviewView();
    else if (S.mode === 'client') app.innerHTML = clientView();
    else app.innerHTML = andrewView();
    if (S.playing) app.insertAdjacentHTML('beforeend', vidOverlay());
    window.scrollTo(0, y);
    fillOvLink();
  }

  // ---------- home ----------
  function homeView() {
    var b = S.book, h = '';
    h += '<div class="top"><div class="title">CKB Visit</div><span class="save">' + (navigator.onLine ? 'Online' : 'Offline') + '</span></div><main>';
    if (!b) h += '<div class="banner bad">No price book on this tablet yet. Load it below (once per tablet, with the file Claude sends).</div>';
    else if (b.sample) h += '<div class="banner bad sample">SAMPLE price book loaded: test numbers only. Never price a real visit with it.</div>';
    h += dupCard();
    h += '<button class="btn big" data-act="newVisit">+ New visit</button><div style="height:12px"></div>';
    h += '<details class="card"><summary><b>How a visit goes (phone + tablet)</b></summary><ol class="small" style="padding-left:20px;margin:8px 0 0">' +
      '<li>Before: start the visit on both (pick the lead). On the tablet: PIN and videos set.</li>' +
      '<li>At the table, tablet: Show them. Welcome: ask if they watched the video. "Not yet" adds Before we start, which plays it.</li>' +
      '<li>Your story: they talk; you voice-type it on the phone (Client tab).</li>' +
      '<li>Walk the space together: phone checklist, measure as you talk. The tablet waits on Walk and measure (a video there if it runs long).</li>' +
      '<li>Sit down. Phone: Agreement (or Contract) tab, Save visit file, Quick Share to the tablet.</li>' +
      '<li>Tablet: Load the measured visit (PIN). It opens What you told me.</li>' +
      '<li>Everything we talked about, fit it to the budget (or pick the package), then the agreement or price and sign.</li>' +
      '<li>One device only: build it in My view, then Show them. It opens at What you told me; Back reaches Welcome.</li></ol></details>';
    var vs = S.visits.slice().sort(function (a, b) { return (b.updated_at || '').localeCompare(a.updated_at || ''); });
    if (!vs.length) h += '<div class="card muted">No visits saved on this tablet yet.</div>';
    vs.forEach(function (v) {
      var nm = (E.clientNames(v.client) || 'Unnamed visit') + (v.imported_copy ? ' (copy from a file)' : '');
      var rooms = (v.rooms || []).map(function (r) { return r.name; }).join(', ') || 'no rooms yet';
      var del = S.confirm === 'del:' + v.id;
      h += '<div class="card row"><div class="grow"><h3>' + esc(nm) + '</h3><div class="small muted">' + esc(v.agreement_date || '') + ' &middot; ' + esc(rooms) + '</div></div>' +
        '<button class="btn alt" data-act="openVisit" data-id="' + v.id + '">Open</button>' +
        '<button class="btn ' + (del ? 'danger' : 'ghost') + '" data-act="delVisit" data-id="' + v.id + '">' + (del ? 'Tap again to delete' : 'Delete') + '</button></div>';
    });
    h += '<div class="card"><h3>This tablet</h3>';
    h += '<p class="small">Prices: ' + (b ? '<b>' + esc(b.version) + '</b>' + (b.sample ? ' <span class="badge bad">SAMPLE</span>' : '') + ', ' + (b.items || []).length + ' items' : '<span class="bad">none</span>') + '</p>';
    h += '<div class="row"><button class="btn alt" data-act="pickFile" data-for="book">Load prices</button></div>';
    h += '<p class="small">Lead list: ' + (S.leads.length ? S.leads.length + ' leads' : 'none') + '</p>';
    h += '<button class="btn alt" data-act="pickFile" data-for="leads">Load lead list file</button>';
    h += '<p class="small">Storage: ' + (S.storage === 'idb' ? 'tablet database' : 'basic browser storage') + '; kept safe from clean-up: <b>' + (S.persisted === true ? 'yes' : S.persisted === false ? 'not granted (install to Home Screen)' : 'unknown') + '</b></p>';
    var pf = S.prefs || {};
    h += '<div class="grid2"><div><label class="f">My view PIN (to leave their screen)</label><input type="password" inputmode="numeric" autocomplete="off" data-pref="pin" value="' + esc(pf.pin || '') + '" placeholder="none"></div><div></div></div>';
    h += '<p class="small muted">For handing them the tablet: Android\'s Screen pinning (Settings, Security) also stops them leaving this app.</p>';
    h += '<label class="f">Design Agreement video link</label><input type="url" data-pref="video_da" value="' + esc(pf.video_da || '') + '" placeholder="https://...">';
    h += '<label class="f">Second video link (optional)</label><input type="url" data-pref="video_2" value="' + esc(pf.video_2 || '') + '" placeholder="https://...">';
    var sv = pf.step_videos || [], places = videoPlaces();
    h += '<label class="f">Videos for steps (a Play it now button shows on that step)</label>';
    sv.forEach(function (x, i) {
      var known = places.some(function (o) { return o.v === x.at; });
      h += '<div class="row" style="margin-top:6px"><select data-svat="' + i + '">' + (known ? '' : '<option value="" selected>(pick where it plays)</option>') + places.map(function (o) { return '<option value="' + esc(o.v) + '"' + (o.v === x.at ? ' selected' : '') + '>' + esc(o.l) + '</option>'; }).join('') + '</select>' +
        (x.file_id ? '<span class="grow small">On this tablet: ' + esc(x.file_name || 'video') + ' (plays with no signal)</span>' : '<input type="url" class="grow" data-svurl="' + i + '" value="' + esc(x.url || '') + '" placeholder="https://... or load a file">') +
        '<button class="btn alt" data-act="svFile" data-i="' + i + '">' + (x.file_id ? 'Change file' : 'Load a video file') + '</button><button class="btn ghost" data-act="svDel" data-i="' + i + '">Remove</button></div>';
    });
    h += '<button class="btn ghost" data-act="svAdd">+ Add a video for a step</button>';
    h += '<p class="small">Page version: <b>' + esc(S.pageVer || 'checking...') + '</b></p>';
    h += '<button class="btn ghost" data-act="backupAll">Download a backup of every visit</button>';
    h += '<button class="btn alt" data-act="pickFile" data-for="visit">Open a visit file</button><p class="small muted">Carry on from another device: a "Save visit file" or a backup file. Photos don\'t come along (save them with Save photos).</p></div>';
    h += '</main>';
    return h;
  }

  // ---------- Andrew's view ----------
  function topBar() {
    return '<div class="top"><button data-act="home" aria-label="Visits">&#8592;</button><div class="title">' + esc(clientName() || 'New visit') + '</div>' +
      '<span class="save" data-saved>' + esc(S.saved) + '</span><button data-act="nums" title="Hours and prices">' + (nums() ? 'Hide $' : '$') + '</button><button class="primary" data-act="mode" data-m="client">Show them</button></div>';
  }
  // Safe to be seen (Andrew 12/28): he holds the phone next to the homeowner, so hours, point prices, the floor and
  // the cost boxes stay hidden until he taps "$". A device setting; it starts hidden.
  function nums() { return !!(S.prefs || {}).show_numbers; }
  function versionBar() {
    var h = '<div class="vbar"><span class="lbl">Version</span>';
    (S.visit.versions || []).forEach(function (v) {
      h += '<button class="chip' + (v.key === S.ver ? ' on' : '') + '" data-act="ver" data-k="' + v.key + '">' + v.key + ' &middot; <span data-calc="vchip:' + v.key + '">' + vchip(v.key) + '</span></button>';
    });
    if ((S.visit.versions || []).length < 3) h += '<button class="chip" data-act="addVer">+ copy to new version</button>';
    h += '<span class="grow"></span><span class="small ' + (S.book && !S.book.sample ? 'muted' : 'bad') + '" style="white-space:nowrap">Prices: ' + esc(S.book ? S.book.version : 'none') + '</span>';
    return h + '</div>';
  }
  function vchip(k) { var t = pv(k).total; return t.high ? shortK(t.low) + '-' + shortK(t.high) : '$0'; }

  function andrewView() {
    var h = topBar() + (isDA() ? versionBar() : '<div class="vbar"><span class="lbl">Package or simple job</span><span class="grow"></span><span class="small ' + (S.book && !S.book.sample ? 'muted' : 'bad') + '">Prices: ' + esc(S.book ? S.book.version : 'none') + '</span></div>') + '<main>';
    if (!S.book) h += '<div class="banner bad">No price book loaded. Go back to Visits and load it; items can\'t be added or priced without it.</div>';
    else if (S.book.sample) h += '<div class="banner bad sample">SAMPLE price book: test numbers only.</div>';
    if (S.tab === 'client') h += tabClient();
    else if (S.tab === 'rooms') h += tabRooms();
    else if (S.tab === 'price') h += tabPrice();
    else h += tabAgree();
    h += '</main><div class="nav">';
    [['client', 'Client'], ['rooms', 'Rooms'], ['price', 'Price'], ['agree', isDA() ? 'Agreement' : 'Contract']].forEach(function (t) {
      h += '<button class="' + (S.tab === t[0] ? 'on' : '') + '" data-act="tab" data-t="' + t[0] + '">' + t[1] + '</button>';
    });
    return h + '</div>';
  }

  function inp(path, label, type, extra) {
    var v = getPath(S.visit, path);
    return '<label class="f">' + esc(label) + '</label><input type="' + (type || 'text') + '" data-k="' + path + '"' + (type === 'number' ? ' data-num inputmode="decimal"' : '') +
      ' value="' + esc(v === null || v === undefined ? '' : v) + '"' + (extra || '') + '>';
  }
  function vpick(path, label, opts) {
    var v = getPath(S.visit, path), h = '<label class="f">' + esc(label) + '</label><div class="seg">';
    opts.forEach(function (o) { h += '<button class="' + (v === o ? 'on' : '') + '" data-act="vpick" data-k="' + path + '" data-v="' + esc(o) + '">' + esc(o) + '</button>'; });
    h += '</div>';
    if (v === 'Other') h += inp(path + '_other', 'What is it?');
    return h;
  }
  function area(path, label, ph) {
    return '<label class="f">' + esc(label) + '</label><textarea data-k="' + path + '" placeholder="' + esc(ph || '') + '">' + esc(getPath(S.visit, path) || '') + '</textarea>';
  }

  function tabClient() {
    var c = S.visit.client, h = '<div class="card"><h2>How this visit ends</h2><div class="seg" style="margin-top:8px">' +
      '<button class="' + (isDA() ? 'on' : '') + '" data-act="ending" data-v="design_agreement">Custom work: Design Agreement</button>' +
      '<button class="' + (!isDA() ? 'on' : '') + '" data-act="ending" data-v="estimate">Package or simple job: fixed price, contract today</button></div></div>';
    h += '<div class="card"><h2>Client</h2>';
    h += '<p class="small ' + (c.ghl_contact_id ? 'muted' : 'warn') + '">GHL contact: ' + (c.ghl_contact_id ? esc(c.ghl_contact_id) : 'none (pick from the lead list; the agreement can\'t be sent without one)') + '</p>';
    if (S.leads.length) {
      h += '<label class="f">Pick from lead list</label><select data-act-change="pickLead"><option value="">Choose a lead...</option>';
      S.leads.forEach(function (l, i) { h += '<option value="' + i + '">' + esc(E.clientNames(l) || l.name || ('Lead ' + (i + 1))) + '</option>'; });
      h += '</select>';
    }
    h += '<div class="grid2">';
    (c.names || []).forEach(function (n, i) { h += '<div>' + inp('client.names.' + i, 'Name on the agreement ' + (i + 1)) + '</div>'; });
    h += '</div><button class="btn ghost" data-act="addName">+ another name</button>';
    h += '<div class="grid2"><div>' + inp('client.phone', 'Phone', 'tel') + '</div><div>' + inp('client.email', 'Email', 'email') + '</div></div>';
    h += inp('client.project_address', 'Project address (street, town, state, zip)');
    h += inp('client.mailing_address', 'Mailing address, if different');
    h += vpick('about.both_present', 'Both decision-makers here?', ['Yes', 'No']);
    // Watched the video? (Andrew 12/28): a Play it now link when they haven't.
    h += vpick('about.vsl_watched', 'Watched the video?', ['Yes', 'No']);
    if ((S.visit.about || {}).vsl_watched === 'No') {
      var pf2 = S.prefs || {}, vids = [['Design Agreement video', pf2.video_da], ['Second video', pf2.video_2]].filter(function (x) { return x[1]; });
      h += vids.length ? '<div class="row" style="margin-top:6px">' + vids.map(function (x) { return '<a class="btn alt" href="' + esc(x[1]) + '" target="_blank" rel="noopener">Play it now: ' + esc(x[0]) + '</a>'; }).join('') + '</div><p class="small muted">Needs a signal (the video streams).</p>'
        : '<p class="small warn">Add the video link on the home screen, under This tablet.</p>';
    }
    h += '<div class="grid2"><div>' + inp('about.calc_type', 'Calculator: project type (from GHL)') + '</div><div>' + inp('about.calc_range', "Calculator's range (from GHL)") + '</div></div>';
    h += vpick('about.wifi', 'Wifi asked for the paperwork', ['Yes', 'No']);
    h += '</div><div class="card"><h2>Their story</h2><p class="small muted">In their words. This is the first screen they see.</p>';
    h += area('story.bugging', "What's bugging you most about this space?");
    h += area('story.perfect', 'If this turned out perfect, what would it look like?');
    h += area('story.why_now', 'Why now? (their words)');
    h += vpick('story.why_now_kind', 'Why now', ['Deadline', 'A sale', 'Guests or holidays', 'Problem getting worse', 'Aging in place', 'Just ready', 'Other']);
    h += '<div class="grid2"><div>' + inp('story.need_by', 'Date they need it done by', 'date') + '</div><div>' + inp('story.timing', 'Timing (a reason)') + '</div></div>';
    h += '<div class="grid2"><div>' + inp('story.budget_said', 'Budget they said', 'number') + '</div><div>' + inp('story.budget_max', 'Most they would spend', 'number') + '</div></div>';
    var g = E.guaranteeOn(book(), S.visit);
    if (isDA()) h += '<label class="f">On-Time Guarantee job</label><div class="seg"><button class="' + (g ? 'on' : '') + '" data-act="guar" data-v="1">Yes</button><button class="' + (!g ? 'on' : '') + '" data-act="guar" data-v="0">No</button></div>';
    else h += '<p class="small muted">No On-Time Guarantee on package jobs (the package contract has none), so no guarantee pricing.</p>';
    return h + '</div>';
  }

  function tabRooms() {
    var h = '<div class="row" style="margin-bottom:12px">';
    ['kitchen', 'bathroom', 'other'].forEach(function (t) { h += '<button class="btn alt" data-act="addRoom" data-t="' + t + '">+ ' + ROOMS[t].label + '</button>'; });
    h += '</div>';
    if (!S.visit.rooms.length) h += '<div class="card muted">Add a room to start. Everything they mention gets a line, even "maybe someday".</div>';
    var p = pv();
    S.visit.rooms.forEach(function (r) { h += roomCard(r, p); });
    return h;
  }

  function roomCard(r, p) {
    var open = S.open[r.id] !== false, fin = finishOf(r.id), pr = p.rooms[r.id] || { display: { low: 0, high: 0 }, lines: [] };
    var h = '<div class="card"><div class="roomhead"><button class="btn ghost" data-act="toggleRoom" data-r="' + r.id + '">' + (open ? '&#9660;' : '&#9654;') + '</button>' +
      '<h2 class="grow">' + esc(r.name) + '</h2><span class="rng" data-calc="roomrng:' + r.id + '">' + rng(pr.display) + '</span></div>';
    h += '<label class="f">Finish level' + (isDA() ? ' (version ' + S.ver + ')' : '') + '</label><div class="seg">';
    Object.keys(book().finish_levels || { standard: 1, mid: 1, high: 1 }).forEach(function (k) {
      var lab = ((book().finish_levels || {})[k] || {}).label || k;
      h += '<button class="' + (fin === k ? 'on' : '') + '" data-act="finish" data-r="' + r.id + '" data-v="' + k + '">' + esc(lab) + '</button>';
    });
    h += '</div>';
    var steps = (ROOMS[r.type] || ROOMS.other).steps || [], cl = r.checklist || {};
    var todo = steps.filter(function (st) { return st.kind !== 'info'; });
    var done = todo.filter(function (st) { return cl[st.id]; }).length;
    h += '<p class="small ' + (done < todo.length ? 'warn' : 'muted') + '">Checklist: ' + done + ' of ' + todo.length + ' checked</p>';
    if (!open) return h + '</div>';
    var lines = {}; pr.lines.forEach(function (l) { lines[l.id] = l; });
    h += '<label class="f">Room name</label><input type="text" data-room="' + r.id + '" data-k="name" value="' + esc(r.name) + '">';
    if (!isDA()) h += packageCard(r);
    steps.forEach(function (st) { h += stepCard(r, st, lines); });
    // lines not tied to a checklist step ("add something else")
    var extra = (r.items || []).filter(function (l) { return !l.step || !steps.some(function (st) { return st.id === l.step; }); });
    if (extra.length) { h += '<div class="group">Something else</div>'; extra.forEach(function (line) { h += lineRow(r, line, lines[line.id] || {}); }); }
    h += addList(r);
    h += '<label class="f">Things you see (soft floor, water damage, old wiring, access)</label><textarea data-room="' + r.id + '" data-k="notes">' + esc(r.notes || '') + '</textarea>';
    h += '<div class="row" style="margin-top:10px"><label class="btn alt" style="display:inline-flex;align-items:center">+ Photo<input type="file" accept="image/*" capture="environment" data-photo="' + r.id + '" hidden></label>' +
      '<span class="small muted">' + (r.photos || []).length + ' photo(s) saved with this room</span></div>';
    var del = S.confirm === 'delroom:' + r.id;
    h += '<div style="margin-top:14px"><button class="btn ' + (del ? 'danger' : 'ghost') + '" data-act="delRoom" data-r="' + r.id + '">' + (del ? 'Tap again to remove this room' : 'Remove room') + '</button></div>';
    return h + '</div>';
  }
  function packagesFor(r) { return ((S.book || {}).packages || []).filter(function (p) { return (p.rooms || []).indexOf(r.type) >= 0; }); }
  function packageCard(r) {
    var pks = packagesFor(r); if (!pks.length) return '';
    var cur = r.package || null, pk = cur && E.findPackage(book(), cur.id);
    var h = '<div class="step' + (pk ? ' asked' : '') + '"><h3>Package</h3><div class="seg" style="margin-top:8px">';
    pks.forEach(function (p) { h += '<button class="' + (pk && pk.id === p.id ? 'on' : '') + '" data-act="pkg" data-r="' + r.id + '" data-v="' + p.id + '">' + esc(p.label) + '</button>'; });
    h += '<button class="' + (!pk ? 'on' : '') + '" data-act="pkg" data-r="' + r.id + '" data-v="">No package</button></div>';
    if (!pk) return h + '</div>';
    if ((pk.fits || []).length) h += '<div class="small muted" style="margin-top:8px">Fits only if: ' + esc(pk.fits.join('; ')) + '</div>';
    h += '<label class="f">Tier (they pick on the tablet)</label><div class="seg">';
    (pk.tiers || []).forEach(function (t) { h += '<button class="' + (cur.tier === t.key ? 'on' : '') + '" data-act="tier" data-r="' + r.id + '" data-v="' + t.key + '">' + esc(t.label) + (t.price ? ' ' + money(t.price) : '') + '</button>'; });
    h += '</div>';
    if ((pk.options || []).length) {
      h += '<label class="f">Options</label><div class="seg">';
      (pk.options || []).forEach(function (o) { var on = (cur.options || []).indexOf(o.id) >= 0; h += '<button class="' + (on ? 'on' : '') + '" data-act="pkgOpt" data-r="' + r.id + '" data-v="' + o.id + '">' + esc(o.label) + (o.not_priced ? ' (not priced)' : o.price ? ' ' + money(o.price) : '') + '</button>'; });
      h += '</div>';
    }
    return h + '<div class="small muted" style="margin-top:6px">Anything outside the package: use the checklist below.</div></div>';
  }
  function isOther(v) { return Array.isArray(v) ? v.indexOf('Other') >= 0 : v === 'Other'; }
  function showIfOK(r, si) { var v = (r.fields || {})[si[0]], want = Array.isArray(si[1]) ? si[1] : [si[1]]; return Array.isArray(v) ? v.some(function (x) { return want.indexOf(x) >= 0; }) : want.indexOf(v) >= 0; }
  function fieldDef(r, id) { return ((ROOMS[r.type] || ROOMS.other).fields || []).filter(function (f) { return f.id === id; })[0]; }
  function fieldHtml(r, f) {
    if (!f || (f.showIf && !showIfOK(r, f.showIf))) return '';
    var v = (r.fields || {})[f.id];
    if (f.type === 'num') return rnum(r, 'fields.' + f.id, f.label, f.unit);
    if (f.type === 'text') return '<div class="fwide"><label class="f">' + esc(f.label) + '</label><input type="text" data-room="' + r.id + '" data-k="fields.' + f.id + '" value="' + esc(v || '') + '"></div>';
    // Each question is one grid cell (label + its buttons together), so a label never sits beside another question's buttons (tablet test 12/28).
    var opts = f.type === 'yesno' ? ['Yes', 'No'] : f.options.concat(f.options.indexOf('Other') < 0 ? ['Other'] : []);
    var h = '<div' + (opts.length > 3 ? ' class="fwide"' : '') + '><label class="f">' + esc(f.label) + (f.type === 'multi' ? ' <span class="small muted">(pick any)</span>' : '') + '</label><div class="seg">';
    opts.forEach(function (o) { var on = Array.isArray(v) ? v.indexOf(o) >= 0 : v === o; h += '<button class="' + (on ? 'on' : '') + '" data-act="field" data-r="' + r.id + '" data-f="' + f.id + '" data-v="' + esc(o) + '">' + esc(o) + '</button>'; });
    h += '</div>';
    // Relief valve (Andrew 12/16): "Other" opens a text box and adds a not-priced line to price by hand below.
    if (isOther(v)) h += '<input type="text" data-room="' + r.id + '" data-k="fields.' + f.id + '_other" value="' + esc((r.fields || {})[f.id + '_other'] || '') + '" placeholder="What is it? (something you can do or sub out)" style="margin-top:6px">';
    return h + '</div>';
  }
  var STEP_LABEL = { asked: 'Requested', upsell: 'Suggested', skip: 'Skip' };
  function stepCard(r, st, lines) {
    var state = (r.checklist || {})[st.id];
    // Done (Andrew 12/28): a finished step folds up like a skipped one; tap Reopen to change it.
    if (state && state !== 'skip' && (r.done || {})[st.id]) {
      var n = (r.items || []).filter(function (l) { return l.step === st.id; }).length;
      return '<div class="step skipped done"><span class="grow">' + esc(st.label) + '</span><span class="small muted">done' + (n ? ' &middot; ' + n + ' line' + (n > 1 ? 's' : '') : '') + '</span>' +
        '<button class="btn ghost" data-act="stepDone" data-r="' + r.id + '" data-s="' + st.id + '" data-v="">Reopen</button></div>';
    }
    if (state === 'skip') {
      return '<div class="step skipped"><span class="grow">' + esc(st.label) + '</span><span class="small muted">skipped</span>' +
        '<button class="btn ghost" data-act="stepSet" data-r="' + r.id + '" data-s="' + st.id + '" data-v="">Reopen</button></div>';
    }
    // The question to ask is the heading (Andrew 12/28: the checklist leads the conversation); the item name sits above it.
    var ask = st.prompt && st.kind !== 'info';
    var h = '<div class="step' + (state ? ' ' + state : '') + (st.kind === 'info' ? ' info' : '') + '">' + (ask ? '<div class="small muted">' + esc(st.label) + '</div>' : '') +
      '<div class="row"><h3 class="grow">' + esc(ask ? st.prompt : st.label) + '</h3>';
    if (state) h += '<span class="badge ' + (state === 'upsell' ? 'warn' : '') + '">' + (state === 'upsell' ? 'Suggested' : 'Requested') + '</span>';
    h += '</div>';
    h += playBtn(st.label);
    if (st.kind !== 'info') {
      h += '<div class="seg" style="margin-top:8px">';
      ['asked', 'upsell', 'skip'].forEach(function (v) { h += '<button class="' + (state === v ? 'on' : '') + '" data-act="stepSet" data-r="' + r.id + '" data-s="' + st.id + '" data-v="' + v + '">' + STEP_LABEL[v] + '</button>'; });
      h += '</div>';
      if (!state) return h + '</div>';
    }
    if (st.measure) h += '<div class="grid3">' + rnum(r, 'measurements.length_in', 'Length', 'in') + rnum(r, 'measurements.width_in', 'Width', 'in') + rnum(r, 'measurements.ceiling_in', 'Ceiling', 'in') + '</div>';
    var fh = (st.fields || []).map(function (id) { return fieldHtml(r, fieldDef(r, id)); }).join('');
    if (fh) h += '<div class="grid2">' + fh + '</div>';
    (r.items || []).filter(function (l) { return l.step === st.id; }).forEach(function (line) { h += lineRow(r, line, lines[line.id] || {}); });
    if (state && state !== 'skip') h += '<div class="row" style="margin-top:8px"><span class="grow"></span><button class="btn alt" data-act="stepDone" data-r="' + r.id + '" data-s="' + st.id + '" data-v="1">Done</button></div>';
    return h + '</div>';
  }
  function rnum(r, path, label, unit) {
    var v = getPath(r, path);
    return '<div><label class="f">' + esc(label) + '</label><div class="numwrap"><input type="number" inputmode="decimal" data-num data-room="' + r.id + '" data-k="' + path + '" value="' + esc(v === null || v === undefined ? '' : v) + '"><span class="u">' + esc(unit || '') + '</span></div></div>';
  }
  function lineRow(r, line, pl) {
    var it = bookItem(line.book_item_id), st = (vroom(r.id).status || {})[line.id] || 'in';
    var sugg = it ? E.qtyFromRule(it.qty_rule, r.measurements, r.fields) : null;
    var h = '<div class="line' + (st === 'in' ? '' : ' off') + '"><div class="row"><div class="grow"><div class="lt">' + esc(line.label) + (line.source === 'upsell' ? ' <span class="badge warn">Suggested</span>' : '') + '</div>' +
      '<div class="meta" data-calc="line:' + r.id + ':' + line.id + '">' + lineMeta(pl) + '</div></div>';
    if (it && it.unit !== 'LS') {
      h += '<div class="numwrap"><input class="qty" type="number" inputmode="decimal" data-num data-room="' + r.id + '" data-line="' + line.id + '" data-k="qty" value="' + esc(line.qty === null || line.qty === undefined ? '' : line.qty) + '" placeholder="' + esc(sugg === null ? 'qty' : sugg) + '" data-sugg="' + r.id + ':' + line.id + '"><span class="u">' + esc(it.unit) + '</span></div>';
    }
    h += '</div>';
    if (!nums()) { if (!it || it.not_priced || line.not_priced) h += '<div class="small muted" style="margin-top:6px">Needs your price: tap $ at the top.</div>'; }
    else if (!it || it.not_priced || line.not_priced || line.manual_hours || line.manual_material || line.manual_sub || line.manual_price || line.manual_mat_unit || line.manual_hours_unit || line.manual_install_unit) {
      var mi = function (k, lab) { return '<div><label class="f">' + lab + '</label><input type="number" inputmode="decimal" data-num data-room="' + r.id + '" data-line="' + line.id + '" data-k="' + k + '" value="' + esc(line[k] === null || line[k] === undefined ? '' : line[k]) + '"></div>'; };
      var hasUnit = it && it.unit && it.unit !== 'LS', u = hasUnit ? it.unit : (line.manual_unit || 'SF');
      h += '<div class="small muted" style="margin-top:6px">Price it here: hours, material and sub price like any line, or type a final price.</div><div class="grid4">' +
        mi('manual_hours', 'Hours') + mi('manual_material', 'Material $') + mi('manual_sub', 'Sub $') + mi('manual_price', 'Or final price $') + '</div>';
      // Per unit (Andrew 12/28): times the quantity (e.g. LVP per SF).
      h += '<div class="small muted" style="margin-top:8px">Or per ' + esc(u) + ' (times the quantity' + (hasUnit ? ' above' : '') + '):</div><div class="grid4">' +
        (hasUnit ? '' : '<div><label class="f">How many ' + esc(u) + '</label><input type="number" inputmode="decimal" data-num data-room="' + r.id + '" data-line="' + line.id + '" data-k="qty" value="' + esc(line.qty === null || line.qty === undefined ? '' : line.qty) + '"></div>') +
        mi('manual_mat_unit', 'Material $/' + esc(u)) + mi('manual_hours_unit', 'Your hours/' + esc(u)) + mi('manual_install_unit', (line.manual_install_mine ? 'Install, my price $/' : 'Sub install cost $/') + esc(u)) + '</div>';
      if (line.manual_install_unit) h += '<div class="seg" style="margin-top:4px"><button class="' + (!line.manual_install_mine ? 'on' : '') + '" data-act="instMine" data-r="' + r.id + '" data-l="' + line.id + '" data-v="">Install is a sub cost (marked up)</button><button class="' + (line.manual_install_mine ? 'on' : '') + '" data-act="instMine" data-r="' + r.id + '" data-l="' + line.id + '" data-v="1">Install is my price (as is)</button></div>';
    }
    if (line.material_allowance) h += '<div class="small" style="margin-top:6px" data-calc="allow:' + r.id + ':' + line.id + '">' + allowNote(r, line) + '</div>';
    h += '<div class="row" style="margin-top:8px"><div class="st">';
    [['in', 'In'], ['later', 'Later'], ['out', 'Out']].forEach(function (s) {
      h += '<button class="' + s[0] + (st === s[0] ? ' on' : '') + '" data-act="status" data-r="' + r.id + '" data-l="' + line.id + '" data-v="' + s[0] + '">' + s[1] + '</button>';
    });
    h += '</div><button class="tog' + (line.maybe ? ' on' : '') + '" data-act="maybe" data-r="' + r.id + '" data-l="' + line.id + '">Maybe</button>' +
      '<button class="tog' + (line.homeowner_supplies ? ' on' : '') + '" data-act="ownerSup" data-r="' + r.id + '" data-l="' + line.id + '" title="They buy the material; it comes out of the price">They supply it</button>' +
      '<button class="tog' + (line.material_allowance ? ' on' : '') + '" data-act="allowSw" data-r="' + r.id + '" data-l="' + line.id + '" title="The material on this line is an allowance on the agreement or contract">Material is an allowance</button>';
    var del = S.confirm === 'delline:' + line.id;
    h += '<span class="grow"></span><button class="btn ' + (del ? 'danger' : 'ghost') + '" data-act="delLine" data-r="' + r.id + '" data-l="' + line.id + '">' + (del ? 'Tap again' : 'Remove') + '</button></div></div>';
    return h;
  }
  function allowNote(r, line) {
    var a = E.lineAllowance(book(), r, line, (vroom(r.id).finish_level || r.finish_level || 'standard'));
    return a ? 'On the scope line:<b>' + esc(E.allowanceText(a)) + '</b>' : '<span class="warn">Allowance: no material figure yet (type a material $ or $/unit, or a quantity).</span>';
  }
  function lineMeta(pl) {
    if (!pl || pl.not_priced) return '<span class="badge bad">NOT PRICED</span>' + (pl && pl.reasons && pl.reasons.length ? ' ' + esc(pl.reasons.join(', ')) : '');
    if (!nums()) return ''; // the range notes ("first time", "no bid") are for Andrew only
    var i = pl.internal || {};
    var t = rng({ low: Math.round(pl.low), high: Math.round(pl.high) }) + ' &middot; ' + (Math.round((i.hours || 0) * 10) / 10) + ' h &middot; point ' + money(i.price || 0);
    if (i.floor_applied) t += ' &middot; $' + book().settings.min_billed_rate + '/h floor';
    if (pl.reasons && pl.reasons.length) t += ' &middot; <span class="warn">' + esc(pl.reasons.join(', ')) + '</span>';
    return t;
  }
  function addList(r) {
    if (!S.book) return '';
    var have = {}; (r.items || []).forEach(function (l) { have[l.book_item_id] = 1; });
    var avail = (S.book.items || []).filter(function (i) { return (i.rooms || []).indexOf(r.type) >= 0 && !have[i.id]; });
    var open = !!S.adding[r.id];
    var h = '<div style="margin-top:12px"><button class="btn alt" data-act="toggleAdd" data-r="' + r.id + '">' + (open ? 'Done adding' : '+ Add something else') + '</button></div>';
    if (!open) return h;
    h += '<div class="addlist">';
    var g = null;
    avail.forEach(function (i) {
      if (i.group !== g) { g = i.group; h += '<div class="group">' + esc(g) + '</div>'; }
      h += '<button data-act="addLine" data-r="' + r.id + '" data-i="' + i.id + '"><span class="plus">+</span><span class="grow">' + esc(i.label) + '</span>' + (i.not_priced ? '<span class="badge bad">not priced</span>' : '<span class="small muted">' + esc(i.unit) + '</span>') + '</button>';
    });
    h += '<div class="group">Not in the price book</div><div class="row"><input type="text" class="grow" id="custom-' + r.id + '" placeholder="Name it (shows as NOT PRICED until priced)"><button class="btn alt" data-act="addCustom" data-r="' + r.id + '">Add</button></div>';
    return h + '</div>';
  }

  function daysText(p) { var w = E.weeksRange(book(), p); return (Math.round(p.site_hours * 10) / 10) + ' site hours / ' + ((book().settings || {}).site_hours_per_day || 5) + ' a day = ' + p.est_days_auto + ' days' + (num0(S.visit.est_days) > 0 ? '. Using your ' + S.visit.est_days + '.' : '. Type a number to change it.') + (w ? ' They see: ' + E.weeksText(w) : ''); }
  function num0(v) { v = Number(v); return isFinite(v) ? v : 0; }
  function tabPrice() {
    var p = pv(), s = book().settings || {}, h = '';
    if (p.not_priced.length) h += '<div class="banner bad">Not priced (blocks the agreement): ' + esc(p.not_priced.join('; ')) + '</div>';
    h += '<div class="card"><div class="row"><div class="grow"><h2>Version ' + S.ver + '</h2></div><span class="total">' + rng(p.total) + '</span></div>';
    if (!nums()) return h + '<p class="small muted">Hours and prices are hidden. Tap $ at the top to see them.</p></div>';
    var v = ver();
    h += '<label class="f">Version name</label><input type="text" data-vname="' + v.key + '" value="' + esc(v.name) + '">';
    h += '<div class="grid2"><div><label class="f">Site days (for per-day costs like travel)</label><input type="number" inputmode="decimal" data-num data-k="est_days" value="' + esc(S.visit.est_days || '') + '" placeholder="' + p.est_days_auto + '"></div>' +
      '<div class="small muted" style="align-self:end" data-calc="days">' + daysText(p) + '</div></div>';
    var labor = 0;
    S.visit.rooms.forEach(function (r) {
      var pr = p.rooms[r.id]; if (!pr) return;
      h += '<h3 style="margin-top:16px">' + esc(r.name) + ' <span class="muted small">(' + esc(finishOf(r.id)) + ')</span></h3><table class="t"><tr><th>Item</th><th>Qty</th><th>Hours</th><th>Point</th><th>Range</th></tr>';
      (r.items || []).forEach(function (line) {
        var l = pr.lines.filter(function (x) { return x.id === line.id; })[0] || {};
        var st = l.status || 'in', i = l.internal || {};
        if (st === 'in' && i.labor_price) labor += i.labor_price;
        h += '<tr class="' + (st !== 'in' ? 'muted' : '') + '"><td>' + esc(line.label) + (st !== 'in' ? ' <span class="badge">' + st + '</span>' : '') + (line.maybe ? ' <span class="badge warn">maybe</span>' : '') + (l.not_priced ? ' <span class="badge bad">not priced</span>' : '') + '</td>' +
          '<td>' + (l.qty !== undefined ? l.qty : '') + '</td><td>' + (i.hours !== undefined ? Math.round(i.hours * 10) / 10 : '') + '</td><td>' + (i.price !== undefined ? money(i.price) : '') + '</td><td>' + (l.not_priced ? '' : shortK(l.low) + '-' + shortK(l.high)) + '</td></tr>';
      });
      pr.lines.filter(function (l) { return l.package; }).forEach(function (l) {
        var i = l.internal || {};
        h += '<tr><td>' + esc(pkgLineLabel(r, l.id)) + (l.not_priced ? ' <span class="badge bad">not priced</span>' : '') + '</td><td></td><td>' + (i.hours ? Math.round(i.hours * 10) / 10 : '') + '</td><td>' + (i.price ? money(i.price) : '') + '</td><td>' + (l.not_priced ? '' : shortK(l.low) + '-' + shortK(l.high)) + '</td></tr>';
      });
      h += '<tr><td><b>Room</b></td><td></td><td></td><td></td><td><b>' + rng(pr.display) + '</b></td></tr></table>';
    });
    h += '<h3 style="margin-top:16px">Shared costs (once per job)</h3><table class="t"><tr><th>Item</th><th>Hours</th><th>Point</th><th>Range</th></tr>';
    p.shared.lines.forEach(function (l) { labor += l.internal.labor_price; h += '<tr><td>' + esc(l.label) + '</td><td>' + l.internal.hours + '</td><td>' + money(l.internal.price) + '</td><td>' + shortK(l.low) + '-' + shortK(l.high) + '</td></tr>'; });
    h += '</table>';
    h += '<p class="small">Hours ' + Math.round(p.hours * 10) / 10 + ' &middot; point price ' + money(p.internal_price) + (p.hours ? ' &middot; labor billed ' + money(labor / p.hours) + '/h (floor $' + (s.min_billed_rate || 0) + ')' : '') +
      ' &middot; method ' + esc(s.pricing_method || '') + (p.later.high ? ' &middot; set aside for later ' + rng(p.later.display) : '') + '</p>';
    if (p.reasons.length) h += '<p class="small warn">Why it is a range: ' + esc(p.reasons.join('; ')) + '</p>';
    if (v.key !== 'A') { var del = S.confirm === 'delver:' + v.key; h += '<button class="btn ' + (del ? 'danger' : 'ghost') + '" data-act="delVer" data-k="' + v.key + '">' + (del ? 'Tap again to delete version ' + v.key : 'Delete version ' + v.key) + '</button>'; }
    h += '</div><div class="vcols">';
    S.visit.versions.forEach(function (vv) { var t = pv(vv.key); h += '<div class="card"><b>' + vv.key + ': ' + esc(vv.name) + '</b><div class="total" style="font-size:20px">' + rng(t.total) + '</div>' + (t.not_priced.length ? '<span class="badge bad">' + t.not_priced.length + ' not priced</span>' : '') + '</div>'; });
    return h + '</div>';
  }

  function pkgLineLabel(r, lid, client) {
    var pk = r.package && E.findPackage(book(), r.package.id); if (!pk) return 'Package';
    if (lid === 'pkg') { var t = (pk.tiers || []).filter(function (x) { return x.key === r.package.tier; })[0]; return (client ? pk.client_label || pk.label : pk.label) + (t ? ', ' + t.label : ''); }
    var o = (pk.options || []).filter(function (x) { return 'opt:' + x.id === lid; })[0];
    return o ? (client ? o.client_label || o.label : o.label) : lid;
  }
  function exportObj() {
    var v = clone(S.visit);
    var last = String((v.client.names || [])[0] || 'client').trim().split(/\s+/).pop().toLowerCase().replace(/[^a-z0-9]/g, '') || 'client';
    v.visit_id = (v.agreement_date || E.isoLocal(new Date())) + '-' + last;
    v.client.names = (v.client.names || []).filter(function (n) { return n && n.trim(); });
    return E.buildExport(book(), v, new Date());
  }
  // Start choice lives on each version (Andrew 12/28); the first edit copies the visit's (older visits) onto the version.
  function verStart() {
    var v = ver(S.visit.chosen_version);
    if (!v.start_choice) v.start_choice = JSON.parse(JSON.stringify(S.visit.start_choice || { type: 'flexible', flexible_start_range: '', reserved_window: '' }));
    return v.start_choice;
  }
  function tabAgree() {
    var V = S.visit, h = '<div class="card"><h2>Which version?</h2><div class="seg">';
    if (!isDA()) return tabEstimate();
    V.versions.forEach(function (v) { h += '<button class="' + (V.chosen_version === v.key ? 'on' : '') + '" data-act="choose" data-k="' + v.key + '">' + v.key + ': ' + esc(v.name) + '</button>'; });
    var p = pv(V.chosen_version);
    h += '</div><p>Range: <b>' + rng(p.total) + '</b></p>';
    h += '<div class="grid2"><div><label class="f">Max Project Budget</label><input type="number" inputmode="decimal" data-num data-k="max_budget" value="' + esc(V.max_budget || '') + '" placeholder="' + E.defaultMax(book(), V, p.total.high) + '" data-calc-ph="max"></div>' +
      '<div><label class="f">Deposit (' + Math.round((book().settings.deposit_pct || 0.1) * 100) + '% of Max)</label><div class="total" data-calc="deposit">' + money(E.deposit(E.maxBudget(book(), V, p.total.high), book().settings.deposit_pct)) + '</div></div></div>';
    var SC = verStart(), vi = V.versions.map(function (x) { return x.key; }).indexOf(V.chosen_version), scp = 'versions.' + vi + '.start_choice.';
    h += '<label class="f">Start' + (V.versions.length > 1 ? ' (for version ' + esc(V.chosen_version) + ')' : '') + '</label><div class="seg"><button class="' + (SC.type !== 'reserved' ? 'on' : '') + '" data-act="start" data-v="flexible">Flexible start (standard price)</button>' +
      '<button class="' + (SC.type === 'reserved' ? 'on' : '') + '" data-act="start" data-v="reserved">Reserved window (+' + Math.round((book().settings.reserved_window_fee_pct || 0.15) * 100) + '%)</button></div>';
    if (SC.type === 'reserved' && !V.max_budget) h += '<div class="small muted" style="margin-top:6px">Max Project Budget and deposit include the ' + Math.round((book().settings.reserved_window_fee_pct || 0.15) * 100) + '% reserved premium.</div>';
    h += SC.type === 'reserved' ? inp(scp + 'reserved_window', 'Reserved window dates') : inp(scp + 'flexible_start_range', 'Estimated start range (from the backlog gauge)');
    h += '<div class="grid2"><div>' + inp('agreement_date', 'Agreement date', 'date') + '</div><div><label class="f">Cancel by (midnight)</label><div class="total" style="font-size:20px" data-calc="cancel">' + esc(E.fmtLongDate(E.cancelByDate(V.agreement_date || E.isoLocal(new Date())))) + '</div></div></div>';
    h += '<label class="f">Project description (agreement section 2)</label><textarea data-k="project_description" style="min-height:160px">' + esc(V.project_description || E.draftDescription(book(), V, V.chosen_version)) + '</textarea>';
    h += '<button class="btn ghost" data-act="redraft">Redraft from the scope</button></div>';
    h += '<div class="card"><h2>Ready for the agreement</h2><div data-calc="blocks">' + blocksHtml() + '</div>';
    h += '<div class="row" style="margin-top:10px"><button class="btn" data-act="sendDA"' + (exportObj().ready ? '' : ' style="opacity:.45"') + '>Ready for the agreement: send to GHL</button><button class="btn alt" data-act="exportFile">Save visit file</button><button class="btn alt" data-act="shareText">Send as text</button>' +
      ((countPhotos() > 0) ? '<button class="btn alt" data-act="sharePhotos">Save photos (' + countPhotos() + ')</button>' : '') + '</div>';
    h += '<div data-sendstate class="small" style="margin-top:8px">' + esc(S.sendState || '') + '</div>';
    h += '<h3 style="margin-top:16px">Then in GHL, by hand</h3><div data-calc="hand">' + handHtml() + '</div>';
    h += inp('signing_link', 'Client signing link (paste it from GHL after Share via link)', 'url', ' placeholder="https://..."');
    h += '<h3 style="margin-top:16px">What goes on the agreement</h3><div data-calc="da">' + daHtml() + '</div></div>';
    h += overviewCard();
    h += '<div class="card"><h2>If they don\'t sign today</h2><p class="small muted">Set the next step before you leave. This sends the versions with their ranges and the signing link. You pick who it goes to and send it yourself.</p>' +
      '<textarea readonly style="min-height:160px" data-calc="gdatext">' + esc(gDAText()) + '</textarea><button class="btn alt" data-act="shareGDA"' + (linkOK() ? '' : ' style="opacity:.45"') + '>Text them the versions and the link</button></div>';
    return h;
  }
  // ---------- Project Cost Overview (multi-room DA jobs; templates/ckb-project-cost-overview-template.md) ----------
  function ovRange(r) { return '$' + E.fmtNum(r.low) + ' \u2013 $' + E.fmtNum(r.high); }
  function ovBody(o) { // o: E.overviewUnpack shape; the tablet check and the homeowner's link show the same thing
    var h = '<div class="ovbrand">Craftsman Kitchen &amp; Bath</div><h1>' + esc(o.title) + '</h1>';
    o.opening.split(/\n\s*\n/).forEach(function (p) { if (p.trim()) h += '<p>' + esc(p.trim()) + '</p>'; });
    o.areas.forEach(function (a) {
      h += '<h2>' + esc(a.name) + ': ' + ovRange(a.range) + '</h2><ul>' + a.bullets.map(function (b) { return '<li>' + esc(b) + '</li>'; }).join('') + '</ul>';
    });
    h += '<p class="combined">Combined range: ' + ovRange(o.combined) + '</p><p>' + esc(o.worth_knowing) + '</p>';
    h += '<h2 class="next">' + esc(o.next_step_heading) + '</h2>' + o.next_step.map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('');
    return h;
  }
  var OV_CSS = '.ov{font-family:Lato,Arial,sans-serif;color:#222;max-width:760px;margin:24px auto;padding:0 20px;line-height:1.5}' +
    '.ov .ovbrand{font-family:Montserrat,Arial,sans-serif;font-weight:700;color:#25425d;letter-spacing:.04em;text-transform:uppercase;font-size:13px}' +
    '.ov h1{font-family:Montserrat,Arial,sans-serif;color:#25425d;font-size:26px;margin:6px 0 16px}' +
    '.ov h2{font-family:Montserrat,Arial,sans-serif;color:#1D5D85;font-size:18px;margin:22px 0 6px}' +
    '.ov h2.next{color:#25425d;border-top:2px solid #3581ac;padding-top:16px;margin-top:28px}' +
    '.ov ul{margin:4px 0 0;padding-left:22px}.ov .combined{font-family:Montserrat,Arial,sans-serif;font-weight:700;font-size:20px;color:#25425d;margin-top:22px}';
  function ovPage(o, back) {
    return (back ? '<div class="ovbar noprint"><button class="btn alt" data-act="ovClose">Back</button><span class="grow"></span><span class="small muted">This is what the link shows them</span></div>' : '') +
      '<style>' + OV_CSS + '</style><div class="ov">' + ovBody(o) + '</div>';
  }
  function overviewView() { return ovPage(E.overviewUnpack(E.overviewPack(curOverview())), true); }
  function curOverview() { return E.costOverview(book(), S.visit, S.visit.chosen_version || 'A'); }
  // Link: <this page>#o=<code>. The # part never leaves the phone, so the site stores and receives nothing.
  // Code: "z" + deflate + base64url where the browser can compress, else "j" + base64url of the plain text.
  function b64u(bytes) { var s = ''; for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function unb64u(t) { var s = atob(t.replace(/-/g, '+').replace(/_/g, '/')), b = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }
  function pipe(bytes, stream) { return new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer().then(function (x) { return new Uint8Array(x); }); }
  function ovLink() {
    var raw = new TextEncoder().encode(E.overviewPack(curOverview())), base = location.origin + location.pathname + '#o=';
    if (typeof CompressionStream === 'undefined') return Promise.resolve(base + 'j' + b64u(raw));
    return pipe(raw, new CompressionStream('deflate-raw')).then(function (z) { return base + 'z' + b64u(z); });
  }
  function ovRead(code) {
    var kind = code.charAt(0), bytes = unb64u(code.slice(1));
    if (kind === 'j') return Promise.resolve(new TextDecoder().decode(bytes));
    if (kind !== 'z') return Promise.reject(new Error('bad link'));
    if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error('old browser'));
    return pipe(bytes, new DecompressionStream('deflate-raw')).then(function (b) { return new TextDecoder().decode(b); });
  }
  function ovText(link) {
    var firsts = (S.visit.client.names || []).filter(function (n) { return n && n.trim(); }).map(function (n) { return n.trim().split(/\s+/)[0]; });
    return 'Hi ' + (listText(firsts) || 'there') + ', here\'s the cost overview from today: each area, its range, and what\'s in it.\n' + link + '\nDrew';
  }
  function fillOvLink() {
    var box = document.querySelector('[data-calc="ovtext"]'); if (!box) return;
    ovLink().then(function (l) { S.ovLinkNow = l; box.value = ovText(l); var n = document.querySelector('[data-calc="ovlen"]'); if (n) n.textContent = l.length + ' characters in the link'; })
      .catch(function (e) { box.value = 'Could not make the link: ' + e.message; });
  }
  function overviewCard() {
    var o = curOverview();
    if (!o.multi_area) return '';
    var h = '<div class="card"><h2>Project Cost Overview</h2><p class="small muted">For multi-room jobs: a link to a page with each area, its range and what\'s in it, then the combined range. ' +
      'No name, address, hours or costs are in the link. Send it after they sign; you pick who it goes to and send it yourself.</p>';
    if (o.not_ready.length) return h + '<div class="banner bad">No link until every range is real:<br>' + o.not_ready.map(esc).join('<br>') + '</div></div>';
    h += '<textarea readonly style="min-height:110px" data-calc="ovtext">Making the link...</textarea><div class="small muted" data-calc="ovlen"></div>';
    h += '<div class="row" style="margin-top:8px"><button class="btn alt" data-act="ovShow">See what they\'ll see</button><span class="grow"></span><button class="btn" data-act="ovSend">Text or email it</button></div></div>';
    return h;
  }
  function blocksHtml() {
    var x = exportObj(), b = x.blocks.slice();
    if (!S.book) b.unshift('No price book loaded');
    if (b.length) return '<div class="banner bad">Not ready:<br>' + b.map(esc).join('<br>') + '</div>';
    return '<div class="banner" style="background:#e6f2ea;color:var(--ok)">Ready.' + (isDA() ? ' Send it to GHL, then do the hand steps below.' : ' Tap Make contract, then do the hand steps below.') + '</div>';
  }
  function handHtml() {
    var x = exportObj();
    return '<ol class="small" style="padding-left:20px">' +
      '<li>In GHL (CKB), open the new draft Design Agreement on ' + esc(E.clientNames(S.visit.client)) + '.</li>' +
      '<li>Title: <b>' + esc(x.doc_title) + '</b></li>' +
      '<li>Deposit line quantity: <b>' + Math.round(x.deposit) + '</b> (the default 1000 must change)</li>' +
      '<li>Send &gt; Share via link &gt; Generate Links. Open the client link here and hand them the tablet.</li>' +
      '<li>Don\'t change their DA fields after the link is made.</li></ol>';
  }
  // Package / simple-job ending (Andrew 12/16, final): fixed price, contract made at the table and signed on the tablet.
  function tabEstimate() {
    var V = S.visit, p = pv('A'), x = exportObj(), cx = x.contract, h = '<div class="card"><h2>Fixed price</h2>';
    S.visit.rooms.forEach(function (r) { if (r.package) h += '<p>' + esc(r.name) + ': <b>' + esc(pkgLineLabel(r, 'pkg')) + '</b>' + ((r.package.options || []).length ? ' + ' + r.package.options.length + ' option(s)' : '') + '</p>'; });
    h += '<p class="total">' + money(p.fixed) + '</p><p class="small muted">The same number shows on their screen and goes on the contract. Check it before you tap Make contract.</p></div>';
    if (cx) {
      h += '<div class="card"><h2>Contract payments</h2><ul class="small" style="padding-left:20px">';
      cx.payment_schedule.forEach(function (r) { h += '<li>$' + esc(E.fmtNum(r.amount)) + ' (' + r.pct + '%) ' + esc(r.label) + (r.note ? ', ' + esc(r.note) : '') + '</li>'; });
      h += '</ul>' + (cx.payment_labels_needed ? '<p class="small muted">No schedule set for this tier: name the phases on the contract.</p>' : '') +
        '<label class="f">Big job: last payment 5% instead of 10%</label><div class="seg"><button class="' + (V.final_5 ? 'on' : '') + '" data-act="fin5" data-v="1">Yes</button><button class="' + (!V.final_5 ? 'on' : '') + '" data-act="fin5" data-v="0">No</button></div>' +
        '<p class="small muted">Your call per job. The 5% moves to the second payment.</p></div>';
    }
    h += '<div class="card"><h2>Make the contract</h2><div data-calc="blocks">' + blocksHtml() + '</div>';
    h += '<div class="row" style="margin-top:10px"><button class="btn" data-act="sendGS"' + (x.ready && gsLive() ? '' : ' style="opacity:.45"') + '>' + (gsLive() ? 'Make contract' : 'Make contract (not connected yet)') + '</button><button class="btn alt" data-act="exportFile">Save visit file</button><button class="btn alt" data-act="shareText">Send as text</button>' +
      ((countPhotos() > 0) ? '<button class="btn alt" data-act="sharePhotos">Save photos (' + countPhotos() + ')</button>' : '') + '</div>';
    h += '<div data-sendstate class="small" style="margin-top:8px">' + esc(S.sendState || '') + '</div>';
    if (S.sendFailed) h += '<div class="banner warn" style="margin-top:8px">No send. Try their wifi or your hotspot, then tap Make contract again. If neither works, write it on the paper contract: the price, payments and scope are above and below.</div>';
    h += '<h3 style="margin-top:16px">Then in GHL, by hand</h3><ol class="small" style="padding-left:20px">' +
      '<li>Open the new draft contract on ' + esc(E.clientNames(S.visit.client)) + '. Title: <b>' + esc(x.doc_title) + '</b></li>' +
      '<li>Check the price: <b>' + money(p.fixed) + '</b></li>' +
      (cx ? '<li>Signing line quantity: <b>' + cx.payment_schedule[0].amount + '</b> (the first payment; GHL charges only this one)</li>' : '') +
      '<li>Send &gt; Share via link &gt; Generate Links. Open the client link here and hand them the tablet to sign.</li>' +
      '<li>Say: "You have three business days to cancel. The first 10% holds your spot on the schedule."</li></ol>';
    h += inp('signing_link', 'Client signing link (paste it from GHL after Share via link)', 'url', ' placeholder="https://..."');
    h += '<h3 style="margin-top:16px">What goes on the contract</h3><div data-calc="gs">' + gsHtml() + '</div></div>';
    h += '<div class="card"><h2>If they don\'t sign today</h2><p class="small muted">The contract goes to them anyway, ready to sign. This sends the price and the signing link. You pick who it goes to and send it yourself.</p>' +
      '<textarea readonly style="min-height:120px" data-calc="gtext">' + esc(gText()) + '</textarea><button class="btn alt" data-act="shareG"' + (linkOK() ? '' : ' style="opacity:.45"') + '>Text them the price and the link</button></div>';
    return h;
  }
  function gsLive() { return ((S.book || {}).settings || {}).gs_send_live === true; }
  function gsHtml() {
    var c = exportObj().contract, d = (c && c.gs_fields) || {}, h = '<table class="t">';
    Object.keys(d).forEach(function (k) { h += '<tr><td class="small">' + esc(k.replace('gs__', '')) + '</td><td style="text-align:left;white-space:pre-line">' + esc(d[k]) + '</td></tr>'; });
    return h + '</table>';
  }
  function daHtml() {
    var d = exportObj().da_fields || {}, h = '<table class="t">';
    Object.keys(d).forEach(function (k) { h += '<tr><td class="small">' + esc(k.replace('da__', '')) + '</td><td style="text-align:left">' + esc(d[k]) + '</td></tr>'; });
    return h + '</table>';
  }
  function countPhotos() { return S.visit.rooms.reduce(function (n, r) { return n + (r.photos || []).length; }, 0); }

  // ---------- homeowner view (ranges only, never hours, rates or markup) ----------
  // The tablet leads the visit (Andrew 12/28), in the order of visit-process-DRAFT.md section 3:
  // A arrive, B their story, C walk and measure (video on the tablet, Drew on his phone), D present, E shape, F sign.
  // Andrew 12/28 (evening): sit at the table first, ask if they watched the video; "Before we start" plays it only if not.
  var SCREEN_KEYS = ['welcome', 'prevideo', 'ask', 'measure', 'story', 'everything', 'budget', 'offer'];
  var SCREEN_LABEL = { welcome: 'Welcome', prevideo: 'Before we start', ask: 'Your story', measure: 'Walk and measure', story: 'What you told me',
    everything: 'Everything we talked about', budget: "Let's fit it to your budget", offer: 'The Design Agreement' };
  function watchedVideo() { return ((S.visit && S.visit.about) || {}).vsl_watched === 'Yes'; }
  function flow() { return SCREEN_KEYS.filter(function (k) { return k !== 'prevideo' || !watchedVideo(); }); }
  function stepKey() { var f = flow(); return f[Math.max(0, Math.min(f.length - 1, S.step))]; }
  function stepTo(k) { S.step = Math.max(0, flow().indexOf(k)); }
  function screenName(k) { return k === 'budget' && !isDA() ? 'Pick your package' : k === 'offer' && !isDA() ? 'Your price' : SCREEN_LABEL[k]; }
  function cue(t) { return '<div class="small muted" style="margin-top:18px;border-top:1px solid var(--line);padding-top:8px">' + t + '</div>'; }
  function cWelcome() {
    var w = ((S.visit.about || {}).vsl_watched) || '';
    var h = '<h1>Welcome</h1><p class="lead">' + esc(clientName() ? 'Thanks for having me, ' + clientFirsts() + '.' : 'Thanks for having me.') + ' Here\'s how today goes:</p>';
    h += '<div class="croom"><ol style="font-size:20px;line-height:1.6;margin:0;padding-left:22px">' +
      '<li>We sit down, and you tell me what you\'re after.</li><li>We walk the space together. I measure as we talk.</li>' +
      '<li>We sit back down, and I show you what it runs and how we\'d get started.</li></ol></div>';
    h += '<div class="croom"><p style="font-size:20px;margin-top:0">No pressure to decide anything today.</p></div>';
    h += '<div class="croom"><h3>Did you get a chance to watch the video we sent?</h3><div class="seg" style="margin-top:8px">' +
      '<button class="' + (w === 'Yes' ? 'on' : '') + '" data-act="watched" data-v="Yes">Yes</button><button class="' + (w === 'No' ? 'on' : '') + '" data-act="watched" data-v="No">Not yet</button></div></div>';
    return h + cue(watchedVideo() ? 'Next: your story, in your words.' : 'Next: a few minutes of video on how we work.');
  }
  function cPreVideo() {
    var h = '<h1>Before we start</h1><p class="lead">A few minutes on how we work. It answers most of what people ask me.</p>';
    if (!videoFor('screen:prevideo') && (S.prefs || {}).video_da) h += '<a class="btn big" href="' + esc(S.prefs.video_da) + '" target="_blank" rel="noopener">Play the video</a>';
    return h + cue('Next: your story, in your words.');
  }
  function cAsk() {
    var h = '<h1>Your story</h1><p class="lead">In your words. I\'ll write it down.</p>';
    ['What\'s bugging you most about this space?', 'If this turned out perfect, what would it look like?', 'Why now?',
      'What did you have in mind to spend? It\'s fine if you don\'t know yet. It just tells me where to point the design.'].forEach(function (q) {
      h += '<div class="croom"><p style="font-size:22px;margin:0">' + esc(q) + '</p></div>';
    });
    return h + cue('Next: show me the space. I\'ll measure as we talk.');
  }
  function cMeasure() {
    var h = '<h1>Let\'s look at the space</h1><p class="lead">I\'ll measure as we talk.' + (videoFor('screen:measure') || (S.prefs || {}).video_2 ? ' If it runs long, here\'s a short video on how the estimate works.' : '') + '</p>';
    if (!videoFor('screen:measure') && (S.prefs || {}).video_2) h += '<a class="btn big" href="' + esc(S.prefs.video_2) + '" target="_blank" rel="noopener">Play the video</a>';
    h += '<div class="croom" style="margin-top:16px"><h3>Drew: done measuring?</h3><p class="small">On your phone: Agreement (or Contract) tab, Save visit file, then Quick Share it to this tablet. Then tap:</p>' +
      '<button class="btn" data-act="loadMeasured">Load the measured visit</button></div>';
    return h;
  }
  function clientFirsts() { return listText((S.visit.client.names || []).filter(function (n) { return n && n.trim(); }).map(function (n) { return n.trim().split(/\s+/)[0]; })); }
  function clientView() {
    var h = '<div class="client"><div class="ctop"><img src="icons/ckb-logo-wide.png" alt="Craftsman Kitchen &amp; Bath"><div class="grow">' + esc(clientName()) + '</div>' +
      '<button data-act="myView">My view</button></div><main>';
    if (S.pinAsk) h += '<div class="card"><h2>Andrew\'s PIN</h2><div class="row"><input type="password" inputmode="numeric" autocomplete="off" data-pin style="max-width:180px"><button class="btn" data-act="pinTry">' + (S.pinFor === 'load' ? 'Load the visit' : 'Open my view') + '</button><button class="btn ghost" data-act="pinCancel">Cancel</button></div></div>';
    if (S.book && S.book.sample) h += '<div class="banner warn">Test numbers</div>';
    var f = flow(), k = stepKey(); S.step = f.indexOf(k);
    h += playBtn('screen:' + k);
    h += ({ welcome: cWelcome, prevideo: cPreVideo, ask: cAsk, measure: cMeasure, story: cStory, everything: cEverything, budget: isDA() ? cShape : cTiers, offer: isDA() ? cOffer : cNext })[k]();
    h += '</main><div class="cnav"><button class="btn alt" data-act="step" data-d="-1"' + (S.step === 0 ? ' disabled style="opacity:.3"' : '') + '>Back</button><div style="flex:1;text-align:center"><div class="dots">';
    f.forEach(function (s, i) { h += '<span class="dot' + (i === S.step ? ' on' : '') + '"></span>'; });
    h += '</div><div class="small muted">' + (S.step + 1) + ' of ' + f.length + ': ' + esc(screenName(k)) + '</div></div>';
    return h + '<button class="btn" data-act="step" data-d="1"' + (S.step === f.length - 1 ? ' disabled style="opacity:.3"' : '') + '>Next</button></div></div>';
  }
  function cStory() {
    var s = S.visit.story || {}, h = '<h1>What you told me</h1><p class="lead">So I get this right for you.</p>';
    [['What\'s bugging you most', s.bugging], ['If it turned out perfect', s.perfect], ['Why now', s.why_now], ['Done by', s.need_by ? E.fmtLongDate(s.need_by) : ''], ['Timing', s.timing]].forEach(function (q) {
      if (q[1]) h += '<div class="quote"><div class="q">' + esc(q[0]) + '</div>' + esc(q[1]).replace(/\n/g, '<br>') + '</div>';
    });
    return h;
  }
  function clientLines(r, p, key) {
    var st = vroom(r.id, key).status || {}, pr = p.rooms[r.id] || { lines: [] }, h = '<ul>';
    if (!isDA()) pr.lines.filter(function (l) { return l.package && !l.not_priced; }).forEach(function (l) { h += '<li><b>' + esc(pkgLineLabel(r, l.id, true)) + '</b></li>'; });
    (r.items || []).forEach(function (line) {
      var s = st[line.id] || 'in'; if (s === 'out') return;
      var it = bookItem(line.book_item_id) || {};
      h += '<li class="' + (s === 'later' ? 'later' : '') + (line.maybe ? ' maybe' : '') + '">' + esc(it.client_label || line.label) + (s === 'later' ? ' (later)' : '') + '</li>';
    });
    return h + '</ul>';
  }
  function clientWhy(p) {
    var maybes = [], bids = 0;
    S.visit.rooms.forEach(function (r) {
      var pr = p.rooms[r.id]; if (!pr) return;
      pr.lines.forEach(function (l) {
        if (l.status !== 'in') return;
        var line = (r.items || []).filter(function (x) { return x.id === l.id; })[0] || {}, it = bookItem(line.book_item_id) || {};
        if (l.maybe) maybes.push(it.client_label || line.label);
        if ((l.reasons || []).indexOf('sub has no bid') >= 0) bids++;
      });
    });
    var t = [];
    if (maybes.length) t.push('Things we\'re not sure of yet: ' + maybes.join(', ') + '.');
    if (bids) t.push('Some trade prices are still coming in.');
    t.push('The design turns this range into one fixed price.');
    return '<p class="why">' + esc(t.join(' ')) + '</p>';
  }
  function cEverything() {
    var p = pv('A'), h = '<h1>Everything we talked about</h1><p class="lead">' + (isDA() ? 'Every room on your list, with what it runs today.' : 'Every room on your list, with its price.') + '</p>';
    S.visit.rooms.forEach(function (r) {
      var pr = p.rooms[r.id]; if (!pr || !(pr.display.high > 0)) return;
      h += '<div class="croom"><div class="hd"><h2>' + esc(r.name) + '</h2><span class="rng">' + (isDA() ? rng(pr.display) : money(Math.round(pr.point))) + '</span></div>' + clientLines(r, p, 'A') + '</div>';
    });
    if (p.shared.lines.length) {
      h += '<div class="croom"><div class="hd"><h2>For the whole job</h2><span class="rng">' + (isDA() ? rng(p.shared.display) : money(Math.round(p.shared.point))) + '</span></div><ul>';
      p.shared.lines.forEach(function (l) { h += '<li>' + esc(l.client_label) + '</li>'; });
      h += '</ul><p class="small muted">Counted once for the whole job, not per room.</p></div>';
    }
    h += '<div class="bigtotal"><span class="grow">Everything on your list</span><span class="rng">' + (isDA() ? rng(p.total) : money(p.fixed)) + '</span></div>' + (isDA() ? clientWhy(p) : '');
    return h;
  }
  // A video per step (Andrew 12/28, "more vsl points means more videos for each step"): typed once on the home screen.
  // A place is a room step label (Cabinets, Countertops...) or one of their screens (screen:0-3). No link, nothing shows.
  var PLACE_NAMES = { welcome: 'Welcome', prevideo: 'Before we start (only if they haven\'t watched)', ask: 'Your story', measure: 'Walk and measure (has Load the measured visit)',
    story: 'What you told me', everything: 'Everything we talked about', budget: 'Fit it to the budget / Pick your package', offer: 'The Design Agreement / Your price' };
  function videoPlaces() {
    var out = SCREEN_KEYS.map(function (k) { return { v: 'screen:' + k, l: 'Their screen: ' + PLACE_NAMES[k] }; }), seen = {};
    ['kitchen', 'bathroom', 'other'].forEach(function (t) { ((ROOMS[t] || {}).steps || []).forEach(function (st) { if (!seen[st.label]) { seen[st.label] = 1; out.push({ v: st.label, l: 'Step: ' + st.label }); } }); });
    return out;
  }
  function videoFor(place) { return ((S.prefs || {}).step_videos || []).filter(function (x) { return x.at === place && (x.file_id || /^https?:\/\//.test(x.url || '')); })[0]; }
  // A video stored on this device (loaded once from its storage) plays with no signal; a link needs signal.
  function playBtn(place) {
    var x = videoFor(place); if (!x) return '';
    return x.file_id ? '<button class="btn alt" data-act="playVid" data-id="' + esc(x.file_id) + '" style="margin:6px 0">Play it now: video</button>'
      : '<a class="btn alt" href="' + esc(x.url) + '" target="_blank" rel="noopener" style="margin:6px 0">Play it now: video</a>';
  }
  function vidOverlay() {
    return S.playing ? '<div style="position:fixed;inset:0;background:#000;z-index:99;display:flex;flex-direction:column"><video src="' + S.playing + '" controls autoplay playsinline style="flex:1;width:100%;min-height:0"></video>' +
      '<button class="btn" data-act="stopVid" style="margin:8px">Close the video</button></div>' : '';
  }
  // Client timeline in weeks (Andrew 12/28), per version; never a finish date.
  function wkShort(p) { var w = E.weeksRange(book(), p); return w ? 'About ' + (w.low === w.high ? w.low : w.low + '-' + w.high) + ' weeks of work' : ''; }
  function wkBlock(p) {
    var w = E.weeksRange(book(), p);
    return w ? '<div class="croom"><h2>How long</h2><p>' + esc(E.weeksText(w)) + '</p><p class="small muted">' + esc(E.WEEKS_NOTE) + (isDA() ? ' The finish date is set during design.' : '') + '</p></div>' : '';
  }
  function cShape() {
    var h = '<h1>Let\'s fit it to your budget</h1><p class="lead">Set things aside for later, or pick a different finish. Nothing gets lost.</p><div class="vcols">';
    S.visit.versions.forEach(function (v) {
      var p = pv(v.key), later = p.later.display;
      h += '<button class="vcard' + (v.key === S.ver ? ' on' : '') + '" data-act="ver" data-k="' + v.key + '"><div class="k">OPTION ' + v.key + '</div><div class="n">' + esc(v.name) + '</div><div class="rng">' + rng(p.total) + '</div>' +
        (wkShort(p) ? '<div class="sm">' + wkShort(p) + '</div>' : '') +
        (later.high ? '<div class="sm">Later: ' + rng(later) + '</div>' : '') + (S.visit.chosen_version === v.key ? '<div class="sm"><b>Your pick</b></div>' : '') + '</button>';
    });
    h += '</div><div style="height:16px"></div>';
    var p = pv();
    S.visit.rooms.forEach(function (r) {
      var pr = p.rooms[r.id] || { display: { low: 0, high: 0 } }, fin = finishOf(r.id), st = vroom(r.id).status || {};
      h += '<div class="croom"><div class="hd"><h2>' + esc(r.name) + '</h2><span class="rng">' + rng(pr.display) + '</span></div><div class="seg" style="margin:10px 0">';
      Object.keys(book().finish_levels || {}).forEach(function (k) { h += '<button class="' + (fin === k ? 'on' : '') + '" data-act="finish" data-r="' + r.id + '" data-v="' + k + '">' + esc(book().finish_levels[k].label) + '</button>'; });
      h += '</div>';
      (r.items || []).forEach(function (line) {
        var it = bookItem(line.book_item_id) || {}, s = st[line.id] || 'in';
        h += '<div class="row" style="padding:6px 0;border-top:1px solid var(--line)"><span class="grow">' + esc(it.client_label || line.label) + (line.maybe ? ' <span class="small warn">(maybe)</span>' : '') + '</span><div class="st">';
        [['in', 'In'], ['later', 'Later'], ['out', 'Out']].forEach(function (x) { h += '<button class="' + x[0] + (s === x[0] ? ' on' : '') + '" data-act="status" data-r="' + r.id + '" data-l="' + line.id + '" data-v="' + x[0] + '">' + x[1] + '</button>'; });
        h += '</div></div>';
      });
      h += '</div>';
    });
    h += '<div class="bigtotal"><span class="grow">Option ' + S.ver + '</span><span class="rng">' + rng(p.total) + '</span></div>' + wkBlock(p);
    h += '<div style="height:12px"></div><button class="btn big" data-act="choose" data-k="' + S.ver + '">This one feels closest</button>';
    return h;
  }
  // Package ending: Good / Better / Best is a package pick (Andrew 12/16), not the A/B/C design versions.
  function cTiers() {
    var h = '<h1>Pick your package</h1><p class="lead">Same quality build in every tier. The difference is the finish and the extras.</p>';
    var any = false;
    S.visit.rooms.forEach(function (r) {
      var pk = r.package && E.findPackage(book(), r.package.id); if (!pk) return; any = true;
      h += '<h2 style="color:var(--navy);margin:14px 0 8px">' + esc(r.name) + ': ' + esc(pk.client_label || pk.label) + '</h2><div class="vcols">';
      (pk.tiers || []).forEach(function (t) {
        var g = E.guaranteeOn(book(), S.visit), pr = t.price ? t.price / (g ? (book().settings.guarantee_divisor || 1) : 1) : 0;
        h += '<button class="vcard' + (r.package.tier === t.key ? ' on' : '') + '" data-act="tier" data-r="' + r.id + '" data-v="' + t.key + '"><div class="k">' + esc(t.label.toUpperCase()) + '</div>' +
          '<div class="rng">' + (pr ? money(E.roundUp(pr, book().settings.contract_round_to || 1)) : 'Not priced yet') + '</div><ul style="margin:8px 0 0;padding-left:20px">' +
          (t.client_summary || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' + (r.package.tier === t.key ? '<div class="sm"><b>Your pick</b></div>' : '') + '</button>';
      });
      h += '</div>';
      var opts = (pk.options || []).filter(function (o) { return !o.not_priced; });
      if (opts.length) {
        h += '<div class="croom" style="margin-top:12px"><h3>Add-ons</h3><div class="seg" style="margin-top:8px">';
        opts.forEach(function (o) { var on = (r.package.options || []).indexOf(o.id) >= 0, g = E.guaranteeOn(book(), S.visit), op = o.price ? o.price / (g ? (book().settings.guarantee_divisor || 1) : 1) : 0; h += '<button class="' + (on ? 'on' : '') + '" data-act="pkgOpt" data-r="' + r.id + '" data-v="' + o.id + '">' + esc(o.client_label || o.label) + (op ? ' +' + money(Math.round(op)) : '') + '</button>'; });
        h += '</div></div>';
      }
    });
    if (!any) h += '<div class="croom">No package on this visit.</div>';
    var p = pv('A');
    return h + '<div style="height:12px"></div><div class="bigtotal"><span class="grow">Your price</span><span class="rng">' + money(p.fixed) + '</span></div>';
  }
  // F2 (Andrew 12/16, final): the package / simple-job ending, fixed price, contract at the table.
  function f2Parts() {
    var p = pv('A'), ps = E.packageSummary(book(), S.visit);
    var what = ps.tier ? 'the ' + ps.tier + ' package' : 'this job';
    return { p: p, ps: ps, what: what, price: money(p.fixed) };
  }
  function listText(a) { return a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
  function cNext() {
    var f = f2Parts(), h = '<h1>Your price</h1>';
    h += '<div class="bigtotal"><span class="grow">For ' + esc(f.what) + ', it\'s</span><span class="rng">' + f.price + '</span></div>' + wkBlock(pv('A'));
    if (f.ps.ins.length) h += '<div class="croom"><h2>That covers</h2><ul>' + f.ps.ins.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>';
    if (f.ps.outs.length) h += '<div class="croom"><h2>It doesn\'t cover</h2><ul>' + f.ps.outs.map(function (x) { return '<li class="later">' + esc(x) + '</li>'; }).join('') + '</ul></div>';
    h += '<div class="croom offer"><p style="font-size:20px">If that works for you, give me two minutes and I\'ll put the contract together right here.</p></div>';
    return h;
  }
  function linkOK() { return /^https:\/\/\S+$/.test(String(S.visit.signing_link || '').trim()); }
  // G on a Design Agreement job (visit-process 3G, section 7 item 9): the versions with their ranges + the signing link.
  function gDAText() {
    var V = S.visit, firsts = (V.client.names || []).filter(function (n) { return n && n.trim(); }).map(function (n) { return n.trim().split(/\s+/)[0]; });
    var t = 'Hi ' + (listText(firsts) || 'there') + ', thanks for having me out today.\n';
    V.versions.forEach(function (v) { t += 'Option ' + v.key + ', ' + v.name + ': ' + rng(pv(v.key).total) + '\n'; });
    t += 'Here\'s the Design Agreement for option ' + V.chosen_version + ' when you\'re ready: ' + (String(V.signing_link || '').trim() || '[paste the signing link]') + '\nDrew';
    return t;
  }
  // G on a package job (Andrew 12/16): the contract goes to them anyway, ready to sign: the price + the signing link.
  function gText() {
    var f = f2Parts(), firsts = (S.visit.client.names || []).filter(function (n) { return n && n.trim(); }).map(function (n) { return n.trim().split(/\s+/)[0]; });
    return 'Hi ' + (listText(firsts) || 'there') + ', thanks for having me out today. For ' + f.what + ', it\'s ' + f.price + '.\nHere\'s the contract when you\'re ready: ' + (String(S.visit.signing_link || '').trim() || '[paste the signing link]') + '\nDrew';
  }
  function cOffer() {
    var V = S.visit, p = pv(V.chosen_version), max = E.maxBudget(book(), V, p.total.high), s = book().settings || {};
    var v = ver(V.chosen_version) || {};
    var h = '<h1>The Design Agreement</h1><p class="lead">Option ' + esc(V.chosen_version) + ': ' + esc(v.name || '') + '</p>';
    h += '<div class="figs"><div class="fig"><div class="l">Budget range</div><div class="v">' + rng(p.total) + '</div></div>' +
      '<div class="fig"><div class="l">Max budget</div><div class="v">' + money(max) + '</div></div>' +
      '<div class="fig"><div class="l">Design deposit</div><div class="v">' + money(E.deposit(max, s.deposit_pct)) + '</div></div></div>' + wkBlock(p);
    h += '<div class="croom offer"><h2>What it gets you</h2><ul>' +
      '<li>Every detail drawn and written down, priced as one fixed number, with a guaranteed finish date.</li>' +
      '<li>The deposit is ' + Math.round((s.deposit_pct || 0.1) * 100) + '% of the max, and it counts toward the build when you go ahead.</li>' +
      '<li>The design is yours either way. If you want other bids on it, you can.</li>' +
      '<li>If the fixed price comes in over the max, you choose: add budget, cut scope with one free round of changes, or walk away with the design.</li>' +
      '<li>You have three business days to cancel: until midnight, ' + esc(E.fmtLongDate(E.cancelByDate(V.agreement_date || E.isoLocal(new Date())))) + '.</li></ul></div>';
    var CS = E.startChoice(V, V.chosen_version);
    h += '<div class="croom"><h2>When we start</h2><p>' + (CS.type === 'reserved'
      ? 'Reserved window: ' + esc(CS.reserved_window || 'dates to set') + ' (+' + Math.round((s.reserved_window_fee_pct || 0.15) * 100) + '% of the construction price).'
      : 'Flexible start at the standard price' + (CS.flexible_start_range ? ': estimated ' + esc(CS.flexible_start_range) : '') + '. Your place is held in signing order.') + '</p></div>';
    return h;
  }

  // ================= live recalculation (no full re-render while typing) =================
  function refreshCalc() {
    if (!S.visit) return;
    var cache = {};
    function P(k) { return cache[k] || (cache[k] = pv(k)); }
    document.querySelectorAll('[data-calc]').forEach(function (el) {
      var k = el.getAttribute('data-calc').split(':');
      if (k[0] === 'vchip') { var t = P(k[1]).total; el.textContent = t.high ? shortK(t.low) + '-' + shortK(t.high) : '$0'; }
      else if (k[0] === 'roomrng') { var pr = P(S.ver).rooms[k[1]]; el.textContent = pr ? rng(pr.display) : '$0'; }
      else if (k[0] === 'line') { var pl = (P(S.ver).rooms[k[1]] || { lines: [] }).lines.filter(function (l) { return l.id === k[2]; })[0]; el.innerHTML = lineMeta(pl); }
      else if (k[0] === 'allow') { var ar = room(k[1]), al = ar && (ar.items || []).filter(function (x) { return x.id === k[2]; })[0]; if (al) el.innerHTML = allowNote(ar, al); }
      else if (k[0] === 'deposit') { el.textContent = money(E.deposit(E.maxBudget(book(), S.visit, P(S.visit.chosen_version).total.high), book().settings.deposit_pct)); }
      else if (k[0] === 'cancel') { el.textContent = E.fmtLongDate(E.cancelByDate(S.visit.agreement_date || E.isoLocal(new Date()))); }
      else if (k[0] === 'blocks') { el.innerHTML = blocksHtml(); }
      else if (k[0] === 'days') { el.textContent = daysText(P(S.ver)); }
      else if (k[0] === 'da') { el.innerHTML = daHtml(); }
      else if (k[0] === 'hand') { el.innerHTML = handHtml(); }
      else if (k[0] === 'gtext') { el.value = gText(); var b2 = document.querySelector('[data-act=shareG]'); if (b2) b2.style.opacity = linkOK() ? '' : '.45'; }
      else if (k[0] === 'gs') { el.innerHTML = gsHtml(); }
      else if (k[0] === 'gdatext') { el.value = gDAText(); var b = document.querySelector('[data-act=shareGDA]'); if (b) b.style.opacity = linkOK() ? '' : '.45'; }
    });
    document.querySelectorAll('[data-sugg]').forEach(function (el) {
      var p = el.getAttribute('data-sugg').split(':'), r = room(p[0]), line = r && (r.items || []).filter(function (l) { return l.id === p[1]; })[0];
      var it = line && bookItem(line.book_item_id), s = it ? E.qtyFromRule(it.qty_rule, r.measurements, r.fields) : null;
      el.placeholder = s === null ? 'qty' : s;
    });
  }

  // ================= actions =================
  var A = {
    newVisit: function () { S.visit = newVisit(); S.visits.push(S.visit); S.sendState = ''; S.sendFailed = false; S.ver = 'A'; S.tab = 'client'; S.mode = 'andrew'; save(); },
    openVisit: function (d) { S.visit = S.visits.filter(function (v) { return v.id === d.id; })[0]; S.ver = (S.visit.ending === 'estimate') ? 'A' : (S.visit.chosen_version || 'A'); S.tab = 'client'; S.mode = 'andrew'; S.saved = ''; S.sendState = ''; S.sendFailed = false; window.scrollTo(0, 0); },
    delVisit: function (d) {
      if (!twoTap('del:' + d.id)) return;
      S.visits = S.visits.filter(function (v) { return v.id !== d.id; }); dbDel('visits', d.id);
    },
    home: function () { save(); S.visit = null; S.mode = 'andrew'; loadVisits().then(render); },
    dupReplace: function () {
      var v = S.importDup[0], old = S.visits.filter(function (x) { return x.id === v.id; })[0] || {};
      // Photos taken on this device stay attached to the rooms they belong to.
      (v.rooms || []).forEach(function (r) { var o = (old.rooms || []).filter(function (x) { return x.id === r.id; })[0]; r.photos = o ? (o.photos || []) : []; });
      dbPut('visits', v.id, v).then(dupDone); toast('Replaced with the file');
    },
    dupBoth: function () {
      var v = JSON.parse(JSON.stringify(S.importDup[0])); v.id = v.id + '-copy' + Date.now().toString(36);
      v.imported_copy = true; // shown on this device's list only; the names on the agreement stay as they are
      (v.rooms || []).forEach(function (r) { r.photos = []; });
      dbPut('visits', v.id, v).then(dupDone); toast('Kept both');
    },
    dupSkip: function () { dupDone(); },
    svAdd: function () { S.prefs = S.prefs || {}; S.prefs.step_videos = S.prefs.step_videos || []; S.prefs.step_videos.push({ at: 'screen:welcome', url: '' }); dbPut('kv', 'prefs', S.prefs); },
    svDel: function (d) { var x = S.prefs.step_videos[Number(d.i)]; if (x && x.file_id) dbDel('kv', 'video:' + x.file_id); S.prefs.step_videos.splice(Number(d.i), 1); dbPut('kv', 'prefs', S.prefs); },
    svFile: function (d) { var f = document.getElementById('vidpick'); f.dataset.i = d.i; f.value = ''; f.click(); },
    playVid: function (d) { dbGet('kv', 'video:' + d.id).then(function (b) { if (!b) { toast('That video isn\'t on this tablet any more: load it again on the home screen'); return; } S.playing = URL.createObjectURL(b); render(); }); },
    stopVid: function () { if (S.playing) URL.revokeObjectURL(S.playing); S.playing = null; },
    myView: function () { if ((S.prefs || {}).pin) { S.pinAsk = true; setTimeout(function () { var pi = document.querySelector('[data-pin]'); if (pi) pi.focus(); }, 0); return; } S.mode = 'andrew'; window.scrollTo(0, 0); },
    pinTry: function () { var pi = document.querySelector('[data-pin]'); if (pi && pi.value === String((S.prefs || {}).pin)) { S.pinAsk = false; if (S.pinFor === 'load') { S.pinFor = ''; A.pickFile({ for: 'measured' }); return; } S.mode = 'andrew'; window.scrollTo(0, 0); } else { toast('Wrong PIN'); setTimeout(function () { var p2 = document.querySelector('[data-pin]'); if (p2) p2.focus(); }, 0); } },
    nums: function () { S.prefs = S.prefs || {}; S.prefs.show_numbers = !S.prefs.show_numbers; dbPut('kv', 'prefs', S.prefs); },
    pinCancel: function () { S.pinAsk = false; S.pinFor = ''; },
    loadMeasured: function () { if ((S.prefs || {}).pin) { S.pinAsk = true; S.pinFor = 'load'; setTimeout(function () { var pi = document.querySelector('[data-pin]'); if (pi) pi.focus(); }, 0); return; } A.pickFile({ for: 'measured' }); },
    // Show them: a fresh visit starts at Welcome; once rooms are measured it starts at What you told me.
    mode: function (d) { S.mode = d.m; if (d.m === 'client') { S.step = 0; if ((S.visit.rooms || []).some(function (r) { return (r.items || []).length; })) stepTo('story'); } window.scrollTo(0, 0); },
    watched: function (d) { S.visit.about = S.visit.about || {}; S.visit.about.vsl_watched = d.v; save(); },
    tab: function (d) { S.tab = d.t; window.scrollTo(0, 0); },
    step: function (d) { S.step = Math.max(0, Math.min(flow().length - 1, S.step + Number(d.d))); window.scrollTo(0, 0); },
    ver: function (d) { S.ver = d.k; },
    addVer: function () {
      var vs = S.visit.versions; if (vs.length >= 3) return;
      var key = ['A', 'B', 'C'].filter(function (k) { return !vs.some(function (v) { return v.key === k; }); })[0];
      var names = { B: 'Fits the budget', C: 'Phase 1 now' };
      vs.push({ key: key, name: names[key] || key, rooms: clone(ver().rooms || {}), start_choice: clone(ver().start_choice || S.visit.start_choice || { type: 'flexible', flexible_start_range: '', reserved_window: '' }) });
      vs.sort(function (a, b) { return a.key.localeCompare(b.key); });
      S.ver = key; save(); toast('Version ' + key + ' copied from the one you were on');
    },
    delVer: function (d) {
      if (!twoTap('delver:' + d.k)) return;
      S.visit.versions = S.visit.versions.filter(function (v) { return v.key !== d.k; });
      if (S.visit.chosen_version === d.k) S.visit.chosen_version = 'A';
      S.ver = 'A'; save();
    },
    choose: function (d) { S.visit.chosen_version = d.k; S.ver = d.k; save(); if (S.mode === 'client') { stepTo('offer'); window.scrollTo(0, 0); } },
    ending: function (d) { S.visit.ending = d.v; if (d.v === 'estimate') { S.ver = 'A'; S.visit.chosen_version = 'A'; } save(); },
    guar: function (d) { S.visit.guarantee_on = d.v === '1'; save(); },
    ovShow: function () { S.overview = true; window.scrollTo(0, 0); },
    ovClose: function () { S.overview = false; },
    ovSend: function () {
      if (curOverview().not_ready.length) { toast('Price every line first'); return; }
      ovLink().then(function (l) {
        var t = ovText(l);
        if (navigator.share) navigator.share({ text: t }).catch(function () {});
        else if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { toast('Copied. Paste it into a text or email.'); });
        else toast('Sharing is not available here; copy the text instead');
      });
    },
    fin5: function (d) { S.visit.final_5 = d.v === '1'; save(); },
    addName: function () { S.visit.client.names.push(''); save(); },
    addRoom: function (d) {
      var n = S.visit.rooms.filter(function (r) { return r.type === d.t; }).length;
      var id = 'r' + Date.now().toString(36);
      S.visit.rooms.push({ id: id, type: d.t, name: ROOMS[d.t].label + (n ? ' ' + (n + 1) : ''), measurements: {}, fields: {}, checklist: {}, notes: '', photos: [], items: [], finish_level: 'standard' });
      S.open[id] = true; save();
    },
    delRoom: function (d) {
      if (!twoTap('delroom:' + d.r)) return;
      var gone = room(d.r); if (gone) { gone.removed_at = new Date().toISOString(); S.visit.removed_rooms = (S.visit.removed_rooms || []).concat([clone(gone)]); }
      S.visit.rooms = S.visit.rooms.filter(function (r) { return r.id !== d.r; }); save();
    },
    toggleRoom: function (d) { S.open[d.r] = S.open[d.r] === false; },
    toggleAdd: function (d) { S.adding[d.r] = !S.adding[d.r]; },
    finish: function (d) { vroom(d.r).finish_level = d.v; save(); },
    field: function (d) {
      var r = room(d.r), def = fieldDef(r, d.f); r.fields = r.fields || {};
      if (def && def.type === 'multi') {
        var cur = Array.isArray(r.fields[d.f]) ? r.fields[d.f].slice() : (r.fields[d.f] ? [r.fields[d.f]] : []), i = cur.indexOf(d.v);
        if (i >= 0) cur.splice(i, 1); else { if (d.v === 'None' || d.v === 'Same') cur = []; else cur = cur.filter(function (x) { return x !== 'None' && x !== 'Same'; }); cur.push(d.v); }
        r.fields[d.f] = cur.length ? cur : null;
      } else r.fields[d.f] = r.fields[d.f] === d.v ? null : d.v;
      syncPickOne(r, d.f); syncOther(r, d.f); syncWhen(r, d.f); save();
    },
    vpick: function (d) { setPath(S.visit, d.k, getPath(S.visit, d.k) === d.v ? null : d.v); save(); },
    pkg: function (d) { var r = room(d.r); r.package = d.v ? { id: d.v, tier: null, options: [] } : null; save(); },
    tier: function (d) { var r = room(d.r); r.package.tier = r.package.tier === d.v ? null : d.v; save(); },
    pkgOpt: function (d) { var r = room(d.r), o = r.package.options = r.package.options || [], i = o.indexOf(d.v); if (i >= 0) o.splice(i, 1); else o.push(d.v); save(); },
    stepSet: function (d) {
      var r = room(d.r), st = stepDef(r, d.s); r.checklist = r.checklist || {};
      var mine = (r.items || []).filter(function (l) { return l.step === d.s; });
      if (d.v === 'skip' && mine.some(function (l) { return l.qty !== null && l.qty !== undefined; }) && !twoTap('skip:' + r.id + d.s)) { toast('Tap Skip again: the measured lines go to the saved list, not the job'); return; }
      if (!d.v) { delete r.checklist[d.s]; save(); return; }
      r.checklist[d.s] = d.v;
      // Field-list defaults (Lane A A2) fill in only once the step is tapped, and never over something typed.
      if (d.v !== 'skip') (st.fields || []).forEach(function (fid) {
        var fd = fieldDef(r, fid); r.fields = r.fields || {};
        if (fd && fd.def !== undefined && (r.fields[fid] === undefined || r.fields[fid] === null)) r.fields[fid] = Array.isArray(fd.def) ? fd.def.slice() : fd.def;
      });
      // Nothing measured or wanted is lost (Andrew 12/16): skipped lines move to the room's set_aside list.
      if (d.v === 'skip') { setAside(r, mine, 'skipped'); r.items = (r.items || []).filter(function (l) { return l.step !== d.s; }); save(); return; }
      var back = (r.set_aside || []).filter(function (l) { return l.step === d.s && l.set_aside_reason === 'skipped'; });
      if (back.length) { r.set_aside = r.set_aside.filter(function (l) { return back.indexOf(l) < 0; }); back.forEach(function (l) { delete l.set_aside_reason; delete l.set_aside_at; if (!r.items.some(function (x) { return x.id === l.id; })) r.items.push(l); }); }
      mine.forEach(function (l) { l.source = d.v; });
      if (st.pickOne) syncPickOne(r, st.fields[0]);
      else stepItems(r, st).forEach(function (it) {
        if (!(r.items || []).some(function (l) { return l.book_item_id === it.id; })) r.items.push(newLine(it, d.s, d.v));
      });
      save();
    },
    addLine: function (d) {
      var r = room(d.r), it = bookItem(d.i);
      r.items.push(newLine(it, null, 'asked'));
      save();
    },
    addCustom: function (d) {
      var el = document.getElementById('custom-' + d.r), name = el && el.value.trim(); if (!name) return toast('Type a name first');
      room(d.r).items.push({ id: 'l' + Date.now().toString(36), book_item_id: null, label: name, unit: 'LS', qty: 1, maybe: false, not_priced: true, source: 'asked', step: null });
      save();
    },
    delLine: function (d) { if (!twoTap('delline:' + d.l)) return; var r = room(d.r); setAside(r, r.items.filter(function (l) { return l.id === d.l; }), 'removed'); r.items = r.items.filter(function (l) { return l.id !== d.l; }); save(); },
    status: function (d) { vroom(d.r).status[d.l] = d.v; save(); },
    allowSw: function (d) { var l = room(d.r).items.filter(function (x) { return x.id === d.l; })[0]; l.material_allowance = !l.material_allowance; save(); },
    instMine: function (d) { var l = room(d.r).items.filter(function (x) { return x.id === d.l; })[0]; if (d.v) l.manual_install_mine = true; else delete l.manual_install_mine; save(); },
    stepDone: function (d) { var r = room(d.r); r.done = r.done || {}; if (d.v) r.done[d.s] = true; else delete r.done[d.s]; save(); },
    ownerSup: function (d) { var l = room(d.r).items.filter(function (x) { return x.id === d.l; })[0]; l.homeowner_supplies = !l.homeowner_supplies; save(); },
    maybe: function (d) { var l = room(d.r).items.filter(function (x) { return x.id === d.l; })[0]; l.maybe = !l.maybe; save(); },
    start: function (d) { verStart().type = d.v; save(); },
    redraft: function () { S.visit.project_description = ''; save(); },
    pickFile: function (d) { var f = document.getElementById('filepick'); f.dataset.for = d.for; f.value = ''; f.click(); },
    backupAll: function () { saveFile('ckb-visits-backup-' + E.isoLocal(new Date()) + '.json', new Blob([JSON.stringify({ schema: 'ckb-visits-backup/1', visits: S.visits }, null, 2)], { type: 'application/json' })); },
    sendDA: function () {
      var x = exportObj(), st = (S.book || {}).settings || {};
      if (!x.ready) { toast('Not ready: ' + x.blocks[0]); return; }
      if (!st.da_webhook_url || !st.da_webhook_secret) { toast('This price file has no send settings yet; save the visit file instead'); return; }
      if (!navigator.onLine) { toast('No signal. Turn on the phone hotspot, then tap again.'); return; }
      var body = { secret: st.da_webhook_secret, contact_id: x.client.ghl_contact_id, visit_id: x.visit_id, ending: 'design_agreement' };
      Object.keys(x.da_fields).forEach(function (k) { body[k] = x.da_fields[k]; });
      S.sendState = 'Sending...'; render();
      postWebhook(st.da_webhook_url, body).then(function (how) {
        S.visit.sent_to_ghl_at = new Date().toISOString(); save();
        S.sendState = how === 'confirmed' ? 'Sent to GHL. Open the contact\'s Documents and check the new draft, then do the hand steps below.' : 'Sent, but the browser can\'t confirm GHL got it. Open the contact\'s Documents and check for the new draft, then do the hand steps below.';
        render();
        saveFile('visit-' + x.visit_id + '.json', new Blob([JSON.stringify(x, null, 2)], { type: 'application/json' }));
      }).catch(function (e) { S.sendState = 'NOT sent: ' + e.message + '. Nothing changed in GHL.'; render(); });
    },
    // Make contract (package ending). Payload per Lane C's ghl/gs-contract-path.md (12/16).
    sendGS: function () {
      var x = exportObj(), st = (S.book || {}).settings || {};
      // Locked until Lane C confirms the GHL workflow branches on "ending" (else a package post would make a wrong DA).
      if (st.gs_send_live !== true) { toast('Make contract isn\'t connected to GHL yet. Use the paper contract.'); S.sendFailed = true; render(); return; }
      if (!x.ready) { toast('Not ready: ' + x.blocks[0]); return; }
      var url = st.da_webhook_url, secret = st.da_webhook_secret; // same webhook as the DA; the workflow branches on "ending" (Lane C)
      if (!url || !secret) { toast('This price file has no contract send settings yet; use the paper contract'); S.sendFailed = true; render(); return; }
      if (!navigator.onLine) { S.sendFailed = true; S.sendState = 'No signal.'; render(); return; }
      var body = { secret: secret, contact_id: x.client.ghl_contact_id, visit_id: x.visit_id, ending: 'package' };
      Object.keys(x.contract.gs_fields).forEach(function (k) { body[k] = x.contract.gs_fields[k]; });
      S.sendState = 'Sending...'; S.sendFailed = false; render();
      postWebhook(url, body).then(function (how) {
        S.visit.sent_to_ghl_at = new Date().toISOString(); save();
        S.sendState = how === 'confirmed' ? 'Sent to GHL. Open the contact\'s Documents and check the new draft contract, then do the hand steps below.' : 'Sent, but the browser can\'t confirm GHL got it. Open the contact\'s Documents and check for the new draft contract, then do the hand steps below.';
        render();
        saveFile('visit-' + x.visit_id + '.json', new Blob([JSON.stringify(x, null, 2)], { type: 'application/json' }));
      }).catch(function (e) { S.sendState = 'NOT sent: ' + e.message + '. Nothing changed in GHL.'; S.sendFailed = true; render(); });
    },
    exportFile: function () {
      var x = exportObj();
      // The tablet's own copy of the visit rides along, so "Open a visit file" can carry on with it on another device (Andrew 12/28).
      x.tablet_visit = JSON.parse(JSON.stringify(S.visit));
      saveFile('visit-' + x.visit_id + '.json', new Blob([JSON.stringify(x, null, 2)], { type: 'application/json' }));
      if (!x.ready) toast('Saved, but marked NOT READY (see the list)');
    },
    shareGDA: function () {
      if (!linkOK()) { toast('Paste the client signing link from GHL first'); return; }
      if (navigator.share) navigator.share({ text: gDAText() }).catch(function () {});
      else toast('Sharing is not available here; copy the text instead');
    },
    shareG: function () {
      if (!linkOK()) { toast('Paste the client signing link from GHL first'); return; }
      var t = gText();
      if (navigator.share) navigator.share({ text: t }).catch(function () {});
      else toast('Sharing is not available here; copy the text instead');
    },
    shareText: function () {
      var x = exportObj(), text = JSON.stringify(x, null, 1);
      if (navigator.share) navigator.share({ title: 'visit-' + x.visit_id + '.json', text: text }).catch(function () {});
      else toast('Sharing is not available in this browser; use Save visit file');
    },
    sharePhotos: function () {
      var ps = [];
      S.visit.rooms.forEach(function (r) { (r.photos || []).forEach(function (p) { ps.push(dbGet('photos', S.visit.id + '/' + p.id).then(function (b) { return b ? new File([b], p.file, { type: 'image/jpeg' }) : null; })); }); });
      Promise.all(ps).then(function (files) {
        files = files.filter(Boolean);
        if (navigator.canShare && navigator.canShare({ files: files })) navigator.share({ files: files, title: 'Visit photos' }).catch(function () {});
        else files.forEach(function (f) { download(f.name, f); });
      });
    }
  };
  function newLine(it, step, source) {
    return { id: 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), book_item_id: it.id, label: it.label, unit: it.unit, qty: null, maybe: false, step: step, source: source };
  }
  function stepDef(r, id) { return ((ROOMS[r.type] || ROOMS.other).steps || []).filter(function (s) { return s.id === id; })[0]; }
  // A step's items: the ones it names, plus price-book items that say "step": "<id>" for this room type.
  function stepItems(r, st) {
    var ids = (st.items || []).slice();
    ((S.book || {}).items || []).forEach(function (i) { if (i.step === st.id && (i.rooms || []).indexOf(r.type) >= 0 && ids.indexOf(i.id) < 0) ids.push(i.id); });
    return ids.map(bookItem).filter(Boolean).filter(function (it) { return whenOK(r, it); });
  }
  function whenOK(r, it) { return E.whenOK(r.fields, it); }
  // A choice changed: bring in the items it now calls for, set aside (never delete) the ones it no longer does.
  function syncWhen(r, fid) {
    ((S.book || {}).items || []).forEach(function (it) {
      if (!it.when || !(fid in it.when) || (it.rooms || []).indexOf(r.type) < 0 || !it.step) return;
      var state = (r.checklist || {})[it.step]; if (!state || state === 'skip') return;
      var line = (r.items || []).filter(function (l) { return l.book_item_id === it.id; })[0];
      if (whenOK(r, it) && !line) {
        var back = (r.set_aside || []).filter(function (l) { return l.book_item_id === it.id && l.set_aside_reason === 'choice changed'; })[0];
        if (back) { r.set_aside = r.set_aside.filter(function (l) { return l !== back; }); delete back.set_aside_reason; delete back.set_aside_at; r.items.push(back); }
        else r.items.push(newLine(it, it.step, state));
      } else if (!whenOK(r, it) && line) { setAside(r, [line], 'choice changed'); r.items = r.items.filter(function (l) { return l !== line; }); }
    });
  }
  // pickOne steps (e.g. Other area size): the chosen option picks the matching item.
  function syncPickOne(r, fieldId) {
    ((ROOMS[r.type] || ROOMS.other).steps || []).forEach(function (st) {
      if (!st.pickOne || st.fields[0] !== fieldId) return;
      var state = (r.checklist || {})[st.id]; if (!state || state === 'skip') return;
      var f = fieldDef(r, fieldId), i = f.options.indexOf((r.fields || {})[fieldId]), it = i >= 0 && bookItem(st.items[i]);
      r.items = (r.items || []).filter(function (l) { return l.step !== st.id; });
      if (it) r.items.push(newLine(it, st.id, state));
    });
  }
  function otherLabel(f, text) { return (f ? f.label : 'Other') + ': ' + (String(text || '').trim() || 'other (describe it)'); }
  function syncOther(r, fid) {
    var f = fieldDef(r, fid), id = 'other-' + fid, has = (r.items || []).filter(function (l) { return l.id === id; })[0];
    var st = ((ROOMS[r.type] || ROOMS.other).steps || []).filter(function (x) { return (x.fields || []).indexOf(fid) >= 0; })[0];
    if (isOther((r.fields || {})[fid])) {
      if (has) return;
      var back = (r.set_aside || []).filter(function (l) { return l.id === id; })[0];
      if (back) { r.set_aside = r.set_aside.filter(function (l) { return l !== back; }); delete back.set_aside_reason; delete back.set_aside_at; r.items.push(back); return; }
      r.items.push({ id: id, other_field: fid, custom: true, book_item_id: null, label: otherLabel(f, r.fields[fid + '_other']), unit: 'LS', qty: 1, maybe: false,
        not_priced: true, step: st ? st.id : null, source: (st && (r.checklist || {})[st.id]) || 'asked' });
    } else if (has) { setAside(r, [has], 'choice changed'); r.items = r.items.filter(function (l) { return l !== has; }); }
  }
  function setAside(r, lines, why) {
    r.set_aside = r.set_aside || [];
    lines.forEach(function (l) { var c = clone(l); c.set_aside_reason = why; c.set_aside_at = new Date().toISOString(); r.set_aside.push(c); });
  }
  function twoTap(key) {
    if (S.confirm === key) { S.confirm = null; return true; }
    S.confirm = key; setTimeout(function () { if (S.confirm === key) { S.confirm = null; render(); } }, 3500); return false;
  }

  // POST to the GHL inbound webhook. JSON first; if the browser blocks it (CORS), send as a form post that can't report back.
  function postWebhook(url, body) {
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { if (!r.ok) throw new Error('GHL answered ' + r.status); return 'confirmed'; }, function () {
        var form = new URLSearchParams(); Object.keys(body).forEach(function (k) { form.append(k, body[k]); });
        return fetch(url, { method: 'POST', mode: 'no-cors', body: form }).then(function () { return 'unconfirmed'; });
      });
  }
  function download(name, blob) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }
  function saveFile(name, blob) {
    var f = null; try { f = new File([blob], name, { type: blob.type }); } catch (e) { /* old browser */ }
    if (f && navigator.canShare && navigator.canShare({ files: [f] })) {
      navigator.share({ files: [f], title: name }).catch(function (e) { if (e && e.name !== 'AbortError') download(name, blob); });
    } else download(name, blob);
  }

  function setBook(b) {
    if (!b || b.schema !== 'ckb-price-book/1') { toast('That is not a CKB price book file'); return; }
    S.book = b; dbPut('kv', 'book', b).then(function () { toast('Price book ' + b.version + ' loaded' + (b.sample ? ' (SAMPLE)' : '')); render(); });
  }
  function setLeads(l) {
    var list = Array.isArray(l) ? l : (l && l.leads);
    if (!Array.isArray(list)) { toast('That is not a lead list file'); return; }
    S.leads = list; dbPut('kv', 'leads', list).then(function () { toast(list.length + ' leads loaded'); render(); });
  }

  // ================= events =================
  document.addEventListener('click', function (ev) {
    var el = ev.target.closest('[data-act]'); if (!el || el.disabled) return;
    var fn = A[el.getAttribute('data-act')]; if (!fn) return;
    ev.preventDefault();
    var r = fn(el.dataset, el);
    if (el.getAttribute('data-act') !== 'pickFile') render();
    return r;
  });
  document.addEventListener('input', function (ev) {
    var el = ev.target;
    if (el.hasAttribute('data-svurl')) { S.prefs.step_videos[Number(el.getAttribute('data-svurl'))].url = el.value.trim(); dbPut('kv', 'prefs', S.prefs); return; }
    if (el.hasAttribute('data-pref')) { S.prefs = S.prefs || {}; S.prefs[el.getAttribute('data-pref')] = el.value.trim(); dbPut('kv', 'prefs', S.prefs); return; }
    if (el.hasAttribute('data-vname')) { ver(el.getAttribute('data-vname')).name = el.value; save(); return; }
    if (!el.hasAttribute('data-k') || !S.visit) return;
    var v = el.value;
    if (el.hasAttribute('data-num')) v = v === '' ? null : Number(v);
    var target = S.visit;
    if (el.hasAttribute('data-room')) {
      target = room(el.getAttribute('data-room'));
      if (el.hasAttribute('data-line')) target = target.items.filter(function (l) { return l.id === el.getAttribute('data-line'); })[0];
    }
    setPath(target, el.getAttribute('data-k'), v);
    var om = /^fields\.(.+)_other$/.exec(el.getAttribute('data-k') || '');
    if (om && el.hasAttribute('data-room')) { var orm = room(el.getAttribute('data-room')), ol = (orm.items || []).filter(function (l) { return l.id === 'other-' + om[1]; })[0]; if (ol) ol.label = otherLabel(fieldDef(orm, om[1]), v); }
    if (el.getAttribute('data-k') === 'name' && el.hasAttribute('data-room')) { /* room name: shown after next render */ }
    save(); refreshCalc();
    if (/^client\.names/.test(el.getAttribute('data-k'))) { var t = document.querySelector('.top .title'); if (t) t.textContent = clientName() || 'New visit'; }
  });
  document.addEventListener('change', function (ev) {
    var el = ev.target;
    if (el.id === 'vidpick' && el.files && el.files[0]) {
      var vi = Number(el.dataset.i), vf = el.files[0], row = S.prefs.step_videos[vi], vid = 'v' + Date.now().toString(36);
      if (!/^video\//.test(vf.type || '') && !/\.(mp4|mov|m4v|webm|3gp|mkv)$/i.test(vf.name || '')) { toast('That isn\'t a video file. Pick the .mp4.'); return; }
      toast('Saving the video on this tablet...');
      dbPut('kv', 'video:' + vid, vf).then(function () {
        if (row.file_id) dbDel('kv', 'video:' + row.file_id);
        row.file_id = vid; row.file_name = vf.name; row.url = ''; return dbPut('kv', 'prefs', S.prefs);
      }).then(function () { toast('Video saved: it plays with no signal'); render(); }, function (e) { toast('Could not save the video: ' + e.message); });
      return;
    }
    if (el.hasAttribute('data-svat')) { S.prefs.step_videos[Number(el.getAttribute('data-svat'))].at = el.value; dbPut('kv', 'prefs', S.prefs); return; }
    if (el.id === 'filepick' && el.files && el.files[0]) {
      var which = el.dataset.for, rd = new FileReader();
      rd.onload = function () { try { var j = JSON.parse(rd.result); which === 'leads' ? setLeads(j) : which === 'visit' ? openVisitFile(j) : which === 'measured' ? openMeasured(j) : setBook(j); } catch (e) { toast('Could not read that file: ' + e.message); } };
      rd.readAsText(el.files[0]); return;
    }
    if (el.hasAttribute('data-photo') && el.files && el.files[0]) { addPhoto(el.getAttribute('data-photo'), el.files[0]); return; }
    if (el.getAttribute('data-act-change') === 'pickLead' && el.value !== '') {
      var l = S.leads[Number(el.value)] || {};
      var names = l.names || (l.name ? [l.name] : []);
      S.visit.client = { names: names.concat(names.length < 2 ? [''] : []), phone: l.phone || '', email: l.email || '', mailing_address: l.mailing_address || l.address || '',
        project_address: l.project_address || l.address || '', ghl_contact_id: l.ghl_contact_id || l.contact_id || l.id || null };
      save(); render();
    }
  });

  // Open a visit file (Andrew 12/28): a "Save visit file" (its tablet_visit) or a backup of every visit, onto this device.
  // No live sync. A visit this device already has asks: replace it, or keep both. Photos stay on the device that took them.
  function openVisitFile(j) {
    var list = j && j.schema === 'ckb-visits-backup/1' ? (j.visits || []) : (j && j.tablet_visit ? [j.tablet_visit] : (j && j.rooms && j.versions && j.id ? [j] : null));
    if (!list || !list.length) { toast(j && j.visit_id ? 'That visit file is from before 12/28 and can\'t be opened. Save it again from the first device.' : 'That isn\'t a visit file'); return; }
    list = list.map(migrateVisit);
    var have = {}; S.visits.forEach(function (v) { have[v.id] = v; });
    var fresh = list.filter(function (v) { return !have[v.id]; }), dup = list.filter(function (v) { return have[v.id]; });
    Promise.all(fresh.map(function (v) { (v.rooms || []).forEach(function (r) { r.photos = []; }); return dbPut('visits', v.id, v); })).then(function () {
      return loadVisits();
    }).then(function () {
      S.importDup = dup.length ? dup : null;
      toast(fresh.length ? fresh.length + ' visit' + (fresh.length > 1 ? 's' : '') + ' opened (photos stay on the other device)' : 'Already on this device: choose below');
      render();
    });
  }
  // The measured visit from Drew's phone takes over this tablet's visit and the guide goes on to "What you told me".
  function openMeasured(j) {
    var v = j && j.tablet_visit ? j.tablet_visit : (j && j.schema === 'ckb-visits-backup/1' && j.visits && j.visits.length === 1 ? j.visits[0] : null);
    if (!v) { toast('That isn\'t a saved visit file from the phone'); return; }
    v = migrateVisit(v);
    var cur = S.visit, same = cur && cur.id === v.id;
    (v.rooms || []).forEach(function (r) { var o = same ? (cur.rooms || []).filter(function (x) { return x.id === r.id; })[0] : null; r.photos = o ? (o.photos || []) : []; });
    var tw = cur && (cur.about || {}).vsl_watched;
    if (tw && !(v.about || {}).vsl_watched) { v.about = v.about || {}; v.about.vsl_watched = tw; }
    var drop = cur && !same && !(cur.rooms || []).length ? cur.id : null; // an empty starter visit on the tablet goes away
    dbPut('visits', v.id, v).then(function () { return drop ? dbDel('visits', drop) : null; }).then(loadVisits).then(function () {
      S.visit = S.visits.filter(function (x) { return x.id === v.id; })[0] || v;
      S.ver = S.visit.ending === 'estimate' ? 'A' : (S.visit.chosen_version || 'A');
      S.mode = 'client'; stepTo('story'); window.scrollTo(0, 0); toast('Measured visit loaded'); render();
    });
  }
  function dupCard() {
    if (!S.importDup || !S.importDup.length) return '';
    var v = S.importDup[0], nm = (v.client && (v.client.names || []).filter(function (n) { return n; }).join(' & ')) || 'Untitled visit';
    var mine = S.visits.filter(function (x) { return x.id === v.id; })[0] || {};
    return '<div class="card"><h3>This device already has ' + esc(nm) + '</h3><p class="small">Here: last saved ' + esc(whenLocal(mine.updated_at)) +
      '. In the file: ' + esc(whenLocal(v.updated_at)) + '.</p><div class="row"><button class="btn" data-act="dupReplace">Replace with the file</button>' +
      '<button class="btn alt" data-act="dupBoth">Keep both</button><button class="btn ghost" data-act="dupSkip">Keep this one</button></div></div>';
  }
  function whenLocal(iso) { var d = iso ? new Date(iso) : null; return d && !isNaN(d) ? d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'unknown'; }
  function dupDone() { S.importDup.shift(); if (!S.importDup.length) S.importDup = null; return loadVisits().then(render); }
  function addPhoto(rid, file) {
    var r = room(rid), img = new Image(), url = URL.createObjectURL(file);
    img.onload = function () {
      var max = 1600, sc = Math.min(1, max / Math.max(img.width, img.height));
      var c = document.createElement('canvas'); c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      c.toBlob(function (b) {
        var id = 'p' + Date.now().toString(36), n = (r.photos || []).length + 1;
        var name = (S.visit.agreement_date || '') + '-' + r.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + n + '.jpg';
        (DB ? dbPut('photos', S.visit.id + '/' + id, b) : Promise.reject(new Error('photos need the tablet database'))).then(function () {
          r.photos = r.photos || []; r.photos.push({ id: id, file: name }); save(); render(); toast('Photo saved');
        }).catch(function (e) { toast('Photo NOT saved: ' + e.message); });
      }, 'image/jpeg', 0.8);
    };
    img.onerror = function () { toast('Could not read that photo'); };
    img.src = url;
  }

  // ================= start =================
  // A homeowner's Cost Overview link (#o=...): show only that page. No visit data, no database, no offline install.
  if (/^#o=/.test(location.hash)) {
    ovRead(location.hash.slice(3)).then(function (txt) { var o = E.overviewUnpack(txt); document.title = o.title; app.innerHTML = ovPage(o, false); })
      .catch(function (e) {
        app.innerHTML = '<div class="ov"><div class="ovbrand">Craftsman Kitchen &amp; Bath</div><p>' + (e.message === 'old browser'
          ? 'This page needs a newer web browser. Try opening the link in Chrome or Safari, or ask Andrew to send it as a file.'
          : 'This link didn\'t come through whole. Ask Andrew to send it again.') + '</p></div>';
      });
    window.addEventListener('hashchange', function () { location.reload(); });
    return;
  }
  function loadVisits() { return dbAll('visits').then(function (vs) { S.visits = (vs || []).map(migrateVisit); }); }
  openDB().then(function (d) { DB = d; S.storage = 'idb'; }, function () { DB = null; S.storage = 'local'; })
    .then(function () { return Promise.all([dbGet('kv', 'book'), dbGet('kv', 'leads'), loadVisits(), dbGet('kv', 'prefs')]); })
    .then(function (r) { S.book = r[0] || null; S.leads = r[1] || []; S.prefs = r[3] || {};
      // 12/28 bug: "+ Add a video" saved new rows as "screen:0" while the list showed Welcome. Those rows mean Welcome.
      var fixed = false; (S.prefs.step_videos || []).forEach(function (x) { if (/^screen:\d+$/.test(x.at || '')) { x.at = 'screen:welcome'; fixed = true; } });
      if (fixed) dbPut('kv', 'prefs', S.prefs);
      render(); })
    .catch(function (e) { app.innerHTML = '<div class="boot bad">Could not start: ' + esc(e.message) + '</div>'; });
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().then(function (p) { S.persisted = p; if (!S.visit) render(); }).catch(function () {});
  }
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(function () {});
  // File pickers live outside the app area, so a re-render while the picker is open can't drop them (12/28).
  document.body.insertAdjacentHTML('beforeend', '<input type="file" id="filepick" accept=".json,application/json,text/plain" hidden><input type="file" id="vidpick" accept="video/*,.mp4,.mov,.m4v,.webm,application/octet-stream" hidden>');
  // Video picker (12/28 bug): "video/*" alone opens Android's photo picker, which has no Drive. A non-media type in the
  // list makes Chrome open the file picker (Drive, Downloads), like the price book picker. The type is checked on pick.
  // Which page version this tablet runs: the newest ckb-visit-* cache (the service worker keeps only its own).
  if (window.caches && caches.keys) caches.keys().then(function (ks) { S.pageVer = ks.filter(function (k) { return /^ckb-visit-/.test(k); }).join(', ').replace(/ckb-visit-/g, '') || 'not cached yet'; if (!S.visit) render(); }).catch(function () {});
  else S.pageVer = 'no cache';
  window.addEventListener('online', function () { if (!S.visit) render(); });
  window.addEventListener('offline', function () { if (!S.visit) render(); });
  window.CKBApp = { state: S }; // for testing
})();
