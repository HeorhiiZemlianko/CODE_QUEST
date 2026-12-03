/* ======================================================================
   achievements.js – Achievement definitions & unlock logic for C++ Code Quest
   Exports: CppQuest.Achievements  (object with methods)
   ====================================================================== */
(function (global) {
  'use strict';
  const CppQuest = (global.CppQuest = global.CppQuest || {});

  const CORE_TOPICS = [
    'variables', 'io', 'comparison', 'logical',
    'conditionals', 'loops', 'arrays', 'containers',
  ];

  function countCoreTopicsSolved(s) {
    if (!s.topicMastery) return 0;
    return CORE_TOPICS.filter(id => s.topicMastery[id] && s.topicMastery[id].correct >= 1).length;
  }

  const LIST = [
    {
      id:       'first_step',
      title:    'Первый шаг',
      desc:     'Выполни первое задание правильно',
      icon:     '👶',
      check:    (s) => s.totalCorrect >= 1,
      progress: (s) => `${Math.min(1, s.totalCorrect)} / 1`,
    },
    {
      id:       'novice_cpp',
      title:    'Новичок C++',
      desc:     'Заверши первый уровень кампании',
      icon:     '🎮',
      check:    (s) => Object.keys(s.completedLevels).length >= 1,
      progress: (s) => `${Math.min(1, Object.keys(s.completedLevels).length)} / 1 уровень`,
    },
    {
      id:       'logical_thinker',
      title:    'Логический мыслитель',
      desc:     'Верно реши 10 заданий',
      icon:     '🧠',
      check:    (s) => s.totalCorrect >= 10,
      progress: (s) => `${Math.min(10, s.totalCorrect)} / 10`,
    },
    {
      id:       'loop_master',
      title:    'Повелитель циклов',
      desc:     'Реши минимум 5 заданий по теме «Циклы» с точностью от 50%',
      icon:     '🔁',
      check:    (s) => {
        const m = s.topicMastery['loops'];
        return !!(m && m.total >= 5 && m.correct / m.total >= 0.5);
      },
      progress: (s) => {
        const m = s.topicMastery['loops'];
        return m ? `${m.correct} / ${m.total} (нужно ≥ 5 и ≥ 50%)` : '0 / 5';
      },
    },
    {
      id:       'array_wizard',
      title:    'Мастер коллекций',
      desc:     'Заверши уровень 8 «Алгоритмы на коллекциях»',
      icon:     '🧱',
      check:    (s) => !!s.completedLevels[8],
      progress: (s) => s.completedLevels[8] ? 'Выполнено' : 'Уровень 8',
    },
    {
      id:       'perfect_streak',
      title:    'Огненная серия',
      desc:     'Дай 5 правильных ответов подряд без единой ошибки',
      icon:     '🔥',
      check:    (s) => s.bestStreak >= 5,
      progress: (s) => `${Math.min(5, s.bestStreak)} / 5 подряд`,
    },
    {
      id:       'persistent',
      title:    'Настойчивость',
      desc:     'Исправь и повторно реши 3 ошибочных задания',
      icon:     '💪',
      check:    (s) => s.resolvedMistakes.length >= 3,
      progress: (s) => `${Math.min(3, s.resolvedMistakes.length)} / 3`,
    },
    {
      id:       'cpp_master',
      title:    'Мастер C++',
      desc:     'Пройди все 13 уровней основной кампании',
      icon:     '🏆',
      check:    (s) => Object.keys(s.completedLevels).length >= 13,
      progress: (s) => `${Math.min(13, Object.keys(s.completedLevels).length)} / 13 уровней`,
    },
    {
      id:       'speed_run',
      title:    'Скорострел',
      desc:     'Дай 20 правильных ответов',
      icon:     '⚡',
      check:    (s) => s.totalCorrect >= 20,
      progress: (s) => `${Math.min(20, s.totalCorrect)} / 20`,
    },
    {
      id:       'scholar',
      title:    'Эрудит',
      desc:     'Набери 500 очков опыта (XP)',
      icon:     '📚',
      check:    (s) => s.xp >= 500,
      progress: (s) => `${Math.min(500, s.xp)} / 500 XP`,
    },
    {
      id:       'comeback',
      title:    'Возвращение',
      desc:     'Успешно пройди уровень после неудачной попытки',
      icon:     '🔄',
      check:    (s) => Boolean(s.levelComeback || (s.failedLevels && s.failedLevels.some(id => !!s.completedLevels[id]))),
      progress: (s) => Boolean(s.levelComeback || (s.failedLevels && s.failedLevels.some(id => !!s.completedLevels[id]))) ? 'Выполнено' : '0 / 1',
    },
    {
      id:       'all_topics',
      title:    'Всезнайка',
      desc:     'Реши хотя бы по одному заданию из всех 8 базовых тем',
      icon:     '🌟',
      check:    (s) => countCoreTopicsSolved(s) >= 8,
      progress: (s) => `${countCoreTopicsSolved(s)} / 8 тем`,
    },
  ];

  function checkAll(state) {
    const newlyUnlocked = [];
    for (const achievement of LIST) {
      if (state.achievements.includes(achievement.id)) continue;
      try {
        if (achievement.check(state)) {
          state.achievements.push(achievement.id);
          newlyUnlocked.push(achievement);
        }
      } catch (e) {
        // Ignore individual check error
      }
    }
    return newlyUnlocked;
  }

  function getById(id) {
    return LIST.find(a => a.id === id) || null;
  }

  function getDisplayList(state) {
    return LIST.map(a => ({
      ...a,
      unlocked: state.achievements.includes(a.id),
      progressText: a.progress ? a.progress(state) : '',
    }));
  }

  CppQuest.Achievements = {
    LIST,
    checkAll,
    getById,
    getDisplayList,
  };
})(window);
