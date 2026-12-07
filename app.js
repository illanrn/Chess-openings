/* Opening Trends. Chart colours: edit PAL below. Everything runs in the browser; games are cached in IndexedDB. */
// -----------------------------------------------------------------------------
// Shared state and game-data helpers
// -----------------------------------------------------------------------------
// One normalized game object is used for both Lichess and Chess.com. The extra
// fields in `x` hold provider-specific metadata such as ratings and time control.
const PAL = ['#3b6fd4', '#e07b39', '#2a9d8f', '#c94f7c', '#8e6bbf', '#d4a72c', '#5aa0d6', '#7a9a3a', '#b5523b', '#4c8c6a', '#9a6fb0', '#cf6b6b', '#6b8fa3', '#a3883b', '#5d6bb3', '#c47f9a', '#4fa89a'];
Chart.defaults.animation = false;
Chart.defaults.transitions.active.animation.duration = 0;
let games = [], chart = null;
const sel = new Set(), seen = new Set();
const setStatus = t => $('status').textContent = t;
const acct = () => ({ src: $('site').value, user: $('user').value.trim().toLowerCase() });
// lichess keys stay "user:id" (compatible with the older cache); chess.com keys are "cc:user:id"
const mkGame = (src, user, id, t, color, name, moves, res, speed, rated, x = {}) => ({ key: (src === 'lichess' ? '' : 'cc:') + user + ':' + id, src, user, id, t, color, name: name || 'Unknown', moves, res, speed, rated, ...x });
const cut = m => m.split(' ').slice(0, 24).join(' ');
const cl = s => s.replace(/\{[^}]*\}/g, '').replace(/\$\d+/g, '').replace(/\d+\.+/g, '').replace(/[!?]+/g, '').replace(/1-0|0-1|1\/2-1\/2|\*/g, '').trim().split(/\s+/).filter(Boolean);
const cm = s => cut(cl(s).join(' '));
const pc = s => cl(s).length; // number of half-moves in the whole game
// Result codes used throughout the app: w = win, l = loss, d = draw.
const endL = s => s === 'mate' ? 'mate' : s === 'resign' ? 'resign' : s === 'stalemate' ? 'stalemate' : s === 'draw' ? 'draw' : (s === 'outoftime' || s === 'timeout') ? 'time' : 'other';
const endC = (a, b) => { const r = [a, b]; return r.includes('checkmated') ? 'mate' : r.includes('resigned') ? 'resign' : (r.includes('timeout') || r.includes('abandoned')) ? 'time' : r.includes('stalemate') ? 'stalemate' : r.some(x => ['agreed', 'repetition', 'insufficient', '50move', 'timevsinsufficient'].includes(x)) ? 'draw' : 'other'; };
const maxT = a => a.reduce((m, g) => g.t > m ? g.t : m, 0);
async function merge(arr) { await dbPut(arr); const m = new Map(games.map(g => [g.key, g])); arr.forEach(g => m.set(g.key, g)); games = [...m.values()]; }
// Build the account checkboxes from the accounts currently present in the cache.
// Newly discovered accounts are selected automatically the first time they appear.
function chips() {
    const c = {};
    games.forEach(g => { const k = g.src + ':' + g.user; c[k] = (c[k] || 0) + 1; if (!seen.has(k)) {
        seen.add(k);
        sel.add(k);
    } });
    const html = Object.entries(c).map(([k, n]) => `<label style="flex-direction:row;align-items:center;gap:5px;color:var(--fg);font-size:13px"><input type="checkbox" data-k="${k}" ${sel.has(k) ? 'checked' : ''}>${k.replace(':', ' · ')} (${n})</label>`).join('');
    ['accts', 'raccts'].forEach(id => { $(id).innerHTML = html; $(id).querySelectorAll('input').forEach(i => i.onchange = () => { i.checked ? sel.add(i.dataset.k) : sel.delete(i.dataset.k); chips(); render(); }); });
}
// Update which parts of the page are visible, refresh account filters, and redraw.
function show() {
    const on = games.length > 0;
    ['controls', 'tabs', 'chartcard', 'tablecard'].forEach(i => $(i).classList.toggle('hide', !on));
    if (!on)
        $('acctcard').classList.add('hide');
    chips();
    const miss = games.filter(g => !g.opp || g.tc === undefined || g.pl === undefined).length;
    $('notice').textContent = miss ? `${miss} cached games lack newer data (ratings, opponents, time controls, move counts) (older cache). Tick "full re-sync" and sync those accounts once to fill it in.` : '';
    if (on)
        render();
    else if (chart)
        chart.destroy();
}
// ---------- Lichess sync (newest first; saved only after a complete fetch) ----------
// Fetch a user's standard Lichess games as a streaming NDJSON response.
// Incremental sync starts after the newest cached game; full sync starts at the beginning.
async function syncLichess(user) {
    const mine = games.filter(g => g.src === 'lichess' && g.user === user), since = mine.length && !$('full').checked ? maxT(mine) + 1 : 0;
    setStatus(`Lichess ${user}: ${mine.length} cached, fetching newer games…`);
    const headers = { Accept: 'application/x-ndjson' }, tok = $('token').value.trim();
    if (tok)
        headers.Authorization = 'Bearer ' + tok;
    let url = `https://lichess.org/api/games/user/${encodeURIComponent(user)}?opening=true&moves=true&tags=false&clocks=false&evals=false&since=${since}`;
    if ($('max').value)
        url += '&max=' + $('max').value;
    const res = await fetch(url, { headers });
    if (res.status === 404)
        throw new Error('Lichess user not found');
    if (res.status === 429)
        throw new Error('Lichess rate limit. Wait a minute or add an API token.');
    if (!res.ok)
        throw new Error('Lichess HTTP ' + res.status);
    const reader = res.body.getReader(), dec = new TextDecoder(), fresh = [];
    let buf = '';
    const handle = line => {
        if (!line.trim())
            return;
        const g = JSON.parse(line);
        if (g.status === 'aborted' || g.status === 'noStart')
            return;
        if (!g.opening || g.variant !== 'standard')
            return;
        const color = g.players.white.user?.name?.toLowerCase() === user ? 'white' : 'black';
        const me = g.players[color], op = g.players[color === 'white' ? 'black' : 'white'];
        fresh.push(mkGame('lichess', user, g.id, g.createdAt, color, g.opening.name, cut(g.moves || ''), !g.winner ? 'd' : g.winner === color ? 'w' : 'l', g.speed, g.rated, { r: me.rating || 0, or: op.rating || 0, opp: op.user?.name || (op.aiLevel ? 'Stockfish AI' : 'Anonymous'), ot: op.user?.title || '', tc: g.clock ? g.clock.initial + '+' + g.clock.increment : '', dur: g.clock && g.lastMoveAt ? okDur((g.lastMoveAt - g.createdAt) / 1000) : undefined, pl: (g.moves || '').split(' ').filter(Boolean).length, end: endL(g.status) }));
    };
    for (;;) {
        const { done, value } = await reader.read();
        if (done)
            break;
        buf += dec.decode(value, { stream: true });
        const ls = buf.split('\n');
        buf = ls.pop();
        ls.forEach(handle);
        setStatus(`Lichess ${user}: fetched ${fresh.length} new games…`);
    }
    handle(buf);
    await merge(fresh);
    return fresh.length;
}

