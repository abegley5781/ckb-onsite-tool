/* Room fields for the on-site tool. Built from estimating/onsite-tool/field-list-DRAFT.md (11/19).
   Rebuild from Lane A's field-list.md when it lands (DONE: A2). Field ids are what the visit export
   stores under rooms[].fields and what price-book qty_rule "field:<id>" reads. */
(function (root) {
  'use strict';
  var YN = 'yesno';
  var ROOMS = {
    kitchen: {
      label: 'Kitchen',
      fields: [
        { id: 'soffits', label: 'Soffits', type: YN },
        { id: 'layout', label: 'Layout', type: 'choice', options: ['Same', 'Small changes', 'Sink or range moves', 'Wall comes out (structural)'] },
        { id: 'cabinets', label: 'Cabinets', type: 'choice', options: ['New', 'Reface', 'Paint existing'] },
        { id: 'base_run_lf', label: 'Base cabinet run', type: 'num', unit: 'ft' },
        { id: 'upper_run_lf', label: 'Upper cabinet run', type: 'num', unit: 'ft' },
        { id: 'tall_count', label: 'Tall pantry / oven cabinets', type: 'num', unit: 'count' },
        { id: 'island', label: 'Island', type: 'choice', options: ['None', 'Keep', 'New'] },
        { id: 'island_l_in', label: 'Island length', type: 'num', unit: 'in', showIf: ['island', 'New'] },
        { id: 'island_w_in', label: 'Island width', type: 'num', unit: 'in', showIf: ['island', 'New'] },
        { id: 'counter_level', label: 'Countertops', type: 'choice', options: ['Laminate', 'Quartz', 'Granite or premium'] },
        { id: 'backsplash', label: 'Backsplash', type: 'choice', options: ['None', 'To the uppers', 'Full height'] },
        { id: 'floor', label: 'Floor', type: 'choice', options: ['Keep', 'LVP', 'Tile', 'Other'] },
        { id: 'appliances', label: 'Appliances', type: 'choice', options: ['Keep', 'New', 'Built-in or paneled'] },
        { id: 'appliance_count', label: 'New appliances', type: 'num', unit: 'count' },
        { id: 'sink', label: 'Sink and faucet', type: 'choice', options: ['Same spot', 'Moves'] },
        { id: 'lights_count', label: 'Lights', type: 'num', unit: 'count' },
        { id: 'under_cab', label: 'Under-cabinet lights', type: YN },
        { id: 'new_circuits', label: 'New circuits (range, micro, island)', type: 'num', unit: 'count' },
        { id: 'panel_full', label: 'Panel looks full', type: YN }
      ]
    },
    bathroom: {
      label: 'Bathroom',
      fields: [
        { id: 'now', label: 'Now', type: 'choice', options: ['Tub', 'Tub-shower', 'Shower only', 'Jetted tub'] },
        { id: 'wanted', label: 'Wanted', type: 'choice', options: ['Same', 'Tub to shower', 'Walk-in shower', 'Bigger shower', 'Freestanding tub'] },
        { id: 'shower_w_in', label: 'Shower width', type: 'num', unit: 'in' },
        { id: 'shower_d_in', label: 'Shower depth', type: 'num', unit: 'in' },
        { id: 'curbless', label: 'Curbless', type: YN },
        { id: 'wall_tile', label: 'Shower wall tile', type: 'choice', options: ['To the ceiling', 'Standard height'] },
        { id: 'wainscot', label: 'Tile on other walls', type: YN },
        { id: 'floor', label: 'Floor', type: 'choice', options: ['Tile', 'LVP', 'Keep'] },
        { id: 'vanity', label: 'Vanity', type: 'choice', options: ['Keep', 'New'] },
        { id: 'vanity_type', label: 'Vanity type', type: 'choice', options: ['Single', 'Double'] },
        { id: 'vanity_len_in', label: 'Vanity length', type: 'num', unit: 'in' },
        { id: 'toilet', label: 'Toilet', type: 'choice', options: ['Stays', 'Moves', 'New'] },
        { id: 'plumbing', label: 'Plumbing', type: 'choice', options: ['Nothing moves', 'Small moves', 'Drain moves'] },
        { id: 'lights_count', label: 'New lights', type: 'num', unit: 'count' },
        { id: 'fan', label: 'Fan', type: 'choice', options: ['None', 'New', 'Replace'] },
        { id: 'outlets_added', label: 'Outlets added', type: 'num', unit: 'count' },
        { id: 'heated_floor', label: 'Heated floor', type: YN },
        { id: 'glass', label: 'Glass', type: 'choice', options: ['None', 'Curtain', 'Door', 'Full panel'] },
        { id: 'wet_window', label: 'Window in the wet zone', type: YN }
      ]
    },
    other: {
      label: 'Other area',
      fields: [
        { id: 'what', label: 'What they want', type: 'text' },
        { id: 'size', label: 'Rough size', type: 'choice', options: ['Small', 'Medium', 'Large'] }
      ]
    }
  };
  // Guided checklist (Andrew 12/16): every item that could be in this kind of room, in walking order.
  // kind 'info' = always filled in, no asked/skip choice. fields = ids above; items = price-book item ids
  // (a price-book item can also join a step with "step": "<step id>").
  ROOMS.kitchen.steps = [
    { id: 'size', kind: 'info', label: 'Room size', fields: ['soffits'], measure: true },
    { id: 'layout', label: 'Layout changes', prompt: 'Anything moving? Sink, range, a wall?', fields: ['layout'], items: [] },
    { id: 'demo', label: 'Tear-out', prompt: 'Old cabinets and tops out.', fields: [], items: ['KIT-DEMO'] },
    { id: 'cabinets', label: 'Cabinets', prompt: 'New, reface or paint? Measure the runs.', fields: ['cabinets', 'base_run_lf', 'upper_run_lf', 'tall_count'], items: ['KIT-CAB-BASE', 'KIT-CAB-UPPER', 'KIT-CAB-TALL'] },
    { id: 'island', label: 'Island', prompt: 'Keep, add or none? More storage or seating?', fields: ['island', 'island_l_in', 'island_w_in'], items: [] },
    { id: 'counters', label: 'Countertops', prompt: 'Laminate, quartz or granite?', fields: ['counter_level'], items: ['KIT-COUNTER'] },
    { id: 'backsplash', label: 'Backsplash', prompt: 'To the uppers or full height?', fields: ['backsplash'], items: ['KIT-BACKSPLASH'] },
    { id: 'sink', label: 'Sink and faucet', prompt: 'Same spot or moving?', fields: ['sink'], items: ['KIT-SINK', 'KIT-PLUMB-MOVE'] },
    { id: 'appliances', label: 'Appliances', prompt: 'Keeping them? Anything built in or paneled?', fields: ['appliances', 'appliance_count'], items: [] },
    { id: 'lighting', label: 'Lighting and electrical', prompt: 'Recessed lights, under-cabinet, new circuits. Look at the panel.', fields: ['lights_count', 'under_cab', 'new_circuits', 'panel_full'], items: ['KIT-LIGHTS'] },
    { id: 'floor', label: 'Floor', prompt: 'Replace it? What type?', fields: ['floor'], items: ['ANY-FLOOR-LVP'] },
    { id: 'paint', label: 'Paint', prompt: 'Walls and ceiling while it is open?', fields: [], items: ['ANY-PAINT'] }
  ];
  ROOMS.bathroom.steps = [
    { id: 'size', kind: 'info', label: 'Room size', fields: ['now'], measure: true },
    { id: 'demo', label: 'Tear-out', prompt: 'Tub or shower and surround out.', fields: [], items: ['BATH-DEMO-TUB'] },
    { id: 'shower', label: 'Shower or tub', prompt: 'Same, tub to shower, walk-in, bigger, freestanding tub? Measure it.', fields: ['wanted', 'shower_w_in', 'shower_d_in', 'curbless', 'wall_tile'], items: ['BATH-PAN', 'BATH-WALL-TILE', 'BATH-VALVE'] },
    { id: 'glass', label: 'Glass', prompt: 'Curtain, door or full panel?', fields: ['glass'], items: ['BATH-GLASS'] },
    { id: 'wainscot', label: 'Tile on other walls', prompt: 'Wainscot outside the shower?', fields: ['wainscot'], items: [] },
    { id: 'window', label: 'Window in the wet zone', prompt: 'Is there one? It needs a plan.', fields: ['wet_window'], items: [] },
    { id: 'vanity', label: 'Vanity', prompt: 'Keep or new? Single or double? Length.', fields: ['vanity', 'vanity_type', 'vanity_len_in'], items: ['BATH-VANITY'] },
    { id: 'toilet', label: 'Toilet', prompt: 'Stays, moves or new?', fields: ['toilet'], items: ['BATH-TOILET'] },
    { id: 'plumbing', label: 'Plumbing moves', prompt: 'Nothing, small moves, or the drain?', fields: ['plumbing'], items: ['KIT-PLUMB-MOVE'] },
    { id: 'floor', label: 'Floor', prompt: 'Tile, LVP or keep?', fields: ['floor'], items: ['BATH-FLOOR-TILE'] },
    { id: 'heated', label: 'Heated floor', prompt: 'Warm floor under the tile?', fields: ['heated_floor'], items: ['BATH-HEATED-FLOOR'] },
    { id: 'lighting', label: 'Lights, fan and outlets', prompt: 'New lights, fan new or replace, outlets added.', fields: ['lights_count', 'fan', 'outlets_added'], items: ['KIT-LIGHTS'] },
    { id: 'paint', label: 'Paint', prompt: 'Walls and ceiling?', fields: [], items: ['ANY-PAINT'] }
  ];
  ROOMS.other.steps = [
    { id: 'what', kind: 'info', label: 'What they want', fields: ['what'], measure: true },
    { id: 'scope', label: 'Size of the work', prompt: 'Small, medium or large?', fields: ['size'], items: ['OTHER-SMALL', 'OTHER-MEDIUM', 'OTHER-LARGE'], pickOne: true },
    { id: 'floor', label: 'Floor', prompt: 'New floor here too?', fields: [], items: ['ANY-FLOOR-LVP'] },
    { id: 'paint', label: 'Paint', prompt: 'Paint while we are here?', fields: [], items: ['ANY-PAINT'] }
  ];
  var api = { ROOMS: ROOMS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CKBRooms = api;
})(this);
