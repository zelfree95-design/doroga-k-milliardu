/* ===== БЕСКОНЕЧНАЯ ДОРОГА — отдельный режим (только для разработки) =====
   Подключается из index.html по флагу ?dev=1 (или localStorage.endlessDev=1).
   Разметка и стили лежат в endless-scene.html, чтобы не дублировать игру. */
(function () {
    "use strict";

    var BEST_KEY = 'endlessRoadBest';
    var SCENE_URL = 'endless-scene.html';
    var E = {
        running: false, deck: [], pos: 0,
        streak: 0, best: 0, coins: 0, shield: 1, used5050: false,
        timer: null, timeLeft: 0, timeTotal: 0, locked: false, cur: null
    };

    function $(id) { return document.getElementById(id); }
    function shuffle(a) {
        for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
        return a;
    }
    function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
    function loadBest() { try { return parseInt(localStorage.getItem(BEST_KEY), 10) || 0; } catch (e) { return 0; } }
    function saveBest(v) { try { localStorage.setItem(BEST_KEY, String(v)); } catch (e) {} }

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
            E.streak++;
            var gain = E.streak * E.streak * 50;
            E.coins += gain;
            if (typeof state !== 'undefined') {
                state.bank = (state.bank || 0) + gain;
                state.xp = (state.xp || 0) + 10;
            }
            if (typeof saveBank === 'function') { try { saveBank(); } catch (e) {} }
            if (typeof incrementQuestProgress === 'function') { try { incrementQuestProgress('answer'); } catch (e) {} }
            if (E.streak > E.best) { E.best = E.streak; saveBest(E.best); }
            if (E.streak > 0 && E.streak % 10 === 0) { E.shield = Math.min(E.shield + 1, 3); flash('+1 СТРАХОВКА'); }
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
        gameOver();
    }

    function gameOver() {
        E.running = false; stopTimer();
        if (typeof syncData === 'function') { try { syncData(); } catch (e) {} }
        markBestOnButton();
        if (typeof showPopup === 'function') {
            try { showPopup('ЗАБЕГ ОКОНЧЕН. СЕРИЯ: ' + E.streak + ' · В БАНК: +' + fmt(E.coins)); } catch (e) {}
        }
        setTimeout(function () {
            if (typeof startTransition === 'function') startTransition('scene-start');
            if (typeof updateMenuUI === 'function') { try { updateMenuUI(); } catch (e) {} }
        }, 900);
    }

    window.EndlessMode = {
        start: function () {
            buildPool();
            if (!pool.length) { if (typeof showPopup === 'function') showPopup('Нет вопросов для режима'); return; }
            E.running = true;
            E.deck = buildDeck(); E.pos = 0;
            E.streak = 0; E.coins = 0; E.shield = 1; E.used5050 = false; E.locked = false;
            E.best = loadBest();
            var b = $('e-5050'); if (b) b.disabled = false;
            updateHud();
            askNext();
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
            if (!E.running) return;
            E.running = false; stopTimer();
            markBestOnButton();
            if (typeof showPopup === 'function') { try { showPopup('ЗАБЕГ ОКОНЧЕН. СЕРИЯ: ' + E.streak); } catch (e) {} }
            if (typeof startTransition === 'function') startTransition('scene-start');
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

        // привязка кнопок подсказок без inline-обработчиков
        var fifty = document.querySelector('[data-action="5050"]');
        var quit = document.querySelector('[data-action="quit"]');
        if (fifty) fifty.addEventListener('click', window.EndlessMode.fiftyFifty);
        if (quit) quit.addEventListener('click', function () { window.EndlessMode.quit(); });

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