// ---------- Chess.com sync (monthly archives, oldest first, saved per month) ----------
// Chess.com exposes games in monthly archives. Each month is saved as it is fetched,
// so a rate-limit or network error does not discard earlier months in the same run.
async function syncChesscom(user) {
    const r = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(user)}/games/archives`);
    if (r.status === 404)
        throw new Error('Chess.com user not found');
    if (!r.ok)
        throw new Error('Chess.com HTTP ' + r.status);
    let urls = (await r.json()).archives || [];
    const mine = games.filter(g => g.src === 'chesscom' && g.user === user);
    if (mine.length && !$('full').checked) {
        const d = new Date(maxT(mine)), ym = d.getUTCFullYear() * 100 + d.getUTCMonth() + 1;
        urls = urls.filter(u => { const p = u.split('/'); return +p[p.length - 2] * 100 + +p[p.length - 1] >= ym; });
    }
    let n = 0;
    for (const [i, u] of urls.entries()) {
        setStatus(`Chess.com ${user}: month ${i + 1}/${urls.length}…`);
        const mr = await fetch(u);
        if (mr.status === 429)
            throw new Error('Chess.com rate limit. Try again shortly; months already fetched are saved.');
        if (!mr.ok)
            throw new Error('Chess.com HTTP ' + mr.status);
        const out = [];
        for (const g of (await mr.json()).games || []) {
            if (g.rules !== 'chess')
                continue;
            const white = g.white.username.toLowerCase() === user, me = white ? g.white : g.black, op = white ? g.black : g.white, pgn = g.pgn || '';
            const tag = k => (pgn.match(new RegExp('\\[' + k + ' "([^"]*)"')) || [])[1];
            let name = (tag('ECOUrl') || g.eco || '').split('/').pop().split('?')[0].replace(/-/g, ' ').replace(/\s+\d+\.+.*$/, '').trim() || tag('ECO');
            const moves = cm(pgn.slice(pgn.indexOf('\n\n') + 2));
            out.push(mkGame('chesscom', user, (g.url || '').split('/').pop() || g.end_time, g.end_time * 1000, white ? 'white' : 'black', name, moves, me.result === 'win' ? 'w' : op.result === 'win' ? 'l' : 'd', g.time_class === 'daily' ? 'correspondence' : g.time_class, !!g.rated, { r: me.rating || 0, or: op.rating || 0, opp: op.username, ot: '', tc: normTc(g.time_control), u: g.url || '', dur: g.time_class === 'daily' ? undefined : okDur(g.end_time - pgnStart(tag('UTCDate'), tag('UTCTime')) / 1000), pl: pc(pgn.slice(pgn.indexOf('\n\n') + 2)), end: endC(me.result, op.result) }));
        }
        await merge(out);
        n += out.length;
    }
    return n;
}

const syncOne = (src, user) => src === 'lichess' ? syncLichess(user) : syncChesscom(user);

// Sync the account selected in the account form.
$('go').onclick = async () => {
    const { src, user } = acct();
    if (!user)
        return setStatus('Enter a username.');
    $('go').disabled = true;
    try {
        const n = await syncOne(src, user);
        setStatus(`${src} · ${user}: ${n} games fetched/updated. ${games.length} total cached.`);
    }
    catch (e) {
        setStatus('Error: ' + e.message);
    }
    $('go').disabled = false;
    $('full').checked = false;
    show();
};

// Refresh every account already represented in the local game cache.
$('all').onclick = async () => {
    const list = [...new Set(games.map(g => g.src + ':' + g.user))], errs = [];
    if (!list.length)
        return setStatus('No accounts yet.');
    $('all').disabled = true;
    for (const k of list) {
        const [src, user] = k.split(':');
        try {
            await syncOne(src, user);
        }
        catch (e) {
            errs.push(k + ': ' + e.message);
        }
    }
    setStatus(errs.length ? 'Errors: ' + errs.join(' | ') : `Synced ${list.length} accounts. ${games.length} games cached.`);
    $('all').disabled = false;
    $('full').checked = false;
    show();
};

// ---------- Lichess PGN import ----------
// Import a Lichess PGN file, keeping only standard games played by the selected user.
$('pgn').onchange = async (e) => {
    const f = e.target.files[0], { src, user } = acct();
    e.target.value = '';
    if (!f)
        return;
    if (src !== 'lichess' || !user)
        return setStatus('Choose Lichess and enter your username first (PGN import is Lichess only; Chess.com syncs through its API).');
    setStatus('Parsing PGN…');
    try {
        const text = (await f.text()).replace(/\r/g, ''), out = [];
        for (const chunk of text.split(/\n\n(?=\[Event )/)) {
            const tag = k => (chunk.match(new RegExp('\\[' + k + ' "([^"]*)"')) || [])[1];
            const v = tag('Variant');
            if (v && v !== 'Standard')
                continue;
            const W = (tag('White') || '').toLowerCase(), B = (tag('Black') || '').toLowerCase();
            if (W !== user && B !== user)
                continue;
            const color = W === user ? 'white' : 'black', r = tag('Result');
            const res = r === '1/2-1/2' ? 'd' : (r === '1-0' || r === '0-1') ? ((r === '1-0') === (color === 'white') ? 'w' : 'l') : 'd';
            const [Y, M, D] = (tag('UTCDate') || tag('Date') || '').split('.').map(Number), [h, m, sec] = (tag('UTCTime') || '0:0:0').split(':').map(Number);
            const t = Date.UTC(Y, M - 1, D, h, m, sec);
            if (isNaN(t))
                continue;
            const ev = tag('Event') || '', sp = (ev.match(/ultrabullet|bullet|blitz|rapid|classical|correspondence/i) || ['unknown'])[0];
            out.push(mkGame('lichess', user, (tag('Site') || '').split('/').pop() || ('pgn' + t), t, color, tag('Opening'), cm(chunk.slice(chunk.indexOf('\n\n') + 2)), res, sp === 'ultrabullet' ? 'ultraBullet' : sp.toLowerCase(), /^Rated/i.test(ev), { r: +tag(color === 'white' ? 'WhiteElo' : 'BlackElo') || 0, or: +tag(color === 'white' ? 'BlackElo' : 'WhiteElo') || 0, opp: tag(color === 'white' ? 'Black' : 'White') || '?', ot: tag(color === 'white' ? 'BlackTitle' : 'WhiteTitle') || '', tc: normTc(tag('TimeControl')), pl: pc(chunk.slice(chunk.indexOf('\n\n') + 2)), end: (() => { const t = tag('Termination') || '', b = cl(chunk.slice(chunk.indexOf('\n\n') + 2)); return /time|aband/i.test(t) ? 'time' : (b.length && b[b.length - 1].endsWith('#')) ? 'mate' : res === 'd' ? 'draw' : 'resign'; })() }));
        }
        await merge(out);
        setStatus(`Imported ${out.length} games. ${games.length} total cached. Press "Add / sync account" to fetch anything newer.`);
        show();
    }
    catch (err) {
        setStatus('PGN error: ' + err.message);
    }
};


// Delete the selected account's games and tournament records from IndexedDB.
$('clr').onclick = async () => {
    const { src, user } = acct(), k = src + ':' + user, del = games.filter(g => g.src === src && g.user === user);
    if (!user)
        return;
    if (!del.length)
        return setStatus('No cached games for ' + k);
    if (!confirm(`Delete ${del.length} cached games for ${k}?`))
        return;
    await dbDel(del.map(g => g.key));
    await dbDelT(tItems.filter(t => t.src === src && t.user === user).map(t => t.key));
    await tReload();
    games = games.filter(g => !del.includes(g));
    sel.delete(k);
    seen.delete(k);
    setStatus('Removed ' + k);
    show();
};


// ---------- Backup export / import (JSON, all accounts) ----------
// Export all cached games and tournaments as one portable JSON backup.
$('exp').onclick = () => {
    if (!games.length)
        return setStatus('Nothing to export yet.');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ v: 2, games, tourneys: tItems })], { type: 'application/json' }));
    a.download = 'opening-trends-backup-' + new Date().toISOString().slice(0, 10) + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    setStatus(`Exported ${games.length} games.`);
};


// Import one or more JSON backups. Existing game keys are updated rather than duplicated.
$('imp').onchange = async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    let n = 0;
    try {
        for (const f of files) {
            const d = JSON.parse(await f.text()), arr = Array.isArray(d) ? d : d.games;
            const ok = (arr || []).filter(g => g && g.key && g.user && g.t && typeof g.moves === 'string').map(g => ({ ...g, src: g.src || 'lichess' }));
            await merge(ok);
            n += ok.length;
            if (d.tourneys && d.tourneys.length) {
                await dbPutT(d.tourneys);
                await tReload();
            }
        }
        setStatus(`Imported ${n} games from ${files.length} file(s). ${games.length} total cached.`);
        show();
    }
    catch (err) {
        setStatus('Backup import error: ' + err.message);
    }
};


['date', 'from', 'to', 'speed', 'color', 'rated', 'group', 'plies', 'period', 'mode', 'topn', 'amode', 'rscale', 'ragg', 'radj', 'hcolor', 'tcmode', 'ca0', 'ca1', 'cb0', 'cb1'].forEach(i => $(i).onchange = render);


// ---------- Charting ----------
// Convert a timestamp into the label used by the charts (year, quarter, or month).
function pkey(t, p) {
    const d = new Date(t), y = d.getFullYear(), m = d.getMonth();
    return p === 'year' ? '' + y : p === 'quarter' ? y + '-Q' + (Math.floor(m / 3) + 1) : y + '-' + String(m + 1).padStart(2, '0');
}

// Return every chart period between two timestamps, including empty periods.
function periodRange(a, b, p) {
    const out = [], d = new Date(a);
    d.setDate(1);
    while (d <= new Date(b)) {
        const k = pkey(d.getTime(), p);
        if (!out.includes(k))
            out.push(k);
        d.setMonth(d.getMonth() + 1);
    }
    const l = pkey(b, p);
    if (!out.includes(l))
        out.push(l);
    return out;
}

// A move-sequence key groups games that begin with the same first `n` half-moves.
const seq = (m, n) => m.split(' ').slice(0, n).map((x, i) => i % 2 ? x : (i / 2 + 1) + '.' + x).join(' ');

// ---------- Tabs, ratings, activity heatmap, opponents ----------
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.dataset.t === b.dataset.t));
    document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('p', x === b));
    render();
});

// Refresh the secondary views whenever the main game filters change.
function extras(G, periods, idx, p, GR, GN, kf) { ratings(GR, p); tcmix(GR, p); heat(G); opponents(G); compareTab(GN, kf); tournTab(); }
let chart3 = null;
const rsp = new Set();
let rspInit = false;
// Universal rating converter, ChessDojo / NoseKnowsAll, Sept 2024 (Lichess classical, Chess.com rapid, FIDE standard)
// columns: cohort, Chess.com, Lichess, FIDE
const CT = [[300, 550, 1250, null], [400, 650, 1310, null], [500, 750, 1370, null], [600, 850, 1435, null], [700, 950, 1500, null], [800, 1050, 1550, null], [900, 1150, 1600, 1400], [1000, 1250, 1665, 1450], [1100, 1350, 1730, 1500], [1200, 1450, 1795, 1550], [1300, 1550, 1850, 1600], [1400, 1650, 1910, 1650], [1500, 1750, 1970, 1700], [1600, 1850, 2030, 1750], [1700, 1950, 2090, 1800], [1800, 2050, 2150, 1850], [1900, 2165, 2225, 1910], [2000, 2275, 2310, 2000], [2100, 2360, 2370, 2100], [2200, 2425, 2410, 2200], [2300, 2485, 2440, 2300], [2400, 2550, 2470, 2400]];
const CI = { cohort: 0, chesscom: 1, lichess: 2, fide: 3 };
// Estimate an equivalent rating on another platform using linear interpolation
// between the reference points in `CT`. Returns null where no estimate is available.
function conv(x, from, to) {
    if (from === to)
        return x;
    const a = CI[from], b = CI[to], pts = CT.filter(r => r[a] != null && r[b] != null);
    if (to === 'fide' && x < pts[0][a])
        return null;
    let i = pts.findIndex(r => r[a] > x);
    if (i < 1)
        i = i < 0 ? pts.length - 1 : 1;
    const p0 = pts[i - 1], p1 = pts[i];
    return p0[b] + (x - p0[a]) * (p1[b] - p0[b]) / (p1[a] - p0[a]);
}
const SPEEDS = ['ultraBullet', 'bullet', 'blitz', 'rapid', 'classical', 'correspondence'];

// Plot rating history. Ratings are grouped by account and time control, then
// optionally converted to a common scale so different platforms can be compared.
function ratings(GR, p) {
    if (chart3) {
        chart3.destroy();
        chart3 = null;
    }
    const rg = GR.filter(g => g.r > 0), cnt = {};
    rg.forEach(g => cnt[g.speed] = (cnt[g.speed] || 0) + 1);
    if (!rspInit && Object.keys(cnt).length) {
        rspInit = true;
        rsp.add(Object.entries(cnt).sort((a, b) => b[1] - a[1])[0][0]);
    }
    $('rspeeds').innerHTML = SPEEDS.filter(x => cnt[x]).map(x => `<label style="flex-direction:row;align-items:center;gap:5px;color:var(--fg);font-size:13px"><input type="checkbox" data-s="${x}" ${rsp.has(x) ? 'checked' : ''}>${x} (${cnt[x]})</label>`).join('');
    $('rspeeds').querySelectorAll('input').forEach(i => i.onchange = () => { i.checked ? rsp.add(i.dataset.s) : rsp.delete(i.dataset.s); render(); });
    const R = rg.filter(g => rsp.has(g.speed)).sort((a, b) => a.t - b.t);
    const scale = $('rscale').value, agg = $('ragg').value === 'all', adj = +$('radj').value || 0, sc = agg && scale === 'recorded' ? 'lichess' : scale;
    $('rnote').textContent = !rg.length ? (GR.length ? 'No rating data cached yet. Tick "full re-sync" and sync your accounts once.' : '') : !R.length ? 'Pick at least one time control.' :
        (agg && scale === 'recorded' ? 'Combined lines need a common scale, so the Lichess scale is used. ' : '') + (sc === 'recorded' ? '' : 'Conversion uses the ChessDojo universal rating converter (Sept 2024), built from Lichess classical and Chess.com rapid ratings, so other time controls are rough. FIDE is blank below about 1600 Lichess / 1150 Chess.com and unreliable above about 2300 online. Combined lines average each account\'s end-of-period rating.');
    if (!R.length)
        return;
    const periods = periodRange(R[0].t, R[R.length - 1].t, p), idx = Object.fromEntries(periods.map((k, i) => [k, i]));
    const S = {};
    R.forEach(g => {
        const a = accKey(g), k = agg ? g.speed : a + '|' + g.speed, o = S[k] ??= { speed: g.speed, acc: a, per: {} };
        (o.per[a] ??= new Array(periods.length).fill(null))[idx[pkey(g.t, p)]] = g.r;
    });
    const multi = rsp.size > 1, cs = getComputedStyle(document.body);
    const ds = Object.values(S).map(s => ({ label: (agg ? 'All accounts' : s.acc.replace(':', ' · ')) + (multi ? ' · ' + s.speed : ''),
        data: periods.map((_, j) => {
            const v = Object.entries(s.per).map(([a, arr]) => { const src = a.split(':')[0]; return arr[j] == null ? null : conv(arr[j], src, sc === 'recorded' ? src : sc); }).filter(x => x != null);
            return v.length ? Math.round(v.reduce((x, y) => x + y, 0) / v.length) + adj : null;
        }) })).sort((a, b) => a.label < b.label ? -1 : 1).map((d, i) => ({ ...d, borderColor: PAL[i % 17], backgroundColor: PAL[i % 17], spanGaps: true, tension: .15, borderWidth: 2, pointRadius: periods.length > 60 ? 0 : 2 }));
    const ttl = { recorded: 'rating (end of period)', lichess: 'Lichess-scale rating', chesscom: 'Chess.com-scale rating', fide: 'estimated FIDE' }[sc];
    chart3 = new Chart($('chart3'), { type: 'line', data: { labels: periods, datasets: ds },
        options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, scales: { y: { title: { display: true, text: ttl }, grid: { color: cs.getPropertyValue('--bd') } }, x: { grid: { display: false } } }, plugins: { legend: { position: 'bottom' } } } });
}

// Draw two activity heatmaps: weekday/hour and calendar-day activity.
// Cell colour can represent game volume, account, or results.
function heat(G) {
    const mode = $('hcolor').value; // intensity | account | score: applies to BOTH graphics
    if (!G.length) {
        $('heat').innerHTML = '<div class="sub">No games match the filters.</div>';
        return;
    }
    const keys = [...new Set(games.map(accKey))].sort(), col = k => PAL[keys.indexOf(k) % 17], used = [...new Set(G.map(accKey))].sort();
    const mk = () => ({ n: 0, w: 0, a: {} }), cell = Array.from({ length: 7 }, () => Array.from({ length: 24 }, mk)), day = {}, yc = {};
    const bump = (o, g) => { o.n++; o.w += g.res === 'w' ? 1 : g.res === 'd' ? .5 : 0; const a = accKey(g); o.a[a] = (o.a[a] || 0) + 1; };
    G.forEach(g => { const d = new Date(g.t); bump(cell[(d.getDay() + 6) % 7][d.getHours()], g); bump(day[dkey(d)] ??= mk(), g); yc[d.getFullYear()] = (yc[d.getFullYear()] || 0) + 1; });
    const mx = Math.max(1, ...cell.flat().map(o => o.n)), dm = Math.max(1, ...Object.values(day).map(o => o.n));
    const paint = (o, m) => {
        const x = Math.round(25 + 75 * Math.sqrt(o.n / m));
        if (mode === 'score')
            return `hsl(${Math.round(120 * o.w / o.n)} 60% 45% / ${Math.min(1, .35 + .12 * o.n).toFixed(2)})`;
        if (mode === 'account') {
            const e = Object.entries(o.a).sort();
            if (e.length === 1)
                return `color-mix(in srgb,${col(e[0][0])} ${x}%,transparent)`;
            let acc = 0;
            return 'linear-gradient(90deg,' + e.map(([k, v]) => { const a = acc / o.n * 100; acc += v; return `color-mix(in srgb,${col(k)} ${x}%,transparent) ${a.toFixed(1)}% ${(acc / o.n * 100).toFixed(1)}%`; }).join(',') + ')';
        }
        return `color-mix(in srgb,var(--ac) ${x}%,transparent)`;
    };
    const tip = o => `${o.n} games, score ${Math.round(100 * o.w / o.n)}%` + (mode === 'account' ? ' (' + Object.entries(o.a).sort().map(([k, v]) => k.replace(':', ' · ') + ' ' + v).join(', ') + ')' : '');
    let h = '';
    // Fixed-height slot for the legend / hint, so switching views does not push the heatmaps up or down.
    const note = mode === 'account' && used.length > 1 ? used.map(k => `<span style="font-size:13px"><span class="sw" style="background:${col(k)}"></span>${k.replace(':', ' · ')}</span>`).join('') + '<span class="sub" style="margin:0">(a cell shared by several accounts shows each colour)</span>' : mode === 'score' ? '<span class="sub" style="margin:0">Green = winning, red = losing. Faint cells have few games.</span>' : '';
    h += `<div class="hnote">${note}</div>`;
    h += `<h3 class="h" style="margin-top:14px">When you play (weekday × hour)</h3><div class="tw"><table class="hm"><tr><th></th>${[...Array(24).keys()].map(i => `<th>${i}</th>`).join('')}</tr>`;
    for (let r = 0; r < 7; r++) {
        h += `<tr><th>${DAYS[r]}</th>`;
        for (let i = 0; i < 24; i++) {
            const o = cell[r][i];
            h += o.n ? `<td style="background:${paint(o, mx)}" title="${DAYS[r]} ${i}:00, ${tip(o)}">${o.n}</td>` : '<td></td>';
        }
        h += '</tr>';
    }
    h += '</table></div>';
    for (const y of Object.keys(yc).map(Number).sort((a, b) => b - a)) {
        const jan1 = new Date(y, 0, 1), start = new Date(y, 0, 1 - ((jan1.getDay() + 6) % 7)), end = new Date(y, 11, 31), lab = [];
        let cells = '', cnt = 0;
        for (let i = 0;; i++) {
            const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
            if (d > end)
                break;
            cnt++;
            if (d.getFullYear() !== y) {
                cells += '<i style="visibility:hidden"></i>';
                continue;
            }
            if (d.getDate() === 1)
                lab[Math.floor(i / 7)] = MON[d.getMonth()];
            const o = day[dkey(d)];
            cells += o ? `<i title="${d.toDateString()}: ${tip(o)}" style="background:${paint(o, dm)}"></i>` : `<i title="${d.toDateString()}"></i>`;
        }
        const nc = Math.ceil(cnt / 7);
        h += `<h3 class="h" style="margin-top:18px">${y} <span class="sub">(${yc[y]} games)</span></h3><div class="tw"><div style="display:flex;gap:6px"><div class="cald"><span>Mon</span><span></span><span>Wed</span><span></span><span>Fri</span><span></span><span></span></div><div><div class="calm">${Array.from({ length: nc }, (_, i) => `<span>${lab[i] || ''}</span>`).join('')}</div><div class="cal">${cells}</div></div></div></div>`;
    }
    // Keep scroll positions while the content is swapped (the page can shrink for a moment otherwise).
    const box = $('heat'), y0 = window.scrollY, sl = [...box.querySelectorAll('.tw')].map(e => e.scrollLeft);
    box.style.minHeight = box.offsetHeight + 'px';
    box.innerHTML = h;
    box.querySelectorAll('.tw').forEach((e, k) => e.scrollLeft = sl[k] || 0);
    window.scrollTo(0, y0);
    requestAnimationFrame(() => box.style.minHeight = '');
}
let ccT = (() => { try {
    const d = JSON.parse(localStorage.getItem('cct') || 'null');
    return d && Date.now() - d.ts < 6048e5 ? d.map : {};
}

catch {
    return {};
} })(), ccTried = false;

// Load Chess.com titled-player lists once and cache them in localStorage for one week.
async function loadTitled() {
    if (ccTried || Object.keys(ccT).length)
        return;
    ccTried = true;
    $('oppnote').textContent = 'Loading Chess.com titled-player lists…';
    try {
        const map = {};
        for (const t of ['GM', 'WGM', 'IM', 'WIM', 'FM', 'WFM']) {
            const r = await fetch('https://api.chess.com/pub/titled/' + t);
            if (!r.ok)
                continue;
            (await r.json()).players.forEach(u => map[u.toLowerCase()] = t);
        }
        ccT = map;
        try {
            localStorage.setItem('cct', JSON.stringify({ ts: Date.now(), map }));
        }
        catch { }
        $('oppnote').textContent = '';
        render();
    }
    catch (e) {
        $('oppnote').textContent = 'Could not load Chess.com titled lists: ' + e.message;
    }
}

const titleOf = g => g.ot || (g.src === 'chesscom' ? ccT[(g.opp || '').toLowerCase()] || '' : '');
const TR = ['GM', 'WGM', 'IM', 'WIM', 'FM', 'WFM', 'CM', 'WCM', 'NM', 'WNM', 'LM'], tr = t => { const i = TR.indexOf(t); return i < 0 ? 99 : i; };
// Small shared table renderer used by the opponent, time-control, and tournament views.
function T(id, head, rows) {
    const num = head.map(x => x[0] === '#');
    $(id).innerHTML = rows.length ? '<tr>' + head.map((x, i) => `<th class="${num[i] ? 'n' : ''}">${num[i] ? x.slice(1) : x}</th>`).join('') + '</tr>' + rows.map(r => '<tr>' + r.map((x, i) => `<td class="${num[i] ? 'n' : ''}">${x}</td>`).join('') + '</tr>').join('') : '<tr><td class="sub">Nothing here yet (older cached games need a full re-sync).</td></tr>';
}

// Aggregate results against each opponent and populate the opponent-statistics tables.
function opponents(G) {
    if (G.some(g => g.src === 'chesscom'))
        loadTitled();
    const O = {}, wins = [], loss = [], B = [[-1e9, -200, '200+ below you'], [-200, -50, '50–200 below you'], [-50, 50, 'within 50'], [50, 200, '50–200 above you'], [200, 1e9, '200+ above you']].map(b => ({ lo: b[0], hi: b[1], l: b[2], n: 0, s: 0 }));
    G.forEach(g => {
        if (!real(g))
            return;
        const sc = g.res === 'w' ? 1 : g.res === 'd' ? .5 : 0, ti = titleOf(g), k = g.src + ':' + g.opp.toLowerCase();
        const o = O[k] ??= { name: g.opp, src: g.src, ti: '', n: 0, w: 0, d: 0, l: 0, peak: 0, last: 0 };
        if (ti)
            o.ti = ti;
        o.n++;
        o[g.res]++;
        if (g.or > o.peak)
            o.peak = g.or;
        if (g.t > o.last)
            o.last = g.t;
        if (g.or && g.r) {
            const d = g.or - g.r, b = B.find(b => d >= b.lo && d < b.hi);
            b.n++;
            b.s += sc;
            if (g.res === 'w')
                wins.push({ g, d, ti });
            else if (g.res === 'l')
                loss.push({ g, d, ti });
        }
    });
    const all = Object.values(O), sc = o => (o.w + o.d / 2) / o.n, pct = o => Math.round(100 * sc(o)) + '%', wdl = o => `${o.w} / ${o.d} / ${o.l}`, date = t => new Date(t).toISOString().slice(0, 10);
    const badge = t => t ? `<span class="tag title">${esc(t)}</span>` : '';
    T('ttitled', ['Opponent', 'Title', '#Games', '#Score', '#Peak'], all.filter(o => o.ti).sort((a, b) => tr(a.ti) - tr(b.ti) || b.n - a.n || b.peak - a.peak).slice(0, 25).map(o => [oLink(o.name, o.src), badge(o.ti), o.n, pct(o), o.peak || '–']));
    T('ttop', ['Opponent', 'Title', '#Peak', '#Games', '#Score'], all.filter(o => o.peak).sort((a, b) => b.peak - a.peak).slice(0, 15).map(o => [oLink(o.name, o.src), badge(o.ti), o.peak, o.n, pct(o)]));
    T('tmost', ['Opponent', 'Title', '#Games', '#W / D / L', '#Score', 'Last played'], all.filter(o => o.n >= 2).sort((a, b) => b.n - a.n || b.peak - a.peak).slice(0, 20).map(o => [oLink(o.name, o.src), badge(o.ti), o.n, wdl(o), pct(o), date(o.last)]));
    const gl = x => [x.g.src === 'lichess' ? `<a href="https://lichess.org/${x.g.id}" target="_blank" rel="noopener">${date(x.g.t)}</a>` : date(x.g.t), oLink(x.g.opp, x.g.src) + ' ' + badge(x.ti), x.g.or, x.g.r, (x.d > 0 ? '+' : '') + x.d];
    const gh = ['Date', 'Opponent', '#Them', '#You', '#Gap'];
    T('tbest', gh, wins.sort((a, b) => b.d - a.d).slice(0, 10).map(gl));
    T('tworst', gh, loss.sort((a, b) => a.d - b.d).slice(0, 10).map(gl));
    const mh = ['Opponent', '#Games', '#W / D / L', '#Score'], mr = o => [oLink(o.name, o.src), o.n, wdl(o), pct(o)];
    T('tnem', mh, all.filter(o => o.n >= 3 && sc(o) < .5).sort((a, b) => sc(a) - sc(b) || b.n - a.n).slice(0, 10).map(mr));
    T('tvic', mh, all.filter(o => o.n >= 3 && sc(o) > .5).sort((a, b) => sc(b) - sc(a) || b.n - a.n).slice(0, 10).map(mr));
    T('tbucket', ['Opponent rating vs yours', '#Games', '#Score'], B.map(b => [b.l, b.n, b.n ? Math.round(100 * b.s / b.n) + '%' : '–']));
}

// ---------- Time-control helpers, time-control mix, period comparison, year in review ----------
let chart4 = null, chart5 = null;
const CATS = ['ultraBullet', 'bullet', 'blitz', 'rapid', 'classical', 'correspondence'], HUE = { ultraBullet: 285, bullet: 8, blitz: 38, rapid: 140, classical: 212, correspondence: 262 };

// Show how time controls and exact clock formats change over time.
function tcmix(GR, p) {
    [chart4, chart5].forEach(c => c && c.destroy());
    chart4 = chart5 = null;
    if (!GR.length) {
        $('ttc').innerHTML = '';
        return;
    }
    const share = $('tcmode').value === 'share', cs = getComputedStyle(document.body);
    const t0 = GR.reduce((m, g) => g.t < m ? g.t : m, Infinity), t1 = GR.reduce((m, g) => g.t > m ? g.t : m, 0);
    const periods = periodRange(t0, t1, p), idx = Object.fromEntries(periods.map((k, i) => [k, i])), zero = () => new Array(periods.length).fill(0);
    const draw = (canvas, sets) => {
        const tot = periods.map((_, j) => sets.reduce((s, x) => s + x.c[j], 0));
        return new Chart($(canvas), { type: 'bar', data: { labels: periods, datasets: sets.map(s => ({ label: s.label, backgroundColor: s.color, data: s.c.map((v, j) => share ? (tot[j] ? 100 * v / tot[j] : 0) : v) })) },
            options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
                scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, max: share ? 100 : undefined, title: { display: true, text: share ? '% of games' : 'games' }, grid: { color: cs.getPropertyValue('--bd') } } },
                plugins: { legend: { position: 'bottom' }, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${share ? c.raw.toFixed(1) + '%' : c.raw}` } } } } });
    };
    // time control (category)
    const C = {};
    GR.forEach(g => { (C[g.speed] ??= zero())[idx[pkey(g.t, p)]]++; });
    chart4 = draw('chart4', CATS.filter(c => C[c]).map(c => ({ label: c, c: C[c], color: `hsl(${HUE[c]} 65% 52%)` })));
    // format inside each time control: same hue per category, lighter/darker per format
    const F = {};
    GR.forEach(g => {
        if (!g.tc)
            return;
        const o = F[g.tc] ??= { tc: g.tc, c: zero(), n: 0, w: 0, d: 0, first: g.t, last: g.t, cat: {} };
        o.c[idx[pkey(g.t, p)]]++;
        o.n++;
        if (g.res === 'w')
            o.w++;
        if (g.res === 'd')
            o.d++;
        if (g.t < o.first)
            o.first = g.t;
        if (g.t > o.last)
            o.last = g.t;
        o.cat[g.speed] = (o.cat[g.speed] || 0) + 1;
    });
    const fl = Object.values(F);
    if (!fl.length) {
        $('ttc').innerHTML = '<tr><td class="sub">No time-control data for these games.</td></tr>';
        return;
    }
    fl.forEach(o => { o.cat = Object.entries(o.cat).sort((a, b) => b[1] - a[1])[0][0]; const [a, b] = o.tc.split('+').map(Number); o.k = a * 1000 + b; });
    const total = fl.reduce((s, o) => s + o.n, 0), byN = fl.slice().sort((a, b) => b.n - a.n);
    const big = byN.filter((o, i) => i < 16 && o.n / total >= .01).sort((a, b) => CATS.indexOf(a.cat) - CATS.indexOf(b.cat) || a.k - b.k), small = fl.filter(o => !big.includes(o));
    const sets = big.map(o => {
        const grp = big.filter(x => x.cat === o.cat), j = grp.indexOf(o), L = grp.length === 1 ? 50 : 36 + j * (32 / (grp.length - 1));
        return { label: `${tcLabel(o.tc)} (${o.cat})`, c: o.c, color: `hsl(${HUE[o.cat] ?? 230} 62% ${L}%)` };
    });
    if (small.length)
        sets.push({ label: 'Other formats', c: periods.map((_, j) => small.reduce((s, o) => s + o.c[j], 0)), color: '#999' });
    chart5 = draw('chart5', sets);
    const dt = t => new Date(t).toISOString().slice(0, 10);
    T('ttc', ['Format', 'Time control', '#Games', '#Share', '#Score', 'First played', 'Last played'], fl.slice().sort((a, b) => CATS.indexOf(a.cat) - CATS.indexOf(b.cat) || b.n - a.n).slice(0, 30).map(o => [tcLabel(o.tc), o.cat, o.n, (100 * o.n / total).toFixed(1) + '%', Math.round(100 * (o.w + o.d / 2) / o.n) + '%', dt(o.first), dt(o.last)]));
}

