/* ===== БЕСКОНЕЧНАЯ ДОРОГА — режим без финала =====
   Подключается из index.html. Разметка и стили лежат в endless-scene.html,
   чтобы не дублировать игру. */
(function () {
    "use strict";

    var BEST_KEY = 'endlessRoadBest';
    var INTRO_KEY = 'endlessIntroSeen';
    var SCENE_URL = 'endless-scene.html';
    var BOARD = 'endless_board';
    var E = {
        running: false, deck: [], pos: 0,
        streak: 0, best: 0, coins: 0, shield: 1, used5050: false, usedRevive: false, doubled: false, submitted: false,
        trackedFirstAnswer: false,
        timer: null, timeLeft: 0, timeTotal: 0, locked: false, cur: null,
        introPage: 0
    };

    var INTRO_PAGES = [
        'Отвечайте без единой ошибки. Каждый верный ответ даёт +1 к серии, а монеты растут как «серия × серия × 50».<br><br>' +
        'Ошибка или конец времени забирает страховку. Когда страховок нет, забег окончен.',
        'На старте одна страховка. Ещё одна выдаётся каждые 10 верных ответов, всего не больше трёх.<br><br>' +
        'Подсказка 50/50 работает один раз за забег. Время на ответ падает с ростом серии. Рекорд считается по серии, а не по монетам.'
    ];

    function $(id) { return document.getElementById(id); }
    function shuffle(a) {
        for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
        return a;
    }
    function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
    function loadBest() { try { return parseInt(localStorage.getItem(BEST_KEY), 10) || 0; } catch (e) { return 0; } }
    function saveBest(v) { try { localStorage.setItem(BEST_KEY, String(v)); } catch (e) {} }
    function introSeen() { try { return localStorage.getItem(INTRO_KEY) === '1'; } catch (e) { return false; } }
    function markIntroSeen() { try { localStorage.setItem(INTRO_KEY, '1'); } catch (e) {} }

    // Игра встаёт на паузу при скрытой вкладке и во время рекламы: таймер режима тоже должен стоять.
    function blocked() {
        if (typeof isDocumentHidden === 'function' && isDocumentHidden()) return true;
        if (typeof document !== 'undefined' && document.hidden) return true;
        if (typeof state !== 'undefined' && state) {
            if (state.isAdPlaying) return true;
            if (state.isPaused) return true;
        }
        return false;
    }

    var pool = [];
    var allAnswers = [];
    function buildPool() {
        if (pool.length) return;
        try {
            if (typeof db !== 'undefined' && db.questions && db.themes) {
                db.themes.forEach(function (t) {
                    var arr = db.questions[t.id];
                    if (!arr) return;
                    arr.forEach(function (q) {
                        if (Array.isArray(q) && q.length >= 4) pool.push({ theme: t.title, data: q });
                    });
                });
                pool.forEach(function (p) {
                    for (var i = 1; i < p.data.length; i++) {
                        if (p.data[i] !== '' && allAnswers.indexOf(p.data[i]) === -1) allAnswers.push(p.data[i]);
                    }
                });
            }
        } catch (e) { console.error('Endless: нет базы вопросов', e); }
    }

    function difficulty(streak) {
        if (streak < 5) return { count: 4, time: 26 };
        if (streak < 10) return { count: 4, time: 20 };
        if (streak < 15) return { count: 6, time: 18 };
        if (streak < 20) return { count: 6, time: 14 };
        if (streak < 25) return { count: 8, time: 12 };
        return { count: 8, time: 9 };
    }

    function buildDeck() { return shuffle(pool.slice()); }

    function nextQuestion() {
        if (E.pos >= E.deck.length) { E.deck = buildDeck(); E.pos = 0; }
        return E.deck[E.pos++];
    }

    function optionsFor(q, count) {
        var correct = q[1];
        var wrongs = q.slice(2).filter(function (x) { return x !== correct && x !== ''; });
        var extras = allAnswers.filter(function (a) { return a !== correct && wrongs.indexOf(a) === -1; });
        shuffle(extras);
        while (wrongs.length < count - 1 && extras.length) wrongs.push(extras.shift());
        wrongs = wrongs.slice(0, count - 1);
        var opts = shuffle([correct].concat(wrongs));
        return { options: opts, correctIndex: opts.indexOf(correct) };
    }

    function updateHud() {
        if (!$('e-streak')) return;
        $('e-streak').textContent = E.streak;
        $('e-best').textContent = E.best;
        $('e-shield').textContent = E.shield;
        $('e-coins').textContent = fmt(E.coins);
    }

    function flash(msg) {
        var f = $('e-flash'); if (!f) return;
        f.textContent = msg; f.classList.add('show');
        setTimeout(function () { f.classList.remove('show'); }, 750);
    }

    function stopTimer() { if (E.timer) { clearInterval(E.timer); E.timer = null; } }

    function startTimer(seconds) {
        stopTimer();
        E.timeTotal = seconds * 1000; E.timeLeft = E.timeTotal;
        var bar = $('e-timerbar'); if (!bar) return;
        bar.style.width = '100%'; bar.classList.remove('low');
        E.timer = setInterval(function () {
            if (blocked()) return;
            E.timeLeft -= 100;
            var pct = Math.max(0, E.timeLeft / E.timeTotal * 100);
            bar.style.width = pct + '%';
            bar.classList.toggle('low', pct < 30);
            if (E.timeLeft <= 0) { stopTimer(); onTimeout(); }
        }, 100);
    }

    function askNext() {
        E.locked = false;
        var pick = nextQuestion();
        if (!pick) return;
        var d = difficulty(E.streak);
        var built = optionsFor(pick.data, d.count);
        E.cur = { pick: pick, built: built };

        $('e-theme').textContent = pick.theme;
        $('e-question').textContent = pick.data[0];
        var wrap = $('e-answers');
        wrap.className = 'e-answers' + (built.options.length > 4 ? ' one-col' : '');
        wrap.innerHTML = '';
        built.options.forEach(function (text, idx) {
            var b = document.createElement('button');
            b.className = 'e-answer'; b.type = 'button'; b.textContent = text;
            b.addEventListener('click', function () { answer(idx, b); });
            wrap.appendChild(b);
        });
        startTimer(d.time);
    }

    function revealCorrect() {
        if (!E.cur) return;
        var buttons = $('e-answers').querySelectorAll('.e-answer');
        var c = E.cur.built.correctIndex;
        if (buttons[c]) buttons[c].classList.add('correct');
    }

    function onTimeout() { if (E.locked) return; E.locked = true; revealCorrect(); fail('ВРЕМЯ ВЫШЛО'); }

    function answer(selected, btn) {
        if (E.locked || !E.running) return;
        E.locked = true; stopTimer();
        var correct = E.cur.built.correctIndex;
        var buttons = $('e-answers').querySelectorAll('.e-answer');
        if (selected === correct) {
            btn.classList.add('correct');
            if (!E.trackedFirstAnswer) {
                E.trackedFirstAnswer = true;
                if (typeof trackFunnelEvent === 'function') { try { trackFunnelEvent('endless_answer', 'endless'); } catch (e) {} }
            }
            E.streak++;
            var gain = E.streak * E.streak * 50;
            E.coins += gain;
            if (typeof state !== 'undefined') {
                state.bank = (state.bank || 0) + gain;
                state.xp = (state.xp || 0) + 10;
            }
            if (typeof saveBank === 'function') { try { saveBank(); } catch (e) {} }
            if (typeof incrementQuestProgress === 'function') { try { incrementQuestProgress('answer'); } catch (e) {} }
            if (typeof AudioManager !== 'undefined' && AudioManager.correct) { try { AudioManager.correct(); } catch (e) {} }
            if (E.streak > E.best) { E.best = E.streak; saveBest(E.best); }
            if (E.streak > 0 && E.streak % 10 === 0) { E.shield = Math.min(E.shield + 1, 3); flash('+1 СТРАХОВКА'); }
            if (typeof checkAch === 'function') {
                if (E.streak >= 10) { try { checkAch('Endless 10', 'ДЕСЯТКА'); } catch (e) {} }
                if (E.streak >= 25) { try { checkAch('Endless 25', 'МАРАФОНЕЦ'); } catch (e) {} }
                if (E.streak >= 50) { try { checkAch('Endless 50', 'НЕОСТАНОВИМЫЙ'); } catch (e) {} }
            }
            updateHud();
            flash('+1 · СЕРИЯ ' + E.streak);
            setTimeout(function () { if (E.running) askNext(); }, 650);
        } else {
            btn.classList.add('wrong');
            if (buttons[correct]) buttons[correct].classList.add('correct');
            fail('ОШИБКА');
        }
    }

    function fail(reason) {
        if (E.shield > 0) {
            E.shield--; updateHud();
            flash(reason + ' · СТРАХОВКА СПАСЛА');
            setTimeout(function () { if (E.running) { E.locked = false; askNext(); } }, 1150);
            return;
        }
        gameOver(reason);
    }

    function submitRun() {
        if (E.submitted) return;
        E.submitted = true;
        if (typeof LEADERBOARD_API_URL === 'undefined' || !LEADERBOARD_API_URL) return;
        var key = null;
        try { key = typeof leaderboardPlayerKey === 'function' ? leaderboardPlayerKey() : null; } catch (e) { key = null; }
        var name = 'Игрок';
        try { if (typeof leaderboardMyName === 'function') name = leaderboardMyName(); } catch (e) {}
        try {
            if (key) {
                fetch(LEADERBOARD_API_URL + '/api/score', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ board: BOARD, key: key, name: name, value: E.best })
                }).catch(function () {});
            }
            fetch(LEADERBOARD_API_URL + '/api/counter', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: 'endless_run' })
            }).catch(function () {});
        } catch (e) {}
    }

    function showResult(title) {
        var panel = $('e-result');
        if (!panel) return;
        if ($('e-result-title')) $('e-result-title').textContent = title || 'ЗАБЕГ ОКОНЧЕН';
        if ($('e-result-streak')) $('e-result-streak').textContent = E.streak;
        if ($('e-result-best')) $('e-result-best').textContent = E.best;
        if ($('e-result-coins')) $('e-result-coins').textContent = fmt(E.coins);
        var revive = $('e-revive');
        if (revive) {
            var showRevive = !(E.usedRevive || E.streak <= 0);
            revive.hidden = !showRevive;
            revive.style.display = showRevive ? '' : 'none';
            revive.disabled = false;
        }
        var dbl = $('e-double');
        if (dbl) {
            var showDouble = E.coins > 0 && !E.doubled;
            dbl.hidden = !showDouble;
            dbl.style.display = showDouble ? '' : 'none';
            dbl.disabled = false;
            dbl.textContent = (typeof state !== 'undefined' && state && state.isVip)
                ? '👑 ×2 БОНУС МОНЕТ (VIP)'
                : '🎬 ×2 МОНЕТ ЗА РЕКЛАМУ';
        }
        panel.hidden = false;
    }

    function hideOverlays() {
        if ($('e-result')) $('e-result').hidden = true;
        if ($('e-intro')) $('e-intro').hidden = true;
    }

    function gameOver(reason) {
        E.running = false; stopTimer();
        if (typeof AudioManager !== 'undefined' && AudioManager.lose) { try { AudioManager.lose(); } catch (e) {} }
        if (typeof syncData === 'function') { try { syncData(); } catch (e) {} }
        if (typeof trackFunnelEvent === 'function') { try { trackFunnelEvent('endless_end', 'endless'); } catch (e) {} }
        markBestOnButton();
        submitRun();
        showResult(reason === 'ВРЕМЯ ВЫШЛО' ? 'ВРЕМЯ ВЫШЛО' : 'ЗАБЕГ ОКОНЧЕН');
    }

    function beginRun() {
        buildPool();
        if (!pool.length) { if (typeof showPopup === 'function') showPopup('Нет вопросов для режима'); return; }
        hideOverlays();
        E.running = true;
        E.deck = buildDeck(); E.pos = 0;
        E.streak = 0; E.coins = 0; E.shield = 1; E.used5050 = false; E.usedRevive = false; E.doubled = false; E.submitted = false;
        E.trackedFirstAnswer = false;
        E.locked = false;
        E.best = loadBest();
        var b = $('e-5050'); if (b) b.disabled = false;
        updateHud();
        if (typeof trackFunnelEvent === 'function') { try { trackFunnelEvent('endless_start', 'endless'); } catch (e) {} }
        if (!introSeen()) {
            E.introPage = 0;
            renderIntro();
            if ($('e-intro')) $('e-intro').hidden = false;
            return;
        }
        askNext();
    }

    function renderIntro() {
        var text = $('e-intro-text');
        if (text) text.innerHTML = INTRO_PAGES[E.introPage];
        if ($('e-intro-page')) $('e-intro-page').textContent = (E.introPage + 1) + ' / ' + INTRO_PAGES.length;
        var next = $('e-intro-next');
        if (next) next.textContent = E.introPage === INTRO_PAGES.length - 1 ? 'НАЧАТЬ' : 'ДАЛЕЕ';
    }

    function introNext() {
        if (E.introPage < INTRO_PAGES.length - 1) {
            E.introPage++;
            renderIntro();
            return;
        }
        markIntroSeen();
        if ($('e-intro')) $('e-intro').hidden = true;
        askNext();
    }

    function doubleCoins() {
        if (E.doubled || E.coins <= 0) return;
        var dblBtn = $('e-double');
        if (dblBtn) dblBtn.disabled = true;
        var grant = function () {
            var bonus = E.coins;
            E.coins += bonus;
            E.doubled = true;
            if (typeof state !== 'undefined' && state) {
                state.bank = (state.bank || 0) + bonus;
            }
            if (typeof saveBank === 'function') { try { saveBank(); } catch (e) {} }
            if (typeof trackFunnelEvent === 'function') { try { trackFunnelEvent('ad_reward', 'endless_x2'); } catch (e) {} }
            updateHud();
            if ($('e-result-coins')) $('e-result-coins').textContent = fmt(E.coins);
            if (dblBtn) { dblBtn.hidden = true; dblBtn.style.display = 'none'; }
            if (typeof showPopup === 'function') { try { showPopup('🎉 МОНЕТЫ УДВОЕНЫ: +' + fmt(bonus)); } catch (e) {} }
            if (typeof AudioManager !== 'undefined' && AudioManager.coinChime) { try { AudioManager.coinChime(); } catch (e) {} }
        };
        if (typeof state !== 'undefined' && state && state.isVip) {
            grant();
            return;
        }
        if (typeof showRewarded === 'function') {
            showRewarded(grant, function () {
                if (!E.doubled && dblBtn) dblBtn.disabled = false;
            });
        } else {
            grant();
        }
    }

    function revive() {
        if (E.usedRevive || E.streak <= 0) return;
        var reviveBtn = $('e-revive');
        if (reviveBtn) reviveBtn.disabled = true;
        var grant = function () {
            E.usedRevive = true;
            if (reviveBtn) { reviveBtn.hidden = true; reviveBtn.style.display = 'none'; }
            E.shield = Math.max(E.shield, 1);
            E.running = true;
            E.locked = false;
            hideOverlays();
            updateHud();
            if (typeof Music !== 'undefined' && Music.setScene) { try { Music.setScene('scene-gameplay'); } catch (e) {} }
            askNext();
        };
        if (typeof showRewarded === 'function') {
            showRewarded(grant, function () {
                // реклама закрыта без награды или недоступна — даём попробовать ещё раз
                if (!E.usedRevive && reviveBtn) { reviveBtn.disabled = false; }
                if (E.usedRevive && typeof Music !== 'undefined' && Music.setScene) { try { Music.setScene('scene-gameplay'); } catch (e) {} }
            });
        } else {
            grant();
        }
    }

    function leaveToMenu() {
        E.running = false; stopTimer();
        markBestOnButton();
        submitRun();
        if (typeof syncData === 'function') { try { syncData(); } catch (e) {} }
        hideOverlays();
        if (typeof startTransition === 'function') startTransition('scene-start');
        if (typeof updateMenuUI === 'function') { try { updateMenuUI(); } catch (e) {} }
    }

    window.EndlessMode = {
        start: function () {
            beginRun();
            if (typeof Music !== 'undefined' && Music.setScene) { try { Music.setScene('scene-gameplay'); } catch (e) {} }
        },
        fiftyFifty: function () {
            if (!E.running || E.locked || E.used5050 || !E.cur) return;
            E.used5050 = true;
            var btn = $('e-5050'); if (btn) btn.disabled = true;
            var buttons = Array.prototype.slice.call($('e-answers').querySelectorAll('.e-answer'));
            var correct = E.cur.built.correctIndex;
            var wrongIdx = buttons.map(function (_, i) { return i; }).filter(function (i) { return i !== correct; });
            shuffle(wrongIdx);
            wrongIdx.slice(0, Math.max(0, buttons.length - 2)).forEach(function (i) {
                buttons[i].classList.add('dim'); buttons[i].disabled = true;
            });
        },
        quit: function () {
            if (E.running) {
                E.running = false; stopTimer();
                if (typeof showPopup === 'function') { try { showPopup('ЗАБЕГ ОКОНЧЕН. СЕРИЯ: ' + E.streak); } catch (e) {} }
            }
            leaveToMenu();
        }
    };

    function markBestOnButton() {
        var rec = loadBest();
        var b = document.querySelector('[data-testid="endless-btn"]');
        if (b && rec > 0) {
            b.innerHTML = 'БЕСКОНЕЧНАЯ ДОРОГА<span style="font-size:8px;line-height:1;letter-spacing:0;color:#94a3b8;margin-top:2px;">РЕКОРД: ' + rec + '</span>';
        }
    }

    function install(sceneHtml) {
        var anchor = document.getElementById('scene-gameover-win');
        if (!anchor) { console.error('Endless: не найден якорь сцены'); return; }

        var holder = document.createElement('div');
        holder.innerHTML = sceneHtml;
        Array.prototype.slice.call(holder.childNodes).forEach(function (n) {
            anchor.parentNode.insertBefore(n, anchor);
        });

        var fifty = document.querySelector('[data-action="5050"]');
        var quit = document.querySelector('[data-action="quit"]');
        if (fifty) fifty.addEventListener('click', window.EndlessMode.fiftyFifty);
        if (quit) quit.addEventListener('click', function () { window.EndlessMode.quit(); });

        var introNextBtn = $('e-intro-next');
        if (introNextBtn) introNextBtn.addEventListener('click', introNext);
        var reviveBtn = $('e-revive');
        if (reviveBtn) reviveBtn.addEventListener('click', revive);
        var doubleBtn = $('e-double');
        if (doubleBtn) doubleBtn.addEventListener('click', doubleCoins);
        var againBtn = $('e-again');
        if (againBtn) againBtn.addEventListener('click', function () { beginRun(); if (typeof Music !== 'undefined' && Music.setScene) { try { Music.setScene('scene-gameplay'); } catch (e) {} } });
        var menuBtn = $('e-menu');
        if (menuBtn) menuBtn.addEventListener('click', leaveToMenu);

        // кнопка в главном меню
        var store = document.querySelector('[data-testid="store-btn"]');
        if (store && !document.querySelector('[data-testid="endless-btn"]')) {
            var btn = document.createElement('button');
            btn.setAttribute('data-testid', 'endless-btn');
            btn.type = 'button';
            btn.style.cssText = 'font-family:var(--font-main);font-size:12px;line-height:1.25;letter-spacing:0;border-color:#22c55e;color:#22c55e;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;height:54px;padding:6px 8px;';
            btn.innerHTML = 'БЕСКОНЕЧНАЯ ДОРОГА';
            btn.addEventListener('click', function () {
                if (typeof startTransition === 'function') startTransition('scene-endless', function () { window.EndlessMode.start(); });
            });
            store.parentNode.insertBefore(btn, store.nextSibling);
        }
        markBestOnButton();
    }

    function init() {
        if (document.getElementById('scene-endless')) { markBestOnButton(); return; }
        fetch(SCENE_URL, { cache: 'no-store' })
            .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
            .then(function (html) { install(html); })
            .catch(function (err) {
                console.error('Endless: не удалось загрузить ' + SCENE_URL + ' (нужен http-сервер)', err);
            });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
