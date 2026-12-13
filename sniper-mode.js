/* ===== СНАЙПЕРСКИЙ ВЫСТРЕЛ — быстрый одиночный числовой режим =====
   Серия из 5 числовых вопросов на точность с мишенью, наградой монетами и x2 за рекламу. */
(function () {
    "use strict";

    var TOTAL_ROUNDS = 5;
    var TIME_PER_ROUND = 20;
    var BEST_SNIPER_KEY = 'sniperBestCoins';

    var S = {
        running: false,
        locked: false,
        round: 0,
        coins: 0,
        xp: 0,
        accSum: 0,
        doubled: false,
        deck: [],
        cur: null,
        timeLeft: TIME_PER_ROUND,
        timer: null,
        nextTimeout: null
    };

    function $(id) { return document.getElementById(id); }
    function fmt(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
    function blocked() {
        if (typeof isDocumentHidden === 'function' && isDocumentHidden()) return true;
        if (typeof document !== 'undefined' && document.hidden) return true;
        if (typeof state !== 'undefined' && state && (state.isAdPlaying || state.isPaused)) return true;
        return false;
    }

    function buildPool() {
        var pool = [];
        var seen = {};
        if (typeof db === 'undefined') return pool;
        if (db.numericByTheme && Array.isArray(db.themes)) {
            db.themes.forEach(function (t) {
                var arr = db.numericByTheme[t.id];
                if (!Array.isArray(arr)) return;
                arr.forEach(function (q) {
                    if (Array.isArray(q) && q.length === 4 && !seen[q[0]]) {
                        seen[q[0]] = true;
                        pool.push({ theme: t.title, q: q[0], ans: q[1], min: q[2], max: q[3] });
                    }
                });
            });
        }
        if (db.questions && Array.isArray(db.questions.numeric)) {
            db.questions.numeric.forEach(function (q) {
                if (Array.isArray(q) && q.length === 4 && !seen[q[0]]) {
                    seen[q[0]] = true;
                    pool.push({ theme: 'РАЗНОЕ', q: q[0], ans: q[1], min: q[2], max: q[3] });
                }
            });
        }
        for (var i = pool.length - 1; i > 0; i--) {
            var j = Math.floor(Math.random() * (i + 1));
            var tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
        }
        return pool;
    }

    function stopTimers() {
        if (S.timer) { clearInterval(S.timer); S.timer = null; }
        if (S.nextTimeout) { clearTimeout(S.nextTimeout); S.nextTimeout = null; }
    }

    function installScene() {
        if ($('scene-sniper')) return;
        var anchor = document.getElementById('scene-gameover-win');
        if (!anchor || !anchor.parentNode) return;

        var style = document.createElement('style');
        style.textContent = [
            '#scene-sniper { padding: 14px 18px; position: relative; }',
            '.sn-hud { display: flex; gap: 8px; font-size: 9px; margin-bottom: 8px; }',
            '.sn-cell { flex: 1; text-align: center; border: 2px solid var(--border-normal); background: rgba(255,255,255,.04); padding: 6px 4px; }',
            '.sn-cell b { display: block; color: var(--text-orange); font-size: 13px; margin-top: 4px; }',
            '.sn-timerwrap { height: 8px; border: 2px solid var(--border-normal); background: #1e293b; overflow: hidden; margin-bottom: 10px; }',
            '.sn-timerbar { height: 100%; width: 100%; background: #f97316; transition: width .1s linear; }',
            '.sn-timerbar.low { background: #ef4444; }',
            '.sn-theme { text-align: center; color: #f97316; font-size: 10px; margin-bottom: 6px; letter-spacing: 1px; }',
            '.sn-qbox { border: 3px solid var(--border-normal); background: #000; padding: 10px 12px; min-height: 54px; display: flex; align-items: center; justify-content: center; text-align: center; font-size: 12px; line-height: 1.6; color: #fff; margin-bottom: 8px; }',
            '#sniper-numeric-area { display: flex; flex-direction: column; align-items: center; width: 100%; box-sizing: border-box; touch-action: pan-x; }',
            '#sniper-numeric-slider { -webkit-appearance: none; appearance: none; width: 100%; height: 34px; background: transparent; cursor: pointer; touch-action: pan-x; }',
            '#sniper-numeric-slider::-webkit-slider-runnable-track { height: 12px; background: #1e293b; border: 2px solid #94a3b8; border-radius: 3px; }',
            '#sniper-numeric-slider::-webkit-slider-thumb { -webkit-appearance: none; appearance: none; width: 32px; height: 32px; margin-top: -12px; background: #f97316; border: 3px solid #fff; border-radius: 4px; cursor: grab; }',
            '#sniper-numeric-slider::-moz-range-track { height: 12px; background: #1e293b; border: 2px solid #94a3b8; border-radius: 3px; }',
            '#sniper-numeric-slider::-moz-range-thumb { width: 32px; height: 32px; background: #f97316; border: 3px solid #fff; border-radius: 4px; cursor: grab; }',
            '.sn-range-labels { display: flex; justify-content: space-between; width: 100%; font-size: 9px; color: #94a3b8; margin-bottom: 6px; }',
            '.sn-controls { display: flex; gap: 6px; width: 100%; margin-bottom: 8px; }',
            '#sniper-numeric-input { flex: 1 1 0; min-width: 0; font-family: var(--font-main); font-size: 18px; text-align: center; background: #222; color: #f97316; border: 3px solid var(--border-normal); padding: 6px; -moz-appearance: textfield; }',
            '#sniper-numeric-input::-webkit-inner-spin-button, #sniper-numeric-input::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }',
            '#sniper-submit { flex: 0 0 auto; white-space: nowrap; font-size: 13px; padding: 8px 12px; border-color: #f97316; color: #f97316; }',
            '.sn-tablo { background: linear-gradient(180deg,#2a2215 0%,#120e09 100%); border: 2px solid #d4a855; border-radius: 6px; padding: 5px 14px; margin-bottom: 8px; font-size: 12px; color: #ffd700; letter-spacing: 1px; }',
            '#sniper-target-board { position: relative; width: 168px; height: 168px; background: url("target.png") no-repeat center/contain; border-radius: 50%; box-shadow: 0 0 14px rgba(0,0,0,.6); margin: 0 auto; }',
            '.sn-status { text-align: center; font-size: 10px; color: #cbd5e1; margin-top: 8px; min-height: 16px; }',
            '.sn-footer { display: flex; justify-content: center; margin-top: auto; padding-top: 6px; }',
            '.sn-overlay { position: absolute; inset: 0; z-index: 25; display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,.88); }',
            '.sn-overlay[hidden] { display: none !important; }',
            '.sn-panel { width: 500px; max-width: 92%; border: 3px solid #f97316; background: #0b0f17; padding: 18px 20px; box-sizing: border-box; text-align: center; }',
            '.sn-panel-title { font-size: 15px; color: #f97316; margin-bottom: 12px; }',
            '.sn-stats { display: flex; gap: 8px; margin: 12px 0 16px 0; }',
            '.sn-stats > div { flex: 1; border: 2px solid var(--border-normal); padding: 8px 4px; font-size: 8px; color: #94a3b8; }',
            '.sn-stats b { display: block; font-size: 14px; color: var(--text-orange); margin-top: 5px; }',
            '.sn-actions { display: flex; flex-direction: column; gap: 8px; }',
            '.sn-actions button { width: 100%; font-size: 12px; padding: 10px 8px; }',
            '.sn-actions button.double { color: #facc15; border-color: #facc15; }',
            '.sn-actions button.primary { color: #f97316; border-color: #f97316; background: rgba(249,115,22,.12); }',
            'body.is-portrait #scene-sniper { padding: 48px 10px 10px; }',
            'body.is-portrait .sn-hud { gap: 4px; font-size: 7px; }',
            'body.is-portrait .sn-cell b { font-size: 11px; }',
            'body.is-portrait .sn-qbox { font-size: 11px; min-height: 48px; padding: 8px; }',
            'body.is-portrait #sniper-numeric-input { font-size: 15px; }',
            'body.is-portrait #sniper-submit { font-size: 11px; padding: 6px 9px; }',
            'body.is-portrait #sniper-target-board { width: 144px; height: 144px; }'
        ].join('\n');
        document.head.appendChild(style);

        var wrap = document.createElement('div');
        wrap.innerHTML = [
            '<div id="scene-sniper" class="scene">',
            '  <div class="sn-hud">',
            '    <div class="sn-cell">РАУНД<b id="sn-round">1 / 5</b></div>',
            '    <div class="sn-cell">ТОЧНОСТЬ<b id="sn-acc">0%</b></div>',
            '    <div class="sn-cell">МОНЕТЫ<b id="sn-coins">0</b></div>',
            '  </div>',
            '  <div class="sn-timerwrap"><div class="sn-timerbar" id="sn-timerbar"></div></div>',
            '  <div class="sn-theme" id="sn-theme">СНАЙПЕРСКИЙ ВЫСТРЕЛ</div>',
            '  <div class="sn-qbox" id="sn-question">…</div>',
            '  <div id="sniper-numeric-area">',
            '    <input type="range" id="sniper-numeric-slider">',
            '    <div class="sn-range-labels"><span id="sn-min">0</span><span id="sn-max">100</span></div>',
            '    <div class="sn-controls">',
            '      <button type="button" class="btn num-step-btn" id="sn-dec">-</button>',
            '      <input type="number" id="sniper-numeric-input" inputmode="numeric">',
            '      <button type="button" class="btn num-step-btn" id="sn-inc">+</button>',
            '      <button type="button" class="btn" id="sniper-submit">ВЫСТРЕЛ</button>',
            '    </div>',
            '  </div>',
            '  <div style="display:flex; flex-direction:column; align-items:center;">',
            '    <div class="sn-tablo" id="sn-tablo">🎯 ЦЕЛЬ: —</div>',
            '    <div id="sniper-target-board">',
            '      <div style="position:absolute;top:50%;left:0;width:100%;height:1px;background:rgba(239,68,68,.4);transform:translateY(-50%);"></div>',
            '      <div style="position:absolute;left:50%;top:0;width:1px;height:100%;background:rgba(239,68,68,.4);transform:translateX(-50%);"></div>',
            '    </div>',
            '  </div>',
            '  <div class="sn-status" id="sn-status">Наведите прицел и нажмите ВЫСТРЕЛ</div>',
            '  <div class="sn-footer">',
            '    <button type="button" id="sn-quit" style="font-size:10px;padding:7px 16px;">В МЕНЮ</button>',
            '  </div>',
            '  <div class="sn-overlay" id="sn-result" hidden>',
            '    <div class="sn-panel">',
            '      <div class="sn-panel-title">СЕРИЯ ВЫСТРЕЛОВ ОКОНЧЕНА</div>',
            '      <div class="sn-stats">',
            '        <div>ТОЧНОСТЬ<b id="sn-res-acc">0%</b></div>',
            '        <div>ОПЫТ<b id="sn-res-xp">0</b></div>',
            '        <div>МОНЕТЫ<b id="sn-res-coins">0</b></div>',
            '      </div>',
            '      <div class="sn-actions">',
            '        <button type="button" class="double" id="sn-double">🎬 ×2 МОНЕТ ЗА РЕКЛАМУ</button>',
            '        <button type="button" class="primary" id="sn-again">ЕЩЁ РАЗ</button>',
            '        <button type="button" id="sn-menu">В МЕНЮ</button>',
            '      </div>',
            '    </div>',
            '  </div>',
            '</div>'
        ].join('\n');
        anchor.parentNode.insertBefore(wrap.firstChild, anchor);

        $('sn-quit').addEventListener('click', quitToMenu);
        $('sn-menu').addEventListener('click', quitToMenu);
        $('sn-again').addEventListener('click', function () {
            startRun();
        });
        $('sn-double').addEventListener('click', doubleCoins);
    }

    function clampVal(v, min, max) {
        var n = parseInt(v, 10);
        if (isNaN(n)) n = min;
        return Math.max(min, Math.min(max, n));
    }

    function setupControls(q) {
        var slider = $('sniper-numeric-slider');
        var input = $('sniper-numeric-input');
        var dec = $('sn-dec');
        var inc = $('sn-inc');
        var submit = $('sniper-submit');

        slider.min = String(q.min);
        slider.max = String(q.max);
        var mid = Math.floor((q.min + q.max) / 2);
        slider.value = String(mid);
        input.min = String(q.min);
        input.max = String(q.max);
        input.value = String(mid);

        $('sn-min').textContent = fmt(q.min);
        $('sn-max').textContent = fmt(q.max);

        var range = q.max - q.min;
        var step = range >= 10000 ? 250 : (range >= 1000 ? 25 : (range >= 150 ? 5 : 1));
        dec.textContent = '-' + step;
        inc.textContent = '+' + step;

        slider.disabled = false;
        input.disabled = false;
        dec.disabled = false;
        inc.disabled = false;
        submit.disabled = false;

        slider.oninput = function () { input.value = slider.value; };
        var updateByPointer = function (clientX) {
            var rect = slider.getBoundingClientRect();
            if (!rect || rect.width <= 0) return;
            var pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
            var v = Math.round(q.min + pct * (q.max - q.min));
            slider.value = String(v);
            input.value = String(v);
        };
        var dragging = false;
        slider.onpointerdown = function (e) { dragging = true; updateByPointer(e.clientX); };
        slider.onpointermove = function (e) { if (dragging) updateByPointer(e.clientX); };
        slider.onpointerup = function () { dragging = false; };
        slider.onpointercancel = function () { dragging = false; };

        input.oninput = function () {
            var p = parseInt(input.value, 10);
            if (!isNaN(p)) slider.value = String(clampVal(p, q.min, q.max));
        };
        input.onblur = function () {
            var c = clampVal(input.value, q.min, q.max);
            input.value = String(c);
            slider.value = String(c);
        };
        dec.onclick = function () {
            var c = clampVal(clampVal(input.value, q.min, q.max) - step, q.min, q.max);
            input.value = String(c); slider.value = String(c);
        };
        inc.onclick = function () {
            var c = clampVal(clampVal(input.value, q.min, q.max) + step, q.min, q.max);
            input.value = String(c); slider.value = String(c);
        };
        submit.onclick = function () {
            fireShot(clampVal(input.value, q.min, q.max));
        };
    }

    function updateHud() {
        $('sn-round').textContent = (S.round + 1) + ' / ' + TOTAL_ROUNDS;
        var avgAcc = S.round > 0 ? Math.round(S.accSum / S.round) : 0;
        $('sn-acc').textContent = avgAcc + '%';
        $('sn-coins').textContent = fmt(S.coins);
    }

    function nextRound() {
        stopTimers();
        if (!S.running || S.round >= TOTAL_ROUNDS) {
            finishRun();
            return;
        }
        S.locked = false;
        S.cur = S.deck[S.round % S.deck.length];
        updateHud();

        $('sn-theme').textContent = 'СНАЙПЕР · ' + String(S.cur.theme || 'ТЕМА').toUpperCase();
        $('sn-question').textContent = S.cur.q;
        $('sn-tablo').textContent = '🎯 ЦЕЛЬ: —';
        $('sn-tablo').style.color = '#ffd700';
        $('sn-status').textContent = 'Наведите прицел и нажмите ВЫСТРЕЛ';

        var board = $('sniper-target-board');
        board.querySelectorAll('.bullet-hole, .bullet-label').forEach(function (n) { n.remove(); });
        board.style.boxShadow = '0 0 14px rgba(0,0,0,.6)';

        setupControls(S.cur);

        S.timeLeft = TIME_PER_ROUND * 1000;
        var bar = $('sn-timerbar');
        bar.style.width = '100%';
        bar.classList.remove('low');

        S.timer = setInterval(function () {
            if (blocked() || S.locked) return;
            S.timeLeft -= 100;
            var pct = Math.max(0, (S.timeLeft / (TIME_PER_ROUND * 1000)) * 100);
            bar.style.width = pct + '%';
            bar.classList.toggle('low', pct < 30);
            if (S.timeLeft <= 0) {
                var val = clampVal($('sniper-numeric-input').value, S.cur.min, S.cur.max);
                fireShot(val);
            }
        }, 100);
    }

    function fireShot(guess) {
        if (!S.running || S.locked || !S.cur) return;
        S.locked = true;
        stopTimers();

        $('sniper-numeric-slider').disabled = true;
        $('sniper-numeric-input').disabled = true;
        $('sn-dec').disabled = true;
        $('sn-inc').disabled = true;
        $('sniper-submit').disabled = true;

        var q = S.cur;
        var maxErr = Math.max(q.ans - q.min, q.max - q.ans) || 1;
        var dist = Math.abs(guess - q.ans);
        var errPct = Math.min(1, dist / maxErr);
        var acc = Math.max(0, Math.round((1 - errPct) * 100));

        var prize = 200;
        var label = 'ПРОМАХ';
        if (errPct <= 0.03) { prize = 5000; label = 'ЯБЛОЧКО!'; }
        else if (errPct <= 0.12) { prize = 2500; label = 'ТОЧНО!'; }
        else if (errPct <= 0.25) { prize = 1000; label = 'БЛИЗКО!'; }

        S.accSum += acc;
        S.coins += prize;
        var gainedXp = Math.max(10, Math.round(acc / 2));
        S.xp += gainedXp;

        if (typeof state !== 'undefined' && state) {
            state.bank = (state.bank || 0) + prize;
            state.xp = (state.xp || 0) + gainedXp;
        }
        if (typeof saveBank === 'function') { try { saveBank(); } catch (e) {} }
        if (typeof incrementQuestProgress === 'function') { try { incrementQuestProgress('answer'); } catch (e) {} }
        if (typeof AudioManager !== 'undefined' && AudioManager.gunshot) { try { AudioManager.gunshot(); } catch (e) {} }

        var board = $('sniper-target-board');
        var bSize = board.clientWidth || 168;
        var center = bSize / 2;
        var radius = errPct * (center * 0.85);
        var angle = Math.random() * Math.PI * 2;
        var hx = center + Math.cos(angle) * radius;
        var hy = center + Math.sin(angle) * radius;

        var hole = document.createElement('div');
        hole.className = 'bullet-hole';
        hole.style.cssText = 'left:' + hx + 'px;top:' + hy + 'px;--glow-color:#f97316;';
        hole.innerHTML = '<span class="bullet-label" style="border-color:#f97316;color:#f97316;">' + fmt(guess) + '</span>';
        board.appendChild(hole);
        board.style.boxShadow = errPct <= 0.12 ? '0 0 24px rgba(34,197,94,.85)' : '0 0 18px rgba(249,115,22,.65)';

        $('sn-tablo').textContent = '🎯 ЦЕЛЬ: ' + fmt(q.ans);
        $('sn-tablo').style.color = '#22c55e';
        $('sn-status').textContent = label + ' ТОЧНОСТЬ ' + acc + '% (+' + fmt(prize) + ' МОНЕТ)';

        S.round++;
        updateHud();

        S.nextTimeout = setTimeout(function () {
            if (!S.running) return;
            if (S.round >= TOTAL_ROUNDS) finishRun();
            else nextRound();
        }, 1900);
    }

    function finishRun() {
        S.running = false;
        stopTimers();
        var avgAcc = TOTAL_ROUNDS > 0 ? Math.round(S.accSum / TOTAL_ROUNDS) : 0;

        try {
            var prevBest = parseInt(localStorage.getItem(BEST_SNIPER_KEY) || '0', 10) || 0;
            if (S.coins > prevBest) localStorage.setItem(BEST_SNIPER_KEY, String(S.coins));
        } catch (e) {}

        if (typeof syncData === 'function') { try { syncData(); } catch (e) {} }
        if (typeof AudioManager !== 'undefined' && AudioManager.win) { try { AudioManager.win(); } catch (e) {} }
        if (typeof trackFunnelEvent === 'function') { try { trackFunnelEvent('sniper_end', 'sniper'); } catch (e) {} }

        $('sn-res-acc').textContent = avgAcc + '%';
        $('sn-res-xp').textContent = '+' + fmt(S.xp);
        $('sn-res-coins').textContent = fmt(S.coins);
        var dbl = $('sn-double');
        if (dbl) {
            var canDouble = S.coins > 0 && !S.doubled;
            dbl.hidden = !canDouble;
            dbl.style.display = canDouble ? '' : 'none';
            dbl.disabled = false;
            dbl.textContent = (typeof state !== 'undefined' && state && state.isVip)
                ? '👑 ×2 БОНУС МОНЕТ (VIP)'
                : '🎬 ×2 МОНЕТ ЗА РЕКЛАМУ';
        }
        $('sn-result').hidden = false;
    }

    function doubleCoins() {
        if (S.doubled || S.coins <= 0) return;
        var btn = $('sn-double');
        if (btn) btn.disabled = true;
        var grant = function () {
            var bonus = S.coins;
            S.coins += bonus;
            S.doubled = true;
            if (typeof state !== 'undefined' && state) state.bank = (state.bank || 0) + bonus;
            if (typeof saveBank === 'function') { try { saveBank(); } catch (e) {} }
            if (typeof trackFunnelEvent === 'function') { try { trackFunnelEvent('ad_reward', 'sniper_x2'); } catch (e) {} }
            $('sn-coins').textContent = fmt(S.coins);
            $('sn-res-coins').textContent = fmt(S.coins);
            if (btn) { btn.hidden = true; btn.style.display = 'none'; }
            if (typeof showPopup === 'function') showPopup('🎉 ВЫИГРЫШ УДВОЕН: +' + fmt(bonus));
            if (typeof AudioManager !== 'undefined' && AudioManager.coinChime) { try { AudioManager.coinChime(); } catch (e) {} }
        };
        if (typeof state !== 'undefined' && state && state.isVip) {
            grant();
            return;
        }
        if (typeof showRewarded === 'function') {
            showRewarded(grant, function () {
                if (!S.doubled && btn) btn.disabled = false;
            });
        } else {
            grant();
        }
    }

    function startRun() {
        installScene();
        var pool = buildPool();
        if (!pool.length) {
            if (typeof showPopup === 'function') showPopup('Нет числовых вопросов');
            return;
        }
        stopTimers();
        S.running = true;
        S.locked = false;
        S.round = 0;
        S.coins = 0;
        S.xp = 0;
        S.accSum = 0;
        S.doubled = false;
        S.deck = pool;
        $('sn-result').hidden = true;

        if (typeof LEADERBOARD_API_URL !== 'undefined' && LEADERBOARD_API_URL) {
            try {
                fetch(LEADERBOARD_API_URL + '/api/counter', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ name: 'sniper_run' })
                }).catch(function () {});
            } catch (e) {}
        }
        if (typeof trackFunnelEvent === 'function') { try { trackFunnelEvent('sniper_start', 'sniper'); } catch (e) {} }

        if (typeof startTransition === 'function') {
            startTransition('scene-sniper', function () {
                nextRound();
            });
        } else {
            nextRound();
        }
    }

    function quitToMenu() {
        S.running = false;
        stopTimers();
        if (typeof goToMenu === 'function') {
            goToMenu();
        } else if (typeof startTransition === 'function') {
            startTransition('scene-start');
        }
    }

    window.startSniperMode = startRun;
    window.SniperMode = { start: startRun, quit: quitToMenu };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', installScene);
    } else {
        installScene();
    }
})();