// Compare opening popularity and results across two user-selected date ranges.
function compareTab(GN, kf) {
    if (!GN.length) {
        $('tcmp').innerHTML = '';
        $('csum').textContent = '';
        return;
    }
    if (!$('cb1').value) {
        const tmax = GN.reduce((m, g) => g.t > m ? g.t : m, 0), iso = t => new Date(t).toISOString().slice(0, 10);
        $('cb1').value = iso(tmax);
        $('cb0').value = iso(tmax - 365 * 864e5);
        $('ca1').value = iso(tmax - 365 * 864e5);
        $('ca0').value = iso(tmax - 730 * 864e5);
    }
    const rng = (a, b) => [new Date($(a).value).getTime(), new Date($(b).value).getTime() + 864e5];
    const [a0, a1] = rng('ca0', 'ca1'), [b0, b1] = rng('cb0', 'cb1');
    const A = GN.filter(g => g.t >= a0 && g.t < a1), B = GN.filter(g => g.t >= b0 && g.t < b1), O = {}, scr = g => g.res === 'w' ? 1 : g.res === 'd' ? .5 : 0;
    const add = (arr, w) => arr.forEach(g => { const k = kf(g), o = O[k] ??= { k, a: 0, b: 0, sa: 0, sb: 0 }; o[w]++; o['s' + w] += scr(g); });
    add(A, 'a');
    add(B, 'b');
    const sc = arr => arr.length ? Math.round(100 * arr.reduce((s, g) => s + scr(g), 0) / arr.length) + '%' : '–';
    $('csum').textContent = `Period A: ${A.length} games, score ${sc(A)}. Period B: ${B.length} games, score ${sc(B)}.`;
    const pa = o => A.length ? 100 * o.a / A.length : 0, pb = o => B.length ? 100 * o.b / B.length : 0;
    const rows = Object.values(O).filter(o => o.a + o.b >= 5).map(o => ({ o, d: pb(o) - pa(o) })).sort((x, y) => Math.abs(y.d) - Math.abs(x.d)).slice(0, 30);
    T('tcmp', ['Opening', '#A games', '#A share', '#A score', '#B games', '#B share', '#B score', '#Change'], rows.map(({ o, d }) => [esc(disp(o.k)), o.a, pa(o).toFixed(1) + '%', o.a ? Math.round(100 * o.sa / o.a) + '%' : '–', o.b, pb(o).toFixed(1) + '%', o.b ? Math.round(100 * o.sb / o.b) + '%' : '–', `<span style="color:${d > 0 ? '#1e8e4e' : '#c0392b'}">${d > 0 ? '+' : ''}${d.toFixed(1)} pp</span>`]));
}


