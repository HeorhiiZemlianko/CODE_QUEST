/* ======================================================================
   feedback.js – UI feedback, toasts, and rule comparisons for C++ Code Quest
   Exports: CppQuest.Feedback
   Matches DOM elements in index.html (#q-feedback-box, #toast-region)
   ====================================================================== */
(function (global) {
  'use strict';
  const CppQuest = (global.CppQuest = global.CppQuest || {});

  function $(id) { return document.getElementById(id); }

  function escHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function buildExplanationHtml(opts) {
    const parts = [];
    if (opts.wrongReason) {
      parts.push(`<p class="text-danger"><strong>Почему вариант не подходит:</strong> ${escHtml(opts.wrongReason)}</p>`);
    }
    if (opts.explanation) {
      parts.push(`<p>${escHtml(opts.explanation)}</p>`);
    }
    if (opts.ruleGuide && opts.ruleGuide.length) {
      parts.push('<ul style="margin:0.45rem 0 0;padding-inline-start:1.2rem;color:#cbd5e1;">');
      opts.ruleGuide.forEach(rule => {
        parts.push(`<li>${escHtml(rule)}</li>`);
      });
      parts.push('</ul>');
    }
    if (opts.traceSteps && opts.traceSteps.length) {
      parts.push('<div style="margin-top:0.6rem;padding:0.6rem 0.8rem;border-radius:8px;background:rgba(9,14,26,0.55);border:1px solid rgba(148,163,184,0.2);">');
      parts.push('<strong style="font-size:0.82rem;color:#7dd3fc;">Пошаговое выполнение:</strong>');
      parts.push('<ol style="margin:0.35rem 0 0;padding-inline-start:1.25rem;font-size:0.86rem;color:#cbd5e1;">');
      opts.traceSteps.forEach(step => {
        parts.push(`<li>${escHtml(step)}</li>`);
      });
      parts.push('</ol></div>');
    }
    return parts.join('');
  }

  function showCorrect(opts) {
    const box = $('q-feedback-box');
    if (!box) return;

    const icon = $('fb-icon');
    const title = $('fb-title');
    const xpInfo = $('fb-xp-info');
    const compare = $('fb-answer-compare');
    const explanation = $('fb-explanation');
    const extra = $('fb-extra-actions');

    if (icon) icon.textContent = '✅';
    if (title) title.textContent = 'Отлично! Правильный ответ';
    if (xpInfo) {
      const parts = [];
      if (opts.alreadySolved) {
        parts.push(`+${opts.xpGained} XP (повторное решение)`);
      } else if (opts.hintUsed) {
        parts.push(`+${opts.xpGained} XP (использована подсказка)`);
      } else {
        parts.push(`+${opts.xpGained} XP`);
      }
      if (opts.bonus) {
        parts.push(`🔥 Бонус за серию: +${opts.bonus} XP`);
      }
      if (opts.mistakeResolved) {
        parts.push('🌟 Ошибка отмечена как освоенная!');
      }
      xpInfo.textContent = parts.join(' · ');
    }

    if (compare) {
      compare.hidden = true;
      compare.innerHTML = '';
    }
    if (explanation) {
      explanation.innerHTML = buildExplanationHtml(opts);
    }
    if (extra) {
      extra.innerHTML = '';
    }

    box.className = 'feedback-box is-success';
    box.hidden = false;
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function showWrong(opts) {
    const box = $('q-feedback-box');
    if (!box) return;

    const icon = $('fb-icon');
    const title = $('fb-title');
    const xpInfo = $('fb-xp-info');
    const compare = $('fb-answer-compare');
    const explanation = $('fb-explanation');
    const extra = $('fb-extra-actions');

    if (icon) icon.textContent = '❌';
    if (title) title.textContent = 'Есть ошибка — разберёмся!';
    if (xpInfo) {
      xpInfo.textContent = opts.skipMistakeSave
        ? 'Серия сброшена · Попробуйте ещё раз позже'
        : 'Задание добавлено в раздел «Мои ошибки» для повторения';
    }

    if (compare) {
      const userVal = opts.userAnswer !== undefined && opts.userAnswer !== '' ? String(opts.userAnswer) : '—';
      const corrVal = opts.correctAnswer !== undefined && opts.correctAnswer !== null ? String(opts.correctAnswer) : '—';
      compare.innerHTML = `
        <div class="fb-compare-item">
          <strong>Ваш ответ</strong>
          <code>${escHtml(userVal)}</code>
        </div>
        <div class="fb-compare-item">
          <strong>Правильный ответ</strong>
          <code class="text-success">${escHtml(corrVal)}</code>
        </div>
      `;
      compare.hidden = false;
    }

    if (explanation) {
      explanation.innerHTML = buildExplanationHtml(opts);
    }

    if (extra) {
      extra.innerHTML = '';
      if (opts.topicId && typeof opts.onOpenRef === 'function') {
        const refBtn = document.createElement('button');
        refBtn.type = 'button';
        refBtn.className = 'btn btn-outline btn-sm';
        refBtn.textContent = '📘 Открыть тему в шпаргалке';
        refBtn.addEventListener('click', () => opts.onOpenRef(opts.topicId));
        extra.appendChild(refBtn);
      }
    }

    box.className = 'feedback-box is-error';
    box.hidden = false;
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function clearFeedback() {
    const box = $('q-feedback-box');
    if (!box) return;
    box.hidden = true;
    box.className = 'feedback-box';
    const compare = $('fb-answer-compare');
    if (compare) {
      compare.hidden = true;
      compare.innerHTML = '';
    }
    const explanation = $('fb-explanation');
    if (explanation) explanation.innerHTML = '';
    const extra = $('fb-extra-actions');
    if (extra) extra.innerHTML = '';
  }

  function createToast({ icon, title, subtitle, duration = 4000 }) {
    const region = $('toast-region');
    if (!region) return;

    const card = document.createElement('div');
    card.className = 'toast-card';
    card.setAttribute('role', 'status');
    card.innerHTML = `
      <span class="toast-icon" aria-hidden="true">${escHtml(icon)}</span>
      <div class="toast-content">
        <strong>${escHtml(title)}</strong>
        <span>${escHtml(subtitle)}</span>
      </div>
      <button type="button" class="toast-close" aria-label="Закрыть уведомление">✕</button>
    `;

    const closeBtn = card.querySelector('.toast-close');
    let timerId = null;
    const dismiss = () => {
      if (timerId) clearTimeout(timerId);
      card.remove();
    };
    if (closeBtn) closeBtn.addEventListener('click', dismiss);

    region.appendChild(card);
    timerId = setTimeout(dismiss, duration);
  }

  function showAchievementToast(achievement) {
    createToast({
      icon: achievement.icon || '🏆',
      title: 'Новое достижение!',
      subtitle: `${achievement.title} — ${achievement.desc}`,
      duration: 4500,
    });
  }

  function showLevelUpToast(rank) {
    createToast({
      icon: rank.icon || '🚀',
      title: 'Повышение ранга!',
      subtitle: `Новый уровень знаний: ${rank.title}`,
      duration: 4500,
    });
  }

  function showStreakToast(streak) {
    createToast({
      icon: '🔥',
      title: `Серия ${streak} подряд!`,
      subtitle: `+${CppQuest.Progress ? CppQuest.Progress.XP.STREAK_BONUS : 15} бонусных XP`,
      duration: 3200,
    });
  }

  CppQuest.Feedback = {
    showCorrect,
    showWrong,
    clearFeedback,
    showAchievementToast,
    showLevelUpToast,
    showStreakToast,
    escHtml,
  };
})(window);
