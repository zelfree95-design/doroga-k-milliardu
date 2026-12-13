// Общий рейтинг игры «Дорога к миллиарду».
// Cloudflare Worker + база D1.

const BOARDS = {
    xp_board: 100000000,
    bank_board: 1000000000000,
    pvp_board: 100000,
    endless_board: 100000
};

const COUNTERS = ['endless_run', 'sniper_run'];

const FUNNEL_EVENTS = new Set([
    'boot', 'menu', 'game_start', 'first_answer', 'game_end',
    'endless_start', 'endless_answer', 'endless_end',
    'sniper_start', 'sniper_end', 'pvp_start', 'pvp_end',
    'ad_preloader', 'ad_reward', 'ad_fullscreen', 'vip_buy'
]);

function cleanToken(raw, maxLen = 32) {
    if (typeof raw !== 'string') return '';
    return raw.replace(/[^A-Za-z0-9_.-]/g, '').slice(0, maxLen);
}

const CORS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400'
};

function json(data, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS }
    });
}

function cleanName(raw) {
    if (typeof raw !== 'string') return '';
    const text = raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
    return text.slice(0, 24);
}

function validKey(value) {
    return typeof value === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(value);
}

async function hashIp(ip) {
    if (!ip) return null;
    const data = new TextEncoder().encode(ip);
    const buf = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url);

        if (request.method === 'OPTIONS') {
            return new Response(null, { status: 204, headers: CORS });
        }

        if (url.pathname === '/api/health') {
            return json({ ok: true, boards: Object.keys(BOARDS) });
        }

        if (url.pathname === '/api/stats' && request.method === 'GET') {
            const ips = await env.DB.prepare('SELECT COUNT(*) AS total FROM ips').first();
            const scores = await env.DB.prepare('SELECT COUNT(*) AS total FROM scores').first();
            const byBoard = {};
            for (const b of Object.keys(BOARDS)) {
                const r = await env.DB.prepare('SELECT COUNT(*) AS total FROM scores WHERE board = ?').bind(b).first();
                byBoard[b] = r ? r.total : 0;
            }
            const counters = {};
            try {
                const rows = await env.DB.prepare('SELECT name, value FROM counters').all();
                (rows.results || []).forEach(row => { counters[row.name] = row.value; });
            } catch (e) {}
            return json({ unique_ips: ips ? ips.total : 0, total_scores: scores ? scores.total : 0, by_board: byBoard, counters });
        }

        if (url.pathname === '/api/leaderboard' && request.method === 'GET') {
            const board = url.searchParams.get('board') || 'xp_board';
            if (!BOARDS[board]) return json({ error: 'bad_board' }, 400);

            const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit'), 10) || 20, 1), 100);
            const key = url.searchParams.get('key');

            const top = await env.DB.prepare(
                'SELECT name, value FROM scores WHERE board = ? ORDER BY value DESC, updated_at ASC LIMIT ?'
            ).bind(board, limit).all();

            const entries = (top.results || []).map(row => ({ name: row.name, value: row.value }));
            let me = null;

            if (validKey(key)) {
                const mine = await env.DB.prepare(
                    'SELECT value FROM scores WHERE board = ? AND player_key = ?'
                ).bind(board, key).first();

                if (mine) {
                    const better = await env.DB.prepare(
                        'SELECT COUNT(*) AS total FROM scores WHERE board = ? AND value > ?'
                    ).bind(board, mine.value).first();
                    me = { value: mine.value, rank: (better ? better.total : 0) + 1 };
                }
            }

            return json({ board, entries, me });
        }

        if (url.pathname === '/api/score' && request.method === 'POST') {
            let body;
            try {
                body = await request.json();
            } catch (err) {
                return json({ error: 'bad_json' }, 400);
            }

            const board = body && body.board;
            if (!BOARDS[board]) return json({ error: 'bad_board' }, 400);
            if (!validKey(body.key)) return json({ error: 'bad_key' }, 400);

            const value = Math.floor(Number(body.value));
            if (!Number.isFinite(value) || value < 0 || value > BOARDS[board]) {
                return json({ error: 'bad_value' }, 400);
            }

            // Нулевые серии в бесконечном режиме не пишем: доска не должна состоять из нулей.
            if (board === 'endless_board' && value === 0) {
                return json({ board, value: 0, rank: null, skipped: true });
            }

            const name = cleanName(body.name) || 'Игрок';
            const now = Date.now();

            await env.DB.prepare(
                `INSERT INTO scores (board, player_key, name, value, updated_at)
                 VALUES (?, ?, ?, ?, ?)
                 ON CONFLICT(board, player_key) DO UPDATE SET
                     name = excluded.name,
                     value = MAX(scores.value, excluded.value),
                     updated_at = excluded.updated_at`
            ).bind(board, body.key, name, value, now).run();

            // Записываем хэш IP (не сам IP) для подсчёта уникальных адресов.
            try {
                const ip = request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || '';
                const cleanIp = ip.split(',')[0].trim();
                const h = await hashIp(cleanIp);
                if (h) {
                    await env.DB.prepare(
                        `INSERT INTO ips (ip_hash, first_seen) VALUES (?, ?)
                         ON CONFLICT(ip_hash) DO NOTHING`
                    ).bind(h, now).run();
                }
            } catch (e) {}

            const mine = await env.DB.prepare(
                'SELECT value FROM scores WHERE board = ? AND player_key = ?'
            ).bind(board, body.key).first();

            const better = await env.DB.prepare(
                'SELECT COUNT(*) AS total FROM scores WHERE board = ? AND value > ?'
            ).bind(board, mine ? mine.value : value).first();

            return json({
                board,
                value: mine ? mine.value : value,
                rank: (better ? better.total : 0) + 1
            });
        }

        if (url.pathname === '/api/counter' && request.method === 'POST') {
            let body;
            try {
                body = await request.json();
            } catch (err) {
                return json({ error: 'bad_json' }, 400);
            }
            const name = body && body.name;
            if (COUNTERS.indexOf(name) === -1) return json({ error: 'bad_counter' }, 400);

            await env.DB.prepare(
                `INSERT INTO counters (name, value) VALUES (?, 1)
                 ON CONFLICT(name) DO UPDATE SET value = counters.value + 1`
            ).bind(name).run();

            const row = await env.DB.prepare('SELECT value FROM counters WHERE name = ?').bind(name).first();
            return json({ name, value: row ? row.value : 1 });
        }

        if (url.pathname === '/api/event' && request.method === 'POST') {
            let body;
            try {
                body = await request.json();
            } catch (err) {
                return json({ error: 'bad_json' }, 400);
            }
            const eventName = body && cleanToken(body.event, 32);
            if (!eventName || !FUNNEL_EVENTS.has(eventName)) {
                return json({ error: 'bad_event' }, 400);
            }
            const mode = cleanToken((body && body.mode) || 'general', 24) || 'general';
            const platform = cleanToken((body && body.platform) || 'unknown', 24) || 'unknown';
            const sessionId = cleanToken((body && body.session) || 'anon', 48) || 'anon';
            const playerKey = validKey(body && body.key) ? body.key : 'anon';
            const now = Date.now();
            const day = new Date(now + 3 * 3600 * 1000).toISOString().slice(0, 10);

            await env.DB.prepare(
                `INSERT INTO funnel_events (day, session_id, player_key, event, mode, platform, ts)
                 VALUES (?, ?, ?, ?, ?, ?, ?)`
            ).bind(day, sessionId, playerKey, eventName, mode, platform, now).run();

            return json({ ok: true, day, event: eventName });
        }

        if (url.pathname === '/api/funnel' && request.method === 'GET') {
            const days = Math.min(Math.max(parseInt(url.searchParams.get('days'), 10) || 7, 1), 30);
            const cutoff = Date.now() - days * 86400 * 1000;
            const rows = await env.DB.prepare(
                `SELECT day, event, mode, platform,
                        COUNT(*) AS events,
                        COUNT(DISTINCT session_id) AS sessions,
                        COUNT(DISTINCT player_key) AS players
                 FROM funnel_events
                 WHERE ts >= ?
                 GROUP BY day, event, mode, platform
                 ORDER BY day DESC, events DESC`
            ).bind(cutoff).all();
            return json({ days, rows: rows.results || [] });
        }

        return json({ error: 'not_found' }, 404);
    }
};