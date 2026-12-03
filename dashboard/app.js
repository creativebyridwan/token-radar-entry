// Token Radar dashboard.
//
// The page is static and reads window.BOARD from data.js (no network, no
// imports). The model mirrors below must match lib/model.ts exactly: the
// detail drawer recomputes each protocol's implied value in-page from the
// snapshot's own figures, and the farm plan is generated here from the same
// template the board uses, so the page and the board always agree.

// ---------- formatting ----------

function fmtUsd(n) {
  if (n === null || n === undefined) return '—';
  const abs = Math.abs(n);
  if (abs >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
  if (abs >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
  if (abs >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
  return '$' + Math.round(n);
}

function fmtPct(n) {
  if (n === null || n === undefined) return '—';
  return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
}

// ---------- model mirrors (identical to lib/model.ts) ----------

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function ageDays(listedAt, asOf) {
  if (listedAt === null) return 365;
  const start = Date.parse(listedAt);
  const end = Date.parse(asOf);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 365;
  return Math.max(0, Math.floor((end - start) / 86400000));
}

function growthMultiplier(change) {
  if (change === null || change === undefined || !Number.isFinite(change)) return 1;
  return 1 + 0.6 * (clamp(change, -50, 150) / 100);
}

function maturityMultiplier(listedAt, asOf) {
  const age = ageDays(listedAt, asOf);
  return 0.55 + (0.45 * Math.min(age, 1460)) / 1460;
}

function chainMultiplier(count) {
  return 1 + 0.03 * Math.min(Math.max(count - 1, 0), 6);
}

/** Recompute a board row's implied value in-page from its raw figures. */
function recomputeImplied(row, asOf) {
  const value =
    row.t *
    row.m *
    growthMultiplier(row.g) *
    maturityMultiplier(row.l, asOf) *
    chainMultiplier(row.h.length);
  return Math.max(1, Math.round(value));
}

/** The seven-step farm plan, word for word the template the board uses. */
function farmPlan(name) {
  return [
    `Open a fresh wallet used only for ${name} and fund it with about $150 plus $5 for gas; never reuse a wallet that holds your main funds, and back up the seed phrase on paper before you deposit anything.`,
    `Bridge about $150 into ${name} on its cheapest chain and open a real position, a deposit, a swap, or a liquidity stake, whichever the protocol offers; keep the receipt hash for every transaction you make.`,
    `Return once a week for four weeks and make one genuine qualifying transaction on ${name}, such as a swap, a deposit, or a governance vote; ten minutes a week is enough, and skipping a week weakens the pattern.`,
    `Leave the $150 position untouched for 30 days after your first deposit so the position ages; withdrawing early resets the clock on most airdrop snapshots, so plan the lock-up before you start.`,
    `Cap this farm at $150 and never add more because the price moved; ${name} has no token yet, so the position can fall to zero, and a farm is a lottery ticket, not an investment.`,
    `Log every transaction hash, date, and amount for ${name} in a notes file and screenshot each step; if a claim opens later, this record is the proof you were active before the snapshot.`,
    `Watch ${name} for a token or points announcement; claim promptly when it opens and withdraw the $150 position within a week, or close it after six months with no announcement and move on.`,
  ];
}

// ---------- page ----------

if (typeof document !== 'undefined' && typeof window !== 'undefined') {
  const BOARD = window.BOARD;
  const $ = (id) => document.getElementById(id);
  const state = { tab: 'pre', q: '', cat: '', chain: '', sort: 'value', watch: false };

  function chainNames(row) {
    return row.h.map((i) => BOARD.chains[i]).filter(Boolean);
  }

  function visibleRows() {
    const q = state.q.trim().toLowerCase();
    const list = state.tab === 'pre' ? BOARD.rows : BOARD.calibration;
    let out = list.filter((row) => {
      if (state.tab === 'pre' && state.watch && !row.w) return false;
      if (state.cat && row.c !== state.cat) return false;
      if (state.chain && !chainNames(row).includes(state.chain)) return false;
      if (q && !(row.n.toLowerCase().includes(q) || row.s.toLowerCase().includes(q))) return false;
      return true;
    });
    const by = state.sort;
    out = [...out].sort((a, b) => {
      if (by === 'tvl') return b.t - a.t;
      if (by === 'name') return a.n < b.n ? -1 : 1;
      if (by === 'growth') return (b.g ?? 0) - (a.g ?? 0);
      if (state.tab === 'live') return (b.mc ?? 0) - (a.mc ?? 0);
      return b.v - a.v;
    });
    return out;
  }

  function renderHead() {
    const live = state.tab === 'live';
    document.querySelector('.board thead tr').innerHTML = live
      ? '<th class="num">#</th><th>Protocol</th><th>Category</th><th>Chains</th><th class="num">TVL</th><th class="num">Mcap</th><th class="num">Mcap / TVL</th>'
      : '<th class="num">#</th><th>Protocol</th><th>Category</th><th>Chains</th><th class="num">TVL</th><th class="num">7d</th><th class="num">Implied value</th>';
  }

  function render() {
    renderHead();
    const rows = visibleRows();
    const body = $('board');
    body.innerHTML = '';
    rows.forEach((row, i) => {
      const tr = document.createElement('tr');
      tr.dataset.slug = row.s;
      const chains = chainNames(row).slice(0, 4).map((c) => `<span class="chip">${c}</span>`).join('') +
        (chainNames(row).length > 4 ? `<span class="chip">+${chainNames(row).length - 4}</span>` : '');
      const last = state.tab === 'live'
        ? `<td class="num">${fmtUsd(row.mc)}</td><td class="num">${row.ra === null ? '—' : row.ra.toFixed(3)}</td>`
        : `<td class="num ${row.g === null ? '' : row.g >= 0 ? 'up' : 'down'}">${fmtPct(row.g)}</td><td class="num"><strong>${fmtUsd(row.v)}</strong></td>`;
      tr.innerHTML =
        `<td class="num">${state.tab === 'live' ? i + 1 : row.r}</td>` +
        `<td><span class="pname">${row.w ? '<span class="star">★</span> ' : ''}${row.n}</span><br><span class="psub">${row.s}</span></td>` +
        `<td>${row.c ?? '—'}</td><td>${chains}</td>` +
        `<td class="num">${fmtUsd(row.t)}</td>` + last;
      tr.addEventListener('click', () => openDrawer(row));
      body.appendChild(tr);
    });
    $('empty').hidden = rows.length > 0;
    $('count').textContent = `${rows.length} protocol${rows.length === 1 ? '' : 's'} · snapshot ${BOARD.asOf} · floor $${(BOARD.floorUsd / 1e6).toFixed(0)}M TVL`;
  }

  function openDrawer(row) {
    const live = state.tab === 'live';
    $('d-name').textContent = row.n;
    $('d-sub').textContent = `${row.s} · ${row.c ?? 'no category'} · ${chainNames(row).join(', ') || 'no chain'}`;
    const stats = live
      ? [['TVL', fmtUsd(row.t)], ['Market cap', fmtUsd(row.mc)], ['Ticker', row.sy ?? '—'], ['Mcap / TVL', row.ra === null ? '—' : row.ra.toFixed(3)],
         ['Chains', String(chainNames(row).length)], ['Category multiple', row.c && BOARD.multiples[row.c] !== undefined ? BOARD.multiples[row.c].toFixed(3) : '—']]
      : [['Implied value', fmtUsd(row.v)], ['TVL', fmtUsd(row.t)], ['7-day change', fmtPct(row.g)],
         ['Tracked since', row.l ?? 'unknown'], ['Chains', String(chainNames(row).length)],
         ['Category multiple', row.m.toFixed(3)], ['Watchlist', row.w ? 'yes' : 'no']];
    $('d-stats').innerHTML = stats.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
    if (live) {
      $('d-breakdown').textContent = 'This protocol already trades, so it carries no implied launch value. It is shown as a calibration comparable: its market-cap/TVL is one of the ratios the category multiples are built from.';
      $('d-recompute').textContent = '';
    } else {
      const g = growthMultiplier(row.g);
      const m = maturityMultiplier(row.l, BOARD.asOf);
      const ch = chainMultiplier(row.h.length);
      $('d-breakdown').textContent =
        `${fmtUsd(row.t)} × ${row.m.toFixed(4)} (category) × ${g.toFixed(4)} (growth) × ${m.toFixed(4)} (maturity) × ${ch.toFixed(2)} (chains) = ${fmtUsd(row.v)}`;
      const again = recomputeImplied(row, BOARD.asOf);
      const ok = again === row.v;
      $('d-recompute').textContent = ok
        ? `Recomputed in-page: ${fmtUsd(again)} — matches the board.`
        : `Recomputed in-page: ${fmtUsd(again)} — DOES NOT match the board (${fmtUsd(row.v)}).`;
      $('d-recompute').className = 'd-recompute ' + (ok ? 'ok' : 'bad');
    }
    $('d-steps').innerHTML = farmPlan(row.n).map((s) => `<li>${s}</li>`).join('');
    $('drawer').hidden = false;
    document.querySelectorAll('#board tr').forEach((tr) => tr.classList.toggle('sel', tr.dataset.slug === row.s));
  }

  function closeDrawer() {
    $('drawer').hidden = true;
    if (window.location.hash.startsWith('#p=')) history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function fillSelects() {
    const cat = $('cat');
    BOARD.categories.forEach((c) => {
      const o = document.createElement('option');
      o.value = c; o.textContent = c; cat.appendChild(o);
    });
    const ch = $('chain');
    BOARD.chains.forEach((c) => {
      const o = document.createElement('option');
      o.value = c; o.textContent = c; ch.appendChild(o);
    });
  }

  function applyHash() {
    const hash = window.location.hash.slice(1);
    const params = new URLSearchParams(hash);
    if (params.get('tab') === 'live') setTab('live');
    if (params.get('category')) {
      state.cat = params.get('category');
      $('cat').value = state.cat;
    }
    if (params.get('p')) {
      const row = BOARD.rows.find((r) => r.s === params.get('p'));
      if (row) openDrawer(row);
    }
    if (hash === 'verify') runVerify();
    render();
  }

  function setTab(tab) {
    state.tab = tab;
    $('tab-pre').classList.toggle('on', tab === 'pre');
    $('tab-live').classList.toggle('on', tab === 'live');
    $('watch').closest('.watch').style.display = tab === 'pre' ? '' : 'none';
  }

  function runVerify() {
    let bad = 0;
    for (const row of BOARD.rows) {
      if (recomputeImplied(row, BOARD.asOf) !== row.v) bad++;
    }
    const el = $('verify');
    el.hidden = false;
    el.textContent = bad === 0
      ? `VERIFY RECOMPUTE ${BOARD.rows.length}/${BOARD.rows.length} MATCH`
      : `VERIFY RECOMPUTE ${BOARD.rows.length - bad}/${BOARD.rows.length} MATCH, ${bad} MISMATCH`;
  }

  $('asof').textContent = BOARD.asOf;
  fillSelects();
  $('q').addEventListener('input', (e) => { state.q = e.target.value; render(); });
  $('cat').addEventListener('change', (e) => { state.cat = e.target.value; render(); });
  $('chain').addEventListener('change', (e) => { state.chain = e.target.value; render(); });
  $('sort').addEventListener('change', (e) => { state.sort = e.target.value; render(); });
  $('watch').addEventListener('change', (e) => { state.watch = e.target.checked; render(); });
  $('tab-pre').addEventListener('click', () => { setTab('pre'); render(); });
  $('tab-live').addEventListener('click', () => { setTab('live'); render(); });
  $('drawer-close').addEventListener('click', closeDrawer);
  window.addEventListener('hashchange', applyHash);
  applyHash();
}