// ---------- Tournaments tab ----------
let chart6 = null, tItems = [];
const tReload = async () => { tItems = await dbAllT(); };
// Convert the date controls into inclusive start and end timestamps.
function dateRange() {
    const dr = $('date').value;
    let from = 0, to = Infinity;
    if (dr === 'custom') {
        from = $('from').value ? new Date($('from').value).getTime() : 0;
        to = $('to').value ? new Date($('to').value).getTime() + 864e5 : Infinity;
    }
    else if (dr !== 'all')
        from = Date.now() - (+dr) * 864e5;
    return { from, to };
}

// Filter cached tournaments by selected accounts/date range and render their summary.
function tournTab() {
    const all = tItems, ts = all.reduce((m, t) => Math.max(m, t.fetched || 0), 0), { from, to } = dateRange();
    const R = all.filter(t => sel.has(t.src + ':' + t.user) && t.date >= from && t.date <= to).sort((a, b) => b.date - a.date);
    if (!$('tload').disabled)
        $('tmeta').textContent = ts ? `Loaded ${new Date(ts).toLocaleString()} · ${all.length} tournaments cached` : 'Not loaded yet.';
    if (chart6) {
        chart6.destroy();
        chart6 = null;
    }
    if (!R.length) {
        $('tsum').textContent = '';
        $('ttour').innerHTML = `<tr><td class="sub">${ts ? 'No tournaments match the ticked accounts and date range.' : 'Press "Load tournaments" to fetch them.'}</td></tr>`;
        return;
    }
    const withRank = R.filter(t => t.rank && t.of), best = withRank.slice().sort((a, b) => a.rank / a.of - b.rank / b.of)[0], bp = R.filter(t => t.perf).sort((a, b) => b.perf - a.perf)[0], pts = R.reduce((s, t) => s + (+t.score || 0), 0);
    $('tsum').textContent = `${R.length} tournaments · ${pts} points` + (best ? ` · best finish ${best.rank} of ${best.of} (${best.name})` : '') + (bp ? ` · best performance ${bp.perf} (${bp.name})` : '');
    const d = t => new Date(t).toISOString().slice(0, 10), asc = withRank.slice().sort((a, b) => a.date - b.date), cs = getComputedStyle(document.body);
    if (asc.length)
        chart6 = new Chart($('chart6'), { type: 'line', data: { labels: asc.map(t => d(t.date)), datasets: [{ label: 'Finish (% from the top)', data: asc.map(t => +(100 * t.rank / t.of).toFixed(1)), borderColor: PAL[0], backgroundColor: PAL[0], tension: .15, borderWidth: 2, pointRadius: 3 }] },
            options: { responsive: true, maintainAspectRatio: false, scales: { y: { reverse: true, min: 0, max: 100, title: { display: true, text: 'finish in the field (% from the top, higher = better)' }, grid: { color: cs.getPropertyValue('--bd') } }, x: { grid: { display: false } } },
                plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => { const t = asc[c.dataIndex]; return `${t.name}: ${t.rank} of ${t.of}`; } } } } } });
    T('ttour', ['Date', 'Tournament', 'Account', 'Time control', '#Finish', '#Top %', '#Points', '#Performance'], R.slice(0, 300).map(t => [d(t.date), `<a href="${esc(t.url)}" target="_blank" rel="noopener">${esc(t.name)}</a>`, `${esc(t.user)} <span class="src ${t.src === 'lichess' ? 'li' : 'cc'}">${t.src === 'lichess' ? 'Lichess' : 'Chess.com'}</span>`, esc(t.speed || ''), t.rank && t.of ? `${t.rank} of ${t.of}` : '–', t.rank && t.of ? (100 * t.rank / t.of).toFixed(0) + '%' : '–', t.score != null ? t.score : '–', t.perf || '–']));
}

