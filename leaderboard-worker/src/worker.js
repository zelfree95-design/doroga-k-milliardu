// Общий рейтинг игры «Дорога к миллиарду».
// Cloudflare Worker + база D1.

const BOARDS = {
    xp_board: 100000000,
    bank_board: 1000000000000,
    pvp_board: 100000
};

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

export default {
    async fetch(request, env) {
        const url = new URL(request.url);

        if (request.method === 'OPTIONS') {
            return new Response(null, { status: 204, headers: CORS });
        }

        if (url.pathname === '/api/health') {
            return json({ ok: true, boards: Object.keys(BOARDS) });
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

        return json({ error: 'not_found' }, 404);
    }
};
