/* ======================================================================
   progress.js – localStorage progress management for C++ Code Quest
   Exports: CppQuest.Progress  (object with methods)
   Storage key: "cppquest_v1"
   ====================================================================== */
(function (global) {
  'use strict';
  const CppQuest = (global.CppQuest = global.CppQuest || {});

  const STORAGE_KEY = 'cppquest_v1';

  const RANKS = [
    { rank: 1, title: 'Стажёр',      icon: '🌱', minXP: 0    },
    { rank: 2, title: 'Новичок',     icon: '🔰', minXP: 100  },
    { rank: 3, title: 'Знаток',      icon: '📖', minXP: 250  },
    { rank: 4, title: 'Программист', icon: '💻', minXP: 450  },
    { rank: 5, title: 'Эксперт',     icon: '🚀', minXP: 700  },
    { rank: 6, title: 'Мастер C++',  icon: '🏆', minXP: 1000 },
  ];

  const XP = {
    CORRECT:        10,
    CORRECT_HINT:   5,
    REPEAT_CORRECT: 4,
    STREAK_BONUS:   15,
    WRONG:          0,
  };

  function getDefault() {
    return {
      xp:                0,
      level:             1,
      streak:            0,
      bestStreak:        0,
      unlockedLevels:    [1],
      completedLevels:   {},   // { levelId: { stars, xp, bestAccuracy, correct, total, timestamp } }
      failedLevels:      [],   // levelIds attempted and not passed (< passPercent)
      solvedQuestionIds: [],   // unique question IDs solved right at least once
      mistakes:          [],   // [{ questionId, topic, difficulty, type, prompt, userAnswer, timestamp, attempts, resolved }]
      resolvedMistakes:  [],   // questionIds resolved via retry
      achievements:      [],   // unlocked achievement IDs
      totalCorrect:      0,
      totalWrong:        0,
      retryWins:         0,
      levelComeback:     false,
      topicMastery:      {},   // { topicId: { correct, total } }
      lastLevelId:       1,
      lastPlayed:        null,
      version:           1,
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return getDefault();
      const parsed = JSON.parse(raw);
      const state = Object.assign(getDefault(), parsed);
      if (!Array.isArray(state.unlockedLevels) || !state.unlockedLevels.length) {
        state.unlockedLevels = [1];
      }
      if (!Array.isArray(state.failedLevels)) state.failedLevels = [];
      if (!Array.isArray(state.solvedQuestionIds)) state.solvedQuestionIds = [];
      if (!Array.isArray(state.mistakes)) state.mistakes = [];
      if (!Array.isArray(state.resolvedMistakes)) state.resolvedMistakes = [];
      if (!Array.isArray(state.achievements)) state.achievements = [];
      if (!state.completedLevels || typeof state.completedLevels !== 'object') state.completedLevels = {};
      if (!state.topicMastery || typeof state.topicMastery !== 'object') state.topicMastery = {};
      return state;
    } catch (e) {
      console.warn('[CppQuest] Failed to load progress:', e);
      return getDefault();
    }
  }

  function save(state) {
    try {
      state.lastPlayed = Date.now();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('[CppQuest] Failed to save progress:', e);
    }
  }

  function reset() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) {
      console.warn('[CppQuest] Failed to reset progress:', e);
    }
    return getDefault();
  }

  function getRankForXP(xp) {
    let current = RANKS[0];
    for (const r of RANKS) {
      if (xp >= r.minXP) current = r;
    }
    return current;
  }

  function getNextRank(xp) {
    for (const r of RANKS) {
      if (xp < r.minXP) return r;
    }
    return null;
  }

  function getXPToNextRank(xp) {
    const next = getNextRank(xp);
    return next ? next.minXP - xp : 0;
  }

  function getRankProgress(xp) {
    const current = getRankForXP(xp);
    const next = getNextRank(xp);
    if (!next) return 100;
    const span = next.minXP - current.minXP;
    return Math.min(100, Math.max(0, Math.round(((xp - current.minXP) / span) * 100)));
  }

  function addXP(state, baseAmount, hintUsed, questionId) {
    const alreadySolved = questionId && state.solvedQuestionIds.includes(questionId);
    const amount = alreadySolved
      ? XP.REPEAT_CORRECT
      : (hintUsed ? XP.CORRECT_HINT : baseAmount);

    if (questionId && !alreadySolved) {
      state.solvedQuestionIds.push(questionId);
    }

    const oldRank = getRankForXP(state.xp).rank;
    state.xp += amount;
    state.totalCorrect += 1;
    state.streak += 1;
    if (state.streak > state.bestStreak) state.bestStreak = state.streak;

    let bonusXP = 0;
    if (state.streak % 5 === 0) {
      bonusXP = XP.STREAK_BONUS;
      state.xp += bonusXP;
    }

    const newRank = getRankForXP(state.xp);
    state.level = newRank.rank;

    return {
      awarded: amount,
      bonus: bonusXP,
      streak: state.streak,
      leveledUp: newRank.rank > oldRank ? newRank : null,
      alreadySolved,
    };
  }

  function recordWrong(state) {
    state.totalWrong += 1;
    state.streak = 0;
  }

  function getLevelData(state, levelId) {
    return state.completedLevels[levelId] || null;
  }

  function isLevelUnlocked(state, levelObj) {
    if (!levelObj) return false;
    if (levelObj.id === 1) return true;
    const prevDone = !!state.completedLevels[levelObj.id - 1];
    return prevDone && state.xp >= (levelObj.requiredXp || 0);
  }

  function getNextPlayableLevelId(state, levels) {
    for (const lvl of levels) {
      if (isLevelUnlocked(state, lvl) && !state.completedLevels[lvl.id]) {
        return lvl.id;
      }
    }
    return state.lastLevelId || levels[levels.length - 1].id;
  }

  function completeLevel(state, levelId, bonusXp, correctCount, totalCount) {
    const accuracy = totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0;
    const stars = accuracy >= 90 ? 3 : (accuracy >= 70 ? 2 : 1);
    const prev = state.completedLevels[levelId];
    const isFirstClear = !prev;
    const awardedBonus = isFirstClear ? (bonusXp || 0) : 0;

    if (state.failedLevels.includes(levelId)) {
      state.levelComeback = true;
    }

    state.completedLevels[levelId] = {
      stars: prev ? Math.max(prev.stars, stars) : stars,
      bestAccuracy: prev ? Math.max(prev.bestAccuracy || 0, accuracy) : accuracy,
      xp: (prev ? prev.xp : 0) + awardedBonus,
      correct: prev ? Math.max(prev.correct, correctCount) : correctCount,
      total: totalCount,
      timestamp: Date.now(),
    };

    const oldRank = getRankForXP(state.xp).rank;
    state.xp += awardedBonus;
    const newRank = getRankForXP(state.xp);
    state.level = newRank.rank;

    const nextId = levelId + 1;
    if (!state.unlockedLevels.includes(nextId)) {
      state.unlockedLevels.push(nextId);
    }

    return {
      stars,
      awardedBonus,
      isFirstClear,
      leveledUp: newRank.rank > oldRank ? newRank : null,
    };
  }

  function recordLevelFail(state, levelId) {
    if (levelId && !state.failedLevels.includes(levelId)) {
      state.failedLevels.push(levelId);
    }
  }

  function recordTopicAnswer(state, topicId, correct) {
    if (!topicId) return;
    if (!state.topicMastery[topicId]) {
      state.topicMastery[topicId] = { correct: 0, total: 0 };
    }
    state.topicMastery[topicId].total += 1;
    if (correct) state.topicMastery[topicId].correct += 1;
  }

  function getTopicMasteryPercent(state, topicId) {
    const m = state.topicMastery[topicId];
    if (!m || m.total === 0) return 0;
    return Math.round((m.correct / m.total) * 100);
  }

  function addMistake(state, question, userAnswer) {
    const existing = state.mistakes.find(m => m.questionId === question.id);
    if (existing) {
      existing.attempts = (existing.attempts || 1) + 1;
      existing.lastWrong = Date.now();
      existing.userAnswer = userAnswer;
      existing.resolved = false;
      return;
    }
    state.mistakes.push({
      questionId: question.id,
      topic: question.topic,
      difficulty: question.difficulty,
      type: question.type,
      prompt: question.prompt,
      userAnswer,
      timestamp: Date.now(),
      attempts: 1,
      resolved: false,
    });
  }

  function resolveMistake(state, questionId) {
    const m = state.mistakes.find(item => item.questionId === questionId);
    if (m) {
      m.resolved = true;
      m.resolvedAt = Date.now();
    }
    if (!state.resolvedMistakes.includes(questionId)) {
      state.resolvedMistakes.push(questionId);
      state.retryWins += 1;
    }
  }

  function getUnresolvedMistakes(state) {
    return state.mistakes.filter(m => !m.resolved);
  }

  function getOverallMastery(state) {
    const totalQuestions = (CppQuest.QUESTIONS && CppQuest.QUESTIONS.length) || 130;
    if (!state.solvedQuestionIds || !state.solvedQuestionIds.length) return 0;
    return Math.min(100, Math.round((state.solvedQuestionIds.length / totalQuestions) * 100));
  }

  function completedLevelsCount(state) {
    return Object.keys(state.completedLevels).length;
  }

  CppQuest.Progress = {
    load,
    save,
    reset,
    getDefault,
    getRankForXP,
    getNextRank,
    getXPToNextRank,
    getRankProgress,
    RANKS,
    XP,
    addXP,
    recordWrong,
    getLevelData,
    isLevelUnlocked,
    getNextPlayableLevelId,
    completeLevel,
    recordLevelFail,
    recordTopicAnswer,
    getTopicMasteryPercent,
    addMistake,
    resolveMistake,
    getUnresolvedMistakes,
    getOverallMastery,
    completedLevelsCount,
  };
})(window);
