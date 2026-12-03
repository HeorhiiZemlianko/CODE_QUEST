/* ======================================================================
   app.js – Application controller, view renderers, and event bindings
   Loads last after questions, reference, progress, achievements,
   feedback, game, and navigation modules.
   ====================================================================== */
(function (global) {
  'use strict';
  const CppQuest = (global.CppQuest = global.CppQuest || {});

  const { escHtml } = CppQuest.Feedback;

  let currentMapFilter = 'all';
  let currentMistakesFilter = 'active';
  let currentRefTopic = 'all';
  let currentRefQuery = '';

  function $(id) { return document.getElementById(id); }

  // ── Fisher-Yates shuffle ───────────────────────────────────────────────
  function shuffle(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function getQuestionById(id) {
    return (CppQuest.QUESTIONS || []).find(q => q.id === id) || null;
  }

  function getTopicById(id) {
    return (CppQuest.TOPICS || []).find(t => t.id === id) || { id, title: id, shortTitle: id, icon: '📘' };
  }

  // ── Render Header HUD ──────────────────────────────────────────────────
  function renderHUD(state) {
    const rank = CppQuest.Progress.getRankForXP(state.xp);
    if ($('hud-level')) $('hud-level').textContent = String(rank.rank);
    if ($('hud-xp')) $('hud-xp').textContent = `${state.xp} XP`;
    if ($('hud-streak')) $('hud-streak').textContent = String(state.streak);

    const unresolved = CppQuest.Progress.getUnresolvedMistakes(state).length;
    const badge = $('nav-mistakes-badge');
    if (badge) {
      badge.textContent = String(unresolved);
      badge.hidden = unresolved === 0;
    }
  }

  // ── Render Home View ───────────────────────────────────────────────────
  function renderHome() {
    const state = CppQuest.Progress.load();
    renderHUD(state);

    const rank = CppQuest.Progress.getRankForXP(state.xp);
    const nextRank = CppQuest.Progress.getNextRank(state.xp);
    const toNext = CppQuest.Progress.getXPToNextRank(state.xp);
    const rankPct = CppQuest.Progress.getRankProgress(state.xp);
    const completedCount = CppQuest.Progress.completedLevelsCount(state);
    const totalLevels = (CppQuest.LEVELS || []).length;
    const masteryPct = CppQuest.Progress.getOverallMastery(state);
    const totalQuestions = (CppQuest.QUESTIONS || []).length;

    if ($('home-rank-title')) $('home-rank-title').textContent = `Уровень ${rank.rank} · ${rank.title}`;
    if ($('home-rank-next')) {
      $('home-rank-next').textContent = nextRank
        ? `До ранга «${nextRank.title}»: ${toNext} XP`
        : 'Максимальный ранг достигнут!';
    }
    if ($('home-rank-progress')) $('home-rank-progress').value = rankPct;

    if ($('home-xp')) $('home-xp').textContent = `${state.xp} XP`;
    if ($('home-streak-best')) $('home-streak-best').textContent = `Лучшая серия: ${state.bestStreak} подряд`;
    if ($('home-levels-done')) $('home-levels-done').textContent = `${completedCount} / ${totalLevels}`;

    const nextPlayableId = CppQuest.Progress.getNextPlayableLevelId(state, CppQuest.LEVELS);
    const nextLevel = (CppQuest.LEVELS || []).find(l => l.id === nextPlayableId);
    const tierDiff = nextLevel ? CppQuest.DIFFICULTIES[nextLevel.difficulty] : null;
    if ($('home-tier-status')) {
      $('home-tier-status').textContent = completedCount >= totalLevels
        ? 'Кампания пройдена полностью!'
        : `Текущий этап: ${tierDiff ? tierDiff.title : 'Новичок'}`;
    }

    const totalAch = (CppQuest.Achievements.LIST || []).length;
    if ($('home-achievements-done')) {
      $('home-achievements-done').textContent = `${state.achievements.length} / ${totalAch}`;
    }

    const ring = $('home-mastery-ring');
    if (ring) ring.setAttribute('value', String(masteryPct));
    if ($('home-mastery-pct')) $('home-mastery-pct').textContent = `${masteryPct}%`;
    if ($('home-questions-solved')) {
      $('home-questions-solved').textContent = `Решено задач: ${state.solvedQuestionIds.length} из ${totalQuestions}`;
    }

    const contHint = $('continue-hint');
    if (contHint && nextLevel) {
      contHint.textContent = completedCount === 0 && state.xp === 0
        ? `Стартовый квест: Уровень 1 — «${CppQuest.LEVELS[0].title}»`
        : `Следующий шаг: Уровень ${nextLevel.id} — «${nextLevel.title}»`;
    }

    // Home Roadmap
    const track = $('home-roadmap');
    if (track) {
      const tiers = ['beginner', 'programmer', 'master'];
      track.innerHTML = '';

      tiers.forEach(tierKey => {
        const diff = CppQuest.DIFFICULTIES[tierKey];
        const tierLevels = (CppQuest.LEVELS || []).filter(l => l.difficulty === tierKey);
        const doneInTier = tierLevels.filter(l => !!state.completedLevels[l.id]).length;
        const allDone = doneInTier === tierLevels.length;
        const hasCurrent = tierLevels.some(
          l => CppQuest.Progress.isLevelUnlocked(state, l) && !state.completedLevels[l.id]
        );

        const stage = document.createElement('article');
        stage.className = `roadmap-stage${allDone ? ' is-complete' : hasCurrent ? ' is-current' : ''}`;
        stage.innerHTML = `
          <div class="roadmap-stage-head">
            <h3>Этап ${diff.tierNumber}. ${escHtml(diff.title)}</h3>
            <span class="badge ${diff.badgeClass}">${doneInTier} / ${tierLevels.length}</span>
          </div>
          <p class="stat-sub">${escHtml(diff.description)}</p>
        `;

        const nodesWrap = document.createElement('div');
        nodesWrap.className = 'roadmap-nodes';
        tierLevels.forEach(lvl => {
          const isDone = !!state.completedLevels[lvl.id];
          const isUnlocked = CppQuest.Progress.isLevelUnlocked(state, lvl);

          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `roadmap-node ${isDone ? 'is-done' : isUnlocked ? 'is-available' : 'is-locked'}`;
          btn.disabled = !isUnlocked;
          btn.title = isUnlocked
            ? `Уровень ${lvl.id}: ${lvl.title}`
            : `Откроется после уровня ${lvl.id - 1} и ${lvl.requiredXp} XP`;
          btn.textContent = isDone ? `✓ Ур. ${lvl.id}` : isUnlocked ? `▶ Ур. ${lvl.id}` : `🔒 Ур. ${lvl.id}`;
          btn.addEventListener('click', () => launchLevel(lvl, 'home'));
          nodesWrap.appendChild(btn);
        });

        stage.appendChild(nodesWrap);
        track.appendChild(stage);
      });
    }
  }

  // ── Launch Campaign Level Helper ───────────────────────────────────────
  function launchLevel(lvl, originView) {
    if (!lvl) return;
    CppQuest.Game.startSession({
      mode: 'campaign',
      levelObj: lvl,
      badgeText: `Уровень ${lvl.id}`,
      title: lvl.title,
      questionIds: lvl.questionIds,
      originView: originView || 'map',
    });
  }

  // ── Render Campaign Map ────────────────────────────────────────────────
  function renderMap() {
    const state = CppQuest.Progress.load();
    renderHUD(state);

    const container = $('campaign-map-container');
    if (!container) return;
    container.innerHTML = '';

    const tiers = currentMapFilter === 'all'
      ? ['beginner', 'programmer', 'master']
      : [currentMapFilter];

    tiers.forEach(tierKey => {
      const diff = CppQuest.DIFFICULTIES[tierKey];
      const tierLevels = (CppQuest.LEVELS || []).filter(l => l.difficulty === tierKey);
      const doneInTier = tierLevels.filter(l => !!state.completedLevels[l.id]).length;

      const group = document.createElement('section');
      group.className = 'tier-group';
      group.innerHTML = `
        <header class="tier-group-header">
          <div>
            <h2>Этап ${diff.tierNumber}. ${escHtml(diff.title)}</h2>
            <p class="stat-sub">${escHtml(diff.description)}</p>
          </div>
          <span class="badge ${diff.badgeClass}">Пройдено: ${doneInTier} из ${tierLevels.length}</span>
        </header>
      `;

      const grid = document.createElement('div');
      grid.className = 'levels-grid';

      tierLevels.forEach(lvl => {
        const comp = state.completedLevels[lvl.id];
        const unlocked = CppQuest.Progress.isLevelUnlocked(state, lvl);
        const starsStr = comp ? '★'.repeat(comp.stars) + '☆'.repeat(3 - comp.stars) : '';

        const statusBadge = comp
          ? `<span class="badge badge-emerald">Пройден (${comp.bestAccuracy || 100}%)</span>`
          : unlocked
            ? '<span class="badge badge-cyan">Доступен</span>'
            : '<span class="badge badge-slate">Закрыт</span>';

        const topicTags = (lvl.topics || []).map(tid => {
          const t = getTopicById(tid);
          return `<span class="topic-tag">${escHtml(t.icon)} ${escHtml(t.shortTitle)}</span>`;
        }).join('');

        const card = document.createElement('article');
        card.className = `level-card ${comp ? 'is-completed ' : ''}${unlocked ? 'is-unlocked' : 'is-locked'}`;
        card.innerHTML = `
          <div class="level-card-top">
            <span class="level-num">УРОВЕНЬ ${lvl.id}</span>
            ${statusBadge}
          </div>
          <h3>${escHtml(lvl.title)}</h3>
          <p class="level-desc">${escHtml(lvl.description)}</p>
          <div class="level-topics">${topicTags}</div>
          <div class="level-meta">
            <span>Заданий: ${lvl.questionIds.length}</span>
            <span>Открытие: ${lvl.requiredXp} XP</span>
            <span>Бонус: +${lvl.bonusXp} XP</span>
          </div>
          <footer>
            <span class="stars-inline text-accent">${starsStr}</span>
          </footer>
        `;

        const footer = card.querySelector('footer');
        const btn = document.createElement('button');
        btn.type = 'button';
        if (unlocked) {
          btn.className = comp ? 'btn btn-secondary btn-sm' : 'btn btn-primary btn-sm';
          btn.textContent = comp ? 'Пройти снова' : 'Играть →';
          btn.addEventListener('click', () => launchLevel(lvl, 'map'));
        } else {
          btn.className = 'btn btn-secondary btn-sm';
          btn.disabled = true;
          const prevPassed = !!state.completedLevels[lvl.id - 1];
          btn.textContent = prevPassed
            ? `Нужно ${lvl.requiredXp} XP`
            : `Пройдите ур. ${lvl.id - 1}`;
        }
        footer.appendChild(btn);

        grid.appendChild(card);
      });

      group.appendChild(grid);
      container.appendChild(group);
    });
  }

  // ── Render Practice Mode ───────────────────────────────────────────────
  function renderPractice() {
    const state = CppQuest.Progress.load();
    renderHUD(state);

    const grid = $('practice-topics-grid');
    const diffSelect = $('practice-difficulty');
    const countSelect = $('practice-count');
    if (!grid) return;

    const chosenDiff = diffSelect ? diffSelect.value : 'all';
    const chosenCount = countSelect ? countSelect.value : '5';

    grid.innerHTML = '';

    (CppQuest.TOPICS || []).forEach(topic => {
      const matching = (CppQuest.QUESTIONS || []).filter(q => {
        if (q.topic !== topic.id) return false;
        if (chosenDiff !== 'all' && q.difficulty !== chosenDiff) return false;
        return true;
      });

      const mastery = CppQuest.Progress.getTopicMasteryPercent(state, topic.id);
      const solvedInTopic = (CppQuest.QUESTIONS || []).filter(
        q => q.topic === topic.id && state.solvedQuestionIds.includes(q.id)
      ).length;
      const totalInTopic = (CppQuest.QUESTIONS || []).filter(q => q.topic === topic.id).length;

      const card = document.createElement('article');
      card.className = 'practice-card';
      card.innerHTML = `
        <div class="practice-card-head">
          <span class="badge badge-indigo">${escHtml(topic.icon)} Тема ${topic.number}</span>
          <span class="badge ${matching.length ? 'badge-cyan' : 'badge-slate'}">${matching.length} задач</span>
        </div>
        <h3>${escHtml(topic.title)}</h3>
        <p>${escHtml(topic.description)}</p>
        <div class="practice-mastery-row">
          <div style="display:flex;justify-content:space-between;">
            <span>Освоено задач: ${solvedInTopic} из ${totalInTopic}</span>
            <span>Точность: ${mastery}%</span>
          </div>
          <progress class="xp-progress" value="${solvedInTopic}" max="${Math.max(1, totalInTopic)}" aria-label="Освоение темы ${escHtml(topic.title)}"></progress>
        </div>
        <footer></footer>
      `;

      const footer = card.querySelector('footer');
      const btn = document.createElement('button');
      btn.type = 'button';
      if (matching.length === 0) {
        btn.className = 'btn btn-secondary btn-sm';
        btn.disabled = true;
        btn.textContent = 'Только для «Мастер C++»';
      } else {
        btn.className = 'btn btn-primary btn-sm';
        const limit = chosenCount === 'all' ? matching.length : Math.min(Number(chosenCount), matching.length);
        btn.textContent = `Тренировать (${limit}) →`;
        btn.addEventListener('click', () => {
          const picked = shuffle(matching).slice(0, limit).map(q => q.id);
          const diffTitle = chosenDiff === 'all'
            ? 'Смешанная'
            : (CppQuest.DIFFICULTIES[chosenDiff] ? CppQuest.DIFFICULTIES[chosenDiff].title : chosenDiff);
          CppQuest.Game.startSession({
            mode: 'practice',
            badgeText: `Тренировка · ${diffTitle}`,
            title: topic.title,
            questionIds: picked,
            originView: 'practice',
          });
        });
      }
      footer.appendChild(btn);
      grid.appendChild(card);
    });
  }

  // ── Format correct answer summary for Mistakes card ────────────────────
  function formatCorrectAnswer(q) {
    if (!q) return '—';
    switch (q.type) {
      case 'choice':
        return q.options[q.correctIndex] || '—';
      case 'output':
        return q.inputMode === 'options' ? (q.options[q.correctIndex] || '—') : String(q.expectedOutput ?? '—');
      case 'find_bug':
        return `Строка ${q.bugLine}: ${(q.fixes[q.correctFixIndex] || '').trim()}`;
      case 'fill_code':
      case 'mini_task':
        return (q.blanks || []).map(b => `${b.id}: ${b.correctToken}`).join(', ');
      case 'order_lines':
        return (q.correctLines || []).map(l => l.trim()).join(' → ');
      case 'loop_trace':
        return (q.fields || []).map(f => f.options[f.correctIndex]).join(' | ');
      case 'logic_truth':
        if (q.subtype === 'switches') {
          return (q.variables || []).map(v => `${v.name}=${q.expectedValues[v.name]}`).join(', ');
        }
        return (q.rows || []).map(r => (r.expected ? 'true' : 'false')).join(' / ');
      case 'array_ops':
        return `{ ${(q.expectedCells || []).join(', ')} }`;
      default:
        return '—';
    }
  }

  // ── Render Mistakes View ───────────────────────────────────────────────
  function renderMistakes() {
    const state = CppQuest.Progress.load();
    renderHUD(state);

    const summaryEl = $('mistakes-summary');
    const listEl = $('mistakes-list');
    const retryAllBtn = $('btn-retry-all-mistakes');
    if (!listEl) return;

    const allMistakes = state.mistakes || [];
    const active = allMistakes.filter(m => !m.resolved);
    const resolved = allMistakes.filter(m => m.resolved);

    if (summaryEl) {
      summaryEl.innerHTML = `
        <span class="badge badge-rose">Требуют повторения: ${active.length}</span>
        <span class="badge badge-emerald">Освоено после повторения: ${resolved.length}</span>
      `;
    }

    if (retryAllBtn) {
      retryAllBtn.hidden = active.length === 0;
    }

    const filtered = currentMistakesFilter === 'active'
      ? active
      : currentMistakesFilter === 'resolved'
        ? resolved
        : allMistakes;

    listEl.innerHTML = '';

    if (!filtered.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      if (allMistakes.length === 0) {
        empty.innerHTML = `
          <h3>Ошибок пока нет — идеальный старт!</h3>
          <p>Если встретится трудная задача в кампании или тренировке, она автоматически появится здесь с подробным разбором и кнопкой повторения.</p>
          <button type="button" class="btn btn-primary" data-go="map">Перейти к карте обучения</button>
        `;
      } else if (currentMistakesFilter === 'active') {
        empty.innerHTML = `
          <h3>Все ошибки отработаны!</h3>
          <p>Отличная настойчивость — каждое проблемное задание успешно решено повторно.</p>
          <button type="button" class="btn btn-secondary" data-go="practice">Закрепить в тренировке</button>
        `;
      } else {
        empty.innerHTML = `
          <h3>В этой категории пока пусто</h3>
          <p>Решите задания из списка «Требуют повторения», и они отметятся как освоенные.</p>
        `;
      }
      listEl.appendChild(empty);
      return;
    }

    filtered
      .slice()
      .sort((a, b) => (b.lastWrong || b.timestamp) - (a.lastWrong || a.timestamp))
      .forEach(m => {
        const q = getQuestionById(m.questionId);
        if (!q) return;
        const topic = getTopicById(q.topic);
        const diff = CppQuest.DIFFICULTIES[q.difficulty] || CppQuest.DIFFICULTIES.beginner;
        const correctStr = formatCorrectAnswer(q);

        const card = document.createElement('article');
        card.className = `mistake-card${m.resolved ? ' is-resolved' : ''}`;
        card.innerHTML = `
          <div class="mistake-head">
            <div class="mistake-badges">
              <span class="badge badge-slate">${escHtml(topic.icon)} ${escHtml(topic.shortTitle)}</span>
              <span class="badge ${diff.badgeClass}">${escHtml(diff.title)}</span>
              ${m.resolved
                ? '<span class="badge badge-emerald">Освоено ✓</span>'
                : `<span class="badge badge-rose">Ошибок: ${m.attempts || 1}</span>`}
            </div>
            <button type="button" class="btn ${m.resolved ? 'btn-secondary' : 'btn-primary'} btn-sm retry-one-btn">
              Попробовать ещё раз
            </button>
          </div>
          <p style="margin:0;font-weight:600;">${escHtml(q.prompt)}</p>
          ${q.code ? CppQuest.Game.renderCodeWindow(q.code, 'Фрагмент задачи') : ''}
          <div class="mistake-answers">
            <div class="mistake-answer-box">
              <strong>Ваш предыдущий ответ</strong>
              <code>${escHtml(m.userAnswer || '—')}</code>
            </div>
            <div class="mistake-answer-box">
              <strong>Правильный ответ</strong>
              <code class="text-success">${escHtml(correctStr)}</code>
            </div>
          </div>
          <p class="mistake-explain"><strong>Объяснение:</strong> ${escHtml(q.explanation)}</p>
        `;

        const retryBtn = card.querySelector('.retry-one-btn');
        if (retryBtn) {
          retryBtn.addEventListener('click', () => {
            CppQuest.Game.startSession({
              mode: 'retry',
              badgeText: 'Повторение ошибки',
              title: topic.title,
              questionIds: [q.id],
              originView: 'mistakes',
            });
          });
        }

        listEl.appendChild(card);
      });
  }

  // ── Render Achievements View ───────────────────────────────────────────
  function renderAchievements() {
    const state = CppQuest.Progress.load();
    renderHUD(state);

    const list = CppQuest.Achievements.getDisplayList(state);
    const unlockedCount = list.filter(a => a.unlocked).length;

    if ($('achievements-counter')) {
      $('achievements-counter').textContent = `Открыто: ${unlockedCount} из ${list.length}`;
    }

    const grid = $('achievements-grid');
    if (!grid) return;
    grid.innerHTML = '';

    list.forEach(ach => {
      const card = document.createElement('article');
      card.className = `ach-card ${ach.unlocked ? 'is-unlocked' : 'is-locked'}`;
      card.innerHTML = `
        <div class="ach-top">
          <span class="ach-icon" aria-hidden="true">${escHtml(ach.icon)}</span>
          <div>
            <h3>${escHtml(ach.title)}</h3>
            <span class="badge ${ach.unlocked ? 'badge-amber' : 'badge-slate'}">
              ${ach.unlocked ? 'Получено ✓' : 'Закрыто'}
            </span>
          </div>
        </div>
        <p class="ach-desc">${escHtml(ach.desc)}</p>
        <div class="ach-progress-meta">
          <span>Прогресс</span>
          <strong>${escHtml(ach.unlocked ? 'Открыто' : ach.progressText)}</strong>
        </div>
      `;
      grid.appendChild(card);
    });
  }

  // ── Interactive Truth Playground inside Reference ──────────────────────
  function buildTruthPlayground() {
    const box = document.createElement('div');
    box.className = 'truth-playground';
    let a = true;
    let b = false;

    box.innerHTML = `
      <div class="truth-playground-controls">
        <strong>Интерактивная лаборатория логики:</strong>
        <button type="button" class="btn btn-sm btn-secondary" data-var="a"></button>
        <button type="button" class="btn btn-sm btn-secondary" data-var="b"></button>
      </div>
      <div class="truth-outputs"></div>
    `;

    const btnA = box.querySelector('[data-var="a"]');
    const btnB = box.querySelector('[data-var="b"]');
    const outWrap = box.querySelector('.truth-outputs');

    function sync() {
      btnA.textContent = `a = ${a ? 'true' : 'false'}`;
      btnB.textContent = `b = ${b ? 'true' : 'false'}`;
      const chips = [
        { expr: 'a && b', val: a && b },
        { expr: 'a || b', val: a || b },
        { expr: '!a', val: !a },
        { expr: '!(a && b)', val: !(a && b) },
        { expr: 'a != b (XOR)', val: a !== b },
      ];
      outWrap.innerHTML = chips.map(c => `
        <span class="truth-chip">
          ${escHtml(c.expr)} = <strong class="${c.val ? 'text-success' : 'text-danger'}">${c.val ? 'true (1)' : 'false (0)'}</strong>
        </span>
      `).join('');
    }

    btnA.addEventListener('click', () => { a = !a; sync(); });
    btnB.addEventListener('click', () => { b = !b; sync(); });
    sync();
    return box;
  }

  // ── Render C++ Reference View ──────────────────────────────────────────
  function renderReferenceNav() {
    const navEl = $('reference-nav');
    if (!navEl) return;

    const entries = CppQuest.REFERENCE || [];
    navEl.innerHTML = '';

    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = `pill-btn${currentRefTopic === 'all' ? ' is-active' : ''}`;
    allBtn.textContent = 'Все разделы';
    allBtn.addEventListener('click', () => {
      currentRefTopic = 'all';
      renderReferenceNav();
      renderReferenceList();
    });
    navEl.appendChild(allBtn);

    entries.forEach(entry => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pill-btn${currentRefTopic === entry.id ? ' is-active' : ''}`;
      btn.textContent = `${entry.icon} ${entry.title}`;
      btn.addEventListener('click', () => {
        currentRefTopic = entry.id;
        renderReferenceNav();
        renderReferenceList();
      });
      navEl.appendChild(btn);
    });
  }

  function renderReferenceList() {
    const listEl = $('reference-list');
    if (!listEl) return;

    const entries = CppQuest.REFERENCE || [];
    const q = currentRefQuery.trim().toLowerCase();

    const filtered = entries.filter(entry => {
      if (currentRefTopic !== 'all' && entry.id !== currentRefTopic) return false;
      if (!q) return true;
      const blob = [
        entry.title,
        entry.definition,
        entry.syntax,
        entry.example,
        entry.explanation,
        entry.pitfall,
        ...(entry.tips || []),
      ].join(' ').toLowerCase();
      return blob.includes(q);
    });

    listEl.innerHTML = '';

    if (!filtered.length) {
      listEl.innerHTML = `
        <div class="empty-state">
          <h3>Ничего не найдено</h3>
          <p>Попробуйте другой запрос (например: <code>vector</code>, <code>for</code>, <code>==</code> или <code>getline</code>).</p>
        </div>
      `;
      return;
    }

    filtered.forEach(entry => {
      const card = document.createElement('article');
      card.className = 'ref-card';
      card.innerHTML = `
        <header class="ref-card-header">
          <h2>${escHtml(entry.icon)} ${escHtml(entry.title)}</h2>
          <button type="button" class="btn btn-outline btn-sm ref-practice-btn">
            Потренировать тему →
          </button>
        </header>
        <div class="ref-grid">
          <div class="ref-block">
            <h3>Что это такое</h3>
            <p>${escHtml(entry.definition)}</p>
            ${entry.tips && entry.tips.length
              ? `<ul style="margin:0.65rem 0 0;padding-inline-start:1.15rem;color:#cbd5e1;font-size:0.88rem;">
                   ${entry.tips.map(t => `<li>${escHtml(t)}</li>`).join('')}
                 </ul>`
              : ''}
          </div>
          <div class="ref-block">
            <h3>Синтаксис</h3>
            ${CppQuest.Game.renderCodeWindow(entry.syntax, 'Синтаксис C++17')}
          </div>
        </div>
        <div class="ref-block">
          <h3>Рабочий пример</h3>
          ${CppQuest.Game.renderCodeWindow(entry.example, 'example.cpp')}
          <p style="margin-top:0.65rem;">${escHtml(entry.explanation)}</p>
        </div>
        <div class="ref-block ref-pitfall">
          <h3>⚠️ Частая ошибка новичков</h3>
          <p>${escHtml(entry.pitfall)}</p>
        </div>
      `;

      if (entry.interactiveType === 'truth_playground') {
        card.appendChild(buildTruthPlayground());
      }

      const pracBtn = card.querySelector('.ref-practice-btn');
      if (pracBtn) {
        pracBtn.addEventListener('click', () => {
          const matching = (CppQuest.QUESTIONS || []).filter(item => item.topic === entry.id);
          if (matching.length) {
            CppQuest.Game.startSession({
              mode: 'practice',
              badgeText: 'Практика из шпаргалки',
              title: entry.title,
              questionIds: shuffle(matching).slice(0, 5).map(item => item.id),
              originView: 'reference',
            });
          }
        });
      }

      listEl.appendChild(card);
    });
  }

  // ── Progress Ring attr() Fallback via MutationObserver ──────────────────
  function initProgressRingFallback() {
    document.querySelectorAll('progress.progress-ring').forEach(ring => {
      const sync = () => {
        ring.style.setProperty('--value', ring.getAttribute('value') || '0');
      };
      sync();
      const observer = new MutationObserver(sync);
      observer.observe(ring, { attributes: true, attributeFilter: ['value'] });
    });
  }

  // ── Native <dialog> & Invoker Commands Fallbacks ───────────────────────
  function initDialogs() {
    const resetDialog = $('reset-dialog');
    const openResetBtn = $('btn-open-reset');

    // Fallback when Invoker Commands (command="show-modal") is unsupported
    if (openResetBtn && resetDialog && !('commandForElement' in HTMLButtonElement.prototype)) {
      openResetBtn.addEventListener('click', () => {
        if (!resetDialog.open) resetDialog.showModal();
      });
    }

    if (resetDialog) {
      resetDialog.addEventListener('close', () => {
        if (resetDialog.returnValue === 'confirm') {
          resetDialog.returnValue = '';
          const fresh = CppQuest.Progress.reset();
          renderHUD(fresh);
          renderHome();
          renderMap();
          renderPractice();
          renderMistakes();
          renderAchievements();
          CppQuest.Navigation.goTo('home');
        }
      });
    }

    // Backdrop click fallback for browsers lacking closedby="any"
    document.querySelectorAll('dialog.modal-dialog').forEach(dlg => {
      dlg.addEventListener('click', (event) => {
        if (event.target === dlg) {
          dlg.close('cancel');
        }
      });
    });
  }

  // ── Global Init ────────────────────────────────────────────────────────
  function init() {
    initProgressRingFallback();
    initDialogs();

    CppQuest.Navigation.init();

    // Register view entry callbacks so data is always fresh
    CppQuest.Navigation.onEnter('home', renderHome);
    CppQuest.Navigation.onEnter('map', renderMap);
    CppQuest.Navigation.onEnter('practice', renderPractice);
    CppQuest.Navigation.onEnter('mistakes', renderMistakes);
    CppQuest.Navigation.onEnter('achievements', renderAchievements);
    CppQuest.Navigation.onEnter('reference', () => {
      renderReferenceNav();
      renderReferenceList();
    });

    CppQuest.Game.init((updatedState) => {
      renderHUD(updatedState);
    });

    // Home hero buttons
    const btnStart = $('btn-start-learning');
    if (btnStart) {
      btnStart.addEventListener('click', () => {
        CppQuest.Navigation.goTo('map');
      });
    }

    const btnContinue = $('btn-continue-game');
    if (btnContinue) {
      btnContinue.addEventListener('click', () => {
        const state = CppQuest.Progress.load();
        const nextId = CppQuest.Progress.getNextPlayableLevelId(state, CppQuest.LEVELS);
        const lvl = (CppQuest.LEVELS || []).find(l => l.id === nextId) || CppQuest.LEVELS[0];
        launchLevel(lvl, 'home');
      });
    }

    // Map filter pills
    document.querySelectorAll('[data-map-filter]').forEach(pill => {
      pill.addEventListener('click', () => {
        document.querySelectorAll('[data-map-filter]').forEach(p => p.classList.remove('is-active'));
        pill.classList.add('is-active');
        currentMapFilter = pill.getAttribute('data-map-filter') || 'all';
        renderMap();
      });
    });

    // Practice selects
    const diffSelect = $('practice-difficulty');
    const countSelect = $('practice-count');
    if (diffSelect) diffSelect.addEventListener('change', renderPractice);
    if (countSelect) countSelect.addEventListener('change', renderPractice);

    // Mistakes filters & Retry All
    document.querySelectorAll('[data-mistakes-filter]').forEach(pill => {
      pill.addEventListener('click', () => {
        document.querySelectorAll('[data-mistakes-filter]').forEach(p => p.classList.remove('is-active'));
        pill.classList.add('is-active');
        currentMistakesFilter = pill.getAttribute('data-mistakes-filter') || 'active';
        renderMistakes();
      });
    });

    const retryAllBtn = $('btn-retry-all-mistakes');
    if (retryAllBtn) {
      retryAllBtn.addEventListener('click', () => {
        const state = CppQuest.Progress.load();
        const activeIds = CppQuest.Progress.getUnresolvedMistakes(state).map(m => m.questionId);
        if (activeIds.length) {
          CppQuest.Game.startSession({
            mode: 'retry',
            badgeText: 'Повторение ошибок',
            title: 'Все активные ошибки',
            questionIds: activeIds,
            originView: 'mistakes',
          });
        }
      });
    }

    // Reference search
    const refSearch = $('reference-search');
    if (refSearch) {
      refSearch.addEventListener('input', () => {
        currentRefQuery = refSearch.value;
        renderReferenceList();
      });
    }

    // Initial render without stealing focus on first load
    renderHome();
    renderReferenceNav();
    renderReferenceList();
    CppQuest.Navigation.goTo('home', { skipFocus: true, skipScroll: true });
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
