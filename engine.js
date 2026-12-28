/* CKB on-site estimate tool: pricing engine (Lane B, B3).
   Pure functions, no DOM. Runs in the browser (window.CKBEngine) and in node (module.exports).
   Shapes: see SCHEMA.md. Formula: SCHEMA.md section 3. Cancel-by: section 4. */
(function (root) {
  'use strict';

  // ---------- small helpers ----------
  function num(v, d) { var n = Number(v); return isFinite(n) ? n : (d === undefined ? 0 : d); }
  function roundDown(v, step) { return step > 0 ? Math.floor(v / step) * step : v; }
  function roundUp(v, step) { return step > 0 ? Math.ceil(v / step) * step : v; }
  function fmtNum(n) { // 36500 -> "36,500" (whole dollars, no $)
    var s = String(Math.round(num(n)));
    var neg = s.charAt(0) === '-'; if (neg) s = s.slice(1);
    return (neg ? '-' : '') + s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function fmtMoney(n) { return '$' + fmtNum(n); }

  // ---------- quantities ----------
  function qtyFromRule(rule, m, f) {
    m = m || {}; f = f || {};
    var L = num(m.length_in), W = num(m.width_in), H = num(m.ceiling_in);
    function fnum(id) { var fv = f[id]; return fv === undefined || fv === null || fv === '' || !isFinite(Number(fv)) ? null : Number(fv); }
    if (rule && rule.indexOf('field:') === 0) return fnum(rule.slice(6));
    // Lane A 12/16: an inches field in feet (island length), and a sum of fields (base + upper run). Missing fields count 0;
    // null only when none of them is filled in.
    if (rule && rule.indexOf('field_ft:') === 0) { var fi = fnum(rule.slice(9)); return fi === null ? null : Math.round(fi / 12 * 10) / 10; }
    // how many options are picked in a pick-many field ("None" doesn't count; "Other" does, it gets its own line too)
    if (rule && rule.indexOf('field_count:') === 0) { var pv0 = f[rule.slice(12)]; if (pv0 === undefined || pv0 === null) return null; var arr = Array.isArray(pv0) ? pv0 : [pv0]; return arr.filter(function (x) { return x && x !== 'None' && x !== 'Other'; }).length; }
    if (rule && rule.indexOf('field_sum:') === 0) {
      var ids = rule.slice(10).split(','), any = false, sum = 0;
      ids.forEach(function (id) { var x = fnum(id.trim()); if (x !== null) { any = true; sum += x; } });
      return any ? sum : null;
    }
    var base = num(f.base_run_lf);
    switch (rule) {
      case 'counter_sf': // base run x 25.5in deep + island
        if (!base && !(num(f.island_l_in) && num(f.island_w_in))) return null;
        return Math.round(base * 25.5 / 12 + num(f.island_l_in) * num(f.island_w_in) / 144);
      case 'backsplash_sf': // along the base run: 18in to the uppers, or counter (36in) to ceiling
        if (!base || !f.backsplash || f.backsplash === 'None') return f.backsplash === 'None' ? 0 : null;
        var h = f.backsplash === 'Full height' ? (H ? H - 36 : null) : f.backsplash === '4in splash only' ? 4 : f.backsplash === 'To the uppers' ? 18 : null;
        return h ? Math.round(base * h / 12) : null;
      case 'shower_wall_sf': { // back wall + two sides; to the ceiling or 84in
        var sw = num(f.shower_w_in), sd = num(f.shower_d_in);
        var th = (f.walls === 'Tile to the ceiling' || f.wall_tile === 'To the ceiling') ? H : 84;
        return sw && sd && th ? Math.round((sw + 2 * sd) * th / 144) : null;
      }
    }
    switch (rule) {
      case 'one': return 1;
      case 'floor_sf': case 'ceiling_sf': return L && W ? Math.round(L * W / 144) : null;
      case 'wall_sf': return L && W && H ? Math.round(2 * (L + W) * H / 144) : null;
      case 'perimeter_lf': return L && W ? Math.round(2 * (L + W) / 12) : null;
      default: return null; // 'entered'
    }
  }

  function byFinish(obj, finish, base, factor) {
    if (obj && obj[finish] !== undefined && obj[finish] !== null) return num(obj[finish]);
    return num(base) * factor;
  }

  // ---------- one priced line ----------
  // opts: { finish: 'standard'|'mid'|'high', guarantee_on: bool, ending: 'design_agreement'|'estimate' }
  // Contingency: settings.contingency_applies = 'design_agreement' (default) | 'always' | 'never'.
  function contingencyFor(s, ending) {
    var when = s.contingency_applies || 'design_agreement';
    if (when === 'never') return 0;
    if (when === 'always') return num(s.contingency_pct);
    return (ending || 'design_agreement') === 'design_agreement' ? num(s.contingency_pct) : 0;
  }
  function priceItem(book, it, qty, opts) {
    opts = opts || {};
    var s = book.settings || {};
    var finish = opts.finish || 'standard';
    var fl = (book.finish_levels || {})[finish] || { material_factor: 1 };
    var factor = num(fl.material_factor, 1);
    var q = num(qty);
    // pace_factor is for takeoff / line-item hours only (pricing-model.md step 1); shared costs pass no_pace.
    var hours = q * num(it.hours_per_unit) * (opts.no_pace ? 1 : num(s.pace_factor, 1));
    var labor_cost = hours * num(s.field_wage) * (1 + num(s.burden_pct));
    var matUnit = byFinish(it.material_by_finish, finish, it.material_per_unit, factor);
    var material_cost = q * matUnit * (1 + num(s.use_tax_pct));
    var sub_cost = q * num(it.sub_cost_per_unit);
    var retailUnit = it.price_basis === 'retail'
      ? byFinish(it.retail_by_finish, finish, it.retail_per_unit, factor) : 0;

    var labor_price, material_price, sub_price;
    var floor = hours * num(s.min_billed_rate);
    if ((s.pricing_method || 'stone') === 'rate_plus_markup') {
      labor_price = Math.max(hours * num(s.legacy_labor_rate), floor);
      var mm = num(s.legacy_material_markup, 1);
      material_price = it.price_basis === 'retail'
        ? Math.max(q * retailUnit, material_cost * mm) : material_cost * mm;
      sub_price = sub_cost * num(s.legacy_sub_markup, 1);
    } else {
      var c = contingencyFor(s, opts.ending);
      var k = num(s.markup, 1) / (1 - c);
      labor_price = Math.max(labor_cost * k, floor);
      var retail = q * retailUnit * (s.retail_contingency ? 1 / (1 - c) : 1);
      material_price = it.price_basis === 'retail'
        ? Math.max(retail, material_cost * k) : material_cost * k;
      sub_price = sub_cost * k;
    }
    var floor_applied = floor > 0 && labor_price === floor;
    var price = labor_price + material_price + sub_price;
    var g = opts.guarantee_on === undefined ? !!s.guarantee_on : !!opts.guarantee_on;
    if (g) {
      var dv = num(s.guarantee_divisor, 1) || 1;
      labor_price /= dv; material_price /= dv; sub_price /= dv; price /= dv;
    }
    return {
      hours: hours, labor_cost: labor_cost, material_cost: material_cost, sub_cost: sub_cost,
      labor_price: labor_price, material_price: material_price, sub_price: sub_price, price: price,
      floor_applied: floor_applied
    };
  }

  // Hand pricing on a line: hours, material $ and sub $ price like any line (pace, markup, contingency, $95 floor);
  // a typed final price is taken as is (only the guarantee divides it, as with package prices). Null if nothing typed.
  // Per unit (Andrew 12/28), times the line's quantity (e.g. SF of LVP with no book price):
  //   material $/unit  -> like typed material (use tax, markup, contingency)
  //   your hours/unit  -> like typed hours (pace, $95 floor)
  //   install $/unit   -> A (default): a sub's cost, marked up like any sub price; B (manual_install_mine): Andrew's own
  //                       price, taken as is (Andrew's 12/16 web-prices rule "sometimes A sometimes B"; Lane A, conductor 12/28)
  function manualPerUnit(line) { return num(line.manual_mat_unit) > 0 || num(line.manual_install_unit) > 0 || num(line.manual_hours_unit) > 0; }
  function manualPrice(book, line, opts, qty) {
    var s = book.settings || {}, g = opts.guarantee_on === undefined ? !!s.guarantee_on : !!opts.guarantee_on;
    var dv = g ? (num(s.guarantee_divisor, 1) || 1) : 1;
    var h = num(line.manual_hours), m = num(line.manual_material), sb = num(line.manual_sub), fp = num(line.manual_price), mine = 0;
    if (fp > 0) return { hours: 0, labor_cost: 0, material_cost: 0, sub_cost: 0, labor_price: 0, material_price: 0, sub_price: 0, price: fp / dv, floor_applied: false, final_price: true };
    if (manualPerUnit(line)) {
      var q = num(qty);
      if (!(q > 0)) return { need_qty: true };
      m += num(line.manual_mat_unit) * q; h += num(line.manual_hours_unit) * q;
      if (line.manual_install_mine) mine = num(line.manual_install_unit) * q; else sb += num(line.manual_install_unit) * q;
    }
    if (line.homeowner_supplies) m = 0;
    if (!(h > 0 || m > 0 || sb > 0 || mine > 0)) return null;
    var p = priceItem(book, { hours_per_unit: h, material_per_unit: m, sub_cost_per_unit: sb, price_basis: 'cost' }, 1, { finish: 'standard', guarantee_on: opts.guarantee_on, ending: opts.ending });
    if (mine > 0) { p.labor_price += mine / dv; p.price += mine / dv; p.own_price = mine / dv; }
    return p;
  }
  // Material allowance (Andrew 12/28): the material on this line is an allowance, stated at CKB's cost before sales tax;
  // markup lives in the rest of the price (estimating-process.md Materials; Lane A 12/28). Retail-basis items (cabinets)
  // are stated at retail, as the build contract does. Wording follows the build contract's allowance list: a price per
  // unit and the quantity bought including waste. Book material_per_unit includes +15% waste and small buys
  // (pricing-model.md), so per unit = book / 1.15 and bought = qty x 1.15. Hand-typed material shows as typed.
  function lineAllowance(book, room, line, finish) {
    if (!line.material_allowance || line.homeowner_supplies || num(line.manual_price) > 0) return null;
    var it = bookIndex(book)[line.book_item_id], s = book.settings || {}, q = line.qty;
    if ((q === null || q === undefined || q === '') && it) q = qtyFromRule(it.qty_rule, room.measurements, room.fields);
    q = num(q);
    var unit = (it && it.unit && it.unit !== 'LS') ? it.unit : (line.manual_unit || 'SF');
    var hand = manualPerUnit(line) || num(line.manual_material) > 0 || num(line.manual_hours) > 0 || num(line.manual_sub) > 0;
    var a = { amount: 0, qty: null, unit: null, per_unit: null, incl_waste: false, retail: false };
    if (hand) {
      var mu = num(line.manual_mat_unit);
      a.amount = num(line.manual_material) + mu * q;
      if (mu > 0 && q > 0 && !(num(line.manual_material) > 0)) { a.qty = q; a.unit = unit; a.per_unit = mu; }
    } else if (it) {
      var fl = (book.finish_levels || {})[finish || 'standard'] || { material_factor: 1 }, f = num(fl.material_factor, 1);
      var perUnit = it.unit && it.unit !== 'LS' && q > 0;
      if (it.price_basis === 'retail') {
        var ru = byFinish(it.retail_by_finish, finish || 'standard', it.retail_per_unit, f);
        a.amount = ru * q; a.retail = true;
        if (perUnit && ru > 0) { a.qty = q; a.unit = it.unit; a.per_unit = ru; }
      } else {
        var per = byFinish(it.material_by_finish, finish || 'standard', it.material_per_unit, f);
        // Waste: the item's own waste_pct (tile 25%, Lane A 12/28), else the book's, else 15%.
        var w = it.waste_pct !== undefined && it.waste_pct !== null ? num(it.waste_pct) : (s.material_waste_pct !== undefined ? num(s.material_waste_pct) : 0.15);
        if (num(it.allowance_per_unit) > 0) {
          // The allowance covers only the product they pick (e.g. tile); board, thinset and grout stay in the price (Lane A 12/28).
          var au = num(it.allowance_per_unit) * f;
          a.amount = au * q * (1 + w);
          if (perUnit) { a.qty = q * (1 + w); a.unit = it.unit; a.per_unit = au; a.incl_waste = w > 0; }
        } else {
          a.amount = per * q;
          if (perUnit && per > 0) { a.qty = q * (1 + w); a.unit = it.unit; a.per_unit = per / (1 + w); a.incl_waste = w > 0; }
        }
      }
    }
    if (!(a.amount > 0)) return null;
    a.amount = Math.round(a.amount); if (a.per_unit) a.per_unit = Math.round(a.per_unit * 100) / 100; if (a.qty) a.qty = Math.round(a.qty);
    return a;
  }
  var UNIT_WORDS = { SF: ['square foot', 'square feet'], LF: ['linear foot', 'linear feet'], EA: ['each', 'of them'], SY: ['square yard', 'square yards'] };
  // e.g. " (material allowance: $5.00 per square foot, about 35 square feet bought including waste, $173 before sales tax)"
  function allowanceText(a) {
    if (!a) return '';
    var uw = UNIT_WORDS[a.unit] || [a.unit, a.unit], t = ' (material allowance: ';
    if (a.per_unit) t += fmtMoney2(a.per_unit) + (a.unit === 'EA' ? ' each x ' + fmtNum(a.qty) : ' per ' + uw[0] + ', about ' + fmtNum(a.qty) + ' ' + uw[1] + (a.incl_waste ? ' bought including waste' : '')) + ', ' + fmtMoney(a.amount);
    else t += fmtMoney(a.amount);
    return t + (a.retail ? ' at retail' : '') + ' before sales tax)';
  }
  function fmtMoney2(n) { var v = Math.round(num(n) * 100) / 100; return v >= 100 && v % 1 === 0 ? '$' + fmtNum(v) : '$' + fmtNum(Math.floor(v)) + '.' + ('0' + Math.round((v % 1) * 100)).slice(-2); }
  // Range half-width and the reasons it is wide.
  function itemSpread(book, it) {
    var s = book.settings || {};
    var reasons = [];
    var w = num(s.default_spread_pct, 0.1);
    if (it.first_time) { w = Math.max(w, num(s.first_time_spread_pct, w)); reasons.push('first time'); }
    var hasSub = num(it.sub_cost_per_unit) > 0 || num(it.sub_cost) > 0;
    if (hasSub && it.sub_has_bid === false) { w = Math.max(w, num(s.no_bid_spread_pct, w)); reasons.push('sub has no bid'); }
    if (it.spread_pct !== undefined && it.spread_pct !== null) w = num(it.spread_pct);
    return { s: w, reasons: reasons };
  }

  function bookIndex(book) {
    var idx = {};
    (book.items || []).forEach(function (it) { idx[it.id] = it; });
    return idx;
  }

  function getVersion(visit, key) {
    var vs = visit.versions || [];
    for (var i = 0; i < vs.length; i++) if (vs[i].key === key) return vs[i];
    return null;
  }

  // Status of a visit line in a version: 'in' | 'later' | 'out'. Default 'in'.
  function lineStatus(version, roomId, lineId) {
    var r = version && version.rooms && version.rooms[roomId];
    return (r && r.status && r.status[lineId]) || 'in';
  }
  function roomFinish(version, room) {
    var r = version && version.rooms && version.rooms[room.id];
    return (r && r.finish_level) || room.finish_level || 'standard';
  }

  // ---------- a whole version ----------
  function priceVersion(book, visit, key) {
    var s = book.settings || {};
    var idx = bookIndex(book);
    var version = getVersion(visit, key) || { key: key, rooms: {} };
    var out = {
      key: key, rooms: {}, shared: { low: 0, high: 0, point: 0, lines: [] },
      later: { low: 0, high: 0 }, raw: { low: 0, high: 0 },
      total: { low: 0, high: 0 }, reasons: [], not_priced: [], hours: 0, internal_price: 0
    };
    var typesIn = {};
    (visit.rooms || []).forEach(function (room) {
      var finish = roomFinish(version, room);
      var rr = { low: 0, high: 0, point: 0, finish_level: finish, lines: [] };
      var pkgRoom = false;
      // Package (Good/Better/Best) on the estimate ending: one priced line for the tier, one per option.
      var pk = room.package && findPackage(book, room.package.id);
      if (room.package && (visit.ending || 'design_agreement') === 'estimate') {
        var pname = (room.name || room.type) + ': ' + ((pk && pk.label) || room.package.id);
        var tier = pk && (pk.tiers || []).filter(function (t) { return t.key === room.package.tier; })[0];
        var parts = [];
        if (!pk) out.not_priced.push(pname + ' (package not in the price book)');
        else if (!tier) out.not_priced.push(pname + ' (no tier picked)');
        else parts.push({ id: 'pkg', label: pname + ', ' + tier.label, src: tier });
        (room.package.options || []).forEach(function (oid) {
          var o = pk && (pk.options || []).filter(function (x) { return x.id === oid; })[0];
          if (o) parts.push({ id: 'opt:' + oid, label: pname + ': ' + o.label, src: o });
        });
        parts.forEach(function (pt) {
          var pr = priceFixed(book, pt.src, visit), res = { id: pt.id, status: 'in', package: true, low: 0, high: 0, reasons: [], not_priced: false };
          if (pr === null) { res.not_priced = true; out.not_priced.push(pt.label); rr.lines.push(res); return; }
          res.internal = pr.internal; res.low = pr.low; res.high = pr.high;
          rr.low += res.low; rr.high += res.high; rr.point += pr.internal.price; out.hours += pr.internal.hours || 0; out.internal_price += pr.internal.price;
          rr.lines.push(res);
        });
        pkgRoom = pk ? pk.includes_shared !== false : true;
      }
      (room.items || []).forEach(function (line) {
        var it = idx[line.book_item_id];
        var st = lineStatus(version, room.id, line.id);
        var label = (room.name || room.type) + ': ' + (line.label || (it && it.label) || line.book_item_id);
        var res = { id: line.id, status: st, maybe: !!line.maybe, low: 0, high: 0, reasons: [], not_priced: false };
        var mq = line.qty;
        if ((mq === null || mq === undefined || mq === '') && it) mq = qtyFromRule(it.qty_rule, room.measurements, room.fields);
        var man = manualPrice(book, line, { finish: finish, guarantee_on: guaranteeOn(book, visit), ending: visit.ending }, mq);
        if (man && man.need_qty) {
          res.not_priced = true; res.reasons.push('per-unit price needs a quantity');
          if (st === 'in') out.not_priced.push(label + ' (no quantity)');
          rr.lines.push(res); return;
        }
        if (man) {
          // Priced on site (Andrew 12/16 "relief valve"): an "Other" choice or any not-priced line Andrew priced by hand.
          var msp = itemSpread(book, {});
          res.qty = 1; res.internal = man; res.manual = true; res.reasons = ['priced on site'];
          res.low = man.price * (1 - msp.s); res.high = man.price * (1 + msp.s);
          if (line.maybe) { res.low = 0; res.reasons.unshift('maybe'); }
          if (st === 'in') {
            rr.low += res.low; rr.high += res.high;
            out.hours += man.hours; out.internal_price += line.maybe ? 0 : man.price; rr.point += line.maybe ? 0 : man.price;
            if (!pkgRoom) typesIn[room.type] = true;
          } else if (st === 'later') { out.later.low += res.low; out.later.high += res.high; }
          rr.lines.push(res); return;
        }
        if (!it || it.not_priced || line.not_priced) {
          res.not_priced = true;
          if (st === 'in') out.not_priced.push(label);
          rr.lines.push(res); return;
        }
        var qty = line.qty;
        if (qty === null || qty === undefined || qty === '') qty = qtyFromRule(it.qty_rule, room.measurements, room.fields);
        if (qty === null || qty === undefined || qty === '' || !isFinite(Number(qty))) {
          res.not_priced = true; res.reasons.push('no quantity');
          if (st === 'in') out.not_priced.push(label + ' (no quantity)');
          rr.lines.push(res); return;
        }
        // "They supply it" (Andrew 12/16): the homeowner buys the material, so it comes out; labor and any sub stay.
        var pit = line.homeowner_supplies ? ownerSupplied(it) : it;
        var p = priceItem(book, pit, qty, { finish: finish, guarantee_on: guaranteeOn(book, visit), ending: visit.ending });
        var sp = itemSpread(book, it);
        res.qty = Number(qty); res.internal = p; res.reasons = sp.reasons.slice();
        res.low = p.price * (1 - sp.s); res.high = p.price * (1 + sp.s);
        if (line.maybe) { res.low = 0; res.reasons.unshift('maybe'); }
        if (st === 'in') {
          rr.low += res.low; rr.high += res.high;
          out.hours += p.hours; out.internal_price += line.maybe ? 0 : p.price; rr.point += line.maybe ? 0 : p.price;
          if (!pkgRoom) typesIn[room.type] = true;
          res.reasons.forEach(function (why) { out.reasons.push(cap(why) + ': ' + label); });
        } else if (st === 'later') {
          out.later.low += res.low; out.later.high += res.high;
        }
        rr.lines.push(res);
      });
      out.rooms[room.id] = rr;
      out.raw.low += rr.low; out.raw.high += rr.high;
    });

    var anyIn = Object.keys(typesIn).length > 0;
    // Site days for per_day shared costs: site hours of the In lines (pace already in) / settings.site_hours_per_day,
    // rounded up. visit.est_days, when typed on the Price tab, wins.
    out.site_hours = out.hours;
    out.est_days_auto = Math.max(1, Math.ceil(out.hours / (num(s.site_hours_per_day, 5) || 5)));
    out.est_days = num(visit.est_days) > 0 ? num(visit.est_days) : out.est_days_auto;
    (book.shared_costs || []).forEach(function (sc) {
      var applies = anyIn && (sc.applies_when === 'any' || !sc.applies_when ||
        (Array.isArray(sc.applies_when) && sc.applies_when.some(function (t) { return typesIn[t]; })));
      if (!applies) return;
      if (sc.not_priced) { out.not_priced.push('Shared: ' + sc.label); return; }
      var days = sc.basis === 'per_day' ? out.est_days : 1;
      var asItem = { hours_per_unit: num(sc.hours), material_per_unit: num(sc.material), sub_cost_per_unit: num(sc.sub_cost),
        sub_has_bid: sc.sub_has_bid, price_basis: 'cost', first_time: sc.first_time, spread_pct: sc.spread_pct };
      var p = priceItem(book, asItem, days, { finish: 'standard', guarantee_on: guaranteeOn(book, visit), ending: visit.ending, no_pace: true });
      var sp = itemSpread(book, asItem);
      var l = { id: sc.id, label: sc.label, client_label: sc.client_label || sc.label,
        low: p.price * (1 - sp.s), high: p.price * (1 + sp.s), internal: p, reasons: sp.reasons };
      out.shared.lines.push(l);
      out.shared.low += l.low; out.shared.high += l.high;
      out.hours += p.hours; out.internal_price += p.price; out.shared.point += p.price;
      sp.reasons.forEach(function (why) { out.reasons.push(cap(why) + ': ' + sc.label); });
    });
    out.raw.low += out.shared.low; out.raw.high += out.shared.high;
    var step = num(s.round_to, 0);
    out.total.low = roundDown(out.raw.low, step);
    out.total.high = roundUp(out.raw.high, step);
    // rounded per-room and shared, for display
    Object.keys(out.rooms).forEach(function (rid) {
      out.rooms[rid].display = { low: roundDown(out.rooms[rid].low, step), high: roundUp(out.rooms[rid].high, step) };
    });
    out.shared.display = { low: roundDown(out.shared.low, step), high: roundUp(out.shared.high, step) };
    out.later.display = { low: roundDown(out.later.low, step), high: roundUp(out.later.high, step) };
    // Fixed price (package ending, Andrew 12/16 "show the fixed price"): the point price, no spread, rounded up to
    // settings.contract_round_to. The homeowner screen and the contract show this same number.
    var cstep = num(s.contract_round_to, 1) || 1;
    out.fixed = roundUp(out.internal_price, cstep);
    return out;
  }
  function ownerSupplied(it) {
    var c = {}; Object.keys(it).forEach(function (k) { c[k] = it[k]; });
    c.material_per_unit = 0; c.retail_per_unit = 0; c.material_by_finish = null; c.retail_by_finish = null;
    return c;
  }
  // F2 (package / simple-job ending): what the tier covers and what it doesn't, in homeowner words.
  function packageSummary(book, visit) {
    var idx = bookIndex(book), version = getVersion(visit, 'A') || { rooms: {} }, tiers = [], ins = [], outs = [];
    (visit.rooms || []).forEach(function (room) {
      var pk = room.package && findPackage(book, room.package.id);
      if (pk) {
        var t = (pk.tiers || []).filter(function (x) { return x.key === room.package.tier; })[0];
        if (t) { tiers.push(t.label); (t.client_summary || []).forEach(function (x) { ins.push(x); }); }
        (pk.options || []).forEach(function (o) {
          var on = (room.package.options || []).indexOf(o.id) >= 0;
          if (on) ins.push(o.client_label || o.label); else if (!o.not_priced) outs.push(o.client_label || o.label);
        });
      }
      (room.items || []).forEach(function (line) {
        var it = idx[line.book_item_id] || {}, nm = line.client_label || it.client_label || line.label;
        var st = lineStatus(version, room.id, line.id);
        // Contract section 5: materials are the contractor's except scope lines marked as supplied by the homeowner (Lane C).
        if (st === 'in') ins.push(nm + (line.homeowner_supplies ? ' (Homeowner supplies)' : '') + allowanceText(lineAllowance(book, room, line, roomFinish(version, room))) + (line.maybe ? ' (maybe)' : '')); else outs.push(nm);
      });
    });
    var pkNames = (visit.rooms || []).map(function (r) { var pk = r.package && findPackage(book, r.package.id); return pk ? (pk.client_label || pk.label) : null; }).filter(Boolean);
    return { tier: dedupe(tiers).join(' and '), package_names: dedupe(pkNames), ins: dedupe(ins), outs: dedupe(outs) };
  }
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  function fmtDay(isoStr) { if (!isoStr) return ''; var d = parseISO(isoStr); return DAYS[d.getUTCDay()] + ', ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate(); }
  function findPackage(book, id) { return (book.packages || []).filter(function (p) { return p.id === id; })[0]; }
  // A package tier or option: a fixed "price" (all-in, before the guarantee), or "items" priced bottom-up.
  function priceFixed(book, src, visit) {
    var s = book.settings || {}, g = guaranteeOn(book, visit);
    var sp = src.spread_pct !== undefined && src.spread_pct !== null ? num(src.spread_pct) : num(s.package_spread_pct, 0);
    if (src.not_priced) return null;
    var price, hours = num(src.hours);
    if (src.price !== undefined && src.price !== null && src.price !== '') {
      price = num(src.price); if (g) price /= (num(s.guarantee_divisor, 1) || 1);
    } else if (Array.isArray(src.items) && src.items.length) {
      var idx = bookIndex(book); price = 0; hours = 0;
      for (var i = 0; i < src.items.length; i++) {
        var it = idx[src.items[i].book_item_id]; if (!it || it.not_priced) return null;
        var p = priceItem(book, it, src.items[i].qty, { finish: 'standard', guarantee_on: g, ending: visit.ending });
        price += p.price; hours += p.hours;
      }
    } else return null;
    return { low: price * (1 - sp), high: price * (1 + sp), internal: { price: price, hours: hours } };
  }
  function cap(t) { return t.charAt(0).toUpperCase() + t.slice(1); }

  // ---------- payment schedule (GS contract template item 4, Andrew 7/23-7/27) ----------
  // Percentages: whole 5% steps; first and last exactly 10% (3-payment small jobs: 10/45/45);
  // middle payments front-loaded and decreasing; whole dollars, a middle payment absorbs the rounding.
  function scheduleAmounts(price, rows) {
    var out = rows.map(function (r) {
      var o = { label: r.label, pct: num(r.pct), amount: Math.round(price * num(r.pct) / 100) };
      if (r.note) o.note = r.note; // e.g. special order: "due before demo, after final measurement" (shown as written)
      return o;
    });
    var diff = Math.round(price) - out.reduce(function (a, r) { return a + r.amount; }, 0);
    if (out.length) out[out.length > 2 ? 1 : 0].amount += diff;
    return out;
  }
  // Fallback when the tier has no schedule: how many payments, and their percentages. Labels are placeholders.
  function ruleSchedule(price) {
    var n = price < 5000 ? 3 : price < 10000 ? 4 : 5;
    var maxN = price < 5000 ? 4 : 5 + Math.floor((price - 10000) / 5000) + 1;
    n = Math.min(n, Math.max(3, maxN));
    if (n === 3) return [10, 45, 45];
    var m = n - 2, mids = [], base = Math.floor(80 / m / 5) * 5, rem = 80 - base * m, i;
    for (i = 0; i < m; i++) mids.push(base);
    for (i = 0; rem > 0; i = (i + 1) % m) { mids[i] += 5; rem -= 5; }
    if (mids[0] === mids[m - 1]) { mids[0] += 5; mids[m - 1] -= 5; }
    return [10].concat(mids, [10]);
  }
  // "$1,145 (10%) due at signing." ("At ..." labels become "due at ..."; other labels, e.g. a special order, stay as written)
  function payLine(r) {
    var l = String(r.label || '').trim(), t = /^at /i.test(l) ? 'due ' + l.charAt(0).toLowerCase() + l.slice(1) : l;
    return '$' + fmtNum(r.amount) + ' (' + r.pct + '%) ' + t + (r.note ? ', ' + r.note : '') + '.';
  }
  // GHL keeps "\n" from a field but can't make a real list, so each line carries its own bullet (Lane C test 12/16).
  function bullets(a) { return a.map(function (x) { return '\u2022 ' + x; }).join('\n'); }
  function checkSchedule(rows) {
    var p = rows.map(function (r) { return num(r.pct); }), sum = p.reduce(function (a, b) { return a + b; }, 0), bad = [];
    if (sum !== 100) bad.push('adds to ' + sum + '%, not 100%');
    if (p.some(function (x) { return x <= 0 || x % 5 !== 0; })) bad.push('a line is not a whole 5% step');
    if (p[0] !== 10) bad.push('first payment is not 10%');
    return bad;
  }
  function paymentSchedule(book, visit, price) {
    var pkRooms = (visit.rooms || []).filter(function (r) { return r.package && findPackage(book, r.package.id); });
    var src = null;
    if (pkRooms.length === 1) {
      var pk = findPackage(book, pkRooms[0].package.id);
      var t = (pk.tiers || []).filter(function (x) { return x.key === pkRooms[0].package.tier; })[0];
      if (t && Array.isArray(t.payment_schedule) && t.payment_schedule.length) src = t.payment_schedule;
    }
    // Big-job exception (Andrew 7/27, again 12/16): final payment 5% instead of 10%, his call per job (visit.final_5).
    // The 5% moves to the second line (front-loaded). Only when the last line is 10%.
    function final5(rows) {
      if (!visit.final_5 || rows.length < 4 || num(rows[rows.length - 1].pct) !== 10) return rows;
      return rows.map(function (r, i) {
        var o = {}; for (var k in r) o[k] = r[k];
        if (i === rows.length - 1) o.pct = 5; else if (i === 1) o.pct = num(r.pct) + 5;
        return o;
      });
    }
    if (src) return { source: 'tier', rows: scheduleAmounts(price, final5(src)), problems: checkSchedule(src), labels_needed: false };
    var pct = ruleSchedule(price), last = pct.length - 1;
    var rows = pct.map(function (x, i) {
      return { label: i === 0 ? 'At signing' : i === last ? 'At completion' : (i === 1 ? 'At the start of work' : 'At the start of [phase ' + i + ']'), pct: x };
    });
    return { source: 'rule', rows: scheduleAmounts(price, final5(rows)), problems: [], labels_needed: pct.length > 3 };
  }

  // ---------- deposit ----------
  function deposit(max, pct) { return Math.round(num(max) * num(pct, 0.1)); }
  // Max Project Budget when Andrew hasn't typed one: the range's high end, plus the reserved-window
  // premium (default 15%) when the client picks Reserved, so the max covers the price (Andrew 12/28).
  function defaultMax(book, visit, high) {
    var sc = startChoice(visit), fee = num(((book || {}).settings || {}).reserved_window_fee_pct, 0.15);
    return sc.type === 'reserved' ? Math.round(num(high) * (1 + fee)) : num(high);
  }
  // Start choice per version (Andrew 12/28): version A can be Flexible and B Reserved. A version without its own uses
  // the visit's (older visits). key defaults to the chosen version.
  // Client timeline (Andrew 12/28): weeks of work at the house from the version's site days. Low = days / site days a
  // week (default 4); high = 1.5x that (his jobs run long), both rounded up. A typed est_days wins (priceVersion).
  function weeksRange(book, pv) {
    var s = (book && book.settings) || {}, dpw = num(s.site_days_per_week, 4) || 4, k = num(s.timeline_high_factor, 1.5) || 1.5, d = num(pv && pv.est_days);
    if (!(d > 0) || !(pv.total && pv.total.high > 0)) return null;
    return { low: Math.max(1, Math.ceil(d / dpw)), high: Math.max(1, Math.ceil(d * k / dpw)), days: d };
  }
  function weeksText(w, where) {
    if (!w) return '';
    return 'About ' + (w.low === w.high ? w.low : w.low + ' to ' + w.high) + ' week' + (w.high === 1 ? '' : 's') + ' of work at ' + (where || 'your house') + '.';
  }
  var WEEKS_NOTE = 'Wait time for cabinets and countertops comes before the start, not in these weeks.';
  // The On-Time Guarantee (price / 0.80) is for Design Agreement jobs only: the package contract has no guarantee
  // section, so a package / simple-job visit never carries it, whatever the switch says (Andrew/Lane C 12/28).
  function guaranteeOn(book, visit) {
    if ((visit && visit.ending) === 'estimate') return false;
    var s = (book && book.settings) || {};
    return visit && visit.guarantee_on !== undefined ? !!visit.guarantee_on : !!s.guarantee_on;
  }
  function startChoice(visit, key) {
    var v = visit && getVersion(visit, key || visit.chosen_version || 'A');
    return (v && v.start_choice) || (visit && visit.start_choice) || { type: 'flexible', flexible_start_range: '', reserved_window: '' };
  }
  function maxBudget(book, visit, high) { return visit && visit.max_budget ? num(visit.max_budget) : defaultMax(book, visit, high); }

  // ---------- dates: cancel-by (16 CFR 429.0(f)) ----------
  function ymd(y, m, d) { return new Date(Date.UTC(y, m - 1, d)); }
  function iso(dt) { return dt.toISOString().slice(0, 10); }
  function parseISO(s) { var p = String(s).split('-'); return ymd(+p[0], +p[1], +p[2]); }
  function nthWeekday(y, m, weekday, n) { // n>=1; n=-1 for last
    if (n > 0) {
      var first = ymd(y, m, 1), off = (weekday - first.getUTCDay() + 7) % 7;
      return ymd(y, m, 1 + off + 7 * (n - 1));
    }
    var last = ymd(y, m + 1, 0), back = (last.getUTCDay() - weekday + 7) % 7;
    return ymd(y, m, last.getUTCDate() - back);
  }
  // Federal holidays (5 U.S.C. 6103) for a year: actual dates plus weekend-observed weekdays.
  function federalHolidays(y) {
    var fixed = [[1, 1], [6, 19], [7, 4], [11, 11], [12, 25]];
    var list = [
      nthWeekday(y, 1, 1, 3),  // MLK, 3rd Mon Jan
      nthWeekday(y, 2, 1, 3),  // Washington's Birthday, 3rd Mon Feb
      nthWeekday(y, 5, 1, -1), // Memorial, last Mon May
      nthWeekday(y, 9, 1, 1),  // Labor, 1st Mon Sep
      nthWeekday(y, 10, 1, 2), // Columbus, 2nd Mon Oct
      nthWeekday(y, 11, 4, 4)  // Thanksgiving, 4th Thu Nov
    ];
    fixed.forEach(function (md) {
      var d = ymd(y, md[0], md[1]); list.push(d);
      var dow = d.getUTCDay();
      if (dow === 6) list.push(ymd(y, md[0], md[1] - 1)); // Sat -> Fri observed
      if (dow === 0) list.push(ymd(y, md[0], md[1] + 1)); // Sun -> Mon observed
    });
    var set = {}; list.forEach(function (d) { set[iso(d)] = true; });
    return set;
  }
  function isBusinessDay(dt) {
    if (dt.getUTCDay() === 0) return false; // Sunday
    var y = dt.getUTCFullYear(), k = iso(dt);
    // check this year, plus neighbours (New Year's observed can fall on Dec 31)
    return !(federalHolidays(y)[k] || federalHolidays(y + 1)[k]);
  }
  // Midnight of the third business day after the transaction date. Returns ISO date.
  function cancelByDate(agreementISO, n) {
    n = n || 3;
    var d = parseISO(agreementISO), count = 0;
    while (count < n) {
      d = new Date(d.getTime() + 86400000);
      if (isBusinessDay(d)) count++;
    }
    return iso(d);
  }
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function fmtLongDate(isoStr) { var d = parseISO(isoStr); return MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate() + ', ' + d.getUTCFullYear(); }

  // ---------- project description draft ----------
  function joinList(a) {
    if (a.length <= 1) return a.join('');
    if (a.length === 2) return a[0] + ' and ' + a[1];
    return a.slice(0, -1).join(', ') + ', and ' + a[a.length - 1];
  }
  function draftDescription(book, visit, key) {
    var idx = bookIndex(book), version = getVersion(visit, key) || { rooms: {} };
    var parts = [], later = [];
    (visit.rooms || []).forEach(function (room) {
      var ins = [], maybes = [];
      (room.items || []).forEach(function (line) {
        var it = idx[line.book_item_id] || {};
        var name = (line.client_label || it.client_label || line.label || it.label || '').toLowerCase() + allowanceText(lineAllowance(book, room, line, roomFinish(version, room)));
        var st = lineStatus(version, room.id, line.id);
        if (st === 'in') (line.maybe ? maybes : ins).push(name);
        else if (st === 'later') later.push(name + ' (' + (room.name || room.type).toLowerCase() + ')');
      });
      if (!ins.length && !maybes.length) return;
      var fin = ((book.finish_levels || {})[roomFinish(version, room)] || {}).label || '';
      var t = (room.name || cap(room.type)) + ': ' + joinList(dedupe(ins));
      if (maybes.length) t += (ins.length ? '; ' : '') + 'possibly ' + joinList(dedupe(maybes));
      if (fin) t += ', at a ' + fin.toLowerCase() + ' finish level';
      parts.push(t + '.');
    });
    var text = parts.join(' ');
    if (later.length) text += ' Set aside for a later phase: ' + joinList(dedupe(later)) + '.';
    var wk = weeksRange(book, priceVersion(book, visit, key));
    if (wk) text += ' ' + weeksText(wk, 'the house').replace(/\.$/, '') + ' (an estimate, not a finish date; ' + WEEKS_NOTE.charAt(0).toLowerCase() + WEEKS_NOTE.slice(1, -1) + ').';
    text += ' This is the direction discussed so far; the details, selections and final scope are set during design and planning.';
    return text.trim();
  }
  function dedupe(a) { var s = {}, o = []; a.forEach(function (x) { if (x && !s[x]) { s[x] = 1; o.push(x); } }); return o; }

  // ---------- export (SCHEMA.md section 2) ----------
  function clientNames(c) {
    var n = (c && c.names || []).filter(function (x) { return x && String(x).trim(); });
    return joinList(n.map(function (x) { return String(x).trim(); }));
  }
  function buildExport(book, visit, now) {
    var s = book.settings || {};
    var key = visit.chosen_version || (visit.versions && visit.versions[0] && visit.versions[0].key) || 'A';
    var versions = (visit.versions || []).map(function (v) {
      var pv = priceVersion(book, visit, v.key), rooms_range = {};
      Object.keys(pv.rooms).forEach(function (rid) { rooms_range[rid] = pv.rooms[rid].display; });
      return { key: v.key, name: v.name, rooms: v.rooms, range: pv.total, rooms_range: rooms_range,
        shared_range: pv.shared.display, later_range: pv.later.display, _pv: pv };
    });
    var chosen = versions.filter(function (v) { return v.key === key; })[0] || versions[0];
    var pv = chosen ? chosen._pv : priceVersion(book, visit, key);
    var max = maxBudget(book, visit, pv.total.high);
    var dep = deposit(max, s.deposit_pct);
    var agreementDate = visit.agreement_date || isoLocal(now || new Date());
    var cancelBy = cancelByDate(agreementDate);
    var sc = startChoice(visit, key);
    var desc = visit.project_description || draftDescription(book, visit, key);
    var blank = '____________________';

    // lines with internal numbers, for the job file / takeoff
    var rooms = (visit.rooms || []).map(function (room) {
      var rr = pv.rooms[room.id] || { lines: [] };
      var map = {}; rr.lines.forEach(function (l) { map[l.id] = l; });
      return {
        id: room.id, type: room.type, name: room.name, measurements: room.measurements || {},
        fields: room.fields || {}, checklist: room.checklist || {}, notes: room.notes || '', photos: room.photos || [],
        package: room.package || null,
        set_aside: room.set_aside || [],
        items: (room.items || []).map(function (line) {
          var l = map[line.id] || {};
          return { id: line.id, book_item_id: line.book_item_id, label: line.label, step: line.step || null, source: line.source || null, qty: l.qty !== undefined ? l.qty : line.qty,
            status: lineStatus(getVersion(visit, key) || { rooms: {} }, room.id, line.id),
            unit: line.unit, maybe: !!line.maybe, homeowner_supplies: !!line.homeowner_supplies, not_priced: !!l.not_priced,
            custom: !!line.custom || !line.book_item_id, other_field: line.other_field || null, priced_on_site: !!l.manual,
            manual: (line.manual_hours || line.manual_material || line.manual_sub || line.manual_price || manualPerUnit(line)) ? { hours: line.manual_hours || null, material: line.manual_material || null, sub: line.manual_sub || null, final_price: line.manual_price || null, material_per_unit: line.manual_mat_unit || null, hours_per_unit: line.manual_hours_unit || null, install_per_unit: line.manual_install_unit || null, install_is_own_price: !!line.manual_install_mine } : null,
            material_allowance: lineAllowance(book, room, line, roomFinish(getVersion(visit, key) || { rooms: {} }, room)),
            internal: l.internal ? { hours: r2(l.internal.hours), labor_price: r0(l.internal.labor_price),
              material_price: r0(l.internal.material_price), sub_price: r0(l.internal.sub_price), price: r0(l.internal.price) } : null,
            reasons: l.reasons || [] };
        })
      };
    });
    var ending = visit.ending || 'design_agreement';
    var blocks = [];
    if (book.sample) blocks.push('Priced with the SAMPLE price book');
    pv.not_priced.forEach(function (n) { blocks.push('Not priced: ' + n); });
    if (!(pv.total.high > 0)) blocks.push('Nothing is In');
    if (!clientNames(visit.client)) blocks.push('No client name');
    if (ending === 'design_agreement') {
      if (!((visit.client || {}).project_address || (visit.client || {}).mailing_address)) blocks.push('No project address');
      if (!(visit.client || {}).ghl_contact_id) blocks.push('No GHL contact (pick the client from the lead list; the tablet never creates a contact)');
      if (sc.type === 'reserved' ? !String(sc.reserved_window || '').trim() : !String(sc.flexible_start_range || '').trim())
        blocks.push(sc.type === 'reserved' ? 'No reserved window dates' : 'No estimated start range');
      if (!String(desc || '').trim()) blocks.push('No project description');
    } else {
      // Package / simple-job ending: a fixed-price General Service contract signed at this visit (Andrew 12/16).
      if (!((visit.client || {}).project_address || (visit.client || {}).mailing_address)) blocks.push('No project address');
      if (!(visit.client || {}).ghl_contact_id) blocks.push('No GHL contact (pick the client from the lead list; the tablet never creates a contact)');
      var maybes = [];
      Object.keys(pv.rooms).forEach(function (rid) { (pv.rooms[rid].lines || []).forEach(function (l) { if (l.status === 'in' && l.maybe) maybes.push(l.id); }); });
      if (maybes.length) blocks.push('A fixed price can\'t hold a maybe: set each maybe line In or Out');
    }
    var ready = blocks.length === 0;
    var contract = null;
    if (ending === 'estimate') {
      var ps = packageSummary(book, visit);
      var cprice = pv.fixed;
      var sched = paymentSchedule(book, visit, cprice);
      sched.problems.forEach(function (m) { blocks.push('Payment schedule in the price book: ' + m); });
      ready = blocks.length === 0;
      contract = {
        payment_schedule: sched.rows, payment_schedule_source: sched.source, payment_labels_needed: sched.labels_needed,
        kind: 'general_service',
        client_names: clientNames(visit.client),
        project_address: (visit.client && (visit.client.project_address || visit.client.mailing_address)) || '',
        package_names: ps.package_names, tier: ps.tier,
        price: cprice, price_text: fmtNum(cprice),
        scope_in: ps.ins, scope_out: ps.outs,
        agreement_date: agreementDate, agreement_date_text: fmtLongDate(agreementDate),
        cancel_by_date: cancelBy, cancel_by_date_text: fmtLongDate(cancelBy)
      };
      // Lane C's GS payload spec (ghl/gs-contract-path.md, 12/16; provisional until Andrew picks the option):
      // every value a pre-formatted string; lists one item per line, no bullets; payment lines in the template's words.
      contract.gs_fields = {
        gs__client_names: contract.client_names,
        gs__project_address: contract.project_address,
        gs__agreement_date: contract.agreement_date_text,
        gs__package_line: (ps.package_names.join(' and ') + (ps.tier ? ', ' + ps.tier : '')).replace(/^, /, ''),
        gs__price: contract.price_text,
        gs__scope_in: bullets(ps.ins),
        gs__scope_out: bullets(ps.outs),
        gs__payment_schedule: bullets(sched.rows.map(payLine)),
        gs__cancel_by_date: contract.cancel_by_date_text
      };
    }
    var slug = String((visit.client && visit.client.names && visit.client.names[0]) || 'client').trim().split(/\s+/).pop().toLowerCase().replace(/[^a-z0-9]/g, '');
    return {
      schema: 'ckb-visit/1',
      ending: ending,
      ready: ready,
      blocks: blocks,
      visit_id: visit.visit_id || (agreementDate + '-' + slug),
      created_at: visit.created_at || null,
      exported_at: (now || new Date()).toISOString(),
      price_book_version: book.version, price_book_sample: !!book.sample, tool_version: 'b3',
      client: visit.client || {}, story: visit.story || {},
      rooms: rooms,
      versions: versions.map(function (v) { var o = {}; for (var k in v) if (k !== '_pv') o[k] = v[k]; return o; }),
      chosen_version: key,
      range: pv.total, range_reasons: pv.reasons, not_priced: pv.not_priced,
      internal: { hours: r2(pv.hours), site_hours: r2(pv.site_hours), est_days: pv.est_days, est_days_auto: pv.est_days_auto, est_days_typed: num(visit.est_days) > 0, price_point: r0(pv.internal_price), pricing_method: s.pricing_method, guarantee_on: guaranteeOn(book, visit) },
      max_budget: max, deposit_pct: num(s.deposit_pct, 0.1), deposit: dep,
      start_choice: sc, agreement_date: agreementDate, cancel_by_date: cancelBy,
      estimate_due: ending === 'estimate' ? (visit.estimate_due || null) : null,
      signing_link: ending === 'design_agreement' ? (visit.signing_link || null) : null,
      package_summary: ending === 'estimate' ? packageSummary(book, visit) : null,
      contract: contract,
      cost_overview: ending === 'design_agreement' ? (function () { var o = costOverview(book, visit, key); return { title: o.title, opening: o.opening, areas: o.areas, combined: o.combined, multi_area: o.multi_area }; })() : null,
      not_on_contract: notOnContract(book, visit, key, ending, pv),
      project_description: desc,
      doc_title: (ending === 'estimate' ? 'General Service Contract - ' : 'Design Agreement - ') + lastNames(visit.client),
      doc_name: agreementDate + ' - ' + clientNames(visit.client) + (ending === 'estimate' ? ' - General Service Contract - ' : ' - Design & Planning Agreement - ') + scopeWords(visit),
      da_fields: ending !== 'design_agreement' ? null : {
        da__client_names: clientNames(visit.client),
        da__project_address: (visit.client && (visit.client.project_address || visit.client.mailing_address)) || '',
        da__agreement_date: fmtLongDate(agreementDate),
        da__project_description: desc,
        da__range_low: fmtNum(pv.total.low),
        da__range_high: fmtNum(pv.total.high),
        da__max_budget: fmtNum(max),
        da__deposit: fmtNum(dep),
        da__flexible_mark: sc.type === 'reserved' ? ' ' : 'X',
        da__reserved_mark: sc.type === 'reserved' ? 'X' : ' ',
        da__flexible_start_range: sc.type === 'reserved' ? blank : (sc.flexible_start_range || blank),
        da__reserved_window: sc.type === 'reserved' ? (sc.reserved_window || blank) : blank,
        da__cancel_by_date: fmtLongDate(cancelBy)
      }
    };
  }
  // Visit-process section 7 item 13 (Andrew 12/16): "anything measured or said they want but doesn't go to the contract
  // needs to be saved in a file in case it's needed or useful later." Everything here stays out of the contract / agreement.
  function notOnContract(book, visit, key, ending, pv) {
    var idx = bookIndex(book), version = getVersion(visit, key) || { rooms: {} }, items = [];
    function entry(room, line, why) {
      var it = idx[line.book_item_id] || {};
      return { room: room.name || room.type, room_id: room.id, line_id: line.id, label: line.label || it.label || line.book_item_id,
        client_label: it.client_label || line.label || null, book_item_id: line.book_item_id || null, qty: line.qty === undefined ? null : line.qty,
        unit: line.unit || it.unit || null, step: line.step || null, source: line.source || null, reason: why };
    }
    (visit.rooms || []).forEach(function (room) {
      (room.items || []).forEach(function (line) {
        var st = lineStatus(version, room.id, line.id);
        if (st === 'later') items.push(entry(room, line, 'later'));
        else if (st === 'out') items.push(entry(room, line, 'out'));
        else if (line.maybe) items.push(entry(room, line, ending === 'estimate' ? 'maybe' : 'maybe (written as "possibly")'));
      });
      (room.set_aside || []).forEach(function (line) { items.push(entry(room, line, line.set_aside_reason || 'set aside')); });
    });
    var tiers = [], options = [];
    if (ending === 'estimate') (visit.rooms || []).forEach(function (room) {
      var pk = room.package && findPackage(book, room.package.id); if (!pk) return;
      (pk.tiers || []).forEach(function (t) {
        if (t.key === room.package.tier) return;
        var pr = priceFixed(book, t, visit);
        tiers.push({ room: room.name || room.type, package: pk.client_label || pk.label, tier: t.label, price: pr ? Math.round(pr.internal.price) : null, covers: t.client_summary || [] });
      });
      (pk.options || []).forEach(function (o) {
        if ((room.package.options || []).indexOf(o.id) >= 0) return;
        var pr = priceFixed(book, o, visit);
        options.push({ room: room.name || room.type, option: o.client_label || o.label, price: pr ? Math.round(pr.internal.price) : null });
      });
    });
    var versions = ending === 'estimate' ? [] : (visit.versions || []).filter(function (v) { return v.key !== key; }).map(function (v) {
      var p = priceVersion(book, visit, v.key); return { key: v.key, name: v.name, range: p.total, rooms: v.rooms };
    });
    return {
      note: 'Not on the ' + (ending === 'estimate' ? 'contract' : 'Design Agreement') + '. Every room\'s measurements, fields, checklist, notes and photos stay in rooms[]; rooms removed during the visit are in removed_rooms.',
      items: items, tiers_not_chosen: tiers, options_not_taken: options, versions_not_chosen: versions,
      removed_rooms: (visit.removed_rooms || []).map(function (r) { return { name: r.name, type: r.type, measurements: r.measurements || {}, fields: r.fields || {}, notes: r.notes || '', items: r.items || [], removed_at: r.removed_at || null }; })
    };
  }
  // Project Cost Overview (Andrew 12/16: "yes, send the Cost Overview with the agreement" on multi-room DA jobs).
  // Rules: templates/ckb-project-cost-overview-template.md. Each area, its range, a few bullets of what's in it, a combined
  // range. Direction language only (nothing is settled). NO hours, unit prices or quantities.
  var OVERVIEW_OPENING = [
    'A project like this comes with a lot of individual choices, and specifics for each one. Past five or six of them, nobody can hold the whole picture in their head anymore.',
    'There\'s no way to look at a project for five minutes, or even talk it through for a couple of hours, and hand back a number that actually matches all of those potential decisions. The only way to get a real price is to write every detail down and price it out properly.',
    'Nothing below is locked in yet. It\'s the direction we talked about so far, and getting to a firm price means doing that real work: writing it all down and pricing it out, which is exactly what a Design Agreement (the next step) is for.',
    'Here\'s the complete picture as I understand it today: every piece, and an honest range for what each one generally costs.'
  ].join('\n\n');
  var OVERVIEW_WORTH = 'Worth knowing: these are starting ranges based on what\'s been discussed so far, not a final price. There\'s real room to move them up or down depending on your priorities.';
  var OVERVIEW_NEXT = [
    'Nothing above is final yet, and that\'s the point. Before a real price gets locked in, I sit down with you and actually design the project: 3D drawings if needed, real material selections, a real plan instead of a direction.',
    'That\'s what a Design Agreement gives you: a firm number you can trust, because it\'s built on an actual plan, not a guess made standing in your kitchen. Your place in my schedule is held from the day you sign, and you get a clear picture of exactly what you\'re getting before you commit to the real number.',
    'Read the accompanying document to better understand what a Design Agreement is.',
    'The next step is simple: we set a target budget together, and get started.'
  ];
  // The share link goes out after they sign (Andrew 12/16: "Reword for after signing"), so its last section says what
  // happens next instead of selling the Design Agreement.
  var OVERVIEW_NEXT_SIGNED = [
    'Nothing above is final yet, and that\'s the point. Now that the Design Agreement is signed, I sit down with you and actually design the project: 3D drawings if needed, real material selections, a real plan instead of a direction.',
    'That\'s how we get to a firm number you can trust. Your place in my schedule is held from the day you signed.'
  ];
  function costOverview(book, visit, key) {
    var idx = bookIndex(book), version = getVersion(visit, key) || { rooms: {} }, pv = priceVersion(book, visit, key), areas = [];
    (visit.rooms || []).forEach(function (room) {
      var rr = pv.rooms[room.id]; if (!rr || !(rr.display.high > 0)) return;
      var ins = [], maybes = [];
      (room.items || []).forEach(function (line) {
        if (lineStatus(version, room.id, line.id) !== 'in') return;
        var it = idx[line.book_item_id] || {}, nm = it.client_label || line.client_label || line.label; if (!nm) return;
        (line.maybe ? maybes : ins).push(nm);
      });
      var bullets = dedupe(ins);
      if (maybes.length) bullets.push('Possibly: ' + joinList(dedupe(maybes)).toLowerCase());
      var fin = ((book.finish_levels || {})[roomFinish(version, room)] || {}).label;
      if (fin) bullets.push('Leaning toward a ' + fin.toLowerCase() + ' finish level');
      areas.push({ name: room.name || cap(room.type), range: rr.display, bullets: bullets });
    });
    if (pv.shared.lines.length) areas.push({ name: 'For the whole job', range: pv.shared.display, bullets: dedupe(pv.shared.lines.map(function (l) { return l.client_label; })) });
    return {
      title: 'Cost Overview: ' + clientNames(visit.client),
      opening: String(visit.overview_opening || '').trim() || OVERVIEW_OPENING,
      areas: areas, combined: pv.total, worth_knowing: OVERVIEW_WORTH,
      next_step_heading: 'The Next Step: A Design Agreement', next_step: OVERVIEW_NEXT,
      multi_area: areas.filter(function (a) { return a.name !== 'For the whole job'; }).length > 1,
      // a range with an unpriced line in it is wrong, so no link goes out until these are priced
      not_ready: (book.sample ? ['SAMPLE price book'] : []).concat(pv.not_priced.map(function (x) { return 'Not priced: ' + x; }))
    };
  }
  // Share link (Andrew 12/16, option A): the overview rides in the link's # part, so nothing is stored on the public
  // site and nothing reaches a server. Areas, ranges and what's in each only: no client name, address, hours or costs.
  function overviewPack(o) {
    var r = function (x) { return Math.round(num(x)); };
    return JSON.stringify([1, (o.areas || []).map(function (a) { return [a.name, r(a.range.low), r(a.range.high), a.bullets || []]; }),
      r(o.combined.low), r(o.combined.high)]);
  }
  function overviewUnpack(s) {
    var a = JSON.parse(s);
    if (!Array.isArray(a) || a[0] !== 1 || !Array.isArray(a[1])) throw new Error('Not a cost overview link');
    return {
      title: 'Your Project Cost Overview', opening: OVERVIEW_OPENING,
      areas: a[1].map(function (x) { return { name: String(x[0]), range: { low: num(x[1]), high: num(x[2]) }, bullets: (x[3] || []).map(String) }; }),
      combined: { low: num(a[2]), high: num(a[3]) }, worth_knowing: OVERVIEW_WORTH,
      next_step_heading: 'What Happens Next', next_step: OVERVIEW_NEXT_SIGNED
    };
  }
  function lastNames(c) {
    var ln = (c && c.names || []).map(function (n) { var p = String(n || '').trim().split(/\s+/); return p[p.length - 1]; })
      .filter(function (x) { return x; });
    return dedupe(ln).join(' and ');
  }
  function scopeWords(visit) {
    var names = (visit.rooms || []).map(function (r) { return r.name || cap(r.type); });
    return joinList(dedupe(names)) || 'Remodel';
  }
  // A price-book item can say which choice brings it: "when": { "counter_mat": ["Laminate"] }. Every key must match.
  // A pick-many field matches if any pick is listed; ">0" matches a count above zero. A field the room
  // doesn't have never matches (the item stays out). Items with no "when" come with their step.
  function whenOK(fields, it) {
    if (!it || !it.when) return true;
    fields = fields || {};
    return Object.keys(it.when).every(function (fid) {
      var v = fields[fid], want = Array.isArray(it.when[fid]) ? it.when[fid] : [it.when[fid]];
      var gt = want.filter(function (w) { return typeof w === 'string' && /^>\d/.test(w); })[0];
      if (gt) return num(v) > num(gt.slice(1));
      return Array.isArray(v) ? v.some(function (x) { return want.indexOf(x) >= 0; }) : want.indexOf(v) >= 0;
    });
  }
  function r0(v) { return Math.round(num(v)); }
  function r2(v) { return Math.round(num(v) * 100) / 100; }
  function isoLocal(d) {
    var m = d.getMonth() + 1, dd = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (dd < 10 ? '0' : '') + dd;
  }

  var api = {
    fmtNum: fmtNum, fmtMoney: fmtMoney, qtyFromRule: qtyFromRule, whenOK: whenOK, priceItem: priceItem, itemSpread: itemSpread,
    priceVersion: priceVersion, lineAllowance: lineAllowance, allowanceText: allowanceText, deposit: deposit, defaultMax: defaultMax, startChoice: startChoice, guaranteeOn: guaranteeOn, weeksRange: weeksRange, weeksText: weeksText, WEEKS_NOTE: WEEKS_NOTE, maxBudget: maxBudget, federalHolidays: federalHolidays, isBusinessDay: isBusinessDay,
    cancelByDate: cancelByDate, fmtLongDate: fmtLongDate, draftDescription: draftDescription, buildExport: buildExport,
    clientNames: clientNames, isoLocal: isoLocal, findPackage: findPackage, packageSummary: packageSummary, fmtDay: fmtDay, roundDown: roundDown, roundUp: roundUp,
    paymentSchedule: paymentSchedule, ruleSchedule: ruleSchedule, costOverview: costOverview, overviewPack: overviewPack, overviewUnpack: overviewUnpack
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CKBEngine = api;
})(this);
