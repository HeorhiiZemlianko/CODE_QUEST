/* ======================================================================
   game.js – Game engine, 9 question renderers, C++17 highlighter & dialogs
   Exports: CppQuest.Game
   ====================================================================== */
(function (global) {
  'use strict';
  const CppQuest = (global.CppQuest = global.CppQuest || {});

  const { escHtml } = CppQuest.Feedback;

  // ── Session State ──────────────────────────────────────────────────────
  let session = null;
  let onSessionChangeCallback = null;

  function $(id) { return document.getElementById(id); }

  // ── Safe C++17 single-pass syntax highlighter ──────────────────────────
  const CPP_KEYWORDS = new Set([
    'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'default',
    'break', 'continue', 'return', 'using', 'namespace', 'const', 'auto',
    'true', 'false', 'void',
  ]);
  const CPP_TYPES = new Set([
    'int', 'double', 'float', 'char', 'bool', 'string', 'vector', 'list',
    'unsigned', 'long', 'short', 'size_t', 'std', 'cout', 'cin', 'endl',
    'getline', 'fixed', 'setprecision', 'sort', 'max_element', 'min_element',
    'push_back', 'push_front', 'front', 'back', 'erase', 'begin', 'end', 'size',
  ]);

  const TOKEN_REGEX = /(\/\/.*$)|(^\s*#.*$)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(\b\d+(?:\.\d+)?[fFlLuU]*\b)|(\b[A-Za-z_]\w*\b)/gm;

  function highlightLine(rawLine) {
    // Handle block comments or simple single-line C++ tokens safely
    let out = '';
    let lastIndex = 0;
    TOKEN_REGEX.lastIndex = 0;
    let m;
    while ((m = TOKEN_REGEX.exec(rawLine)) !== null) {
      if (m.index > lastIndex) {
        out += escHtml(rawLine.slice(lastIndex, m.index));
      }
      const [full, comment, prep, strLit, numLit, ident] = m;
      if (comment) {
        out += `<span class="tok-com">${escHtml(comment)}</span>`;
      } else if (prep) {
        out += `<span class="tok-prep">${escHtml(prep)}</span>`;
      } else if (strLit) {
        out += `<span class="tok-str">${escHtml(strLit)}</span>`;
      } else if (numLit) {
        out += `<span class="tok-num">${escHtml(numLit)}</span>`;
      } else if (ident) {
        if (CPP_KEYWORDS.has(ident)) {
          out += `<span class="tok-kw">${escHtml(ident)}</span>`;
        } else if (CPP_TYPES.has(ident)) {
          out += `<span class="tok-type">${escHtml(ident)}</span>`;
        } else {
          out += escHtml(ident);
        }
      } else {
        out += escHtml(full);
      }
      lastIndex = TOKEN_REGEX.lastIndex;
    }
    if (lastIndex < rawLine.length) {
      out += escHtml(rawLine.slice(lastIndex));
    }
    return out;
  }

  function renderCodeWindow(codeStr, titleText) {
    const lines = String(codeStr || '').split('\n');
    const linesHtml = lines.map((line, i) => `
      <div class="code-line">
        <span class="code-ln" aria-hidden="true">${i + 1}</span>
        <span class="code-text">${highlightLine(line)}</span>
      </div>
    `).join('');

    return `
      <div class="code-window">
        <div class="code-window-bar">
          <div class="code-window-dots" aria-hidden="true"><span></span><span></span><span></span></div>
          <span>${escHtml(titleText || 'main.cpp · C++17')}</span>
        </div>
        <div class="code-lines">${linesHtml}</div>
      </div>
    `;
  }

  // ── Normalize output comparison ────────────────────────────────────────
  function normalizeOutput(str) {
    return String(str || '')
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map(line => line.trimEnd())
      .join('\n')
      .trim()
      .replace(/[ \t]+/g, ' ');
  }

  // ── Helper: get Question object by ID ──────────────────────────────────
  function getQuestionById(id) {
    return (CppQuest.QUESTIONS || []).find(q => q.id === id) || null;
  }

  function getTopicById(id) {
    return (CppQuest.TOPICS || []).find(t => t.id === id) || { id, title: id, shortTitle: id, icon: '📘' };
  }

  // ── Start a new game session ───────────────────────────────────────────
  function startSession(config) {
    // config: { mode: 'campaign'|'practice'|'retry', title, badgeText, levelObj?, topicId?, difficulty?, questionIds, originView }
    const questions = (config.questionIds || [])
      .map(getQuestionById)
      .filter(Boolean);

    if (!questions.length) {
      return false;
    }

    session = {
      config,
      mode: config.mode || 'campaign',
      originView: config.originView || 'map',
      questions,
      currentIndex: 0,
      sessionXP: 0,
      correctCount: 0,
      wrongCount: 0,
      wrongQuestionIds: [],
      wrongTopicCounts: {},
      newAchievements: [],
      hintUsed: false,
      answered: false,
      answerState: null,
    };

    // Remember last level played
    if (session.mode === 'campaign' && config.levelObj) {
      const state = CppQuest.Progress.load();
      state.lastLevelId = config.levelObj.id;
      CppQuest.Progress.save(state);
    }

    // Show play view
    const qCard = $('play-question-card');
    const sCard = $('play-summary-card');
    if (qCard) qCard.hidden = false;
    if (sCard) sCard.hidden = true;

    const modeBadge = $('play-mode-badge');
    const titleEl = $('play-session-title');
    const xpChip = $('play-session-xp');
    if (modeBadge) modeBadge.textContent = config.badgeText || 'Игра';
    if (titleEl) titleEl.textContent = config.title || 'Тренировка';
    if (xpChip) xpChip.textContent = '+0 XP';

    if (CppQuest.Navigation) {
      CppQuest.Navigation.goTo('play');
    }

    renderCurrentQuestion();
    return true;
  }

  // ── Render active question ─────────────────────────────────────────────
  function renderCurrentQuestion() {
    if (!session) return;
    const q = session.questions[session.currentIndex];
    if (!q) {
      showSummary();
      return;
    }

    session.hintUsed = false;
    session.answered = false;
    session.answerState = null;

    // Progress bar & label
    const total = session.questions.length;
    const pBar = $('play-progress-bar');
    const pLbl = $('play-progress-label');
    if (pBar) {
      pBar.max = total;
      pBar.value = session.currentIndex;
    }
    if (pLbl) {
      pLbl.textContent = `Задание ${session.currentIndex + 1} из ${total}`;
    }

    // Badges
    const typeBadge = $('q-type-badge');
    const topicBadge = $('q-topic-badge');
    const diffBadge = $('q-diff-badge');

    const topicObj = getTopicById(q.topic);
    const diffObj = CppQuest.DIFFICULTIES[q.difficulty] || CppQuest.DIFFICULTIES.beginner;
    const typeLabel = (CppQuest.TASK_TYPE_LABELS && CppQuest.TASK_TYPE_LABELS[q.type]) || q.type;

    if (typeBadge) typeBadge.textContent = typeLabel;
    if (topicBadge) topicBadge.textContent = `${topicObj.icon} ${topicObj.shortTitle}`;
    if (diffBadge) {
      diffBadge.textContent = diffObj.title;
      diffBadge.className = `badge ${diffObj.badgeClass}`;
    }

    // Prompt & subtitle
    const promptEl = $('q-prompt');
    const subEl = $('q-subtitle');
    if (promptEl) promptEl.innerHTML = escHtml(q.prompt).replace(/\n/g, '<br>');

    const subText = q.scenario || q.subtitle || '';
    if (subEl) {
      subEl.textContent = subText;
      subEl.hidden = !subText;
    }

    // Reset hint & feedback & action buttons
    const hintBox = $('q-hint-box');
    const hintText = $('q-hint-text');
    const btnHint = $('btn-use-hint');
    const btnSubmit = $('btn-submit-answer');
    const btnNext = $('btn-next-question');

    if (hintBox) hintBox.hidden = true;
    if (hintText) hintText.textContent = q.hint || 'Внимательно проследите выполнение каждой команды.';
    if (btnHint) btnHint.disabled = !q.hint;
    if (btnSubmit) {
      btnSubmit.disabled = true;
      btnSubmit.hidden = false;
    }
    if (btnNext) {
      btnNext.hidden = true;
      btnNext.textContent =
        session.currentIndex + 1 >= total ? 'Показать итоги →' : 'Следующее задание →';
    }

    CppQuest.Feedback.clearFeedback();

    // Render interactive area by question type
    const area = $('q-interactive-area');
    if (!area) return;
    area.innerHTML = '';

    switch (q.type) {
      case 'choice':      renderChoice(q, area); break;
      case 'output':      renderOutput(q, area); break;
      case 'find_bug':    renderFindBug(q, area); break;
      case 'fill_code':
      case 'mini_task':   renderFillCode(q, area); break;
      case 'order_lines': renderOrderLines(q, area); break;
      case 'loop_trace':  renderLoopTrace(q, area); break;
      case 'logic_truth': renderLogicTruth(q, area); break;
      case 'array_ops':   renderArrayOps(q, area); break;
      default:            renderChoice(q, area); break;
    }
  }

  function enableSubmit(canSubmit) {
    const btn = $('btn-submit-answer');
    if (btn && !session.answered) {
      btn.disabled = !canSubmit;
    }
  }

  // ── 1. CHOICE ──────────────────────────────────────────────────────────
  function renderChoice(q, area) {
    session.answerState = { selectedIndex: null };
    const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
    const grid = document.createElement('div');
    grid.className = 'options-grid';

    q.options.forEach((optText, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'option-btn';
      btn.dataset.index = String(idx);
      const isCodeLike = /\n|;|==|!=|&&|\|\||->|::|[{}]/.test(optText);
      btn.innerHTML = `
        <span class="option-key">${letters[idx] || idx + 1}</span>
        <span class="option-text${isCodeLike ? ' option-text--code' : ''}">${escHtml(optText)}</span>
      `;
      btn.addEventListener('click', () => {
        if (session.answered) return;
        grid.querySelectorAll('.option-btn').forEach(b => b.classList.remove('is-selected'));
        btn.classList.add('is-selected');
        session.answerState.selectedIndex = idx;
        enableSubmit(true);
      });
      grid.appendChild(btn);
    });

    area.appendChild(grid);
  }

  // ── 2. OUTPUT ──────────────────────────────────────────────────────────
  function renderOutput(q, area) {
    if (q.stdin) {
      const banner = document.createElement('div');
      banner.className = 'stdin-banner';
      banner.innerHTML = `<span>Входные данные (<code>cin</code>):</span> <code>${escHtml(q.stdin)}</code>`;
      area.appendChild(banner);
    }

    const codeWrap = document.createElement('div');
    codeWrap.innerHTML = renderCodeWindow(q.code);
    area.appendChild(codeWrap.firstElementChild);

    if (q.inputMode === 'options' && Array.isArray(q.options)) {
      renderChoice(q, area);
      return;
    }

    session.answerState = { text: '' };
    const wrap = document.createElement('div');
    wrap.className = 'terminal-input-wrap';
    wrap.innerHTML = `
      <label for="output-answer-input">Ваш ответ (что выведет <code>cout</code>):</label>
      <input
        id="output-answer-input"
        class="terminal-field"
        type="text"
        autocomplete="off"
        spellcheck="false"
        placeholder="Введите точный вывод программы..."
      >
    `;
    const input = wrap.querySelector('#output-answer-input');
    input.addEventListener('input', () => {
      session.answerState.text = input.value;
      enableSubmit(input.value.trim().length > 0);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !session.answered && input.value.trim().length > 0) {
        e.preventDefault();
        checkAnswer();
      }
    });
    area.appendChild(wrap);
    setTimeout(() => { if (input) input.focus({ preventScroll: true }); }, 40);
  }

  // ── 3. FIND BUG ────────────────────────────────────────────────────────
  function renderFindBug(q, area) {
    session.answerState = { selectedLine: null, selectedFixIndex: null };

    const step1Label = document.createElement('p');
    step1Label.className = 'bug-step-label';
    step1Label.textContent = 'Шаг 1. Нажмите на строку с ошибкой в коде:';
    area.appendChild(step1Label);

    const lines = String(q.code || '').split('\n');
    const codeWin = document.createElement('div');
    codeWin.className = 'code-window';
    codeWin.innerHTML = `
      <div class="code-window-bar">
        <div class="code-window-dots" aria-hidden="true"><span></span><span></span><span></span></div>
        <span>Выберите строку с ошибкой</span>
      </div>
    `;
    const linesWrap = document.createElement('div');
    linesWrap.className = 'code-lines';

    lines.forEach((line, idx) => {
      const lineNum = idx + 1;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'code-line-btn';
      btn.dataset.line = String(lineNum);
      btn.innerHTML = `
        <span class="code-ln" aria-hidden="true">${lineNum}</span>
        <span class="code-text">${highlightLine(line)}</span>
      `;
      btn.addEventListener('click', () => {
        if (session.answered) return;
        linesWrap.querySelectorAll('.code-line-btn').forEach(b => b.classList.remove('is-selected'));
        btn.classList.add('is-selected');
        session.answerState.selectedLine = lineNum;
        enableSubmit(session.answerState.selectedLine !== null && session.answerState.selectedFixIndex !== null);
      });
      linesWrap.appendChild(btn);
    });

    codeWin.appendChild(linesWrap);
    area.appendChild(codeWin);

    const step2Label = document.createElement('p');
    step2Label.className = 'bug-step-label';
    step2Label.textContent = 'Шаг 2. Выберите правильный вариант исправления:';
    area.appendChild(step2Label);

    const grid = document.createElement('div');
    grid.className = 'options-grid';
    grid.id = 'bug-fixes-grid';
    const letters = ['A', 'B', 'C', 'D'];

    (q.fixes || []).forEach((fixText, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'option-btn';
      btn.dataset.fixIndex = String(idx);
      btn.innerHTML = `
        <span class="option-key">${letters[idx] || idx + 1}</span>
        <span class="option-text option-text--code">${escHtml(fixText.trim())}</span>
      `;
      btn.addEventListener('click', () => {
        if (session.answered) return;
        grid.querySelectorAll('.option-btn').forEach(b => b.classList.remove('is-selected'));
        btn.classList.add('is-selected');
        session.answerState.selectedFixIndex = idx;
        enableSubmit(session.answerState.selectedLine !== null && session.answerState.selectedFixIndex !== null);
      });
      grid.appendChild(btn);
    });

    area.appendChild(grid);
  }

  // ── 4 & 9. FILL CODE / MINI TASK ───────────────────────────────────────
  function renderFillCode(q, area) {
    const blanks = q.blanks || [];
    const codeStr = q.code || q.codeTemplate || '';
    const selections = {};
    blanks.forEach(b => { selections[b.id] = null; });

    session.answerState = {
      selections,
      activeBlankId: blanks.length ? blanks[0].id : 1,
    };

    if (q.stdin) {
      const banner = document.createElement('div');
      banner.className = 'stdin-banner';
      banner.innerHTML = `<span>Входные данные:</span> <code>${escHtml(q.stdin)}</code>`;
      area.appendChild(banner);
    }

    // Build code window replacing ___N___ with interactive .code-slot buttons
    const codeWin = document.createElement('div');
    codeWin.className = 'code-window';
    codeWin.innerHTML = `
      <div class="code-window-bar">
        <div class="code-window-dots" aria-hidden="true"><span></span><span></span><span></span></div>
        <span>Заполните пропуски в коде</span>
      </div>
    `;
    const linesWrap = document.createElement('div');
    linesWrap.className = 'code-lines';

    codeStr.split('\n').forEach((rawLine, idx) => {
      const lineDiv = document.createElement('div');
      lineDiv.className = 'code-line';

      const lnSpan = document.createElement('span');
      lnSpan.className = 'code-ln';
      lnSpan.setAttribute('aria-hidden', 'true');
      lnSpan.textContent = String(idx + 1);
      lineDiv.appendChild(lnSpan);

      const textSpan = document.createElement('span');
      textSpan.className = 'code-text';

      const segments = rawLine.split(/(___\d+___)/g);
      segments.forEach(seg => {
        const match = /^___(\d+)___$/.exec(seg);
        if (match) {
          const blankId = Number(match[1]);
          const slotBtn = document.createElement('button');
          slotBtn.type = 'button';
          slotBtn.className = 'code-slot';
          slotBtn.dataset.blankId = String(blankId);
          slotBtn.textContent = `[ ___${blankId}___ ]`;
          slotBtn.addEventListener('click', () => {
            if (session.answered) return;
            session.answerState.activeBlankId = blankId;
            refreshTokenBank();
          });
          textSpan.appendChild(slotBtn);
        } else if (seg) {
          const span = document.createElement('span');
          span.innerHTML = highlightLine(seg);
          textSpan.appendChild(span);
        }
      });

      lineDiv.appendChild(textSpan);
      linesWrap.appendChild(lineDiv);
    });

    codeWin.appendChild(linesWrap);
    area.appendChild(codeWin);

    const bankLabel = document.createElement('p');
    bankLabel.className = 'bug-step-label';
    area.appendChild(bankLabel);

    const bankDiv = document.createElement('div');
    bankDiv.className = 'token-bank';
    area.appendChild(bankDiv);

    function refreshSlots() {
      linesWrap.querySelectorAll('.code-slot').forEach(slot => {
        const id = Number(slot.dataset.blankId);
        const val = selections[id];
        slot.textContent = val ? val : `[ ___${id}___ ]`;
        slot.classList.toggle('is-active', id === session.answerState.activeBlankId && !session.answered);
      });
    }

    function refreshTokenBank() {
      const activeId = session.answerState.activeBlankId;
      const blank = blanks.find(b => b.id === activeId) || blanks[0];
      refreshSlots();

      if (!blank) return;
      const customLabel = blank.label ? ` (${blank.label})` : '';
      bankLabel.textContent = `Выберите токен для пропуска №${blank.id}${customLabel}:`;
      bankDiv.innerHTML = '';

      blank.tokens.forEach(tok => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'token-chip';
        if (selections[blank.id] === tok) chip.classList.add('is-selected');
        chip.textContent = tok;
        chip.addEventListener('click', () => {
          if (session.answered) return;
          selections[blank.id] = tok;

          // Auto-advance to next unfilled blank if any
          const nextEmpty = blanks.find(b => !selections[b.id]);
          if (nextEmpty) {
            session.answerState.activeBlankId = nextEmpty.id;
          }

          refreshTokenBank();
          const allFilled = blanks.every(b => selections[b.id] !== null);
          enableSubmit(allFilled);
        });
        bankDiv.appendChild(chip);
      });
    }

    refreshTokenBank();
  }

  // ── 5. ORDER LINES (Pointer drag + Up/Down accessibility buttons) ──────
  function renderOrderLines(q, area) {
    const correctLines = q.correctLines || [];
    const order = Array.isArray(q.initialOrder) && q.initialOrder.length === correctLines.length
      ? q.initialOrder
      : correctLines.map((_, i) => i);

    const ul = document.createElement('ul');
    ul.className = 'order-list';
    ul.id = 'order-list';

    function refreshOrderPositions() {
      const items = [...ul.querySelectorAll('.order-item')];
      items.forEach((li, idx) => {
        const pos = li.querySelector('.order-pos');
        if (pos) pos.textContent = String(idx + 1);
        const upBtn = li.querySelector('[data-dir="up"]');
        const downBtn = li.querySelector('[data-dir="down"]');
        if (upBtn) upBtn.disabled = session.answered || idx === 0;
        if (downBtn) downBtn.disabled = session.answered || idx === items.length - 1;
      });
      session.answerState = {
        getLines: () => [...ul.querySelectorAll('.order-item')].map(li => li.dataset.lineText),
      };
    }

    function moveNodeBefore(parent, node, refNode) {
      if (typeof parent.moveBefore === 'function') {
        try {
          parent.moveBefore(node, refNode);
          return;
        } catch (e) { /* fallback */ }
      }
      parent.insertBefore(node, refNode);
    }

    order.forEach(origIdx => {
      const lineText = correctLines[origIdx];
      const li = document.createElement('li');
      li.className = 'order-item';
      li.dataset.lineText = lineText;

      const handle = document.createElement('button');
      handle.type = 'button';
      handle.className = 'drag-handle';
      handle.setAttribute('aria-label', 'Перетащить строку');
      handle.title = 'Перетащите вверх или вниз';
      handle.textContent = '⋮⋮';

      const posSpan = document.createElement('span');
      posSpan.className = 'order-pos';

      const codeSpan = document.createElement('span');
      codeSpan.className = 'order-code';
      codeSpan.innerHTML = highlightLine(lineText);

      const moveBtns = document.createElement('div');
      moveBtns.className = 'order-move-btns';

      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'move-btn';
      upBtn.dataset.dir = 'up';
      upBtn.setAttribute('aria-label', 'Переместить строку вверх');
      upBtn.textContent = '↑';
      upBtn.addEventListener('click', () => {
        if (session.answered || !li.previousElementSibling) return;
        moveNodeBefore(ul, li, li.previousElementSibling);
        refreshOrderPositions();
        upBtn.focus({ preventScroll: true });
      });

      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'move-btn';
      downBtn.dataset.dir = 'down';
      downBtn.setAttribute('aria-label', 'Переместить строку вниз');
      downBtn.textContent = '↓';
      downBtn.addEventListener('click', () => {
        if (session.answered || !li.nextElementSibling) return;
        moveNodeBefore(ul, li, li.nextElementSibling.nextElementSibling);
        refreshOrderPositions();
        downBtn.focus({ preventScroll: true });
      });

      // Pointer drag-and-drop support
      let dragState = null;
      handle.addEventListener('pointerdown', (e) => {
        if (session.answered || e.button > 0) return;
        e.preventDefault();
        handle.setPointerCapture(e.pointerId);
        li.classList.add('is-dragging');
        dragState = {
          pointerId: e.pointerId,
          startY: e.clientY,
        };
      });

      handle.addEventListener('pointermove', (e) => {
        if (!dragState || e.pointerId !== dragState.pointerId) return;
        const dy = e.clientY - dragState.startY;
        li.style.transform = `translateY(${dy}px)`;

        const siblings = [...ul.querySelectorAll('.order-item:not(.is-dragging)')];
        for (const sib of siblings) {
          const rect = sib.getBoundingClientRect();
          const mid = rect.top + rect.height / 2;
          if (e.clientY < mid && li.compareDocumentPosition(sib) & Node.DOCUMENT_POSITION_PRECEDING) {
            const sibTop = sib.offsetTop;
            const liTop = li.offsetTop;
            moveNodeBefore(ul, li, sib);
            dragState.startY += (li.offsetTop - liTop) || -rect.height;
            li.style.transform = `translateY(${e.clientY - dragState.startY}px)`;
            void sibTop;
            refreshOrderPositions();
            break;
          } else if (e.clientY > mid && li.compareDocumentPosition(sib) & Node.DOCUMENT_POSITION_FOLLOWING) {
            const liTop = li.offsetTop;
            moveNodeBefore(ul, li, sib.nextElementSibling);
            dragState.startY += (li.offsetTop - liTop) || rect.height;
            li.style.transform = `translateY(${e.clientY - dragState.startY}px)`;
            refreshOrderPositions();
            break;
          }
        }
      });

      const endDrag = (e) => {
        if (!dragState || e.pointerId !== dragState.pointerId) return;
        li.classList.remove('is-dragging');
        li.style.transform = '';
        dragState = null;
        refreshOrderPositions();
      };
      handle.addEventListener('pointerup', endDrag);
      handle.addEventListener('pointercancel', endDrag);

      moveBtns.appendChild(upBtn);
      moveBtns.appendChild(downBtn);
      li.appendChild(handle);
      li.appendChild(posSpan);
      li.appendChild(codeSpan);
      li.appendChild(moveBtns);
      ul.appendChild(li);
    });

    area.appendChild(ul);
    refreshOrderPositions();
    // Ordering starts ready to submit right away
    enableSubmit(true);
  }

  // ── 6. LOOP TRACE ──────────────────────────────────────────────────────
  function renderLoopTrace(q, area) {
    const codeWrap = document.createElement('div');
    codeWrap.innerHTML = renderCodeWindow(q.code);
    area.appendChild(codeWrap.firstElementChild);

    const fields = q.fields || [];
    const answers = {};
    fields.forEach(f => { answers[f.id] = null; });
    session.answerState = { answers };

    const container = document.createElement('div');
    container.className = 'trace-fields';

    fields.forEach(field => {
      const card = document.createElement('div');
      card.className = 'trace-field-card';
      card.dataset.fieldId = field.id;

      const lbl = document.createElement('div');
      lbl.className = 'trace-field-label';
      lbl.textContent = field.label;
      card.appendChild(lbl);

      const pills = document.createElement('div');
      pills.className = 'trace-pills';
      field.options.forEach((optText, idx) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'token-chip';
        chip.dataset.optIndex = String(idx);
        chip.textContent = optText;
        chip.addEventListener('click', () => {
          if (session.answered) return;
          pills.querySelectorAll('.token-chip').forEach(c => c.classList.remove('is-selected'));
          chip.classList.add('is-selected');
          answers[field.id] = idx;
          enableSubmit(fields.every(f => answers[f.id] !== null));
        });
        pills.appendChild(chip);
      });

      card.appendChild(pills);
      container.appendChild(card);
    });

    area.appendChild(container);
  }

  // ── 7. LOGIC TRUTH (truth_table & switches) ────────────────────────────
  function renderLogicTruth(q, area) {
    const banner = document.createElement('div');
    banner.className = 'stdin-banner';
    banner.innerHTML = `<span>Логическое выражение:</span> <code>${escHtml(q.expression)}</code>`;
    area.appendChild(banner);

    if (q.subtype === 'switches') {
      if (q.goalText) {
        const goal = document.createElement('p');
        goal.className = 'question-subtitle';
        goal.style.margin = '0';
        goal.textContent = q.goalText;
        area.appendChild(goal);
      }

      const values = {};
      (q.variables || []).forEach(v => { values[v.name] = Boolean(v.initial); });
      session.answerState = { subtype: 'switches', values };

      const grid = document.createElement('div');
      grid.className = 'switches-grid';

      (q.variables || []).forEach(v => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `switch-card${values[v.name] ? ' is-on' : ''}`;
        btn.setAttribute('aria-pressed', values[v.name] ? 'true' : 'false');

        function syncLabel() {
          const val = values[v.name];
          btn.classList.toggle('is-on', val);
          btn.setAttribute('aria-pressed', val ? 'true' : 'false');
          btn.innerHTML = `
            <strong>${escHtml(v.name)}</strong>
            <span>=</span>
            <span class="badge ${val ? 'badge-emerald' : 'badge-rose'}">${val ? 'true' : 'false'}</span>
          `;
        }

        btn.addEventListener('click', () => {
          if (session.answered) return;
          values[v.name] = !values[v.name];
          syncLabel();
          enableSubmit(true);
        });

        syncLabel();
        grid.appendChild(btn);
      });

      area.appendChild(grid);
      enableSubmit(true);
      return;
    }

    // Default subtype: truth_table
    const rows = q.rows || [];
    const rowSelections = rows.map(() => null);
    session.answerState = { subtype: 'truth_table', rowSelections };

    const wrap = document.createElement('div');
    wrap.className = 'truth-table-wrap';
    const table = document.createElement('table');
    table.className = 'truth-table';

    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');
    (q.headers || []).forEach(h => {
      const th = document.createElement('th');
      th.scope = 'col';
      th.textContent = h;
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    rows.forEach((row, rIdx) => {
      const tr = document.createElement('tr');
      (row.inputs || []).forEach(inp => {
        const td = document.createElement('td');
        td.textContent = inp;
        tr.appendChild(td);
      });

      const resTd = document.createElement('td');
      const group = document.createElement('div');
      group.className = 'truth-toggle-group';

      [true, false].forEach(boolVal => {
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'truth-pill';
        pill.dataset.row = String(rIdx);
        pill.dataset.val = String(boolVal);
        pill.textContent = boolVal ? 'true' : 'false';
        pill.addEventListener('click', () => {
          if (session.answered) return;
          group.querySelectorAll('.truth-pill').forEach(p => p.classList.remove('is-selected'));
          pill.classList.add('is-selected');
          rowSelections[rIdx] = boolVal;
          enableSubmit(rowSelections.every(v => v !== null));
        });
        group.appendChild(pill);
      });

      resTd.appendChild(group);
      tr.appendChild(resTd);
      tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    wrap.appendChild(table);
    area.appendChild(wrap);
  }

  // ── 8. ARRAY OPS ───────────────────────────────────────────────────────
  function renderArrayOps(q, area) {
    const codeWrap = document.createElement('div');
    codeWrap.innerHTML = renderCodeWindow(q.code);
    area.appendChild(codeWrap.firstElementChild);

    if (Array.isArray(q.initialCells) && q.initialCells.length) {
      const initLabel = document.createElement('p');
      initLabel.className = 'bug-step-label';
      initLabel.textContent = 'Начальное состояние в памяти:';
      area.appendChild(initLabel);

      const initStrip = document.createElement('div');
      initStrip.className = 'array-strip';
      q.initialCells.forEach(cell => {
        const box = document.createElement('div');
        box.className = 'array-cell';
        box.innerHTML = `
          <span class="array-cell-idx">[${cell.index}]</span>
          <span class="array-cell-val">${escHtml(cell.value)}</span>
        `;
        initStrip.appendChild(box);
      });
      area.appendChild(initStrip);
    }

    const targetLbl = document.createElement('p');
    targetLbl.className = 'bug-step-label';
    targetLbl.textContent = q.targetLabel || 'Заполните итоговые значения ячеек:';
    area.appendChild(targetLbl);

    const expected = q.expectedCells || [];
    const inputs = [];
    session.answerState = { inputs };

    const strip = document.createElement('div');
    strip.className = 'array-strip';

    expected.forEach((_, idx) => {
      const box = document.createElement('div');
      box.className = 'array-cell';

      const idxSpan = document.createElement('span');
      idxSpan.className = 'array-cell-idx';
      idxSpan.textContent = `[${idx}]`;

      const inp = document.createElement('input');
      inp.type = 'text';
      inp.className = 'array-cell-input';
      inp.setAttribute('aria-label', `Значение элемента с индексом ${idx}`);
      inp.autocomplete = 'off';
      inp.spellcheck = false;
      inp.placeholder = '?';
      inp.addEventListener('input', () => {
        enableSubmit(inputs.every(el => el.value.trim().length > 0));
      });
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !session.answered && inputs.every(el => el.value.trim().length > 0)) {
          e.preventDefault();
          checkAnswer();
        }
      });

      inputs.push(inp);
      box.appendChild(idxSpan);
      box.appendChild(inp);
      strip.appendChild(box);
    });

    area.appendChild(strip);
    if (inputs[0]) setTimeout(() => inputs[0].focus({ preventScroll: true }), 40);
  }

  // ── Check Answer ───────────────────────────────────────────────────────
  function checkAnswer() {
    if (!session || session.answered) return;
    const q = session.questions[session.currentIndex];
    const area = $('q-interactive-area');
    if (!q || !area) return;

    let isCorrect = false;
    let userAnswerText = '';
    let correctAnswerText = '';
    let wrongReason = '';

    switch (q.type) {
      case 'choice': {
        const idx = session.answerState.selectedIndex;
        isCorrect = idx === q.correctIndex;
        userAnswerText = q.options[idx] ?? '';
        correctAnswerText = q.options[q.correctIndex] ?? '';
        if (!isCorrect && q.wrongReasons && q.wrongReasons[idx]) {
          wrongReason = q.wrongReasons[idx];
        }
        area.querySelectorAll('.option-btn').forEach((btn, bIdx) => {
          btn.disabled = true;
          if (bIdx === q.correctIndex) btn.classList.add('is-correct');
          else if (bIdx === idx && !isCorrect) btn.classList.add('is-wrong');
        });
        break;
      }

      case 'output': {
        if (q.inputMode === 'options' && Array.isArray(q.options)) {
          const idx = session.answerState.selectedIndex;
          isCorrect = idx === q.correctIndex;
          userAnswerText = q.options[idx] ?? '';
          correctAnswerText = q.options[q.correctIndex] ?? '';
          area.querySelectorAll('.option-btn').forEach((btn, bIdx) => {
            btn.disabled = true;
            if (bIdx === q.correctIndex) btn.classList.add('is-correct');
            else if (bIdx === idx && !isCorrect) btn.classList.add('is-wrong');
          });
        } else {
          const raw = session.answerState.text || '';
          userAnswerText = raw.trim();
          correctAnswerText = String(q.expectedOutput ?? '');
          isCorrect = normalizeOutput(raw) === normalizeOutput(correctAnswerText);
          const inp = area.querySelector('#output-answer-input');
          if (inp) {
            inp.disabled = true;
            inp.style.borderColor = isCorrect ? 'var(--accent-emerald)' : 'var(--accent-rose)';
          }
        }
        break;
      }

      case 'find_bug': {
        const selLine = session.answerState.selectedLine;
        const selFix = session.answerState.selectedFixIndex;
        isCorrect = selLine === q.bugLine && selFix === q.correctFixIndex;
        userAnswerText = `Строка ${selLine}: ${(q.fixes[selFix] || '').trim()}`;
        correctAnswerText = `Строка ${q.bugLine}: ${(q.fixes[q.correctFixIndex] || '').trim()}`;

        area.querySelectorAll('.code-line-btn').forEach(btn => {
          btn.disabled = true;
          const lNum = Number(btn.dataset.line);
          if (lNum === q.bugLine) btn.classList.add('is-correct');
          else if (lNum === selLine && lNum !== q.bugLine) btn.classList.add('is-wrong');
        });
        area.querySelectorAll('#bug-fixes-grid .option-btn').forEach((btn, idx) => {
          btn.disabled = true;
          if (idx === q.correctFixIndex) btn.classList.add('is-correct');
          else if (idx === selFix && idx !== q.correctFixIndex) btn.classList.add('is-wrong');
        });
        break;
      }

      case 'fill_code':
      case 'mini_task': {
        const blanks = q.blanks || [];
        const sel = session.answerState.selections;
        isCorrect = blanks.every(b => sel[b.id] === b.correctToken);
        userAnswerText = blanks.map(b => sel[b.id] || '—').join(', ');
        correctAnswerText = blanks.map(b => b.correctToken).join(', ');

        area.querySelectorAll('.code-slot').forEach(slot => {
          const bId = Number(slot.dataset.blankId);
          const b = blanks.find(item => item.id === bId);
          slot.disabled = true;
          slot.classList.remove('is-active');
          if (b) {
            const ok = sel[bId] === b.correctToken;
            slot.style.borderColor = ok ? 'var(--accent-emerald)' : 'var(--accent-rose)';
            slot.style.background = ok ? 'rgba(16,185,129,0.22)' : 'rgba(244,63,94,0.22)';
          }
        });
        area.querySelectorAll('.token-chip').forEach(ch => { ch.disabled = true; });
        break;
      }

      case 'order_lines': {
        const actualLines = session.answerState.getLines();
        const correctLines = q.correctLines || [];
        isCorrect =
          actualLines.length === correctLines.length &&
          actualLines.every((txt, idx) => txt === correctLines[idx]);
        userAnswerText = actualLines.map(s => s.trim()).join(' → ');
        correctAnswerText = correctLines.map(s => s.trim()).join(' → ');

        const items = [...area.querySelectorAll('.order-item')];
        items.forEach((li, idx) => {
          const ok = li.dataset.lineText === correctLines[idx];
          li.style.borderColor = ok ? 'var(--accent-emerald)' : 'var(--accent-rose)';
          li.querySelectorAll('button').forEach(b => { b.disabled = true; });
        });
        break;
      }

      case 'loop_trace': {
        const fields = q.fields || [];
        const answers = session.answerState.answers;
        isCorrect = fields.every(f => answers[f.id] === f.correctIndex);
        userAnswerText = fields.map(f => f.options[answers[f.id]] ?? '—').join(' | ');
        correctAnswerText = fields.map(f => f.options[f.correctIndex] ?? '—').join(' | ');

        fields.forEach(field => {
          const card = area.querySelector(`.trace-field-card[data-field-id="${field.id}"]`);
          if (!card) return;
          card.querySelectorAll('.token-chip').forEach((chip, idx) => {
            chip.disabled = true;
            if (idx === field.correctIndex) {
              chip.style.borderColor = 'var(--accent-emerald)';
              chip.style.background = 'rgba(16,185,129,0.2)';
            } else if (idx === answers[field.id] && idx !== field.correctIndex) {
              chip.style.borderColor = 'var(--accent-rose)';
              chip.style.background = 'rgba(244,63,94,0.2)';
            }
          });
        });
        break;
      }

      case 'logic_truth': {
        if (session.answerState.subtype === 'switches') {
          const vals = session.answerState.values;
          const exp = q.expectedValues || {};
          isCorrect = (q.variables || []).every(v => vals[v.name] === exp[v.name]);
          userAnswerText = (q.variables || []).map(v => `${v.name}=${vals[v.name]}`).join(', ');
          correctAnswerText = (q.variables || []).map(v => `${v.name}=${exp[v.name]}`).join(', ');
          area.querySelectorAll('.switch-card').forEach(b => { b.disabled = true; });
        } else {
          const rows = q.rows || [];
          const sel = session.answerState.rowSelections;
          isCorrect = rows.every((r, idx) => sel[idx] === r.expected);
          userAnswerText = sel.map(v => (v ? 'T' : 'F')).join(' / ');
          correctAnswerText = rows.map(r => (r.expected ? 'T' : 'F')).join(' / ');

          rows.forEach((r, idx) => {
            area.querySelectorAll(`.truth-pill[data-row="${idx}"]`).forEach(pill => {
              pill.disabled = true;
              const pVal = pill.dataset.val === 'true';
              if (pVal === r.expected) {
                pill.style.borderColor = 'var(--accent-emerald)';
                pill.style.background = 'rgba(16,185,129,0.22)';
              } else if (pVal === sel[idx] && pVal !== r.expected) {
                pill.style.borderColor = 'var(--accent-rose)';
                pill.style.background = 'rgba(244,63,94,0.22)';
              }
            });
          });
        }
        break;
      }

      case 'array_ops': {
        const inputs = session.answerState.inputs || [];
        const expected = q.expectedCells || [];
        const entered = inputs.map(el => el.value.trim());
        isCorrect =
          entered.length === expected.length &&
          entered.every((val, i) => val === String(expected[i]).trim());
        userAnswerText = `{ ${entered.join(', ')} }`;
        correctAnswerText = `{ ${expected.join(', ')} }`;

        inputs.forEach((inp, i) => {
          inp.disabled = true;
          const ok = entered[i] === String(expected[i]).trim();
          const cell = inp.closest('.array-cell');
          if (cell) {
            cell.style.borderColor = ok ? 'var(--accent-emerald)' : 'var(--accent-rose)';
          }
        });
        break;
      }
    }

    session.answered = true;
    const btnSubmit = $('btn-submit-answer');
    const btnNext = $('btn-next-question');
    const btnHint = $('btn-use-hint');
    if (btnSubmit) btnSubmit.hidden = true;
    if (btnNext) btnNext.hidden = false;
    if (btnHint) btnHint.disabled = true;

    // Update progress state
    const state = CppQuest.Progress.load();
    CppQuest.Progress.recordTopicAnswer(state, q.topic, isCorrect);

    if (isCorrect) {
      session.correctCount += 1;
      const xpRes = CppQuest.Progress.addXP(state, CppQuest.Progress.XP.CORRECT, session.hintUsed, q.id);
      const earnedNow = xpRes.awarded + xpRes.bonus;
      session.sessionXP += earnedNow;

      // Resolve mistake if existed (or in retry mode)
      let mistakeResolved = false;
      const hadActiveMistake = state.mistakes.some(m => m.questionId === q.id && !m.resolved);
      if (session.mode === 'retry' || hadActiveMistake) {
        CppQuest.Progress.resolveMistake(state, q.id);
        mistakeResolved = hadActiveMistake || session.mode === 'retry';
      }

      if (xpRes.bonus > 0) {
        CppQuest.Feedback.showStreakToast(xpRes.streak);
      }
      if (xpRes.leveledUp) {
        CppQuest.Feedback.showLevelUpToast(xpRes.leveledUp);
      }

      CppQuest.Feedback.showCorrect({
        xpGained: xpRes.awarded,
        bonus: xpRes.bonus,
        streak: xpRes.streak,
        hintUsed: session.hintUsed,
        alreadySolved: xpRes.alreadySolved,
        mistakeResolved,
        explanation: q.explanation,
        ruleGuide: q.ruleGuide,
        traceSteps: q.traceSteps,
      });
    } else {
      session.wrongCount += 1;
      session.wrongQuestionIds.push(q.id);
      session.wrongTopicCounts[q.topic] = (session.wrongTopicCounts[q.topic] || 0) + 1;

      CppQuest.Progress.recordWrong(state);
      CppQuest.Progress.addMistake(state, q, userAnswerText);

      CppQuest.Feedback.showWrong({
        userAnswer: userAnswerText,
        correctAnswer: correctAnswerText,
        wrongReason,
        explanation: q.explanation,
        ruleGuide: q.ruleGuide,
        traceSteps: q.traceSteps,
        topicId: q.topic,
        onOpenRef: (topicId) => openQuickRefModal(topicId),
      });
    }

    // Update progress bar value to completed count
    const pBar = $('play-progress-bar');
    if (pBar) pBar.value = session.currentIndex + 1;

    const xpChip = $('play-session-xp');
    if (xpChip) xpChip.textContent = `+${session.sessionXP} XP`;

    // Check newly unlocked achievements mid-session
    const unlocked = CppQuest.Achievements.checkAll(state);
    unlocked.forEach(ach => {
      session.newAchievements.push(ach);
      CppQuest.Feedback.showAchievementToast(ach);
    });

    CppQuest.Progress.save(state);
    if (typeof onSessionChangeCallback === 'function') {
      onSessionChangeCallback(state);
    }
  }

  // ── Next Question / Summary ────────────────────────────────────────────
  function nextQuestion() {
    if (!session) return;
    session.currentIndex += 1;
    if (session.currentIndex >= session.questions.length) {
      showSummary();
    } else {
      renderCurrentQuestion();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function showSummary() {
    if (!session) return;
    const qCard = $('play-question-card');
    const sCard = $('play-summary-card');
    if (qCard) qCard.hidden = true;
    if (sCard) sCard.hidden = false;

    const total = session.questions.length;
    const correct = session.correctCount;
    const wrong = session.wrongCount;
    const accuracy = total > 0 ? Math.round((correct / total) * 100) : 0;

    const state = CppQuest.Progress.load();
    let passed = true;
    let stars = accuracy >= 90 ? 3 : (accuracy >= 70 ? 2 : (accuracy >= 40 ? 1 : 0));

    if (session.mode === 'campaign' && session.config.levelObj) {
      const lvl = session.config.levelObj;
      const threshold = lvl.passPercent || 70;
      passed = accuracy >= threshold;

      if (passed) {
        const compRes = CppQuest.Progress.completeLevel(state, lvl.id, lvl.bonusXp, correct, total);
        stars = compRes.stars;
        session.sessionXP += compRes.awardedBonus;
        if (compRes.leveledUp) {
          CppQuest.Feedback.showLevelUpToast(compRes.leveledUp);
        }
      } else {
        CppQuest.Progress.recordLevelFail(state, lvl.id);
      }

      const unlocked = CppQuest.Achievements.checkAll(state);
      unlocked.forEach(ach => {
        session.newAchievements.push(ach);
        CppQuest.Feedback.showAchievementToast(ach);
      });

      CppQuest.Progress.save(state);
      if (typeof onSessionChangeCallback === 'function') {
        onSessionChangeCallback(state);
      }
    }

    // Populate summary DOM
    const starsEl = $('summary-stars');
    const statusBadge = $('summary-status-badge');
    const titleEl = $('summary-title');
    const subEl = $('summary-subtitle');

    if (starsEl) {
      const filled = passed ? Math.max(1, stars) : 0;
      starsEl.textContent = '★'.repeat(filled) + '☆'.repeat(3 - filled);
    }

    if (session.mode === 'campaign' && session.config.levelObj) {
      if (passed) {
        if (statusBadge) {
          statusBadge.className = 'badge badge-emerald';
          statusBadge.textContent = 'Уровень пройден!';
        }
        if (titleEl) titleEl.textContent = `Победа: ${session.config.levelObj.title}`;
        if (subEl) subEl.textContent = `Отличная работа! Точность ${accuracy}% (порог ${session.config.levelObj.passPercent || 70}%). Следующий этап открыт.`;
      } else {
        if (statusBadge) {
          statusBadge.className = 'badge badge-rose';
          statusBadge.textContent = 'Нужно повторить';
        }
        if (titleEl) titleEl.textContent = `Попробуй ещё раз: ${session.config.levelObj.title}`;
        if (subEl) subEl.textContent = `Набрано ${accuracy}% — для открытия следующего уровня нужно минимум ${session.config.levelObj.passPercent || 70}%. Разбери ошибки и возвращайся!`;
      }
    } else if (session.mode === 'retry') {
      if (statusBadge) {
        statusBadge.className = 'badge badge-cyan';
        statusBadge.textContent = 'Повторение завершено';
      }
      if (titleEl) titleEl.textContent = 'Работа над ошибками завершена!';
      if (subEl) subEl.textContent = `Верно решено ${correct} из ${total} заданий. Исправленные задачи отмечены как освоенные.`;
    } else {
      if (statusBadge) {
        statusBadge.className = 'badge badge-cyan';
        statusBadge.textContent = 'Тренировка завершена';
      }
      if (titleEl) titleEl.textContent = `Тренировка: ${session.config.title}`;
      if (subEl) subEl.textContent = `Вы разобрали ${total} заданий с точностью ${accuracy}%.`;
    }

    if ($('sum-correct')) $('sum-correct').textContent = String(correct);
    if ($('sum-wrong')) $('sum-wrong').textContent = String(wrong);
    if ($('sum-accuracy')) $('sum-accuracy').textContent = `${accuracy}%`;
    if ($('sum-xp')) $('sum-xp').textContent = `+${session.sessionXP} XP`;
    if ($('play-session-xp')) $('play-session-xp').textContent = `+${session.sessionXP} XP`;

    // New achievements unlocked during session
    const achBox = $('summary-achievements-box');
    const achList = $('summary-achievements-list');
    if (achBox && achList) {
      if (session.newAchievements.length) {
        achList.innerHTML = session.newAchievements.map(a =>
          `<span class="badge badge-amber">${escHtml(a.icon)} ${escHtml(a.title)}</span>`
        ).join('');
        achBox.hidden = false;
      } else {
        achBox.hidden = true;
        achList.innerHTML = '';
      }
    }

    // Topic recommendations
    const recEl = $('summary-recommendations-text');
    if (recEl) {
      const weakTopics = Object.keys(session.wrongTopicCounts);
      if (weakTopics.length) {
        const names = weakTopics.map(tid => getTopicById(tid).title).join(', ');
        recEl.textContent = `Рекомендуем заглянуть в шпаргалку и потренировать темы: ${names}. Ошибки уже сохранены в разделе «Мои ошибки».`;
      } else if (accuracy === 100) {
        recEl.textContent = 'Безупречное прохождение без единой ошибки! Можно смело двигаться к следующему испытанию.';
      } else {
        recEl.textContent = 'Хороший результат! Закрепите материал в тренировочном режиме, чтобы набрать максимум звёзд.';
      }
    }

    // Action buttons
    const btnNextLvl = $('btn-sum-next-level');
    const btnMistakes = $('btn-sum-mistakes');

    if (btnNextLvl) {
      let showNext = false;
      if (session.mode === 'campaign' && session.config.levelObj && passed) {
        const nextLvl = (CppQuest.LEVELS || []).find(l => l.id === session.config.levelObj.id + 1);
        if (nextLvl && CppQuest.Progress.isLevelUnlocked(state, nextLvl)) {
          showNext = true;
          btnNextLvl.dataset.nextLevelId = String(nextLvl.id);
        }
      }
      btnNextLvl.hidden = !showNext;
    }

    if (btnMistakes) {
      btnMistakes.hidden = wrong === 0;
    }
  }

  // ── Dialogs: "How it works?" and Quick Reference ───────────────────────
  function openHowItWorksModal() {
    if (!session) return;
    const q = session.questions[session.currentIndex];
    const dialog = $('how-it-works-dialog');
    const body = $('how-it-works-content');
    if (!dialog || !body || !q) return;

    const refEntry = (CppQuest.REFERENCE || []).find(r => r.id === q.topic);
    const blocks = [];

    if (refEntry) {
      blocks.push(`
        <div class="how-step">
          <strong>${escHtml(refEntry.icon)} Тема: ${escHtml(refEntry.title)}</strong>
          <p style="margin:0.35rem 0 0;">${escHtml(refEntry.definition)}</p>
        </div>
      `);
      blocks.push(`
        <div class="how-step">
          <strong>Синтаксис C++17:</strong>
          <div style="margin-top:0.45rem;">${renderCodeWindow(refEntry.syntax, 'Синтаксис')}</div>
        </div>
      `);
      blocks.push(`
        <div class="how-step">
          <strong>Как работает под капотом:</strong>
          <p style="margin:0.35rem 0 0;">${escHtml(refEntry.explanation)}</p>
        </div>
      `);
      blocks.push(`
        <div class="how-step" style="border-inline-start-color: var(--accent-rose);">
          <strong>Частая ловушка:</strong>
          <p style="margin:0.35rem 0 0;">${escHtml(refEntry.pitfall)}</p>
        </div>
      `);
    } else {
      blocks.push(`
        <div class="how-step">
          <strong>Комплексное задание C++17</strong>
          <p style="margin:0.35rem 0 0;">Разбейте программу на маленькие шаги: проверьте типы переменных, приоритет операторов, условия ветвлений, границы циклов и индексы контейнеров.</p>
        </div>
      `);
    }

    if (session.answered && q.traceSteps && q.traceSteps.length) {
      blocks.push(`
        <div class="how-step" style="border-inline-start-color: var(--accent-emerald);">
          <strong>Трассировка именно этой задачи:</strong>
          <ol style="margin:0.4rem 0 0;padding-inline-start:1.25rem;">
            ${q.traceSteps.map(s => `<li>${escHtml(s)}</li>`).join('')}
          </ol>
        </div>
      `);
    }

    body.innerHTML = blocks.join('');
    dialog.showModal();
  }

  function openQuickRefModal(specificTopicId) {
    const dialog = $('quick-ref-dialog');
    const body = $('quick-ref-content');
    if (!dialog || !body) return;

    const currentQ = session ? session.questions[session.currentIndex] : null;
    const topicId = specificTopicId || (currentQ ? currentQ.topic : null);
    const entries = CppQuest.REFERENCE || [];
    const target = entries.find(r => r.id === topicId);

    const listToShow = target ? [target] : entries.slice(0, 3);
    body.innerHTML = listToShow.map(item => `
      <div class="ref-block">
        <h3>${escHtml(item.icon)} ${escHtml(item.title)}</h3>
        <p>${escHtml(item.definition)}</p>
        <div style="margin-top:0.65rem;">${renderCodeWindow(item.example, 'Пример C++17')}</div>
        <p style="margin-top:0.65rem;color:#fda4af;"><strong>Важно:</strong> ${escHtml(item.pitfall)}</p>
      </div>
    `).join('');

    dialog.showModal();
  }

  // ── Init game screen button listeners ──────────────────────────────────
  function init(onChange) {
    onSessionChangeCallback = onChange;

    const btnHint = $('btn-use-hint');
    if (btnHint) {
      btnHint.addEventListener('click', () => {
        if (!session || session.answered) return;
        session.hintUsed = true;
        const hintBox = $('q-hint-box');
        if (hintBox) hintBox.hidden = false;
        btnHint.disabled = true;
      });
    }

    const btnSubmit = $('btn-submit-answer');
    if (btnSubmit) btnSubmit.addEventListener('click', checkAnswer);

    const btnNext = $('btn-next-question');
    if (btnNext) btnNext.addEventListener('click', nextQuestion);

    const btnHow = $('btn-how-it-works');
    if (btnHow) btnHow.addEventListener('click', openHowItWorksModal);

    const btnQuickRef = $('btn-open-quick-ref');
    if (btnQuickRef) btnQuickRef.addEventListener('click', () => openQuickRefModal());

    const btnExit = $('btn-exit-play');
    if (btnExit) {
      btnExit.addEventListener('click', () => {
        const target = (session && session.originView) || 'map';
        if (CppQuest.Navigation) CppQuest.Navigation.goTo(target);
      });
    }

    const btnSumNext = $('btn-sum-next-level');
    if (btnSumNext) {
      btnSumNext.addEventListener('click', () => {
        const nextId = Number(btnSumNext.dataset.nextLevelId);
        const lvl = (CppQuest.LEVELS || []).find(l => l.id === nextId);
        if (lvl) {
          startSession({
            mode: 'campaign',
            levelObj: lvl,
            badgeText: `Уровень ${lvl.id}`,
            title: lvl.title,
            questionIds: lvl.questionIds,
            originView: 'map',
          });
        }
      });
    }

    const btnSumRetry = $('btn-sum-retry');
    if (btnSumRetry) {
      btnSumRetry.addEventListener('click', () => {
        if (session && session.config) {
          startSession(session.config);
        }
      });
    }

    const btnSumMistakes = $('btn-sum-mistakes');
    if (btnSumMistakes) {
      btnSumMistakes.addEventListener('click', () => {
        if (CppQuest.Navigation) CppQuest.Navigation.goTo('mistakes');
      });
    }

    const btnSumMap = $('btn-sum-map');
    if (btnSumMap) {
      btnSumMap.addEventListener('click', () => {
        if (CppQuest.Navigation) CppQuest.Navigation.goTo('map');
      });
    }
  }

  CppQuest.Game = {
    init,
    startSession,
    renderCodeWindow,
    highlightLine,
    openQuickRefModal,
  };
})(window);
