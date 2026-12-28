/* Room fields for the on-site tool, v2: built from estimating/onsite-tool/field-list.md (Lane A, A2, 12/16).
   Field ids are what the visit export stores under rooms[].fields and what price-book qty_rule "field:<id>" reads.
   Types: num (unit in / ft / count), text, yesno, choice (one), multi (pick-many). Every choice and multi also offers
   "Other" (added by the page; the relief valve, Andrew 12/16). def = what a field starts at once the step is tapped
   Requested / Suggested (never before, so nothing looks chosen that wasn't talked about). "(sub)" marks options that go
   to a sub. Room size (length, width, ceiling) lives in room.measurements, as before. */
(function (root) {
  'use strict';
  var YN = 'yesno';
  function C(id, label, options, def, more) { var f = { id: id, label: label, type: 'choice', options: options }; if (def !== undefined) f.def = def; return extend(f, more); }
  function M(id, label, options, def, more) { var f = { id: id, label: label, type: 'multi', options: options }; if (def !== undefined) f.def = def; return extend(f, more); }
  function N(id, label, unit, def, more) { var f = { id: id, label: label, type: 'num', unit: unit }; if (def !== undefined) f.def = def; return extend(f, more); }
  function T(id, label, more) { return extend({ id: id, label: label, type: 'text' }, more); }
  function Y(id, label, def, more) { var f = { id: id, label: label, type: YN }; if (def !== undefined) f.def = def; return extend(f, more); }
  function extend(f, more) { for (var k in more || {}) f[k] = more[k]; return f; }

  var ROOMS = {
    kitchen: {
      label: 'Kitchen',
      fields: [
        C('soffits', 'Soffits', ['None', 'Keep', 'Remove'], 'None'),
        N('soffit_lf', 'Soffit length', 'ft', undefined, { showIf: ['soffits', 'Remove'] }),
        T('openings', 'Windows and doors on the cabinet walls (where, how wide)'),
        T('access', 'Access, parking, where to stage'),
        M('layout', 'Layout', ['Same', 'Small changes', 'Sink moves', 'Range or cooktop moves', 'Fridge moves', 'Non-bearing wall opened', 'Bearing wall comes out (engineer + sub)'], ['Same']),
        M('demo_items', 'What comes out', ['Base cabinets', 'Uppers', 'Countertops', 'Backsplash', 'Floor', 'Soffits', 'Appliances (haul away)'], ['Base cabinets', 'Uppers', 'Countertops']),
        C('cabinets', 'Cabinets', ['New, Forevermark', 'New, semi-custom or custom (sub/order)', 'Reface', 'Paint existing', 'Keep'], 'New, Forevermark'),
        N('base_run_lf', 'Base cabinet run', 'ft'),
        N('upper_run_lf', 'Upper cabinet run', 'ft'),
        C('upper_ht', 'Upper height', ['30', '36', '42', 'To the ceiling'], '30'),
        N('tall_count', 'Tall pantry / oven cabinets', 'count'),
        Y('crown', 'Crown molding on uppers', 'No'),
        Y('light_rail', 'Light rail under uppers', 'No'),
        N('inserts', 'Pull-outs, lazy susan, trash pull-out, organizers', 'count'),
        N('hardware_count', 'Knobs and pulls', 'count'),
        C('island', 'Island', ['None', 'Keep', 'New island', 'New peninsula', 'Extend existing'], 'None'),
        N('island_l_in', 'Island length', 'in', undefined, { showIf: ['island', ['New island', 'New peninsula', 'Extend existing']] }),
        N('island_w_in', 'Island width', 'in', undefined, { showIf: ['island', ['New island', 'New peninsula', 'Extend existing']] }),
        Y('island_seating', 'Seating overhang', 'No', { showIf: ['island', ['New island', 'New peninsula', 'Extend existing']] }),
        M('island_has', 'In the island', ['Sink', 'Cooktop', 'Dishwasher', 'Outlets', 'None'], undefined, { showIf: ['island', ['New island', 'New peninsula', 'Extend existing']] }),
        C('counter_mat', 'Countertop material', ['Laminate', 'Butcher block', 'Tile', 'Solid surface (sub)', 'Quartz (sub, fabricator)', 'Granite (sub, fabricator)', 'Quartzite or marble (sub, fabricator)', 'Concrete (sub)'], 'Quartz (sub, fabricator)'),
        C('edge', 'Edge', ['Standard', 'Upgraded (ogee, bevel, mitered)'], 'Standard'),
        C('sink_mount', 'Sink mount', ['Drop-in', 'Undermount', 'Farmhouse'], 'Undermount'),
        N('cutouts', 'Other cutouts (cooktop, bar sink)', 'count'),
        Y('counter_tearout', 'Old tops are tile or stone (harder to remove)', 'No'),
        C('backsplash', 'Backsplash', ['None', '4in splash only', 'To the uppers', 'Full height', 'Behind the range only'], 'To the uppers'),
        C('backsplash_mat', 'Backsplash material', ['Ceramic or porcelain tile', 'Glass or mosaic tile', 'Stone tile', 'Slab to match the counter (sub)', 'Panel'], 'Ceramic or porcelain tile'),
        C('sink', 'Sink location', ['Same spot', 'Moves (plumber, sub)'], 'Same spot'),
        C('sink_new', 'Sink', ['Keep', 'New single', 'New double', 'Farmhouse'], 'New double'),
        Y('faucet_new', 'New faucet', 'Yes'),
        C('disposal', 'Disposal', ['None', 'Keep', 'New'], 'Keep'),
        Y('water_line_fridge', 'Water line to the fridge', 'No'),
        Y('water_filter', 'Under-sink filter or RO', 'No'),
        C('appliances', 'Appliances', ['Keep all', 'Some new', 'All new'], 'Keep all'),
        M('appliance_list', 'Which ones get installed', ['Range', 'Cooktop', 'Wall oven', 'Hood', 'Microwave', 'Dishwasher', 'Fridge', 'Beverage fridge'], undefined, { showIf: ['appliances', ['Some new', 'All new']] }),
        C('hood_vent', 'Hood', ['No hood', 'Recirculating', 'Vented, existing duct', 'Vented, new duct out'], 'No hood'),
        C('gas_work', 'Gas line work', ['None', 'Move', 'New line (sub)'], 'None'),
        N('paneled_count', 'Built-in or paneled appliances', 'count'),
        N('recessed_count', 'Recessed lights', 'count'),
        N('pendants_count', 'Pendants', 'count'),
        Y('under_cab', 'Under-cabinet lights', 'No'),
        N('new_circuits', 'New circuits (range, microwave, island, dishwasher)', 'count'),
        N('outlets_added', 'Outlets added or moved', 'count'),
        Y('panel_full', 'Panel looks full', 'No'),
        C('floor', 'Floor', ['Keep', 'LVP', 'Tile', 'Laminate', 'Sheet vinyl', 'Hardwood (sub)'], 'Keep'),
        Y('floor_under_cab', 'Run the floor under the new cabinets', 'No'),
        C('subfloor_fix', 'Subfloor repair (soft spots)', ['None', 'Maybe', 'Yes'], 'None'),
        C('drywall', 'Drywall', ['None', 'Patch after tear-out', 'New walls or ceiling'], 'Patch after tear-out'),
        N('baseboard_lf', 'New baseboard', 'ft'),
        N('casing_count', 'Door or window casings', 'count'),
        N('doors_count', 'Doors replaced', 'count'),
        M('paint', 'Paint', ['Walls', 'Ceiling', 'Trim', 'None'], ['Walls']),
        T('see', 'Things you see: soft floor, water damage, old wiring, access problems')
      ]
    },
    bathroom: {
      label: 'Bathroom',
      fields: [
        N('door_w_in', 'Door width (aging in place, wheelchair)', 'in'),
        C('now', "What's there now", ['Tub', 'Tub-shower', 'Shower only', 'Jetted tub'], 'Tub-shower'),
        C('access', 'Plumbing access below', ['Crawlspace', 'Basement', 'Slab'], 'Crawlspace'),
        M('demo_items', 'What comes out', ['Tub or shower and surround', 'Vanity', 'Toilet (pull)', 'Floor', 'Wall tile', 'Drywall'], ['Tub or shower and surround']),
        C('wanted', 'Wanted', ['Same', 'Tub to shower', 'Walk-in shower', 'Bigger shower', 'New tub', 'Freestanding tub', 'Tub-shower combo'], 'Tub to shower'),
        N('shower_w_in', 'Shower width', 'in', 60),
        N('shower_d_in', 'Shower depth', 'in', 30),
        C('entry', 'Entry', ['Standard curb', 'Low curb', 'Curbless'], 'Low curb'),
        C('base', 'Base', ['Acrylic or composite base', 'Onyx custom base', 'Tiled base (foam or mortar pan)'], 'Acrylic or composite base'),
        C('walls', 'Walls', ['Tile to the ceiling', 'Tile standard height', 'Onyx or solid panels', 'Acrylic surround'], 'Onyx or solid panels'),
        N('niche_count', 'Recessed niches', 'count'),
        C('bench', 'Seat', ['None', 'Built-in bench', 'Fold-down seat'], 'None'),
        N('grab_bars', 'Grab bars', 'count'),
        C('valve', 'Valve', ['Keep', 'New, same spot', 'Moves (plumber, sub)'], 'New, same spot'),
        M('shower_extras', 'Extras', ['Handheld', 'Rain head', 'Body sprays (sub)', 'None']),
        T('tub_size', 'Tub size (if a tub)'),
        C('glass', 'Glass', ['None', 'Curtain', 'Framed door', 'Frameless door (sub, glass)', 'Fixed panel (sub, glass)'], 'Curtain'),
        C('wainscot', 'Wainscot', ['None', 'Tile', 'Beadboard or panel'], 'None'),
        N('wainscot_lf', 'Wainscot length', 'ft', undefined, { showIf: ['wainscot', ['Tile', 'Beadboard or panel', 'Other']] }),
        C('wet_window', 'Window in the wet zone', ['None', 'Keep and wrap it', 'Onyx window trim kit', 'Replace it (sub?)'], 'None'),
        N('window_w_in', 'Window width', 'in', undefined, { showIf: ['wet_window', ['Keep and wrap it', 'Onyx window trim kit', 'Replace it (sub?)', 'Other']] }),
        N('window_h_in', 'Window height', 'in', undefined, { showIf: ['wet_window', ['Keep and wrap it', 'Onyx window trim kit', 'Replace it (sub?)', 'Other']] }),
        C('vanity', 'Vanity', ['Keep', 'New stock', 'New Forevermark', 'Custom (sub/order)'], 'New stock'),
        C('vanity_type', 'Single or double', ['Single', 'Double'], 'Single'),
        N('vanity_len_in', 'Vanity length', 'in'),
        C('vanity_top', 'Top', ['Comes with it', 'Cultured marble', 'Quartz (sub)', 'Granite (sub)', 'Butcher block'], 'Comes with it'),
        C('mirror', 'Mirror or medicine cabinet', ['Keep', 'New mirror', 'Medicine cabinet, surface', 'Medicine cabinet, recessed'], 'New mirror'),
        C('toilet', 'Toilet', ['Stays', 'Pull and reset', 'New', 'Moves (plumber, sub)'], 'Pull and reset'),
        Y('toilet_height', 'Comfort height', 'No'),
        C('plumbing', 'Plumbing', ['Nothing moves', 'Small moves', 'Drain moves', 'New supply lines'], 'Nothing moves'),
        Y('water_heater', 'Water heater issue seen', 'No'),
        C('floor', 'Floor', ['Keep', 'Tile', 'LVP', 'Sheet vinyl'], 'Tile'),
        C('subfloor_fix', 'Subfloor repair', ['None', 'Maybe', 'Yes'], 'Maybe'),
        Y('heated_floor', 'Heated floor (circuit by electrician, sub)', 'No'),
        N('lights_count', 'New lights (vanity, recessed, shower light)', 'count'),
        C('fan', 'Fan', ['None', 'Replace', 'New, vented outside', 'New with light or heater'], 'Replace'),
        N('outlets_added', 'Outlets added or moved (GFCI)', 'count'),
        N('accessories', 'Towel bars, rings, paper holder, hooks, shelves', 'count', 3),
        C('drywall', 'Drywall', ['None', 'Patch', 'New walls'], 'Patch'),
        M('paint', 'Paint', ['Walls', 'Ceiling', 'Trim', 'Door', 'None'], ['Walls', 'Ceiling']),
        T('see', 'Things you see: soft floor, water damage, old wiring, access problems')
      ]
    },
    other: {
      label: 'Other area',
      fields: [
        C('area_type', 'Kind of area', ['Closet', 'Laundry', 'Pantry', 'Storage room', 'Mudroom or entry', 'Basement or bonus room', 'Painting only', 'Flooring only', 'Drywall repair', 'Doors and trim', 'Handyman list', 'Deck or porch']),
        T('what', 'What they want (a sentence)'),
        C('size', 'Rough size', ['Small', 'Medium', 'Large'], 'Medium'),
        C('shelving', 'Shelving', ['None', 'Wire', 'Melamine system', 'Built-in cabinets'], 'None'),
        N('shelving_lf', 'Shelf run', 'ft', undefined, { showIf: ['shelving', ['Wire', 'Melamine system', 'Built-in cabinets', 'Other']] }),
        C('floor', 'Floor', ['Keep', 'LVP', 'Tile', 'Laminate', 'Carpet (sub)'], 'Keep'),
        M('paint', 'Paint', ['Walls', 'Ceiling', 'Trim', 'Doors', 'None'], ['Walls']),
        T('see', 'Notes')
      ]
    }
  };
  // Guided checklist (Andrew 12/16): every item that could be in this kind of room, in walking order.
  // kind 'info' = always filled in, no asked/skip choice. fields = ids above; items = price-book item ids
  // (a price-book item can also join a step with "step": "<step id>"). Steps with items: [] need price-book
  // items from Lane A (or a line added by hand / an Other line priced on site).
  ROOMS.kitchen.steps = [
    { id: 'size', kind: 'info', label: 'Room size', fields: ['soffits', 'soffit_lf', 'openings', 'access'], measure: true },
    { id: 'layout', label: 'Layout changes', prompt: 'Anything moving? Sink, range, fridge, a wall?', fields: ['layout'], items: [] },
    { id: 'demo', label: 'Tear-out', prompt: 'What comes out?', fields: ['demo_items'], items: ['KIT-DEMO'] },
    { id: 'cabinets', label: 'Cabinets', prompt: 'New, reface or paint? Measure the runs.', fields: ['cabinets', 'base_run_lf', 'upper_run_lf', 'upper_ht', 'tall_count', 'crown', 'light_rail', 'inserts', 'hardware_count'], items: ['KIT-CAB-BASE', 'KIT-CAB-UPPER', 'KIT-CAB-TALL'] },
    { id: 'island', label: 'Island or peninsula', prompt: 'Keep, add or none? More storage or seating?', fields: ['island', 'island_l_in', 'island_w_in', 'island_seating', 'island_has'], items: [] },
    { id: 'counters', label: 'Countertops', prompt: 'What material? Edge and sink mount.', fields: ['counter_mat', 'edge', 'sink_mount', 'cutouts', 'counter_tearout'], items: ['KIT-COUNTER'] },
    { id: 'backsplash', label: 'Backsplash', prompt: 'How high, and what material?', fields: ['backsplash', 'backsplash_mat'], items: ['KIT-BACKSPLASH'] },
    { id: 'sink', label: 'Sink, faucet and plumbing', prompt: 'Same spot or moving? New sink and faucet?', fields: ['sink', 'sink_new', 'faucet_new', 'disposal', 'water_line_fridge', 'water_filter'], items: ['KIT-SINK', 'KIT-PLUMB-MOVE'] },
    { id: 'appliances', label: 'Appliances', prompt: 'Keeping them? Which get installed? Hood vented?', fields: ['appliances', 'appliance_list', 'hood_vent', 'gas_work', 'paneled_count'], items: [] },
    { id: 'lighting', label: 'Lighting and electrical', prompt: 'Recessed, pendants, under-cabinet, new circuits. Look at the panel.', fields: ['recessed_count', 'pendants_count', 'under_cab', 'new_circuits', 'outlets_added', 'panel_full'], items: ['KIT-LIGHTS'] },
    { id: 'floor', label: 'Floor', prompt: 'Replace it? What type? Soft spots?', fields: ['floor', 'floor_under_cab', 'subfloor_fix'], items: ['ANY-FLOOR-LVP'] },
    { id: 'walls', label: 'Walls, trim and doors', prompt: 'Drywall patch, new baseboard, casings, doors?', fields: ['drywall', 'baseboard_lf', 'casing_count', 'doors_count'], items: [] },
    { id: 'paint', label: 'Paint', prompt: 'Walls and ceiling while it is open?', fields: ['paint'], items: ['ANY-PAINT'] },
    { id: 'notes', kind: 'info', label: 'Things you see', fields: ['see'] }
  ];
  ROOMS.bathroom.steps = [
    { id: 'size', kind: 'info', label: 'Room size', fields: ['now', 'access', 'door_w_in'], measure: true },
    { id: 'demo', label: 'Tear-out', prompt: 'What comes out?', fields: ['demo_items'], items: ['BATH-DEMO-TUB'] },
    { id: 'shower', label: 'Shower or tub', prompt: 'Same, tub to shower, walk-in, bigger, a new tub? Measure it.', fields: ['wanted', 'shower_w_in', 'shower_d_in', 'entry', 'base', 'walls', 'niche_count', 'bench', 'grab_bars', 'valve', 'shower_extras', 'tub_size'], items: ['BATH-PAN', 'BATH-WALL-TILE', 'BATH-VALVE'] },
    { id: 'glass', label: 'Glass', prompt: 'Curtain, door or panel?', fields: ['glass'], items: ['BATH-GLASS'] },
    { id: 'wainscot', label: 'Tile or panel on other walls', prompt: 'Wainscot outside the shower?', fields: ['wainscot', 'wainscot_lf'], items: [] },
    { id: 'window', label: 'Window in the wet zone', prompt: 'Is there one? It needs a plan.', fields: ['wet_window', 'window_w_in', 'window_h_in'], items: [] },
    { id: 'vanity', label: 'Vanity, top and mirror', prompt: 'Keep or new? Single or double? Length, top, mirror.', fields: ['vanity', 'vanity_type', 'vanity_len_in', 'vanity_top', 'mirror'], items: ['BATH-VANITY'] },
    { id: 'toilet', label: 'Toilet', prompt: 'Stays, reset, new or moving?', fields: ['toilet', 'toilet_height'], items: ['BATH-TOILET'] },
    { id: 'plumbing', label: 'Plumbing moves', prompt: 'Nothing, small moves, or the drain? Water heater OK?', fields: ['plumbing', 'water_heater'], items: ['KIT-PLUMB-MOVE'] },
    { id: 'floor', label: 'Floor', prompt: 'Tile, LVP or keep? Soft spots?', fields: ['floor', 'subfloor_fix'], items: ['BATH-FLOOR-TILE'] },
    { id: 'heated', label: 'Heated floor', prompt: 'Warm floor under the tile?', fields: ['heated_floor'], items: ['BATH-HEATED-FLOOR'] },
    { id: 'lighting', label: 'Lights, fan and outlets', prompt: 'New lights, the fan, outlets added.', fields: ['lights_count', 'fan', 'outlets_added'], items: ['KIT-LIGHTS'] },
    { id: 'accessories', label: 'Accessories', prompt: 'Towel bars, rings, paper holder, hooks, shelves.', fields: ['accessories'], items: [] },
    { id: 'paint', label: 'Paint and walls', prompt: 'Drywall patch? Walls and ceiling?', fields: ['drywall', 'paint'], items: ['ANY-PAINT'] },
    { id: 'notes', kind: 'info', label: 'Things you see', fields: ['see'] }
  ];
  ROOMS.other.steps = [
    { id: 'what', kind: 'info', label: 'What they want', fields: ['area_type', 'what'], measure: true },
    { id: 'scope', label: 'Size of the work', prompt: 'Small, medium or large?', fields: ['size'], items: ['OTHER-SMALL', 'OTHER-MEDIUM', 'OTHER-LARGE'], pickOne: true },
    { id: 'built_ins', label: 'Shelving and built-ins', prompt: 'Wire, a closet system, built-in cabinets?', fields: ['shelving', 'shelving_lf'], items: [] },
    { id: 'floor', label: 'Floor', prompt: 'New floor here too?', fields: ['floor'], items: ['ANY-FLOOR-LVP'] },
    { id: 'paint', label: 'Paint', prompt: 'Paint while we are here?', fields: ['paint'], items: ['ANY-PAINT'] },
    { id: 'notes', kind: 'info', label: 'Notes', fields: ['see'] }
  ];

  // Saved visits from before v2 keep loading: old field ids and option words map to the new ones.
  // The old value is kept under fields._v1 so nothing is lost.
  var V1_MAP = {
    kitchen: {
      counter_level: ['counter_mat', { 'Laminate': 'Laminate', 'Quartz': 'Quartz (sub, fabricator)', 'Granite or premium': 'Granite (sub, fabricator)' }],
      lights_count: ['recessed_count'],
      soffits: ['soffits', { 'Yes': 'Keep', 'No': 'None' }],
      island: ['island', { 'New': 'New island' }],
      appliances: ['appliances', { 'Keep': 'Keep all', 'New': 'Some new', 'Built-in or paneled': 'Some new' }],
      appliance_count: null,
      sink: ['sink', { 'Moves': 'Moves (plumber, sub)' }],
      layout: ['layout', { 'Same': ['Same'], 'Small changes': ['Small changes'], 'Sink or range moves': ['Sink moves', 'Range or cooktop moves'], 'Wall comes out (structural)': ['Bearing wall comes out (engineer + sub)'] }],
      cabinets: ['cabinets', { 'New': 'New, Forevermark' }]
    },
    bathroom: {
      curbless: ['entry', { 'Yes': 'Curbless', 'No': null }],
      wall_tile: ['walls', { 'To the ceiling': 'Tile to the ceiling', 'Standard height': 'Tile standard height' }],
      wainscot: ['wainscot', { 'Yes': 'Tile', 'No': 'None' }],
      wet_window: ['wet_window', { 'Yes': null, 'No': 'None' }],
      vanity: ['vanity', { 'New': 'New stock' }],
      toilet: ['toilet', { 'Moves': 'Moves (plumber, sub)' }],
      fan: ['fan', { 'New': 'New, vented outside' }],
      glass: ['glass', { 'Door': 'Framed door', 'Full panel': 'Fixed panel (sub, glass)' }],
      wanted: ['wanted', {}], now: ['now', {}]
    },
    other: {}
  };
  function migrateVisit(visit) {
    if (!visit || visit.fields_version === 2) return visit;
    (visit.rooms || []).forEach(function (room) {
      var map = V1_MAP[room.type] || {}, f = room.fields || {}, old = {};
      Object.keys(map).forEach(function (oldId) {
        if (f[oldId] === undefined || f[oldId] === null) return;
        var rule = map[oldId], val = f[oldId];
        old[oldId] = val;
        if (!rule) { delete f[oldId]; return; }
        var nid = rule[0], words = rule[1], nv = val;
        if (words && Object.prototype.hasOwnProperty.call(words, val)) nv = words[val];
        if (nid !== oldId) {
          delete f[oldId];
          // an "Other" on the old field: move its text and its line to the new id
          if (f[oldId + '_other'] !== undefined) { f[nid + '_other'] = f[oldId + '_other']; delete f[oldId + '_other']; }
          (room.items || []).concat(room.set_aside || []).forEach(function (l) { if (l.other_field === oldId) { l.other_field = nid; l.id = 'other-' + nid; } });
        }
        var def = (ROOMS[room.type].fields || []).filter(function (x) { return x.id === nid; })[0];
        if (def && def.type === 'multi' && nv !== null && !Array.isArray(nv)) nv = [nv];
        if (nv === null) delete f[nid]; else f[nid] = nv;
      });
      // the kitchen "Paint" and "Tear-out" steps had no fields before; their lines carry over as they were
      if (Object.keys(old).length) { f._v1 = old; room.fields = f; }
    });
    visit.fields_version = 2;
    return visit;
  }

  var api = { ROOMS: ROOMS, migrateVisit: migrateVisit };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CKBRooms = api;
})(this);
