/**
 * The proposals' interactive pages, cut into widgets: for each one the selectors that become native slide elements
 * (`lift`), its own part of the page's script, and its content as editable data (`#data`, read as `D`).
 */

/** A piece of the original script, from one marker up to another. */
const cut = (src, from, to) => {
  const a = src.indexOf(from);
  if (a < 0) throw new Error(`Not in the script: ${from}`);
  const b = to ? src.indexOf(to, a + from.length) : src.length;
  if (b < 0) throw new Error(`Not in the script: ${to}`);
  return src.slice(a, b);
};
const swap = (src, pairs) => {
  for (const [a, b] of pairs) {
    if (typeof a === 'string' ? !src.includes(a) : !a.test(src)) throw new Error(`Nothing to replace: ${a}`);
    src = src.replace(a, typeof b === 'string' ? () => b : b);
  }
  return src;
};

export function lineWidgets(src) {
  const PRICES = {
    currency: 'BDT',
    addOns: [
      { name: 'Turn photos into unlimited furniture models', pricePerItem: 2000, itemName: 'furniture model' },
      { name: 'Upload unlimited floor plans', setup: 150000, annual: 0 },
      { name: 'Apply real materials from photos', setup: 150000, annual: 0 },
      { name: 'Draw electrical and plumbing plans', setup: 150000, annual: 0 },
      { name: 'Walk through in 3D, with a 360° tour', setup: 150000, annual: 60000 },
      { name: 'Embed it on your website', setup: 300000, annual: 120000 },
    ],
    hints: [
      'Pick add-ons to build your plan. Furniture models can be added to any plan.',
      'Together these add-ons make Professional, for less.',
      'With website embedding added, your plan becomes Enterprise.',
    ],
  };
  const plan = (name, nums, includesLabel, includes, badge = '') => ({ name, ...nums, badge, includesLabel, includes });
  const std = ['Draw unlimited layouts', 'Upload 5 floor plans', 'Place 15 furniture models', 'Apply finishes to floors, walls and ceilings'];
  const pro = PRICES.addOns.slice(1, 5).map((a) => a.name);
  const ent = [PRICES.addOns[5].name];
  // Both price pages share the add-ons and the rule that turns them into a bigger plan.
  const pricing = swap(cut(src, "const CUR='BDT';", 'const PRO='), [
    ["const CUR='BDT';", 'const CUR=D.currency;'],
    [/const BASE=\[[^\]]*\];\n/, ''],
    [
      /const ADD=\[[\s\S]*?\}\];/,
      "const ADD=D.addOns.map((a,i)=>({id:'a'+i,n:a.name,unit:a.pricePerItem||0,setup:a.setup||0,annual:a.annual||0,all:!!a.pricePerItem,item:a.itemName||'item'}));",
    ],
    [/const nm=.*\n/, ''],
    [/let qty=50;\nconst PLANS=\[[\s\S]*?\}\];/, 'let qty=50;\nconst PLANS=D.plans.map(p=>({n:p.name,setup:p.setup||0,annual:p.annual||0,lead:p.includesLabel,items:p.includes,hot:p.badge}));'],
  ]);
  const cards1 = cut(pricing, "const sel=new Set();", 'const yr=v');
  const helpers = pricing.replace(cards1, '').replace("$('#agrid').innerHTML=tiles(qty);", '') + `
const HINT=act=>D.hints[act]||'';
const actOf=S=>{let k=0;for(let i=1;i<PLANS.length;i++){const need=ADD.filter(a=>PLANS[i].items.includes(a.n));if(!need.length||!need.every(a=>S.has(a.id)))break;k=i}return k};
const UNIT=ADD.find(a=>a.all);
`;
  const first = cards1 + "$('#agrid').innerHTML=tiles(qty);\n" + swap(cut(src, 'const drawStd=', 'const SUBS='), [
    [/const act=PRO\.every[^;]*;/, 'const act=actOf(sel);'],
    ["const cat=ADD.find(a=>a.id==='cat'),fur=sel.has('cat')?cat.unit*qty:0;", 'const fur=UNIT&&sel.has(UNIT.id)?UNIT.unit*qty:0;'],
    ["`${qty} furniture model${qty===1?'':'s'}`", "`${qty} ${UNIT.item}${qty===1?'':'s'}`"],
  ]);
  const second = swap(cut(src, "let bill='m';", 'const thumb='), [
    ["cat=ADD.find(a=>a.id==='cat'),fur=sel2.has('cat')?cat.unit*qty2:0;", 'fur=UNIT&&sel2.has(UNIT.id)?UNIT.unit*qty2:0;'],
  ]);
  // A price of 0 (not filled in yet) shows as a dash.
  const bdt = (s) =>
    "const NUM=v=>Math.round(v)?Math.round(v).toLocaleString('en-IN'):'—';\n" +
    s.replaceAll('<small>BDT</small>', '<small>${CUR}</small>').replace(/Math\.round\(((?:(?!toLocaleString)[^;`])*)\)\.toLocaleString\('en-IN'\)/g, 'NUM($1)');

  return [
    {
      page: 2, lift: ['h2', '.cap'], js: '', data: {}, labels: true,
    },
    {
      page: 3,
      lift: ['h2'],
      labels: true,
      data: {
        steps: [
          { name: 'Draw', title: 'Draw unlimited layouts.', text: 'As many layouts as you need, at no extra cost. Start from a template or a blank page, then add rooms, drag walls and type exact sizes.' },
          { name: 'Build', title: 'Open up doors and windows.', text: 'Doors between rooms, the front door, and windows on the outside walls.' },
          { name: 'Furnish', title: 'Furnish, room by room.', text: 'Pick each piece, its design and colour, and place it.' },
          { name: 'Mood', title: 'Set the light.', text: 'Morning sun or evening lamps, and the warmth of the light.' },
          { name: 'Walk', title: 'Walk through it.', text: 'Stand in each room at eye level, before anything is bought.' },
        ],
      },
      js: swap(cut(src, 'const ST=[', '/* ---------- 5:'), [
        [/const ST=\[[\s\S]*?\]\];/, 'const ST=D.steps.map(s=>[s.name,s.title,s.text]);'],
        [/SDUR\[s4-1\]/g, '(SDUR[s4-1]||3200)'],
      ]),
      start: 's4Enter()',
    },
    {
      page: 4,
      lift: ['h2', 'h2 + .cap'],
      labels: true,
      data: {
        paints: [['Chalk', '#efebe4'], ['Warm grey', '#cfc8bd'], ['Greige', '#cfc4b4'], ['Sage', '#aebd9f'], ['Terracotta', '#c98366'], ['Charcoal', '#45474c']].map(([name, color]) => ({ name, color })),
        floors: [['Natural oak', '#c49a6c'], ['Walnut', '#5a3a26'], ['Ash grey', '#d2c8b8'], ['Porcelain tile', '#e6ddd2'], ['Microcement', '#aeaba4']].map(([name, color]) => ({ name, color })),
        schemes: [
          ['Scandinavian', 'Ash floor, chalk walls, white trim', 'Chalk', 'Ash grey', '#f7f5f1', '#ffffff', '#b9b6ae'],
          ['Warm modern', 'Oak floor, greige walls, tall trim', 'Greige', 'Natural oak', '#efeae3', '#f0ebe3', '#7d6a58'],
          ['Dark luxe', 'Walnut floor, charcoal walls, walnut trim', 'Charcoal', 'Walnut', '#55575c', '#6b4630', '#b48a5a'],
          ['Spa calm', 'Microcement floor, sage walls', 'Sage', 'Microcement', '#eeece6', '#eeece6', '#e6e1d6'],
          ['Mediterranean', 'Porcelain tile, terracotta walls', 'Terracotta', 'Porcelain tile', '#f5efe4', '#f5efe4', '#3f5a6b'],
        ].map(([name, description, paint, floor, ceiling, trim, sofa]) => ({ name, description, paint, floor, ceiling, trim, sofa })),
      },
      js: swap(cut(src, 'const PAINT=[', '/* ---------- 6:'), [
        [/const PAINT=.*\n/, 'const PAINT=D.paints.map(p=>[p.name,p.color]);\n'],
        [/const FLOOR=.*\n/, 'const FLOOR=D.floors.map(p=>[p.name,p.color]);\nconst at=(l,n)=>Math.max(0,l.findIndex(x=>x[0]===n));\n'],
        [/const SCH=\{[\s\S]*?\n\};/, 'const SCH=Object.fromEntries(D.schemes.map(s=>[s.name,{d:s.description,w:at(PAINT,s.paint),f:at(FLOOR,s.floor),ceil:s.ceiling,trim:s.trim,sofa:s.sofa}]));'],
        ['floor:FLOOR[2][1],fn:FLOOR[2][0]', 'floor:FLOOR[0][1],fn:FLOOR[0][0]'],
      ]),
      start: 'if(fAuto)fStart()',
    },
    {
      page: 5,
      lift: ['h2', 'h2 + .cap'],
      labels: true,
      data: {
        beds: [['Single', 37], ['Double', 57], ['Queen', 65], ['King', 73]].map(([name, inches]) => ({ name, inches })),
        wardrobes: ['None', 'One', 'Two'],
        messages: {
          fits: 'Room to walk around it, both sides.',
          fitsWithWardrobe: 'Room to open the wardrobe and walk past.',
          tooTight: 'Too tight to walk around. Try a smaller bed.',
          tooTightWithWardrobe: 'Too tight to open the wardrobe. Try a smaller bed.',
        },
      },
      js: swap(cut(src, 'const BEDS=[', '/* ---------- 7:'), [
        [/const BEDS=.*\n/, 'const BEDS=D.beds.map(b=>[b.name,b.inches]);\n'],
        [/const WARDS=.*\n/, 'const WARDS=D.wardrobes;\n'],
        ['let bi=3,', 'let bi=BEDS.length-1,'],
        [/const msg=.*\n/, 'const M=D.messages,msg=(tL||tR)?(wd?M.tooTightWithWardrobe:M.tooTight):(wd?M.fitsWithWardrobe:M.fits);\n'],
      ]),
    },
    { page: 6, lift: ['h2', '.cap', '.pil'], js: '', data: {}, labels: true },
    {
      page: 7,
      lift: ['h2', 'h2 + .cap'],
      labels: true,
      data: {
        rooms: ['Living room', 'Kitchen', 'Bedroom'],
        views: [
          { name: 'Walk', title: 'Walk at eye level', text: 'Move with the keyboard or click the floor. Doors lead into the next room.', hint: 'walk · drag to look' },
          { name: '360° tour', title: 'A tour of every room', text: 'Once around the whole home, then a full turn in each room, saved as a video.', hint: 'A full turn in every room' },
        ],
      },
      js: swap(cut(src, 'const shell=door', '/* ---------- 8:'), [
        ["[['Living room',1,LIV],['Kitchen',1,KIT],['Bedroom',0,BED]]", '[[D.rooms[0],1,LIV],[D.rooms[1],1,KIT],[D.rooms[2],0,BED]]'],
        [
          /const WM=\{[\s\S]*?\}\};/,
          "const WV=(v,k)=>({n:v.name,h:v.title,c:v.text,hint:k+v.hint});\nconst WM={walk:WV(D.views[0],'<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> '),tour:WV(D.views[1],'')};",
        ],
      ]),
      start: 'wEnter()',
    },
    {
      page: 8,
      lift: ['h2'],
      data: {
        models: [
          {
            name: 'Your products', fileName: 'oslo-armchair.glb', fileSize: '4.2 MB', fileType: 'GLB', checks: '✓ True size · ✓ Web ready', result: 'Oslo armchair · in catalogue',
            steps: [
              { title: 'Upload', text: 'Drop in a GLB or CAD file of your product.' },
              { title: 'Check', text: 'Its real size is read, and the model is made light enough for the web.' },
              { title: 'Use', text: 'It joins your catalogue with its price and colours, and fits like any other piece.' },
            ],
          },
          {
            name: 'Your spaces', fileName: 'show-flat-3b.dwg', fileSize: '18 MB', fileType: 'CAD', checks: '✓ Scale checked · ✓ Web ready', result: 'Walk',
            steps: [
              { title: 'Upload', text: 'Drop in a GLB or CAD model of your room or building.' },
              { title: 'Check', text: 'The scale is checked, so every measurement stays true.' },
              { title: 'Use', text: 'Finish it, furnish it and walk through it, like any other home.' },
            ],
          },
        ],
      },
      js: swap(cut(src, 'const measure=r', '/* ---------- pricing'), [
        ['✓ True size · ✓ Web ready', '${D.models[0].checks}'],
        ['✓ Scale checked · ✓ Web ready', '${D.models[1].checks}'],
        ['Oslo armchair · in catalogue', '${D.models[0].result}'],
        ['font-size:11px">Walk</text>', 'font-size:11px">${D.models[1].result}</text>'],
        [
          /const BYO=\{[\s\S]*?\]\]\}\};/,
          "const BM=(m,model,use)=>({n:m.name,file:FILE(m.fileName,m.fileSize,m.fileType),model,use,s:m.steps.map(x=>[x.title,x.text])});\nconst BYO={products:BM(D.models[0],CHAIR,USEP),spaces:BM(D.models[1],ISO,USES)};",
        ],
        [/\nbyoDraw\(\);\n/, '\n'],
      ]),
      start: 'byoDraw()',
    },
    { page: 9, lift: ['h2', '.cap', '.pil'], js: '', data: {}, labels: true },
    { page: 10, lift: ['h2', '.pil'], js: '', data: {} },
    {
      page: 11,
      lift: ['h2', '.free'],
      labels: true,
      data: {
        currency: PRICES.currency,
        plans: [
          plan('Standard', { setup: 500000, annual: 240000 }, 'Includes', std),
          plan('Professional', { setup: 900000, annual: 360000 }, 'Everything in Standard, plus', pro, 'Best value'),
          plan('Enterprise', { setup: 1200000, annual: 480000 }, 'Everything in Professional, plus', ent),
        ],
        addOns: PRICES.addOns,
        hints: PRICES.hints,
      },
      js: bdt(helpers + first),
    },
    {
      page: 12,
      lift: ['h2', '.free'],
      labels: true,
      data: {
        currency: PRICES.currency,
        plans: [
          plan('Standard', { monthly: 60000, yearly: 600000 }, 'Includes', std),
          plan('Professional', { monthly: 100000, yearly: 1000000 }, 'Everything in Standard, plus', pro, 'Best value'),
          plan('Enterprise', { monthly: 135000, yearly: 1350000 }, 'Everything in Professional, plus', ent),
        ],
        addOns: PRICES.addOns,
        hints: PRICES.hints,
      },
      js: bdt(helpers + 'const SUBS=D.plans.map(p=>({m:p.monthly,y:p.yearly}));\n' + second),
    },
  ];
}

export function graphiteWidgets(src) {
  return {
    library: {
      name: 'Library tiles',
      data: {
        names: Object.fromEntries(['Navigation', 'Hero', 'Cards', 'Form', 'Pricing', 'Chart', 'Booking', 'Gallery', 'Checkout', 'List', 'Profile', 'Footer'].map((k) => [k, k])),
      },
      js: swap(cut(src, 'const T={', '/* 2: effort'), [["`<span>${lastK}</span>`", "`<span>${D.names[lastK]||lastK}</span>`"]]),
    },
    effort: {
      name: 'Effort by phase',
      labels: true,
      data: {
        approaches: ['Bespoke', 'CO for All'],
        phases: [['Discovery', 10, 8, 'Slightly lighter'], ['UX design', 22, 9, 'Much lighter'], ['UI design', 25, 10, 'Much lighter'], ['Development', 33, 28, 'Lighter'], ['QA & launch', 10, 9, 'Slightly lighter']].map(([name, bespoke, ours, note]) => ({ name, bespoke, ours, note })),
        summaries: ['The full journey, from a blank page.', 'Much lighter design. The same standard of build.'],
      },
      js:
        "$('#pb').textContent=D.approaches[0];$('#pf').textContent=D.approaches[1];\n" +
        swap(cut(src, 'const PHASES=', '/* 3: component'), [
          [/const PHASES=.*\n/, 'const PHASES=D.phases.map(p=>[p.name,p.bespoke,p.ours,p.note]);\nconst TOP=Math.max(35,...PHASES.flatMap(p=>[p[1],p[2]]));\n'],
          [/\/35\*100/g, '/TOP*100'],
          ["'<span>The full journey, from a blank page.</span>':'<span>Much lighter design. The same standard of build.</span>'", '`<span>${D.summaries[0]}</span>`:`<span>${D.summaries[1]}</span>`'],
        ]),
    },
    components: {
      name: 'Component library demo',
      labels: true,
      data: {
        brand: 'Aster',
        colors: ['#2f6bff', '#0f9d76', '#e0442f', '#8a5cf6', '#d9900b'],
        hero: { tag: 'New collection', title: 'Made to last.\nMade for you.', text: 'Thoughtfully crafted pieces for everyday living.', button: 'Shop now', secondButton: 'Our story' },
      },
      js: swap(`${cut(src, 'const LIB=[', 'kRender();kApply();\n}')}kRender();kApply();`, [
        [/const KCOL=.*\n/, 'const KCOL=D.colors;\n'],
        [/Aster/g, '${D.brand}'],
        ["<span class=\"kpill\">New collection</span>", '<span class="kpill">${D.hero.tag}</span>'],
        ['Made to last.<br>Made for you.', "${D.hero.title.replace(/\\n/g,'<br>')}"],
        ['Thoughtfully crafted pieces for everyday living.', '${D.hero.text}'],
        ['>Shop now<', '>${D.hero.button}<'],
        ['>Our story<', '>${D.hero.secondButton}<'],
      ]),
    },
  };
}
