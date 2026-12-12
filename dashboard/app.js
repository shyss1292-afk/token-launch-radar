// Token Launch Radar dashboard. Static page, no network: every figure comes
// from window.RADAR (data.js, written by main.ts from the sealed snapshot).
// The board ranks protocols that record no token by implied launch value;
// live-token protocols are shown separately as the market's own reference.
(function () {
  'use strict';
  var D = window.RADAR;
  var app = document.getElementById('app');
  var state = { segment: 'all', category: '', chain: '', query: '', sort: 'rank', shown: 50, selected: null };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(v) {
    if (v >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'B';
    if (v >= 1e6) return '$' + (v / 1e6).toFixed(v >= 1e8 ? 0 : 1) + 'M';
    if (v >= 1e3) return '$' + (v / 1e3).toFixed(0) + 'K';
    return '$' + Math.round(v);
  }
  function pct(v) {
    if (v === null || v === undefined) return '<span class="flat">—</span>';
    var cls = v > 0.05 ? 'up' : v < -0.05 ? 'down' : 'flat';
    var sign = v > 0 ? '+' : '';
    return '<span class="' + cls + '">' + sign + v.toFixed(1) + '%</span>';
  }
  function ageText(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 730) return (days / 365).toFixed(1) + ' yrs';
    if (days >= 60) return Math.round(days / 30.4) + ' mo';
    return days + ' days';
  }

  var categories = [], chains = [];
  D.rows.forEach(function (r) {
    if (r.category && categories.indexOf(r.category) < 0) categories.push(r.category);
    r.chains.forEach(function (c) { if (chains.indexOf(c) < 0) chains.push(c); });
  });
  categories.sort(); chains.sort();

  function filtered() {
    var q = state.query.trim().toLowerCase();
    var rows = D.rows.filter(function (r) {
      if (state.segment === 'watchlist' && !r.watchlist) return false;
      if (state.segment === 'early' && r.watchlist) return false;
      if (state.category && r.category !== state.category) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (q && (r.name + ' ' + r.slug + ' ' + (r.category || '')).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var key = {
      rank: function (a, b) { return a.rank - b.rank; },
      value: function (a, b) { return b.implied_value_usd - a.implied_value_usd; },
      tvl: function (a, b) { return b.tvl_usd - a.tvl_usd; },
      growth: function (a, b) { return (b.change_7d || -999) - (a.change_7d || -999); },
      age: function (a, b) { return (b.age_days || 0) - (a.age_days || 0); },
      confidence: function (a, b) { return b.confidence - a.confidence; }
    }[state.sort];
    return rows.sort(key);
  }

  function rowHtml(r) {
    var tag = r.watchlist
      ? '<span class="tag watch">WATCHLIST</span>'
      : '<span class="tag early">EARLY</span>';
    return '<tr data-slug="' + esc(r.slug) + '" class="' +
      (r.rank <= 3 ? 'top3 ' : '') + (state.selected === r.slug ? 'selected' : '') + '">' +
      '<td class="rank">#' + r.rank + '</td>' +
      '<td><span class="pname">' + esc(r.name) + '</span>' + tag +
      '<div class="pcat">' + esc(r.category || 'Uncategorised') + ' · ' + ageText(r.age_days) + ' with no token recorded</div></td>' +
      '<td><div class="value">' + money(r.implied_value_usd) + '</div>' +
      '<div class="band">' + money(r.value_low_usd) + ' – ' + money(r.value_high_usd) + '</div></td>' +
      '<td class="num">' + money(r.tvl_usd) + '</td>' +
      '<td class="num">' + pct(r.change_7d) + '</td>' +
      '<td class="num hide-sm">' + r.model.category_multiple.toFixed(2) + '×</td>' +
      '<td><div class="conf"><span class="conf-bar"><i style="width:' + r.confidence + '%"></i></span>' + r.confidence + '</div></td>' +
      '<td class="chains hide-sm">' + esc(r.chains.slice(0, 3).join(', ')) +
      (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + '</td></tr>';
  }

  function multChart() {
    var onBoard = {};
    D.rows.forEach(function (r) { if (r.category) onBoard[r.category] = true; });
    var top = D.category_multiples.filter(function (c) { return onBoard[c.category]; }).slice(0, 8);
    var max = top.length ? top[0].multiple : 1;
    return top.map(function (c) {
      return '<div class="mult-row"><span>' + esc(c.category) + ' (' + c.samples + ')</span>' +
        '<span class="mult-bar"><i style="width:' + Math.round(100 * c.multiple / max) + '%"></i></span>' +
        '<span class="mv">' + c.multiple.toFixed(2) + '×</span></div>';
    }).join('');
  }

  function liveHtml() {
    return D.live.slice(0, 10).map(function (r) {
      return '<div class="live-row"><div><span class="ln">' + esc(r.name) + '</span> ' +
        '<span class="lc">' + esc(r.category || '') + '</span></div>' +
        '<div class="lv"><b>' + money(r.mcap_usd) + '</b> mcap · ' + r.mcap_tvl.toFixed(2) +
        '× TVL<br><span class="lc">TVL ' + money(r.tvl_usd) + ' · 7d ' +
        (r.change_7d === null ? '—' : (r.change_7d > 0 ? '+' : '') + r.change_7d.toFixed(1) + '%') +
        '</span></div></div>';
    }).join('');
  }

  function render() {
    var rows = filtered();
    var totalTvl = D.rows.reduce(function (s, r) { return s + r.tvl_usd; }, 0);
    var totalValue = D.rows.reduce(function (s, r) { return s + r.implied_value_usd; }, 0);
    document.getElementById('topMeta').textContent =
      'snapshot ' + D.as_of + ' · model ' + D.model_version + ' · ' + D.universe_size + ' protocols scanned';

    var segBtn = function (id, label) {
      return '<button data-seg="' + id + '" class="' + (state.segment === id ? 'on' : '') + '">' + label + '</button>';
    };
    var opts = function (list, current, allLabel) {
      return '<option value="">' + allLabel + '</option>' + list.map(function (v) {
        return '<option value="' + esc(v) + '"' + (v === current ? ' selected' : '') + '>' + esc(v) + '</option>';
      }).join('');
    };

    app.innerHTML =
      '<section class="hero"><div>' +
      '<h1>Which protocols launch<br>the next <span class="hl">big token?</span></h1>' +
      '<p class="lede">Every protocol in the sealed snapshot that <b>records no token</b> — ' +
      'wrapped, staked and bridged products of tokens that already trade removed — ranked by ' +
      '<b>implied launch value</b>: what the market would plausibly pay if it launched at today\'s scale. ' +
      'Click any row for its value breakdown and a concrete farm plan.</p>' +
      '<div class="kpis">' +
      '<div class="kpi"><div class="v">' + D.board_size + '</div><div class="l">pre-token protocols ranked</div></div>' +
      '<div class="kpi"><div class="v">' + D.watchlist_size + ' / ' + D.watchlist_size + '</div><div class="l">watchlist covered</div></div>' +
      '<div class="kpi"><div class="v">' + money(totalTvl) + '</div><div class="l">combined TVL tracked</div></div>' +
      '<div class="kpi"><div class="v">' + money(totalValue) + '</div><div class="l">combined implied value</div></div>' +
      '</div></div>' +
      '<div class="card"><h2>How the value is derived</h2>' +
      '<p class="sub">Calibrated on the snapshot itself: what the market pays per dollar of TVL ' +
      'for live-token protocols in each category (global median ' + D.global_multiple.toFixed(2) + '×).</p>' +
      '<div class="formula">implied = TVL × category multiple<br>× momentum × maturity × chain breadth</div>' +
      '<div style="height:10px"></div>' + multChart() +
      '<p class="sub" style="margin-top:10px">Momentum is 7-day TVL change, damped. Maturity rewards ' +
      'protocols that ran for years with no token recorded. No name is special-cased.</p></div></section>' +

      '<div class="controls"><div class="seg">' +
      segBtn('all', 'All ' + D.board_size) + segBtn('watchlist', 'Watchlist') + segBtn('early', 'Early radar') +
      '</div>' +
      '<select id="fCategory" aria-label="Category">' + opts(categories, state.category, 'All categories') + '</select>' +
      '<select id="fChain" aria-label="Chain">' + opts(chains, state.chain, 'All chains') + '</select>' +
      '<input type="search" id="fQuery" placeholder="Search protocol…" value="' + esc(state.query) + '">' +
      '<select id="fSort" aria-label="Sort">' +
      [['rank', 'Sort: implied value'], ['tvl', 'Sort: TVL'], ['growth', 'Sort: 7d growth'],
       ['age', 'Sort: longest pre-token'], ['confidence', 'Sort: confidence']]
        .map(function (o) {
          return '<option value="' + o[0] + '"' + (state.sort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
        }).join('') +
      '</select>' +
      '<span class="result-count">' + rows.length + ' protocols' +
      (state.category ? ' in ' + esc(state.category) : '') +
      (state.chain ? ' on ' + esc(state.chain) : '') + '</span></div>' +

      '<div class="table-wrap"><table><thead><tr>' +
      '<th>Rank</th><th>Protocol</th><th>Implied value</th><th>TVL</th><th>7d TVL</th>' +
      '<th class="hide-sm">Cat. multiple</th><th>Confidence</th><th class="hide-sm">Chains</th>' +
      '</tr></thead><tbody>' +
      rows.slice(0, state.shown).map(rowHtml).join('') +
      '</tbody></table>' +
      (rows.length > state.shown
        ? '<button class="show-more" id="showMore">Show all ' + rows.length + ' protocols</button>' : '') +
      '</div>' +

      '<section class="grid2">' +
      '<div class="card"><h2>Already launched: the calibration set</h2>' +
      '<p class="sub">Live-token protocols are never ranked. Their market caps set the category ' +
      'multiples above — the market\'s own price per dollar of TVL.</p>' + liveHtml() + '</div>' +
      '<div class="card method"><h2>Reading this board</h2>' +
      '<p><b>Records no token</b> means the snapshot carries no market cap, CoinGecko id or symbol — ' +
      'not proof that no token exists. A launch is never predicted; the implied value is what a token ' +
      'would be worth <b>if</b> the protocol launched at its current scale.</p>' +
      '<p><b>Watchlist</b> rows are the house floor: at least $' + (D.floor_usd / 1e6) + 'M TVL, no token ' +
      'recorded, not a wrapped or staked product. <b>Early radar</b> rows are the smaller pre-token ' +
      'protocols below that floor — where a launch is usually farmed earliest and cheapest.</p>' +
      '<p><b>Confidence</b> scores the evidence behind a row: scale, age, chain breadth and momentum. ' +
      'The value band widens as confidence falls. Farm plans assume one honest wallet doing real ' +
      'usage; points are never guaranteed, and capital at risk is stated in every step.</p>' +
      '<p>Source: ' + esc(D.source) + '. The snapshot is sealed; figures do not move.</p></div>' +
      '</section>' +
      '<footer>Token Launch Radar · model ' + D.model_version + ' · ' + D.board_size +
      ' pre-token protocols ranked from ' + D.universe_size + ' tracked · implied values are this ' +
      'entry\'s model claim, not a promise that any token will launch.</footer>' +
      '<div class="scrim" id="scrim"></div><aside class="drawer" id="drawer" aria-label="Protocol detail"></aside>';

    app.setAttribute('aria-busy', 'false');
    bind(rows);
    if (state.selected) openDetail(state.selected, false);
  }

  function bind(rows) {
    Array.prototype.forEach.call(document.querySelectorAll('[data-seg]'), function (b) {
      b.addEventListener('click', function () {
        state.segment = b.getAttribute('data-seg'); state.shown = 50; render();
      });
    });
    document.getElementById('fCategory').addEventListener('change', function (e) {
      state.category = e.target.value; state.shown = 50; render();
    });
    document.getElementById('fChain').addEventListener('change', function (e) {
      state.chain = e.target.value; state.shown = 50; render();
    });
    document.getElementById('fSort').addEventListener('change', function (e) {
      state.sort = e.target.value; render();
    });
    var q = document.getElementById('fQuery');
    q.addEventListener('input', function (e) {
      state.query = e.target.value; state.shown = 50;
      var pos = e.target.selectionStart;
      render();
      var nq = document.getElementById('fQuery');
      nq.focus(); nq.setSelectionRange(pos, pos);
    });
    var more = document.getElementById('showMore');
    if (more) more.addEventListener('click', function () { state.shown = rows.length; render(); });
    Array.prototype.forEach.call(document.querySelectorAll('tbody tr'), function (tr) {
      tr.addEventListener('click', function () { openDetail(tr.getAttribute('data-slug'), true); });
    });
    document.getElementById('scrim').addEventListener('click', closeDetail);
  }

  function bdRow(label, mult, max) {
    return '<div class="bd-row"><span>' + label + '</span>' +
      '<span class="bd-bar"><i style="width:' + Math.round(100 * Math.min(mult / max, 1)) + '%"></i></span>' +
      '<span class="bv">' + mult.toFixed(2) + '×</span></div>';
  }

  function openDetail(slug, pushHash) {
    var r = null;
    D.rows.forEach(function (x) { if (x.slug === slug) r = x; });
    if (!r) return;
    state.selected = slug;
    var drawer = document.getElementById('drawer');
    var m = r.model;
    drawer.innerHTML =
      '<button class="close" id="drawerClose" aria-label="Close">×</button>' +
      '<div class="pcat">RANK #' + r.rank + ' OF ' + D.board_size +
      (r.watchlist ? ' · WATCHLIST' : ' · EARLY RADAR') + '</div>' +
      '<h2>' + esc(r.name) + '</h2>' +
      '<div class="dcat">' + esc(r.category || 'Uncategorised') + ' · ' +
      esc(r.chains.join(', ')) + '</div>' +
      '<div class="big-value">' + money(r.implied_value_usd) + '</div>' +
      '<div class="big-band">implied launch value · plausible band ' +
      money(r.value_low_usd) + ' – ' + money(r.value_high_usd) +
      ' · confidence ' + r.confidence + '/100</div>' +
      '<div class="breakdown">' +
      bdRow('TVL base', 1, 1) +
      bdRow('Category multiple (' + m.category_samples + ' live peers)', m.category_multiple, 0.9) +
      bdRow('Momentum (7d TVL)', m.momentum_multiplier, 1.3) +
      bdRow('Maturity (pre-token age)', m.maturity_multiplier, 1) +
      bdRow('Chain breadth (' + r.chains.length + ' chains)', m.breadth_multiplier, 1.2) +
      '</div>' +
      '<div class="facts">' +
      '<div class="fact"><div class="fl">TVL</div><div class="fv">' + money(r.tvl_usd) + '</div></div>' +
      '<div class="fact"><div class="fl">7-day TVL change</div><div class="fv">' +
      (r.change_7d === null ? '—' : (r.change_7d > 0 ? '+' : '') + r.change_7d.toFixed(1) + '%') + '</div></div>' +
      '<div class="fact"><div class="fl">Tracked since</div><div class="fv">' +
      esc(r.listed_at || 'unknown') + '</div></div>' +
      '<div class="fact"><div class="fl">Pre-token age</div><div class="fv">' + ageText(r.age_days) + '</div></div>' +
      '</div>' +
      '<h3>Farm plan</h3><ol class="farm">' +
      r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') +
      '</ol>' +
      '<p class="sub" style="color:var(--muted);font-size:13px;margin-top:16px">' +
      esc(r.name) + ' records no token in the snapshot; that is not proof none exists. ' +
      'Farm with capital you can leave deployed, and claim only from links the protocol itself publishes.</p>';
    drawer.classList.add('open');
    document.getElementById('scrim').classList.add('open');
    document.getElementById('drawerClose').addEventListener('click', closeDetail);
    if (pushHash) history.replaceState(null, '', '#detail=' + slug);
    Array.prototype.forEach.call(document.querySelectorAll('tbody tr'), function (tr) {
      tr.classList.toggle('selected', tr.getAttribute('data-slug') === slug);
    });
  }

  function closeDetail() {
    state.selected = null;
    var drawer = document.getElementById('drawer');
    if (drawer) drawer.classList.remove('open');
    var scrim = document.getElementById('scrim');
    if (scrim) scrim.classList.remove('open');
    history.replaceState(null, '', location.pathname + location.search);
  }

  // Screenshot / deep-link states: #detail=<slug>, #category=<name>,
  // #chain=<name>, #segment=watchlist|early, #q=<text>
  (function fromHash() {
    var h = location.hash.replace(/^#/, '');
    h.split('&').forEach(function (part) {
      var kv = part.split('=');
      if (kv.length < 2) return;
      var k = kv[0], v = decodeURIComponent(kv.slice(1).join('='));
      if (k === 'detail') state.selected = v;
      if (k === 'category') state.category = v;
      if (k === 'chain') state.chain = v;
      if (k === 'segment') state.segment = v;
      if (k === 'q') state.query = v;
    });
  })();

  render();
})();