// Fetch tournament history for the checked accounts and persist the results.
$('tload').onclick = async () => {
    const keys = [...sel];
    if (!keys.length) {
        $('tmeta').textContent = 'Tick at least one account first.';
        return;
    }
    $('tload').disabled = true;
    try {
        const items = await tourneys(keys, { limit: 150, onProgress: t => $('tmeta').textContent = t });
        await dbPutT(items.map(t => ({ ...t, fetched: Date.now() })));
        await tReload();
    }
    catch (e) {
        $('tmeta').textContent = 'Error: ' + e.message;
    }
    $('tload').disabled = false;
    render();
};

let chart2 = null;

// When multiple accounts are selected, compare their activity by period.
function compare(G, periods, idx, p) {
    const keys = [...new Set(G.map(g => g.src + ':' + g.user))].sort();
    $('acctcard').classList.toggle('hide', keys.length < 2);
    $('acctnote').classList.toggle('hide', keys.length >= 2);
    if (chart2) {
        chart2.destroy();
        chart2 = null;
    }
    if (keys.length < 2)
        return;
    const A = Object.fromEntries(keys.map(k => [k, { c: new Array(periods.length).fill(0), w: 0, tot: 0, t0: Infinity, t1: 0 }]));
    G.forEach(g => { const a = A[g.src + ':' + g.user]; a.c[idx[pkey(g.t, p)]]++; a.tot++; if (g.res === 'w')
        a.w++; a.t0 = Math.min(a.t0, g.t); a.t1 = Math.max(a.t1, g.t); });
    const totals = periods.map((_, i) => keys.reduce((s, k) => s + A[k].c[i], 0)), share = $('amode').value === 'share', cs = getComputedStyle(document.body);
    chart2 = new Chart($('chart2'), { type: 'bar', data: { labels: periods, datasets: keys.map((k, i) => ({ label: k.replace(':', ' · '), backgroundColor: PAL[i % 17], data: A[k].c.map((v, j) => share ? (totals[j] ? 100 * v / totals[j] : 0) : v) })) },
        options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
            scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, max: share ? 100 : undefined, title: { display: true, text: share ? '% of games' : 'games' }, grid: { color: cs.getPropertyValue('--bd') } } },
            plugins: { legend: { position: 'bottom' }, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${share ? c.raw.toFixed(1) + '%' : c.raw}` } } } } });
    const fmt = t => new Date(t).toISOString().slice(0, 10);
    let h = '<tr><th>Account</th><th class="n">Games</th><th class="n">Share</th><th class="n">Win %</th><th>First game</th><th>Last game</th><th>Busiest period</th></tr>';
    keys.forEach((k, i) => {
        const a = A[k], pk = a.c.indexOf(Math.max(...a.c));
        h += `<tr><td><span class="sw" style="background:${PAL[i % 17]}"></span>${k.replace(':', ' · ')}</td><td class="n">${a.tot}</td><td class="n">${(100 * a.tot / G.length).toFixed(0)}%</td><td class="n">${(100 * a.w / a.tot).toFixed(0)}%</td><td>${fmt(a.t0)}</td><td>${fmt(a.t1)}</td><td>${periods[pk]} (${a.c[pk]})</td></tr>`;
    });
    $('tbl2').innerHTML = h;
}

// Main rendering pipeline: apply filters, group games by opening, draw the chart,
// build the opening table, then refresh all the supporting tabs and comparisons.
function render() {
    if (!games.length)
        return;
    primeNames(games);
    const dr = $('date').value;
    $('fromw').classList.toggle('hide', dr !== 'custom');
    $('tow').classList.toggle('hide', dr !== 'custom');
    const gm = $('group').value;
    $('pliesw').classList.toggle('hide', gm !== 'plies');
    $('hint').classList.toggle('hide', gm !== 'plies');
    let from = 0, to = Infinity;
    if (dr === 'custom') {
        from = $('from').value ? new Date($('from').value).getTime() : 0;
        to = $('to').value ? new Date($('to').value).getTime() + 864e5 : Infinity;
    }
    else if (dr !== 'all')
        from = Date.now() - (+dr) * 864e5;
    const col = $('color').value, sp = $('speed').value, ro = $('rated').checked, P = +$('plies').value || 3, p = $('period').value, mode = $('mode').value, N = +$('topn').value || 8;
    const kf = g => gm === 'family' ? fam(g) : gm === 'full' ? full(g) : seq(g.moves, P);
    const F = skip => games.filter(g => sel.has(g.src + ':' + g.user) && g.t >= from && g.t <= to && (col === 'all' || g.color === col) && (skip || sp === 'all' || g.speed === sp) && (!ro || g.rated));
    const G = F(false), FN = games.filter(g => sel.has(g.src + ':' + g.user) && (col === 'all' || g.color === col) && (sp === 'all' || g.speed === sp) && (!ro || g.rated));
    if (!G.length) {
        extras([], [], {}, p, F(true), FN, kf);
        $('acctcard').classList.add('hide');
        if (chart)
            chart.destroy();
        $('tbl').innerHTML = '<tr><td>No games match these filters.</td></tr>';
        return;
    }
    const key = g => gm === 'family' ? fam(g) : gm === 'full' ? full(g) : seq(g.moves, P);
    const tmin = Math.min(...G.map(g => g.t)), tmax = Math.max(...G.map(g => g.t));
    const periods = periodRange(tmin, tmax, p), idx = Object.fromEntries(periods.map((k, i) => [k, i]));
    const ops = {}, totals = new Array(periods.length).fill(0);
    const wd = Math.min(365, Math.max(60, (tmax - tmin) / 864e5 * .25)) * 864e5, tR = tmax - wd, tP = tmax - 2 * wd, tot3 = [0, 0, 0];
    G.forEach(g => {
        const k = key(g), i = idx[pkey(g.t, p)];
        const o = ops[k] ??= { name: k, c: new Array(periods.length).fill(0), w: 0, d: 0, l: 0, tot: 0, fam: {}, z: [0, 0, 0], sc: new Array(periods.length).fill(0) };
        o.c[i]++;
        o[g.res]++;
        o.tot++;
        totals[i]++;
        const z = g.t > tR ? 2 : g.t > tP ? 1 : 0;
        o.z[z]++;
        tot3[z]++;
        o.sc[i] += g.res === 'w' ? 1 : g.res === 'd' ? .5 : 0;
        const f = fam(g);
        o.fam[f] = (o.fam[f] || 0) + 1;
    });
    const list = Object.values(ops).sort((a, b) => b.tot - a.tot);
    list.forEach(o => { o.label = gm === 'plies' ? o.name + ' — ' + disp(Object.entries(o.fam).sort((a, b) => b[1] - a[1])[0][0]) : disp(o.name); });
    const top = list.slice(0, N), rest = list.slice(N), colorOf = {};
    top.forEach((o, i) => colorOf[o.name] = PAL[i % 17]);
    const ll = mode === 'lines' || mode === 'winrate';
    const sets = top.map(o => ({ label: o.label, data: o.c, color: colorOf[o.name], sc: o.sc }));
    if (rest.length && !ll)
        sets.push({ label: 'Other', data: periods.map((_, i) => rest.reduce((s, o) => s + o.c[i], 0)), color: '#999' });
    const share = mode === 'share';
    const datasets = sets.map(s => ({ label: s.label, borderColor: s.color, backgroundColor: s.color + (ll ? '' : 'cc'),
        fill: !ll, spanGaps: true, borderWidth: ll ? 2 : 1, pointRadius: periods.length > 60 ? 0 : 2, tension: .25,
        data: mode === 'winrate' ? s.data.map((v, i) => v >= 3 ? 100 * s.sc[i] / v : null) : share ? s.data.map((v, i) => totals[i] ? 100 * v / totals[i] : 0) : s.data }));
    if (chart)
        chart.destroy();
    const cs = getComputedStyle(document.body);
    Chart.defaults.color = cs.getPropertyValue('--mut');
    chart = new Chart($('chart'), { type: 'line', data: { labels: periods, datasets }, options: {
            responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
            scales: { y: { stacked: !ll, max: share || mode === 'winrate' ? 100 : undefined, min: mode === 'winrate' ? 0 : undefined, title: { display: true, text: share ? '% of games' : mode === 'winrate' ? 'score % (3+ games per period)' : 'games' }, grid: { color: cs.getPropertyValue('--bd') } }, x: { grid: { display: false } } },
            plugins: { legend: { position: 'bottom' }, tooltip: { itemSort: (a, b) => b.raw - a.raw, callbacks: { label: c => `${c.dataset.label}: ${share || mode === 'winrate' ? c.raw.toFixed(1) + '%' : c.raw}` } } }
        } });
    const n = periods.length, sh = (a, t) => t ? 100 * a / t : 0;
    let h = '<tr><th>Opening</th><th class="n">Games</th><th class="n">Win %</th><th>First played</th><th>Last played</th><th>Peak</th><th class="n">Share: previous → recent</th><th>Trend</th></tr>';
    list.slice(0, 40).forEach(o => {
        const first = o.c.findIndex(v => v > 0), last = n - 1 - [...o.c].reverse().findIndex(v => v > 0), peak = o.c.indexOf(Math.max(...o.c));
        const [nB, nP, nR] = o.z, sR = sh(nR, tot3[2]), sP = sh(nP, tot3[1]);
        let st = 'Steady';
        if (nR === 0 && nP + nB >= 3)
            st = 'Dropped';
        else if (nP + nB === 0 && nR >= 3)
            st = 'New';
        else if (nR >= 3 && sR >= 1.5 * sP)
            st = 'Rising';
        else if (nP >= 3 && sR <= .5 * sP)
            st = 'Falling';
        h += `<tr><td><span class="sw" style="background:${colorOf[o.name] || 'transparent'}"></span>${o.label}</td><td class="n">${o.tot}</td><td class="n">${(100 * o.w / o.tot).toFixed(0)}%</td><td>${periods[first]}</td><td>${periods[last]}</td><td>${periods[peak]} (${o.c[peak]})</td><td class="n">${sP.toFixed(0)}% → ${sR.toFixed(0)}%</td><td><span class="tag ${st}">${st}</span></td></tr>`;
    });
    $('tbl').innerHTML = h;
    compare(G, periods, idx, p);
    extras(G, periods, idx, p, F(true), FN, kf);
}
(async () => { games = await dbEvery(); games.forEach(g => g.src ??= 'lichess'); await tReload(); if (games.length) {
    setStatus(games.length + ' games loaded from cache.');
    show();
} })();
