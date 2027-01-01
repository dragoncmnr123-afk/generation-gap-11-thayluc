/**
 * THE GENERATION GAP — ENGLISH 11 GRAMMAR LAB
 * Interactive self-checking engine, word-diff helper, bridge progress & student feedback
 */

(function () {
  "use strict";

  const STORAGE_KEY = "gen_gap_english11_thay_luc_v1";
  const ACTIVE_STUDENT_KEY = "gen_gap_active_student_v1";
  const STUDENT_STATE_PREFIX = "gen_gap_english11_student_";
  const EXERCISES_CACHE_KEY = "gen_gap_cloud_exercises_v1";
  const DATA = window.APP_DATA;

  let activeStudent = loadStoredActiveStudent();
  let cloudSaveTimer = null;
  let isCloudSaving = false;
  let lastCloudSavedAt = activeStudent && activeStudent.updatedAt ? activeStudent.updatedAt : null;
  let progressHistory = activeStudent && Array.isArray(activeStudent.history) ? activeStudent.history : [];

  function loadStoredActiveStudent() {
    try {
      const raw = localStorage.getItem(ACTIVE_STUDENT_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.code ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  function persistActiveStudent() {
    try {
      if (activeStudent && activeStudent.code) {
        localStorage.setItem(
          ACTIVE_STUDENT_KEY,
          JSON.stringify(
            Object.assign({}, activeStudent, {
              updatedAt: lastCloudSavedAt,
              history: progressHistory
            })
          )
        );
      } else {
        localStorage.removeItem(ACTIVE_STUDENT_KEY);
      }
    } catch (_) {}
  }

  function getActiveStorageKey() {
    if (activeStudent && activeStudent.code) {
      return STUDENT_STATE_PREFIX + activeStudent.code;
    }
    return STORAGE_KEY;
  }

  function hydrateQuestions(rawList) {
    if (!Array.isArray(rawList) || rawList.length === 0) {
      return DATA.questions.slice();
    }
    return rawList.map((q) => {
      const copy = Object.assign({}, q);
      if (Array.isArray(q.commonTraps)) {
        copy.commonTraps = q.commonTraps
          .map((t) => {
            if (!t || !t.tip) return null;
            if (t.pattern instanceof RegExp) return t;
            if (t.patternStr) {
              try {
                return { pattern: new RegExp(t.patternStr, "i"), tip: t.tip };
              } catch (_) {
                return null;
              }
            }
            return null;
          })
          .filter(Boolean);
      } else {
        copy.commonTraps = [];
      }
      return copy;
    });
  }

  function loadCachedCloudExercises() {
    try {
      const raw = localStorage.getItem(EXERCISES_CACHE_KEY);
      if (!raw) return { version: 1, questions: null };
      const parsed = JSON.parse(raw);
      return {
        version: Number(parsed.version || 1),
        questions: Array.isArray(parsed.questions) && parsed.questions.length ? parsed.questions : null
      };
    } catch (_) {
      return { version: 1, questions: null };
    }
  }

  function saveCachedCloudExercises(version, rawQuestions) {
    try {
      localStorage.setItem(
        EXERCISES_CACHE_KEY,
        JSON.stringify({ version: Number(version || 1), questions: rawQuestions || null })
      );
    } catch (_) {}
  }

  const initialCloudCache = loadCachedCloudExercises();
  let activeExercisesVersion = initialCloudCache.version;
  let QUESTIONS = hydrateQuestions(initialCloudCache.questions);

  function createEmptyAnswerSlot() {
    return {
      rawInput: "",
      status: "unanswered", // 'unanswered' | 'correct' | 'wrong'
      attempts: 0,
      firstTryCorrect: null,
      everWrong: false,
      revealed: false,
      formulaOpen: false
    };
  }

  function ensureAnswerSlots(answersMap) {
    QUESTIONS.forEach((q) => {
      if (!answersMap[q.id]) {
        answersMap[q.id] = createEmptyAnswerSlot();
      }
    });
  }

  // =========================================================================
  // STATE
  // =========================================================================
  function createInitialState() {
    const answers = {};
    ensureAnswerSlots(answers);

    return {
      studentName: "",
      studentClass: "",
      activeFilter: "gerund",
      answers,
      dictation: {},
      vocab: {},
      completed: false,
      feedback: {
        handsomeId: null,
        difficultyId: null,
        comment: "",
        submitted: false,
        submittedAt: null,
        submissionId: null,
        serverSaved: false,
        pendingPayload: null
      },
      dodgeCount: 0
    };
  }

  let activeUnitId = null;
  let activeUnitSkill = "grammar";

  function sanitizeLocalDictationMap(rawDict) {
    const out = {};
    if (!rawDict || typeof rawDict !== "object") return out;
    Object.keys(rawDict).forEach((sid) => {
      const slot = rawDict[sid];
      if (!slot || typeof slot !== "object") return;
      const rev = Array.isArray(slot.revealed)
        ? Array.from(new Set(slot.revealed.map((n) => parseInt(n, 10)).filter((n) => !isNaN(n) && n >= 0))).sort((a, b) => a - b)
        : [];
      out[sid] = {
        revealed: rev,
        lastInput: String(slot.lastInput || "").slice(0, 500),
        completed: Boolean(slot.completed),
        attempts: Math.max(0, parseInt(slot.attempts || 0, 10) || 0)
      };
    });
    return out;
  }

  function getUnitListeningData(unitId) {
    if (!window.LISTENING_DATA || !unitId) return null;
    return window.LISTENING_DATA[unitId] || null;
  }

  function getUnitVocabData(unitId) {
    if (!window.VOCAB_DATA || !unitId) return null;
    return window.VOCAB_DATA[unitId] || null;
  }

  function getVocabUnitProgress(unitId) {
    if (!state.vocab || typeof state.vocab !== "object") state.vocab = {};
    const cur = state.vocab[unitId];
    if (!cur || typeof cur !== "object") {
      state.vocab[unitId] = {
        masteredIds: [],
        completedRounds: [],
        clozeAnswers: {},
        clozeChecked: false,
        confusingAnswers: {}
      };
    } else {
      if (!Array.isArray(cur.masteredIds)) cur.masteredIds = [];
      if (!Array.isArray(cur.completedRounds)) cur.completedRounds = [];
      if (!cur.clozeAnswers || typeof cur.clozeAnswers !== "object") cur.clozeAnswers = {};
      if (!cur.confusingAnswers || typeof cur.confusingAnswers !== "object") cur.confusingAnswers = {};
    }
    return state.vocab[unitId];
  }

  function computeVocabStats(unitId) {
    const vData = getUnitVocabData(unitId);
    if (!vData) {
      return {
        masteredCount: 0,
        totalWords: 0,
        roundsDone: 0,
        totalRounds: 0,
        clozeCorrect: 0,
        clozeTotal: 0,
        confusingCorrect: 0,
        confusingTotal: 0,
        pct: 0,
        score: 0
      };
    }
    const prog = getVocabUnitProgress(unitId);
    const totalWords = Array.isArray(vData.words) ? vData.words.length : 0;
    const validWordIds = new Set((vData.words || []).map((w) => w.id));
    const masteredCount = prog.masteredIds.filter((id) => validWordIds.has(id)).length;

    const totalRounds = Array.isArray(vData.matchingRounds) ? vData.matchingRounds.length : 0;
    const roundsDone = prog.completedRounds.filter((r) => r >= 1 && r <= totalRounds).length;

    const blanks = [];
    ((vData.clozeTest && vData.clozeTest.paragraphs) || []).forEach((p) => {
      p.forEach((seg) => {
        if (seg.type === "blank") blanks.push(seg);
      });
    });
    const clozeTotal = blanks.length;
    let clozeCorrect = 0;
    if (prog.clozeChecked) {
      blanks.forEach((b) => {
        if ((prog.clozeAnswers[b.id] || "").toLowerCase() === b.answer.toLowerCase()) {
          clozeCorrect++;
        }
      });
    }

    const cQuiz = Array.isArray(vData.confusingQuiz) ? vData.confusingQuiz : [];
    const confusingTotal = cQuiz.length;
    let confusingCorrect = 0;
    cQuiz.forEach((q) => {
      if (prog.confusingAnswers[q.id] === q.answer) confusingCorrect++;
    });

    const totalPoints = totalWords + totalRounds * 2 + clozeTotal + confusingTotal;
    const earnedPoints = masteredCount + roundsDone * 2 + clozeCorrect + confusingCorrect;
    const pct = totalPoints > 0 ? Math.round((earnedPoints / totalPoints) * 100) : 0;
    const score = totalPoints > 0 ? Number(((earnedPoints / totalPoints) * 10).toFixed(1)) : 0;

    return {
      masteredCount,
      totalWords,
      roundsDone,
      totalRounds,
      clozeCorrect,
      clozeTotal,
      confusingCorrect,
      confusingTotal,
      pct,
      score
    };
  }

  function getAllListeningSentences(unitId) {
    const uData = getUnitListeningData(unitId || "unit-5");
    if (!uData || !Array.isArray(uData.tracks)) return [];
    const list = [];
    uData.tracks.forEach((tr) => {
      if (Array.isArray(tr.sentences)) {
        tr.sentences.forEach((s) => list.push(s));
      }
    });
    return list;
  }

  function computeDictationStats(unitId) {
    const all = getAllListeningSentences(unitId || "unit-5");
    const totalCount = all.length;
    let completedCount = 0;
    let startedCount = 0;
    const dict = (state && state.dictation) || {};
    all.forEach((s) => {
      const slot = dict[s.id];
      if (slot && slot.completed) {
        completedCount++;
        startedCount++;
      } else if (slot && ((Array.isArray(slot.revealed) && slot.revealed.length > 0) || slot.attempts > 0)) {
        startedCount++;
      }
    });
    const score = totalCount > 0 ? Number(((completedCount / totalCount) * 10).toFixed(1)) : 0;
    return { completedCount, startedCount, totalCount, score };
  }

  let state = loadState();

  function loadState(overrideKey) {
    const fresh = createInitialState();
    try {
      const saved = localStorage.getItem(overrideKey || getActiveStorageKey());
      if (!saved) {
        if (activeStudent) {
          fresh.studentName = activeStudent.name || "";
          fresh.studentClass = activeStudent.className || "11C2";
        }
        return fresh;
      }
      const parsed = JSON.parse(saved);
      fresh.studentName = activeStudent ? activeStudent.name : (parsed.studentName || "");
      fresh.studentClass = activeStudent ? activeStudent.className : (parsed.studentClass || "");
      fresh.completed = Boolean(parsed.completed);
      if (parsed.feedback) {
        fresh.feedback = Object.assign({}, fresh.feedback, parsed.feedback);
      }
      if (parsed.answers && typeof parsed.answers === "object") {
        Object.keys(parsed.answers).forEach((qid) => {
          fresh.answers[qid] = Object.assign(createEmptyAnswerSlot(), parsed.answers[qid]);
        });
      }
      if (parsed.dictation && typeof parsed.dictation === "object") {
        fresh.dictation = sanitizeLocalDictationMap(parsed.dictation);
      }
      if (parsed.vocab && typeof parsed.vocab === "object") {
        fresh.vocab = parsed.vocab;
      }
      ensureAnswerSlots(fresh.answers);
      return fresh;
    } catch (_) {
      return fresh;
    }
  }

  function saveState(opts) {
    try {
      localStorage.setItem(getActiveStorageKey(), JSON.stringify(state));
    } catch (_) {
      // Ignore storage errors in restricted contexts
    }
    const skipCloud = opts && opts.skipCloud;
    if (!skipCloud && activeStudent && activeStudent.code) {
      const delay = opts && typeof opts.syncDelayMs === "number" ? opts.syncDelayMs : 1500;
      scheduleCloudProgressSave(delay);
    }
  }

  function buildStudentProgressPayload() {
    const s = computeStats();
    const chosenHandsome = DATA.handsomeOptions.find((o) => o.id === state.feedback.handsomeId);
    const chosenDiff = DATA.difficultyRatings.find((d) => d.id === state.feedback.difficultyId);
    return {
      code: activeStudent.code,
      answers: state.answers,
      dictation: state.dictation || {},
      vocab: state.vocab || {},
      dictationStats: computeDictationStats("unit-5"),
      stats: s,
      completed: Boolean(state.completed),
      feedback: {
        handsomeId: state.feedback.handsomeId || null,
        handsomeLabel: chosenHandsome ? `${chosenHandsome.emoji} ${chosenHandsome.label}` : "",
        difficultyId: state.feedback.difficultyId || null,
        difficultyLabel: chosenDiff ? `${chosenDiff.emoji} ${chosenDiff.label}` : "",
        comment: state.feedback.comment || "",
        submitted: Boolean(state.feedback.submitted),
        submittedAt: state.feedback.submittedAt || null,
        submissionId: state.feedback.submissionId || null,
        serverSaved: Boolean(state.feedback.serverSaved)
      },
      details: QUESTIONS.map((q) => {
        const a = state.answers[q.id] || createEmptyAnswerSlot();
        return {
          id: q.id,
          part: q.part,
          number: q.number,
          status: a.status,
          firstTryCorrect: a.firstTryCorrect,
          everWrong: a.everWrong,
          attempts: a.attempts,
          answer: assembleCandidate(q, a.rawInput)
        };
      })
    };
  }

  function scheduleCloudProgressSave(delayMs) {
    if (!activeStudent || !activeStudent.code) return;
    if (cloudSaveTimer) clearTimeout(cloudSaveTimer);
    if (el.profileSyncText) {
      el.profileSyncText.textContent = "⏳ Đang đồng bộ tiến trình lên Cloud...";
    }
    cloudSaveTimer = setTimeout(() => {
      cloudSaveTimer = null;
      flushCloudProgressNow(false);
    }, Math.max(0, delayMs));
  }

  function flushCloudProgressNow(showNotify) {
    if (!activeStudent || !activeStudent.code) return Promise.resolve(false);
    if (!navigator.onLine) {
      if (el.profileSyncText) {
        el.profileSyncText.textContent = "📴 Đang Offline — tiến trình đã lưu trên máy, sẽ tự đồng bộ khi có mạng!";
      }
      return Promise.resolve(false);
    }
    if (cloudSaveTimer) {
      clearTimeout(cloudSaveTimer);
      cloudSaveTimer = null;
    }
    isCloudSaving = true;
    const payload = buildStudentProgressPayload();
    return fetch("/api/student/progress", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    })
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then((result) => {
        isCloudSaving = false;
        if (result.ok && result.data && result.data.ok) {
          lastCloudSavedAt = result.data.savedAt || new Date().toLocaleString("vi-VN");
          if (Array.isArray(result.data.history)) {
            progressHistory = result.data.history;
          }
          persistActiveStudent();
          updatePersonalProfileCard();
          if (showNotify) {
            showToast(`☁️ Đã lưu tiến trình của ${activeStudent.name} (${activeStudent.code}) lên Cloud!`, "ok");
          }
          return true;
        }
        return false;
      })
      .catch(() => {
        isCloudSaving = false;
        if (el.profileSyncText) {
          el.profileSyncText.textContent = "⚠️ Chưa đồng bộ được — tiến trình vẫn an toàn trên máy!";
        }
        return false;
      });
  }

  // =========================================================================
  // TEXT NORMALIZATION & WORD-DIFF ENGINE
  // =========================================================================
  function normalizeText(str) {
    return (str || "")
      .replace(/[\u2018\u2019\u201B\u0060]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/\b(\d{1,2})\s*p\.?\s*m\.?/gi, "$1 pm")
      .replace(/\b(\d{1,2})\s*a\.?\s*m\.?/gi, "$1 am")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/[.!?]+$/g, "")
      .trim()
      .toLowerCase();
  }

  function assembleCandidate(question, rawInput) {
    const trimmed = (rawInput || "").trim();
    if (!trimmed) return "";
    if (!question.starter) return trimmed;

    const normInput = normalizeText(trimmed);
    const normStarter = normalizeText(question.starter);

    // If student typed an exact accepted full sentence (e.g. UK spelling variant), keep as-is
    if (question.acceptedAnswers.some((acc) => normalizeText(acc) === normInput)) {
      return trimmed;
    }

    // If student typed the entire sentence starting with the given starter, do not duplicate it
    if (normInput === normStarter || normInput.startsWith(normStarter + " ")) {
      return trimmed;
    }
    // Also detect common starter subject prefix (first 2 words) when student rewrites full sentence with variant spelling
    const starterWords = normStarter.split(" ");
    if (starterWords.length >= 3) {
      const altStart = starterWords[0] + " ";
      if (normInput.startsWith(altStart) && normInput.split(" ").length >= normalizeText(question.modelAnswer).split(" ").length - 2) {
        const inputWords = normInput.split(" ");
        if (inputWords[0] === starterWords[0] && inputWords[starterWords.length - 1] === starterWords[starterWords.length - 1]) {
          return trimmed;
        }
      }
    }
    return `${question.starter} ${trimmed}`;
  }

  function tokenizeWords(str) {
    const cleaned = normalizeText(str);
    if (!cleaned) return [];
    return cleaned.split(" ").filter(Boolean);
  }

  // Longest Common Subsequence word-level alignment
  function computeWordDiff(userStr, targetStr) {
    const uWords = tokenizeWords(userStr);
    const tWords = tokenizeWords(targetStr);
    const m = uWords.length;
    const n = tWords.length;

    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (uWords[i] === tWords[j]) {
          dp[i][j] = dp[i + 1][j + 1] + 1;
        } else {
          dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
      }
    }

    const ops = [];
    let i = 0;
    let j = 0;
    let matchedCount = 0;

    while (i < m && j < n) {
      if (uWords[i] === tWords[j]) {
        ops.push({ type: "ok", text: uWords[i] });
        matchedCount++;
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        ops.push({ type: "wrong", text: uWords[i] });
        i++;
      } else {
        ops.push({ type: "miss", text: tWords[j] });
        j++;
      }
    }
    while (i < m) {
      ops.push({ type: "wrong", text: uWords[i++] });
    }
    while (j < n) {
      ops.push({ type: "miss", text: tWords[j++] });
    }

    const similarity = n > 0 ? matchedCount / Math.max(m, n) : 0;
    return { ops, matchedCount, similarity };
  }

  function evaluateAnswer(question, rawInput) {
    const candidate = assembleCandidate(question, rawInput);
    const normCandidate = normalizeText(candidate);
    if (!normCandidate) {
      return { isEmpty: true, isCorrect: false, candidate: "" };
    }

    // Check against every accepted answer
    for (const acc of question.acceptedAnswers) {
      if (normCandidate === normalizeText(acc)) {
        return {
          isEmpty: false,
          isCorrect: true,
          candidate,
          bestTarget: acc,
          diff: null,
          trapTip: null
        };
      }
    }

    // Find closest accepted answer for helpful diff feedback
    let bestTarget = question.modelAnswer;
    let bestDiff = computeWordDiff(candidate, question.modelAnswer);
    for (const acc of question.acceptedAnswers) {
      const d = computeWordDiff(candidate, acc);
      if (d.similarity > bestDiff.similarity) {
        bestDiff = d;
        bestTarget = acc;
      }
    }

    // Detect common grammar traps
    let trapTip = null;
    if (Array.isArray(question.commonTraps)) {
      for (const trap of question.commonTraps) {
        if (trap.pattern.test(candidate)) {
          trapTip = trap.tip;
          break;
        }
      }
    }

    // Extra Modal Verb hint check: did student forget to use the cue modal verb?
    if (!trapTip && question.hintAfter) {
      const cueRoot = question.hintAfter
        .toLowerCase()
        .replace(/^have to$/, "(have|has) to")
        .replace(/^had better$/, "(had|'d|’d)\\s+better");
      const cueRegex = new RegExp(cueRoot.replace(/'/g, "['’]"), "i");
      if (question.hintAfter === "mustn't" && !/mustn['’]t|must\s+not/i.test(candidate)) {
        trapTip = "Gợi ý phía sau yêu cầu dùng 'mustn't' (hoặc 'must not') trong câu viết lại!";
      } else if (question.hintAfter === "don't have to" && !/don['’]t\s+have\s+to|do\s+not\s+have\s+to/i.test(candidate)) {
        trapTip = "Gợi ý phía sau yêu cầu dùng 'don't have to' trong câu viết lại!";
      } else if (question.hintAfter === "needn't" && !/needn['’]t|need\s+not/i.test(candidate)) {
        trapTip = "Gợi ý phía sau yêu cầu dùng 'needn't' trong câu viết lại!";
      } else if (question.hintAfter === "shouldn't" && !/shouldn['’]t|should\s+not/i.test(candidate)) {
        trapTip = "Gợi ý phía sau yêu cầu dùng 'shouldn't' (kết hợp thì quá khứ: shouldn't have + V3/ed)!";
      } else if (!["mustn't", "don't have to", "needn't", "shouldn't"].includes(question.hintAfter) && !cueRegex.test(candidate)) {
        trapTip = `Hãy chắc chắn bạn đã sử dụng từ gợi ý '${question.hintAfter}' trong câu viết lại nhé!`;
      }
    }

    return {
      isEmpty: false,
      isCorrect: false,
      candidate,
      bestTarget,
      diff: bestDiff,
      trapTip
    };
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // =========================================================================
  // DOM ELEMENTS
  // =========================================================================
  const el = {
    studentName: document.getElementById("studentName"),
    studentClass: document.getElementById("studentClass"),
    heroAnswered: document.getElementById("heroAnswered"),
    heroScore: document.getElementById("heroScore"),
    bridgeStatusText: document.getElementById("bridgeStatusText"),
    bridgeFillLeft: document.getElementById("bridgeFillLeft"),
    bridgeFillRight: document.getElementById("bridgeFillRight"),
    walkerLeft: document.getElementById("walkerLeft"),
    walkerRight: document.getElementById("walkerRight"),
    bridgeTrack: document.querySelector(".bridge-track"),
    hudCorrect: document.getElementById("hudCorrect"),
    hudWrong: document.getElementById("hudWrong"),
    hudScore: document.getElementById("hudScore"),
    allTabCount: document.getElementById("allTabCount"),
    gerundTabCount: document.getElementById("gerundTabCount"),
    modalTabCount: document.getElementById("modalTabCount"),
    wrongTabCount: document.getElementById("wrongTabCount"),
    unansweredTabCount: document.getElementById("unansweredTabCount"),
    gerundSectionTitle: document.getElementById("gerundSectionTitle"),
    modalSectionTitle: document.getElementById("modalSectionTitle"),
    gerundCheat: document.getElementById("gerundCheat"),
    modalCheat: document.getElementById("modalCheat"),
    gerundList: document.getElementById("gerundList"),
    modalList: document.getElementById("modalList"),
    sectionGerund: document.getElementById("sectionGerund"),
    sectionModal: document.getElementById("sectionModal"),
    emptyFilterState: document.getElementById("emptyFilterState"),
    emptyFilterTitle: document.getElementById("emptyFilterTitle"),
    emptyFilterDesc: document.getElementById("emptyFilterDesc"),
    btnResetFilter: document.getElementById("btnResetFilter"),
    btnCheckAllTop: document.getElementById("btnCheckAllTop"),
    btnJumpFinish: document.getElementById("btnJumpFinish"),
    btnCheckAllBottom: document.getElementById("btnCheckAllBottom"),
    btnFilterWrongBottom: document.getElementById("btnFilterWrongBottom"),
    btnCompleteExercise: document.getElementById("btnCompleteExercise"),
    btnResetAll: document.getElementById("btnResetAll"),
    completionSection: document.getElementById("completionSection"),
    completionRankBadge: document.getElementById("completionRankBadge"),
    completionMotivation: document.getElementById("completionMotivation"),
    finalScoreValue: document.getElementById("finalScoreValue"),
    finalCorrectCount: document.getElementById("finalCorrectCount"),
    firstTryScoreValue: document.getElementById("firstTryScoreValue"),
    firstTryCount: document.getElementById("firstTryCount"),
    gerundPartScore: document.getElementById("gerundPartScore"),
    modalPartScore: document.getElementById("modalPartScore"),
    unfinishedWarning: document.getElementById("unfinishedWarning"),
    unfinishedCountText: document.getElementById("unfinishedCountText"),
    btnFixRemaining: document.getElementById("btnFixRemaining"),
    handsomeOptionsGrid: document.getElementById("handsomeOptionsGrid"),
    handsomeReplyBox: document.getElementById("handsomeReplyBox"),
    difficultyRatingGroup: document.getElementById("difficultyRatingGroup"),
    studentComment: document.getElementById("studentComment"),
    btnSubmitFeedback: document.getElementById("btnSubmitFeedback"),
    resultCertificate: document.getElementById("resultCertificate"),
    certBody: document.getElementById("certBody"),
    btnCopyReport: document.getElementById("btnCopyReport"),
    btnPrintReport: document.getElementById("btnPrintReport"),
    serverSyncBadge: document.getElementById("serverSyncBadge"),
    toastContainer: document.getElementById("toastContainer"),
    confettiCanvas: document.getElementById("confettiCanvas"),
    welcomeCodeForm: document.getElementById("welcomeCodeForm"),
    welcomeCodeInput: document.getElementById("welcomeCodeInput"),
    welcomeCodeError: document.getElementById("welcomeCodeError"),
    studentCodeGate: document.getElementById("studentCodeGate"),
    studentCodeForm: document.getElementById("studentCodeForm"),
    studentCodeInput: document.getElementById("studentCodeInput"),
    studentCodeError: document.getElementById("studentCodeError"),
    btnStudentCodeSubmit: document.getElementById("btnStudentCodeSubmit"),
    btnCancelCodeGate: document.getElementById("btnCancelCodeGate"),
    topbarStudentChip: document.getElementById("topbarStudentChip"),
    topbarStudentLabel: document.getElementById("topbarStudentLabel"),
    studentProfileCard: document.getElementById("studentProfileCard"),
    profileSttBadge: document.getElementById("profileSttBadge"),
    profileStudentName: document.getElementById("profileStudentName"),
    profileStudentClass: document.getElementById("profileStudentClass"),
    profileStudentCode: document.getElementById("profileStudentCode"),
    btnManualSaveProgress: document.getElementById("btnManualSaveProgress"),
    btnSwitchStudentCode: document.getElementById("btnSwitchStudentCode"),
    profileProgressText: document.getElementById("profileProgressText"),
    profileProgressPct: document.getElementById("profileProgressPct"),
    profileProgressBar: document.getElementById("profileProgressBar"),
    profileScoreNow: document.getElementById("profileScoreNow"),
    profileHistoryWrap: document.getElementById("profileHistoryWrap"),
    profileHistoryList: document.getElementById("profileHistoryList"),
    studentVerifiedBadge: document.getElementById("studentVerifiedBadge"),
    unitHubScreen: document.getElementById("unitHubScreen"),
    unitDetailShell: document.getElementById("unitDetailShell"),
    unit2Workspace: document.getElementById("unit2Workspace"),
    unitPlaceholderView: document.getElementById("unitPlaceholderView"),
    btnBackToHub: document.getElementById("btnBackToHub"),
    btnBackToHubInline: document.getElementById("btnBackToHubInline"),
    activeUnitBreadcrumb: document.getElementById("activeUnitBreadcrumb"),
    placeholderUnitIcon: document.getElementById("placeholderUnitIcon"),
    placeholderUnitBadge: document.getElementById("placeholderUnitBadge"),
    placeholderUnitTitle: document.getElementById("placeholderUnitTitle"),
    placeholderUnitDesc: document.getElementById("placeholderUnitDesc"),
    btnPlaceholderBackHub: document.getElementById("btnPlaceholderBackHub"),
    btnPlaceholderGoUnit2: document.getElementById("btnPlaceholderGoUnit2"),
    btnPlaceholderGoUnit5: document.getElementById("btnPlaceholderGoUnit5"),
    topbarLogoLink: document.getElementById("topbarLogoLink"),
    drawerLogoLink: document.getElementById("drawerLogoLink"),
    unitSkillTabs: document.getElementById("unitSkillTabs"),
    skillBadgeVocab: document.getElementById("skillBadgeVocab"),
    skillBadgeListening: document.getElementById("skillBadgeListening"),
    skillBadgeReading: document.getElementById("skillBadgeReading"),
    skillBadgeGrammar: document.getElementById("skillBadgeGrammar"),
    listeningWorkspace: document.getElementById("listeningWorkspace"),
    vocabWorkspace: document.getElementById("vocabWorkspace"),
    dictationSegmentAudio: document.getElementById("dictationSegmentAudio"),
    dictUnitBadge: document.getElementById("dictUnitBadge"),
    dictTitle: document.getElementById("dictTitle"),
    dictSubtitle: document.getElementById("dictSubtitle"),
    dictOverallCount: document.getElementById("dictOverallCount"),
    dictationTrackTabs: document.getElementById("dictationTrackTabs"),
    dictTrackDesc: document.getElementById("dictTrackDesc"),
    btnToggleFullAudio: document.getElementById("btnToggleFullAudio"),
    dictFullAudioWrap: document.getElementById("dictFullAudioWrap"),
    dictFullAudioPlayer: document.getElementById("dictFullAudioPlayer"),
    dictNavTitle: document.getElementById("dictNavTitle"),
    dictTrackProgressText: document.getElementById("dictTrackProgressText"),
    dictationSentencePills: document.getElementById("dictationSentencePills"),
    dictationActiveCard: document.getElementById("dictationActiveCard"),
    dictSentenceBadge: document.getElementById("dictSentenceBadge"),
    dictBlankCountBadge: document.getElementById("dictBlankCountBadge"),
    dictWordMatchBadge: document.getElementById("dictWordMatchBadge"),
    dictStatusPill: document.getElementById("dictStatusPill"),
    btnDictPlay: document.getElementById("btnDictPlay"),
    dictPlayIcon: document.getElementById("dictPlayIcon"),
    dictPlayLabel: document.getElementById("dictPlayLabel"),
    btnDictReplay: document.getElementById("btnDictReplay"),
    dictWaveBars: document.getElementById("dictWaveBars"),
    dictAudioProgressFill: document.getElementById("dictAudioProgressFill"),
    dictAudioTimeLabel: document.getElementById("dictAudioTimeLabel"),
    dictBlankCountInline: document.getElementById("dictBlankCountInline"),
    dictationBlanksGrid: document.getElementById("dictationBlanksGrid"),
    dictationInput: document.getElementById("dictationInput"),
    btnDictCheck: document.getElementById("btnDictCheck"),
    btnDictReplay2: document.getElementById("btnDictReplay2"),
    btnDictResetOne: document.getElementById("btnDictResetOne"),
    dictationFeedbackBox: document.getElementById("dictationFeedbackBox"),
    btnDictPrev: document.getElementById("btnDictPrev"),
    btnDictNext: document.getElementById("btnDictNext")
  };

  // =========================================================================
  // TOAST HELPER
  // =========================================================================
  function showToast(message, variant = "default") {
    const node = document.createElement("div");
    node.className = `toast ${variant === "fun" ? "toast-fun" : variant === "ok" ? "toast-ok" : ""}`;
    node.textContent = message;
    el.toastContainer.appendChild(node);
    setTimeout(() => {
      node.style.opacity = "0";
      node.style.transform = "translateY(8px)";
      node.style.transition = "all 0.25s ease";
      setTimeout(() => node.remove(), 260);
    }, 3200);
  }

  // =========================================================================
  // RENDER GRAMMAR CHEATSHEETS
  // =========================================================================
  function renderCheatsheets() {
    const buildHtml = (items) =>
      items
        .map(
          (item) => `
        <div class="cheat-item">
          <h4>${escapeHtml(item.title)}</h4>
          <code class="cheat-formula">${escapeHtml(item.formula)}</code>
          <p class="cheat-example">VD: ${escapeHtml(item.example)}</p>
        </div>`
        )
        .join("");

    el.gerundCheat.innerHTML = buildHtml(DATA.grammarSummaries.gerund);
    el.modalCheat.innerHTML = buildHtml(DATA.grammarSummaries.modal);
  }

  // =========================================================================
  // LUCIAN UX/UI #044 ACCORDION HELPERS
  // =========================================================================
  function setAccordionItemOpen(cardEl, open) {
    if (!cardEl) return;
    cardEl.classList.toggle("open", open);
    const qBtn = cardEl.querySelector(".u044-q");
    if (qBtn) qBtn.setAttribute("aria-expanded", String(open));
    const nextBtn = cardEl.querySelector(".u044-next-link");
    if (nextBtn) nextBtn.tabIndex = open ? 0 : -1;
  }

  function openSingleAccordionItem(cardEl, focusInput) {
    if (!cardEl || !cardEl.parentElement) return;
    const container = cardEl.parentElement;
    container.querySelectorAll(".u044-it").forEach((other) => {
      if (other !== cardEl) setAccordionItemOpen(other, false);
    });
    setAccordionItemOpen(cardEl, true);
    if (focusInput) {
      const inp = cardEl.querySelector(".q-input");
      if (inp) {
        setTimeout(() => {
          try { inp.focus({ preventScroll: true }); } catch (_) {}
        }, 160);
      }
    }
  }

  function ensureOneOpenInContainer(container) {
    if (!container) return;
    const visible = Array.from(container.querySelectorAll(".u044-it:not(.hidden)"));
    if (visible.length === 0) return;
    const alreadyOpen = visible.find((c) => c.classList.contains("open"));
    if (alreadyOpen) return;
    openSingleAccordionItem(visible[0], false);
  }

  // =========================================================================
  // RENDER QUESTIONS (LUCIAN #044 SPRING ACCORDION)
  // =========================================================================
  function renderQuestionCard(q, idxInPart, totalInPart) {
    const ans = state.answers[q.id];
    const numStr = String(q.number).padStart(2, "0");
    const stars = q.level === "easy" ? "★" : q.level === "medium" ? "★★" : "★★★";
    const partLabel = q.part === "gerund" ? `Gerund • Câu ${q.number}` : `Modal • Câu ${q.number}`;

    const placeholderText = q.starter
      ? "Nhập tiếp phần còn lại (hoặc gõ cả câu hoàn chỉnh)..."
      : `Viết lại câu hoàn chỉnh sử dụng gợi ý (${q.hintAfter})...`;

    const isLastInPart = idxInPart >= totalInPart - 1;
    const nextLabel = !isLastInPart
      ? `Câu ${String(q.number + 1).padStart(2, "0")} tiếp theo`
      : q.part === "gerund"
        ? "Sang Phần 2: Modal Verbs"
        : "Hoàn thành & Nhận xét";

    const card = document.createElement("article");
    card.className = "q-card u044-it";
    card.id = `card-${q.id}`;
    card.dataset.qid = q.id;
    card.dataset.part = q.part;

    card.innerHTML = `
      <button
        class="u044-q"
        type="button"
        id="u044-q-${q.id}"
        aria-expanded="false"
        aria-controls="u044-body-${q.id}"
      >
        <span class="u044-n">${numStr}</span>
        <span class="u044-t">
          <span class="u044-head-meta">
            <span class="level-badge level-${q.level}">${q.levelLabel} ${stars}</span>
            ${q.hintAfter ? `<span class="u044-cue-tag">(${escapeHtml(q.hintAfter)})</span>` : ""}
            <span class="status-badge status-unanswered" id="status-${q.id}">Chưa làm</span>
          </span>
          <span class="u044-head-sentence">${escapeHtml(q.original)}</span>
        </span>
        <span class="u044-pm" aria-hidden="true"></span>
      </button>

      <div class="u044-body" id="u044-body-${q.id}" role="region" aria-labelledby="u044-q-${q.id}">
        <div>
          <div class="u044-a">
            <div class="q-rewrite-wrap">
              <span class="rewrite-arrow" aria-hidden="true">→</span>
              ${q.starter ? `<span class="starter-chip">${escapeHtml(q.starter)}</span>` : ""}
              <input
                type="text"
                class="q-input"
                id="input-${q.id}"
                value="${escapeHtml(ans.rawInput)}"
                placeholder="${escapeHtml(placeholderText)}"
                autocomplete="off"
                spellcheck="false"
                aria-label="Câu trả lời cho ${partLabel}"
              />
            </div>

            <div class="u044-foot-row">
              <div class="q-controls">
                <button type="button" class="btn btn-primary btn-sm btn-check-one" data-qid="${q.id}" id="checkBtn-${q.id}">
                  ✓ Kiểm tra câu này
                </button>
                <button type="button" class="btn btn-ghost btn-sm btn-formula" data-qid="${q.id}">
                  💡 Gợi ý công thức
                </button>
                <button type="button" class="btn btn-ghost btn-sm btn-reveal" data-qid="${q.id}">
                  👁️ Xem đáp án &amp; giải thích
                </button>
              </div>
              <button type="button" class="u044-next-link" tabindex="-1">
                <span>${nextLabel}</span>
                <i aria-hidden="true">→</i>
              </button>
            </div>

            <div class="q-formula-box ${ans.formulaOpen ? "" : "hidden"}" id="formula-${q.id}">
              <strong>💡 Gợi ý cấu trúc:</strong> ${escapeHtml(q.formulaHint)}
            </div>

            <div class="q-feedback hidden" id="feedback-${q.id}"></div>
          </div>
        </div>
      </div>
    `;

    // Lucian #044 Accordion Header Click + Keyboard Navigation (ArrowUp/ArrowDown/Home/End)
    const headerBtn = card.querySelector(".u044-q");
    headerBtn.addEventListener("click", () => {
      const willOpen = !card.classList.contains("open");
      if (willOpen) {
        openSingleAccordionItem(card, true);
      } else {
        setAccordionItemOpen(card, false);
      }
    });

    headerBtn.addEventListener("keydown", (e) => {
      const container = card.parentElement;
      if (!container) return;
      const visibleHeaders = Array.from(container.querySelectorAll(".u044-it:not(.hidden) .u044-q"));
      const curIdx = visibleHeaders.indexOf(headerBtn);
      if (curIdx === -1) return;
      let targetIdx = -2;
      if (e.key === "ArrowDown") targetIdx = curIdx + 1;
      else if (e.key === "ArrowUp") targetIdx = curIdx - 1;
      else if (e.key === "Home") targetIdx = 0;
      else if (e.key === "End") targetIdx = visibleHeaders.length - 1;
      if (targetIdx === -2) return;
      e.preventDefault();
      visibleHeaders[(targetIdx + visibleHeaders.length) % visibleHeaders.length].focus();
    });

    // Next Question / Next Part Lucian Link
    card.querySelector(".u044-next-link").addEventListener("click", () => {
      const container = card.parentElement;
      if (!container) return;
      const visibleCards = Array.from(container.querySelectorAll(".u044-it:not(.hidden)"));
      const idx = visibleCards.indexOf(card);
      if (idx >= 0 && idx < visibleCards.length - 1) {
        const nextCard = visibleCards[idx + 1];
        openSingleAccordionItem(nextCard, true);
        nextCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
      } else if (q.part === "gerund") {
        scrollToPart("modal");
      } else {
        openCompletionSection();
      }
    });

    // Bind input events
    const inputEl = card.querySelector(`#input-${q.id}`);
    inputEl.addEventListener("input", (e) => {
      state.answers[q.id].rawInput = e.target.value;
      saveState();
      const checkBtn = document.getElementById(`checkBtn-${q.id}`);
      if (state.answers[q.id].status !== "unanswered") {
        checkBtn.textContent = "🔄 Sửa & Kiểm tra lại";
      }
    });

    inputEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        checkSingleQuestion(q.id, true);
      }
    });

    card.querySelector(".btn-check-one").addEventListener("click", () => {
      checkSingleQuestion(q.id, true);
    });

    card.querySelector(".btn-formula").addEventListener("click", () => {
      const box = document.getElementById(`formula-${q.id}`);
      const willOpen = box.classList.contains("hidden");
      box.classList.toggle("hidden");
      state.answers[q.id].formulaOpen = willOpen;
      saveState();
    });

    card.querySelector(".btn-reveal").addEventListener("click", () => {
      state.answers[q.id].revealed = true;
      saveState();
      updateQuestionCardVisuals(q.id);
    });

    return card;
  }

  function renderAllQuestions() {
    // Preserve which card is currently open per part across re-renders
    const prevOpenGerund = el.gerundList.querySelector(".u044-it.open");
    const prevOpenModal = el.modalList.querySelector(".u044-it.open");
    const prevGerundId = prevOpenGerund ? prevOpenGerund.dataset.qid : null;
    const prevModalId = prevOpenModal ? prevOpenModal.dataset.qid : null;

    el.gerundList.innerHTML = "";
    el.modalList.innerHTML = "";

    const gerundQs = QUESTIONS.filter((q) => q.part === "gerund");
    const modalQs = QUESTIONS.filter((q) => q.part === "modal");

    gerundQs.forEach((q, i) => {
      const card = renderQuestionCard(q, i, gerundQs.length);
      el.gerundList.appendChild(card);
      updateQuestionCardVisuals(q.id);
      if (prevGerundId ? q.id === prevGerundId : i === 0) {
        setAccordionItemOpen(card, true);
      }
    });

    modalQs.forEach((q, i) => {
      const card = renderQuestionCard(q, i, modalQs.length);
      el.modalList.appendChild(card);
      updateQuestionCardVisuals(q.id);
      if (prevModalId ? q.id === prevModalId : i === 0) {
        setAccordionItemOpen(card, true);
      }
    });
  }

  // =========================================================================
  // CHECKING & VISUAL FEEDBACK LOGIC
  // =========================================================================
  function checkSingleQuestion(qid, focusFeedback = false) {
    const q = QUESTIONS.find((item) => item.id === qid);
    const ans = state.answers[qid];
    if (!q || !ans) return;

    const evalRes = evaluateAnswer(q, ans.rawInput);
    if (evalRes.isEmpty) {
      if (focusFeedback) {
        showToast("Bạn chưa nhập câu trả lời cho câu này!", "fun");
        const inputEl = document.getElementById(`input-${qid}`);
        if (inputEl) inputEl.focus();
      }
      return;
    }

    ans.attempts += 1;
    if (ans.firstTryCorrect === null) {
      ans.firstTryCorrect = evalRes.isCorrect;
    }

    if (evalRes.isCorrect) {
      ans.status = "correct";
      const cardEl = document.getElementById(`card-${qid}`);
      if (cardEl && focusFeedback && (state.activeFilter === "wrong" || state.activeFilter === "unanswered")) {
        cardEl.dataset.keepVisible = "true";
      }
      if (focusFeedback && ans.everWrong) {
        showToast("Xuất sắc! Bạn đã tự sửa đúng câu này! 🎉", "ok");
      }
    } else {
      ans.status = "wrong";
      ans.everWrong = true;
    }

    saveState({ syncDelayMs: 400 });
    updateQuestionCardVisuals(qid, evalRes);
    updateDashboardStats();
    applyFilter();

    // Auto-unlock completion & "Thầy Lực đẹp trai không?" feedback once all 20 questions are checked
    if (focusFeedback && !state.completed) {
      const statsNow = computeStats();
      if (statsNow.checkedCount === statsNow.total) {
        state.completed = true;
        saveState();
        el.completionSection.classList.remove("hidden");
        updateCompletionPanel();
        renderFeedbackControls();
        launchConfetti();
        showToast(`🎉 Đã hoàn thành ${statsNow.total}/${statsNow.total} câu! Khung nhận xét 'Thầy Lực đẹp trai không?' đã mở ở bên dưới!`, "ok");
        if (statsNow.wrongCount === 0) {
          setTimeout(() => {
            el.completionSection.scrollIntoView({ behavior: "smooth", block: "start" });
          }, 600);
        }
      }
    }
  }

  function buildDiffHtml(diff, showMissingWords) {
    if (!diff || !diff.ops.length) return "";
    const tokens = [];
    let pendingMissGroup = false;

    diff.ops.forEach((op) => {
      if (op.type === "ok") {
        pendingMissGroup = false;
        tokens.push(`<span class="tok tok-ok" title="Từ khớp đáp án">${escapeHtml(op.text)}</span>`);
      } else if (op.type === "wrong") {
        pendingMissGroup = false;
        tokens.push(`<span class="tok tok-wrong" title="Từ chưa đúng hoặc bị thừa">${escapeHtml(op.text)}</span>`);
      } else if (op.type === "miss") {
        if (showMissingWords) {
          tokens.push(`<span class="tok tok-miss" title="Từ còn thiếu">+ ${escapeHtml(op.text)}</span>`);
        } else if (!pendingMissGroup) {
          tokens.push(`<span class="tok tok-miss" title="Vị trí có từ còn thiếu">... thiếu từ ...</span>`);
          pendingMissGroup = true;
        }
      }
    });

    const label = showMissingWords
      ? "So sánh chi tiết từng từ (Xanh: đúng • Đỏ gạch: sai/thừa • Tím nét đứt: từ cần bổ sung):"
      : "Tự kiểm tra lỗi sai (Xanh: từ đã đúng • Đỏ gạch: cần sửa lại • Nét đứt: vị trí thiếu từ):";

    return `
      <div class="diff-container">
        <span class="diff-label">${label}</span>
        <div class="diff-tokens">${tokens.join("")}</div>
      </div>
    `;
  }

  function updateQuestionCardVisuals(qid, precomputedEval = null) {
    const q = QUESTIONS.find((item) => item.id === qid);
    const ans = state.answers[qid];
    const card = document.getElementById(`card-${qid}`);
    const statusBadge = document.getElementById(`status-${qid}`);
    const feedbackBox = document.getElementById(`feedback-${qid}`);
    const checkBtn = document.getElementById(`checkBtn-${qid}`);
    if (!card || !statusBadge || !feedbackBox) return;

    card.classList.remove("state-correct", "state-wrong");

    if (ans.status === "correct") {
      card.classList.add("state-correct");
      if (ans.everWrong) {
        statusBadge.className = "status-badge status-revised";
        statusBadge.textContent = "✓ Đã tự sửa đúng";
      } else {
        statusBadge.className = "status-badge status-correct";
        statusBadge.textContent = "✓ Chính xác";
      }
      checkBtn.textContent = "✓ Đã chính xác";

      feedbackBox.className = "q-feedback fb-correct";
      feedbackBox.innerHTML = `
        <div class="fb-headline">
          ${ans.everWrong ? "🌟 Tuyệt vời! Bạn đã tự phát hiện lỗi và sửa lại hoàn toàn chính xác!" : "🎉 Chính xác 100%! Làm tốt lắm!"}
        </div>
        <div class="model-answer-box">
          <div class="model-answer-sentence">Đáp án chuẩn: ${escapeHtml(q.modelAnswer)}</div>
          <div class="explanation-text"><strong>Giải thích:</strong> ${escapeHtml(q.explanation)}</div>
        </div>
      `;
    } else if (ans.status === "wrong") {
      card.classList.add("state-wrong");
      statusBadge.className = "status-badge status-wrong";
      statusBadge.textContent = "✗ Cần sửa lại";
      checkBtn.textContent = "🔄 Sửa & Kiểm tra lại";

      const evalRes = precomputedEval || evaluateAnswer(q, ans.rawInput);
      const isClose = evalRes.diff && evalRes.diff.similarity >= 0.72;
      const headlineText = isClose
        ? "🤏 Gần đúng lắm rồi! Xem các từ đánh dấu đỏ rồi sửa trực tiếp ở ô trên nhé:"
        : "❌ Chưa chính xác. Hãy xem phân tích từng từ bên dưới và thử sửa lại nhé:";

      const trapHtml = evalRes.trapTip
        ? `<div class="fb-trap-tip">⚠️ <strong>Mẹo sửa lỗi:</strong> ${escapeHtml(evalRes.trapTip)}</div>`
        : "";

      const diffHtml = evalRes.diff ? buildDiffHtml(evalRes.diff, ans.revealed) : "";

      const revealHtml = ans.revealed
        ? `
          <div class="model-answer-box">
            <div class="model-answer-sentence">✅ Đáp án chuẩn: ${escapeHtml(q.modelAnswer)}</div>
            <div class="explanation-text"><strong>Giải thích:</strong> ${escapeHtml(q.explanation)}</div>
            <div class="explanation-text" style="margin-top:4px; color:#0d9488; font-weight:600;">
              💡 Mẹo nhớ lâu: Bạn hãy gõ lại câu chuẩn vào ô phía trên và bấm "Sửa &amp; Kiểm tra lại" để ghi nhớ cấu trúc nhé!
            </div>
          </div>
        `
        : `<div class="explanation-text">👉 Bạn có thể sửa trực tiếp ở ô nhập rồi bấm <strong>Enter</strong> (hoặc bấm <em>Xem đáp án &amp; giải thích</em> nếu cần đối chiếu).</div>`;

      feedbackBox.className = "q-feedback fb-wrong";
      feedbackBox.innerHTML = `
        <div class="fb-headline">${headlineText}</div>
        ${trapHtml}
        ${diffHtml}
        ${revealHtml}
      `;
    } else if (ans.revealed) {
      statusBadge.className = "status-badge status-unanswered";
      statusBadge.textContent = "👁️ Đã xem đáp án";
      checkBtn.textContent = "✓ Kiểm tra câu này";

      feedbackBox.className = "q-feedback fb-reveal";
      feedbackBox.innerHTML = `
        <div class="fb-headline">📖 Đáp án mẫu &amp; Giải thích ngữ pháp</div>
        <div class="model-answer-box">
          <div class="model-answer-sentence">✅ ${escapeHtml(q.modelAnswer)}</div>
          <div class="explanation-text"><strong>Giải thích:</strong> ${escapeHtml(q.explanation)}</div>
        </div>
      `;
    } else {
      statusBadge.className = "status-badge status-unanswered";
      statusBadge.textContent = "Chưa làm";
      checkBtn.textContent = "✓ Kiểm tra câu này";
      feedbackBox.className = "q-feedback hidden";
      feedbackBox.innerHTML = "";
    }
  }

  function checkAllQuestions(silentEmpty = false) {
    let checkedAny = 0;
    let emptyCount = 0;

    QUESTIONS.forEach((q) => {
      const ans = state.answers[q.id];
      if ((ans.rawInput || "").trim()) {
        checkSingleQuestion(q.id, false);
        checkedAny++;
      } else {
        emptyCount++;
      }
    });

    if (!silentEmpty) {
      if (checkedAny === 0) {
        showToast("Bạn chưa nhập câu nào để chấm! Hãy thử làm từ câu 1 nhé.", "fun");
      } else {
        const stats = computeStats();
        showToast(
          `Đã chấm xong! Đúng ${stats.correctCount}/${stats.total} câu (${stats.score.toFixed(1)} điểm).` +
            (stats.wrongCount > 0 ? ` Còn ${stats.wrongCount} câu cần sửa!` : ""),
          stats.wrongCount === 0 && emptyCount === 0 ? "ok" : "default"
        );
        if (stats.checkedCount === stats.total && !state.completed) {
          state.completed = true;
          saveState();
          el.completionSection.classList.remove("hidden");
          updateCompletionPanel();
          renderFeedbackControls();
          launchConfetti();
        }
      }
    }
    updateDashboardStats();
    applyFilter();
  }

  // =========================================================================
  // STATS & GENERATION BRIDGE PROGRESS
  // =========================================================================
  function computeStats() {
    let correctCount = 0;
    let wrongCount = 0;
    let unansweredCount = 0;
    let firstTryCorrectCount = 0;
    let gerundCorrect = 0;
    let modalCorrect = 0;
    let gerundTotal = 0;
    let modalTotal = 0;

    QUESTIONS.forEach((q) => {
      if (q.part === "gerund") gerundTotal++;
      else modalTotal++;

      const a = state.answers[q.id] || createEmptyAnswerSlot();
      if (a.status === "correct") {
        correctCount++;
        if (q.part === "gerund") gerundCorrect++;
        else modalCorrect++;
      } else if (a.status === "wrong") {
        wrongCount++;
      } else {
        unansweredCount++;
      }

      if (a.firstTryCorrect === true) {
        firstTryCorrectCount++;
      }
    });

    const total = QUESTIONS.length;
    const checkedCount = correctCount + wrongCount;
    const score = total > 0 ? (correctCount / total) * 10 : 0;
    const firstTryScore = total > 0 ? (firstTryCorrectCount / total) * 10 : 0;

    return {
      total,
      gerundTotal,
      modalTotal,
      correctCount,
      wrongCount,
      unansweredCount,
      checkedCount,
      firstTryCorrectCount,
      gerundCorrect,
      modalCorrect,
      score,
      firstTryScore
    };
  }

  function updateDashboardStats() {
    const s = computeStats();

    el.heroAnswered.textContent = `${s.checkedCount} / ${s.total}`;
    el.heroScore.textContent = `${s.score.toFixed(1)} / 10`;

    el.hudCorrect.textContent = String(s.correctCount);
    el.hudWrong.textContent = String(s.wrongCount);
    el.hudScore.textContent = s.score.toFixed(1);
    if (el.allTabCount) el.allTabCount.textContent = String(s.total);
    if (el.gerundTabCount) el.gerundTabCount.textContent = String(s.gerundTotal);
    if (el.modalTabCount) el.modalTabCount.textContent = String(s.modalTotal);
    el.wrongTabCount.textContent = String(s.wrongCount);
    el.unansweredTabCount.textContent = String(s.unansweredCount);
    if (el.gerundSectionTitle) el.gerundSectionTitle.textContent = `${s.gerundTotal} Câu Gerund (Danh động từ — Rewrite)`;
    if (el.modalSectionTitle) el.modalSectionTitle.textContent = `${s.modalTotal} Câu Modal Verbs (Động từ khuyết thiếu — Rewrite)`;
    if (el.btnResetFilter) el.btnResetFilter.textContent = `Xem lại tất cả ${s.total} câu`;

    el.bridgeStatusText.textContent = `${s.checkedCount}/${s.total} câu đã kiểm tra (${s.correctCount} đúng)`;

    // Move the two generation walkers across the bridge toward the center!
    const progressRatio = s.total > 0 ? s.checkedCount / s.total : 0;
    const halfPercent = Math.round(progressRatio * 50);
    el.bridgeFillLeft.style.width = `${halfPercent}%`;
    el.bridgeFillRight.style.width = `${halfPercent}%`;

    const walkerPos = 2 + progressRatio * 41; // 2% -> 43% from each edge
    el.walkerLeft.style.left = `${walkerPos}%`;
    el.walkerRight.style.right = `${walkerPos}%`;

    if (s.checkedCount === s.total) {
      el.bridgeTrack.classList.add("bridged");
    } else {
      el.bridgeTrack.classList.remove("bridged");
    }

    if (state.completed) {
      updateCompletionPanel();
    }

    updatePersonalProfileCard();
  }

  function updatePersonalProfileCard() {
    if (!el.studentProfileCard) return;
    if (!activeStudent || !activeStudent.code) {
      el.studentProfileCard.classList.add("hidden");
      if (el.topbarStudentChip) el.topbarStudentChip.classList.add("hidden");
      if (el.studentVerifiedBadge) el.studentVerifiedBadge.classList.add("hidden");
      if (el.studentName) el.studentName.readOnly = false;
      if (el.studentClass) el.studentClass.readOnly = false;
      return;
    }

    const inListeningMode = activeUnitSkill === "listening" && Boolean(getUnitListeningData(activeUnitId));
    const inVocabMode = activeUnitSkill === "vocab" && Boolean(getUnitVocabData(activeUnitId));
    const s = computeStats();
    const ds = inListeningMode ? computeDictationStats(activeUnitId) : null;
    const vs = inVocabMode ? computeVocabStats(activeUnitId) : null;
    const pct = inListeningMode
      ? (ds.totalCount > 0 ? Math.round((ds.completedCount / ds.totalCount) * 100) : 0)
      : inVocabMode
        ? vs.pct
        : (s.total > 0 ? Math.round((s.checkedCount / s.total) * 100) : 0);

    el.studentProfileCard.classList.remove("hidden");
    if (el.profileSttBadge) el.profileSttBadge.textContent = String(activeStudent.stt || "").padStart(2, "0");
    if (el.profileStudentName) el.profileStudentName.textContent = activeStudent.name || "";
    if (el.profileStudentClass) el.profileStudentClass.textContent = `Lớp ${activeStudent.className || ""}`;
    if (el.profileStudentCode) el.profileStudentCode.textContent = `Mã: ${activeStudent.code}`;

    if (el.profileProgressText) {
      el.profileProgressText.textContent = inListeningMode
        ? `🎧 Tiến trình Listening: ${ds.completedCount} / ${ds.totalCount} câu chép đúng trọn vẹn`
        : inVocabMode
          ? `📚 Tiến trình Từ vựng: ${vs.masteredCount}/${vs.totalWords} thẻ • ${vs.roundsDone}/${vs.totalRounds} lượt ghép • Cloze ${vs.clozeCorrect}/${vs.clozeTotal}`
          : `📈 Tiến trình cá nhân: ${s.checkedCount} / ${s.total} câu đã kiểm tra (${s.correctCount} đúng)`;
    }
    if (el.profileProgressPct) el.profileProgressPct.textContent = `${pct}%`;
    if (el.profileProgressBar) el.profileProgressBar.style.width = `${pct}%`;

    if (el.profileScoreNow) {
      el.profileScoreNow.textContent = inListeningMode
        ? `${ds.score.toFixed(1)} / 10`
        : inVocabMode
          ? `${vs.score.toFixed(1)} / 10`
          : `${s.score.toFixed(1)} / 10`;
    }

    if (el.profileHistoryWrap && el.profileHistoryList) {
      if (Array.isArray(progressHistory) && progressHistory.length > 0) {
        el.profileHistoryWrap.classList.remove("hidden");
        const recent = progressHistory.slice(-4).reverse();
        el.profileHistoryList.innerHTML = recent
          .map((h) => {
            const isSub = h.status === "submitted";
            const label = isSub ? "Nộp bài" : `${h.checkedCount}/${h.total} câu`;
            return `<span class="history-pill ${isSub ? "is-sub" : ""}">${isSub ? "✅" : "📝"} ${escapeHtml(h.at)} • ${label} (${Number(h.score || 0).toFixed(1)}đ)</span>`;
          })
          .join("");
      } else {
        el.profileHistoryWrap.classList.add("hidden");
      }
    }

    if (el.topbarStudentChip && el.topbarStudentLabel) {
      el.topbarStudentChip.classList.remove("hidden");
      el.topbarStudentLabel.textContent = activeStudent.name || "";
    }

    if (el.studentName) {
      el.studentName.value = activeStudent.name || "";
      el.studentName.readOnly = true;
    }
    if (el.studentClass) {
      el.studentClass.value = activeStudent.className || "11C2";
      el.studentClass.readOnly = true;
    }
    if (el.studentVerifiedBadge) {
      el.studentVerifiedBadge.classList.add("hidden");
    }
  }

  // =========================================================================
  // FILTERING (PART 1: GERUND & PART 2: MODAL VERBS)
  // =========================================================================
  function setFilter(filterKey) {
    state.activeFilter = filterKey;
    document.querySelectorAll(".q-card").forEach((c) => {
      delete c.dataset.keepVisible;
    });
    document.querySelectorAll(".filter-tab").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.filter === filterKey);
    });
    document.querySelectorAll(".part-nav-link").forEach((a) => {
      a.classList.toggle("active", a.dataset.jump === filterKey);
    });
    document.querySelectorAll(".mnav-btn[data-mnav='gerund'], .mnav-btn[data-mnav='modal']").forEach((b) => {
      b.classList.toggle("mnav-active", b.dataset.mnav === filterKey);
    });
    applyFilter();
  }

  function applyFilter() {
    const filterKey = state.activeFilter;
    let visibleGerund = 0;
    let visibleModal = 0;

    QUESTIONS.forEach((q) => {
      const card = document.getElementById(`card-${q.id}`);
      if (!card) return;
      const ans = state.answers[q.id];

      let show = true;
      if (filterKey === "gerund") show = q.part === "gerund";
      else if (filterKey === "modal") show = q.part === "modal";
      else if (filterKey === "wrong") show = ans.status === "wrong" || card.dataset.keepVisible === "true";
      else if (filterKey === "unanswered") show = ans.status === "unanswered" || card.dataset.keepVisible === "true";

      card.classList.toggle("hidden", !show);
      if (show) {
        if (q.part === "gerund") visibleGerund++;
        else visibleModal++;
      }
    });

    el.sectionGerund.classList.toggle("hidden", visibleGerund === 0);
    el.sectionModal.classList.toggle("hidden", visibleModal === 0);

    if (visibleGerund > 0) ensureOneOpenInContainer(el.gerundList);
    if (visibleModal > 0) ensureOneOpenInContainer(el.modalList);

    const totalVisible = visibleGerund + visibleModal;
    if (totalVisible === 0) {
      el.emptyFilterState.classList.remove("hidden");
      if (filterKey === "wrong") {
        el.emptyFilterTitle.textContent = "Tuyệt vời! Hiện không có câu nào làm sai!";
        el.emptyFilterDesc.textContent = "Bạn đang giữ phong độ cực đỉnh — hãy kiểm tra các câu còn lại hoặc bấm Hoàn thành nhé.";
      } else {
        el.emptyFilterTitle.textContent = "Không còn câu nào chưa làm!";
        el.emptyFilterDesc.textContent = `Bạn đã kiểm tra hết tất cả ${QUESTIONS.length} câu rồi đó!`;
      }
    } else {
      el.emptyFilterState.classList.add("hidden");
    }
  }

  // =========================================================================
  // COMPLETION & "THẦY LỰC ĐẸP TRAI KHÔNG?" FEEDBACK
  // =========================================================================
  function openCompletionSection() {
    // Grade any typed-but-unchecked answers first
    checkAllQuestions(true);

    state.completed = true;
    saveState();

    el.completionSection.classList.remove("hidden");
    updateCompletionPanel();
    renderFeedbackControls();

    if (state.feedback.submitted) {
      renderCertificate();
    }

    el.completionSection.scrollIntoView({ behavior: "smooth", block: "start" });
    launchConfetti();
  }

  function updateCompletionPanel() {
    const s = computeStats();
    el.finalScoreValue.textContent = `${s.score.toFixed(1)} / 10`;
    el.finalCorrectCount.textContent = `${s.correctCount} / ${s.total} câu đúng`;
    el.firstTryScoreValue.textContent = `${s.firstTryScore.toFixed(1)} / 10`;
    el.firstTryCount.textContent = `${s.firstTryCorrectCount} / ${s.total} câu đúng ngay lần đầu`;
    el.gerundPartScore.textContent = `${s.gerundCorrect} / ${s.gerundTotal}`;
    el.modalPartScore.textContent = `${s.modalCorrect} / ${s.modalTotal}`;

    if (s.score >= 9) {
      el.completionRankBadge.textContent = "🏆 Đại sứ kết nối thế hệ — Hạng S+";
      el.completionMotivation.textContent =
        "Đỉnh cao ngữ pháp khối 11! Bạn đã làm chủ cả Gerunds lẫn Modal Verbs như một chuyên gia thu hẹp khoảng cách thế hệ!";
    } else if (s.score >= 7.5) {
      el.completionRankBadge.textContent = "⚡ Chiến thần ngữ pháp Gen Z — Hạng A";
      el.completionMotivation.textContent =
        "Rất ấn tượng! Bạn nắm cực chắc phần lớn kiến thức Unit 2 & Gerunds. Ôn nhẹ vài câu khó là trọn 10 điểm!";
    } else if (s.score >= 5) {
      el.completionRankBadge.textContent = "🌉 Người xây cầu thế hệ — Hạng B";
      el.completionMotivation.textContent =
        "Cố gắng rất tốt! Hãy thử quay lên sửa thêm các câu màu đỏ để biến mọi lỗi sai thành điểm 10 nhé!";
    } else {
      el.completionRankBadge.textContent = "🌱 Tân binh Generation Gap";
      el.completionMotivation.textContent =
        "Đừng ngại sai — đây là lúc ôn luyện hiệu quả nhất! Mở 'Gợi ý công thức' và sửa từng câu để tăng điểm ngay nhé!";
    }

    const remaining = s.total - s.correctCount;
    if (remaining > 0) {
      el.unfinishedWarning.classList.remove("hidden");
      el.unfinishedCountText.textContent = String(remaining);
    } else {
      el.unfinishedWarning.classList.add("hidden");
    }
  }

  function renderFeedbackControls() {
    // 1. "Thầy Lực đẹp trai không?" options
    el.handsomeOptionsGrid.innerHTML = "";
    DATA.handsomeOptions.forEach((opt) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `handsome-opt ${state.feedback.handsomeId === opt.id ? "selected" : ""}`;
      btn.dataset.optId = opt.id;
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", state.feedback.handsomeId === opt.id ? "true" : "false");
      btn.innerHTML = `
        <span class="handsome-emoji">${opt.emoji}</span>
        <span>${escapeHtml(opt.label)}</span>
      `;

      btn.addEventListener("click", () => {
        if (opt.isPlayfulDodge && state.dodgeCount < opt.dodgeMessages.length) {
          const msg = opt.dodgeMessages[state.dodgeCount];
          state.dodgeCount += 1;
          showToast(msg, "fun");

          // Playful wiggle & hop
          const dx = state.dodgeCount === 1 ? 18 : -18;
          const dy = state.dodgeCount === 1 ? -10 : 8;
          const rot = state.dodgeCount === 1 ? 3 : -3;
          btn.style.transform = `translate(${dx}px, ${dy}px) rotate(${rot}deg)`;
          setTimeout(() => {
            btn.style.transform = "";
          }, 420);
          return;
        }

        state.feedback.handsomeId = opt.id;
        saveState();
        renderFeedbackControls();
      });

      el.handsomeOptionsGrid.appendChild(btn);
    });

    // Show reply box if selected
    const chosenOpt = DATA.handsomeOptions.find((o) => o.id === state.feedback.handsomeId);
    if (chosenOpt) {
      el.handsomeReplyBox.classList.remove("hidden");
      el.handsomeReplyBox.textContent = chosenOpt.reply;
    } else {
      el.handsomeReplyBox.classList.add("hidden");
    }

    // 2. Difficulty chips
    el.difficultyRatingGroup.innerHTML = "";
    DATA.difficultyRatings.forEach((item) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = `rating-chip ${state.feedback.difficultyId === item.id ? "selected" : ""}`;
      chip.textContent = `${item.emoji} ${item.label}`;
      chip.addEventListener("click", () => {
        state.feedback.difficultyId = item.id;
        saveState();
        renderFeedbackControls();
      });
      el.difficultyRatingGroup.appendChild(chip);
    });

    // 3. Comment box
    if (el.studentComment.value !== state.feedback.comment) {
      el.studentComment.value = state.feedback.comment;
    }
  }

  function submitFeedbackAndCreateCertificate() {
    if (!state.studentName.trim()) {
      showToast("Em hãy nhập Họ và tên ở phần đầu trang trước khi nộp bài cho thầy Lực nhé! ✍️", "fun");
      el.studentName.scrollIntoView({ behavior: "smooth", block: "center" });
      el.studentName.focus();
      return;
    }
    if (!state.feedback.handsomeId) {
      showToast("Chọn câu trả lời cho câu hỏi 'Thầy Lực đẹp trai không?' trước nhé! 😄", "fun");
      el.handsomeOptionsGrid.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    // Re-check any edited inputs right before submitting
    checkAllQuestions(true);

    state.feedback.comment = el.studentComment.value.trim();
    state.feedback.submitted = true;
    state.feedback.submittedAt = new Date().toLocaleString("vi-VN");
    saveState();

    const s = computeStats();
    const chosenHandsome = DATA.handsomeOptions.find((o) => o.id === state.feedback.handsomeId);
    const chosenDiff = DATA.difficultyRatings.find((d) => d.id === state.feedback.difficultyId);

    const payload = {
      submissionId: state.feedback.submissionId || "",
      studentCode: activeStudent && activeStudent.code ? activeStudent.code : "",
      studentName: activeStudent ? activeStudent.name : state.studentName.trim(),
      studentClass: activeStudent ? activeStudent.className : (state.studentClass.trim() || "Khối 11"),
      finalScore: Number(s.score.toFixed(1)),
      firstTryScore: Number(s.firstTryScore.toFixed(1)),
      correctCount: s.correctCount,
      firstTryCorrectCount: s.firstTryCorrectCount,
      gerundCorrect: s.gerundCorrect,
      modalCorrect: s.modalCorrect,
      totalQuestions: s.total,
      handsomeId: state.feedback.handsomeId,
      handsomeLabel: chosenHandsome ? `${chosenHandsome.emoji} ${chosenHandsome.label}` : "Chưa chọn",
      difficultyId: state.feedback.difficultyId || "",
      difficultyLabel: chosenDiff ? `${chosenDiff.emoji} ${chosenDiff.label}` : "Chưa đánh giá",
      comment: state.feedback.comment,
      answers: state.answers,
      details: QUESTIONS.map((q) => {
        const a = state.answers[q.id];
        return {
          id: q.id,
          part: q.part,
          number: q.number,
          status: a.status,
          firstTryCorrect: a.firstTryCorrect,
          everWrong: a.everWrong,
          attempts: a.attempts,
          answer: assembleCandidate(q, a.rawInput)
        };
      })
    };

    const btn = el.btnSubmitFeedback;
    const origBtnText = btn.textContent;
    btn.disabled = true;
    btn.textContent = "⏳ Đang gửi bài về hệ thống Thầy Lực...";

    fetch("/api/submissions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    })
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then((result) => {
        btn.disabled = false;
        btn.textContent = "🔄 Cập nhật lại bài nộp cho Thầy Lực";
        if (result.ok && result.data && result.data.ok) {
          state.feedback.submissionId = result.data.id;
          state.feedback.submittedAt = result.data.submittedAt || state.feedback.submittedAt;
          state.feedback.serverSaved = true;
          state.feedback.pendingPayload = null;
          lastCloudSavedAt = state.feedback.submittedAt;
          saveState({ skipCloud: true });
          persistActiveStudent();
          updatePersonalProfileCard();
          renderCertificate();
          el.resultCertificate.scrollIntoView({ behavior: "smooth", block: "center" });
          launchConfetti();
          showToast("✅ Đã nộp bài thành công trực tiếp vào hệ thống của Thầy Lực! 🎉", "ok");
        } else {
          state.feedback.serverSaved = false;
          saveState();
          renderCertificate();
          showToast((result.data && result.data.error) || "Không lưu được lên máy chủ — hãy bấm Sao chép gửi thầy nhé!", "fun");
        }
      })
      .catch(() => {
        btn.disabled = false;
        btn.textContent = origBtnText;
        state.feedback.serverSaved = false;
        state.feedback.pendingPayload = payload;
        saveState();
        renderCertificate();
        el.resultCertificate.scrollIntoView({ behavior: "smooth", block: "center" });
        launchConfetti();
        showToast("📦 Đang Offline! App đã lưu tạm bài nộp và sẽ TỰ ĐỘNG gửi cho Thầy Lực ngay khi có mạng!", "fun");
      });
  }

  function buildReportSummaryObject() {
    const s = computeStats();
    const chosenHandsome = DATA.handsomeOptions.find((o) => o.id === state.feedback.handsomeId);
    const chosenDiff = DATA.difficultyRatings.find((d) => d.id === state.feedback.difficultyId);

    return {
      studentCode: activeStudent && activeStudent.code ? activeStudent.code : "",
      studentName: state.studentName.trim() || "Học sinh Khối 11 (chưa điền tên)",
      studentClass: state.studentClass.trim() || "Khối 11",
      finalScore: `${s.score.toFixed(1)} / 10 (${s.correctCount}/${s.total} câu đúng)`,
      firstTryScore: `${s.firstTryScore.toFixed(1)} / 10 (${s.firstTryCorrectCount}/${s.total} câu đúng lần đầu)`,
      gerundScore: `${s.gerundCorrect} / ${s.gerundTotal}`,
      modalScore: `${s.modalCorrect} / ${s.modalTotal}`,
      handsomeAnswer: chosenHandsome ? `${chosenHandsome.emoji} ${chosenHandsome.label}` : "Chưa chọn",
      difficultyAnswer: chosenDiff ? `${chosenDiff.emoji} ${chosenDiff.label}` : "Chưa đánh giá",
      comment: state.feedback.comment || "(Không có ghi chú thêm)",
      submittedAt: state.feedback.submittedAt || new Date().toLocaleString("vi-VN")
    };
  }

  function renderCertificate() {
    const r = buildReportSummaryObject();
    const syncBanner = state.feedback.serverSaved
      ? `<div class="cert-row cert-row-full" style="background:var(--ok-soft); border-color:var(--ok-border);">
           <span class="cert-key" style="color:var(--ok-main);">Trạng thái lưu trữ hệ thống</span>
           <div class="cert-val" style="color:#0b5a3d;">✅ Đã nộp &amp; lưu trực tiếp vào nền tảng của Thầy Lực (Mã bài nộp: ${escapeHtml(state.feedback.submissionId || "OK")})</div>
         </div>`
      : "";

    el.resultCertificate.classList.remove("hidden");
    el.certBody.innerHTML = `
      ${syncBanner}
      <div class="cert-row">
        <span class="cert-key">Học sinh</span>
        <div class="cert-val">${escapeHtml(r.studentName)}${r.studentCode ? ` <span style="font-family:var(--font-mono);font-size:0.84em;color:var(--sky-dark);">(${escapeHtml(r.studentCode)})</span>` : ""}</div>
      </div>
      <div class="cert-row">
        <span class="cert-key">Lớp &amp; Thời gian hoàn thành</span>
        <div class="cert-val">${escapeHtml(r.studentClass)} • ${escapeHtml(r.submittedAt)}</div>
      </div>
      <div class="cert-row">
        <span class="cert-key">Điểm sau khi tự kiểm tra &amp; sửa</span>
        <div class="cert-val" style="color: var(--ok-main);">${escapeHtml(r.finalScore)}</div>
      </div>
      <div class="cert-row">
        <span class="cert-key">Điểm lần đầu làm bài</span>
        <div class="cert-val">${escapeHtml(r.firstTryScore)}</div>
      </div>
      <div class="cert-row">
        <span class="cert-key">Phần 1: Gerund (V-ing)</span>
        <div class="cert-val">${escapeHtml(r.gerundScore)} câu đúng</div>
      </div>
      <div class="cert-row">
        <span class="cert-key">Phần 2: Modal Verbs</span>
        <div class="cert-val">${escapeHtml(r.modalScore)} câu đúng</div>
      </div>
      <div class="cert-row cert-row-full">
        <span class="cert-key">Trả lời câu hỏi: "Thầy Lực đẹp trai không?"</span>
        <div class="cert-val" style="color: var(--retro-dark);">${escapeHtml(r.handsomeAnswer)}</div>
      </div>
      <div class="cert-row cert-row-full">
        <span class="cert-key">Đánh giá bài tập &amp; Nhận xét của học sinh</span>
        <div class="cert-val" style="font-weight: 500;">
          <strong>Độ khó:</strong> ${escapeHtml(r.difficultyAnswer)}<br/>
          <strong>Lời nhắn gửi thầy Lực:</strong> ${escapeHtml(r.comment)}
        </div>
      </div>
    `;
  }

  function copyReportToClipboard() {
    const r = buildReportSummaryObject();
    const text = [
      "🌉 BÁO CÁO HOÀN THÀNH BÀI TẬP TIẾNG ANH KHỐI 11",
      "Chủ đề: THE GENERATION GAP (Gerunds & Modal Verbs)",
      "──────────────────────────────",
      `👤 Học sinh: ${r.studentName} — Lớp: ${r.studentClass}`,
      `🕒 Thời gian: ${r.submittedAt}`,
      `🏆 Điểm sau khi tự sửa: ${r.finalScore}`,
      `📝 Điểm lần đầu: ${r.firstTryScore}`,
      `📼 Phần 1 (Gerund): ${r.gerundScore} | 💬 Phần 2 (Modal Verbs): ${r.modalScore}`,
      "──────────────────────────────",
      `💖 Thầy Lực đẹp trai không?: ${r.handsomeAnswer}`,
      `📊 Cảm nhận đề: ${r.difficultyAnswer}`,
      `💌 Lời nhắn gửi thầy Lực: ${r.comment}`
    ].join("\n");

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => showToast("Đã sao chép báo cáo kết quả! Dán gửi thầy Lực ngay nhé 📋", "ok"))
        .catch(() => fallbackCopy(text));
    } else {
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      showToast("Đã sao chép báo cáo kết quả! Dán gửi thầy Lực ngay nhé 📋", "ok");
    } catch (_) {
      showToast("Trình duyệt không cho sao chép tự động — bạn có thể bấm nút In / Lưu PDF nhé!", "fun");
    }
    ta.remove();
  }

  // =========================================================================
  // LIGHTWEIGHT CONFETTI CELEBRATION
  // =========================================================================
  function launchConfetti() {
    const canvas = el.confettiCanvas;
    if (!canvas || !canvas.getContext) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const colors = ["#dc2626", "#facc15", "#f59e0b", "#f472b6", "#fde047", "#ffffff"];
    const pieces = Array.from({ length: 85 }, () => ({
      x: Math.random() * canvas.width,
      y: -20 - Math.random() * 160,
      w: 7 + Math.random() * 6,
      h: 4 + Math.random() * 5,
      color: colors[Math.floor(Math.random() * colors.length)],
      vx: (Math.random() - 0.5) * 4,
      vy: 2.5 + Math.random() * 4.5,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.2
    }));

    let frames = 0;
    function tick() {
      frames++;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      pieces.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vrot;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      });
      if (frames < 130) {
        requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
    requestAnimationFrame(tick);
  }

  // =========================================================================
  // RESET APP
  // =========================================================================
  function resetAll() {
    const ok = window.confirm("Bạn có chắc muốn xóa toàn bộ bài làm hiện tại để làm lại từ đầu không?");
    if (!ok) return;

    const keptName = activeStudent ? activeStudent.name : state.studentName;
    const keptClass = activeStudent ? activeStudent.className : state.studentClass;
    state = createInitialState();
    state.studentName = keptName;
    state.studentClass = keptClass;
    saveState({ syncDelayMs: 120 });

    el.completionSection.classList.add("hidden");
    el.resultCertificate.classList.add("hidden");
    renderAllQuestions();
    updateDashboardStats();
    setFilter("gerund");
    window.scrollTo({ top: 0, behavior: "smooth" });
    showToast("Đã làm mới bài tập! Chúc bạn chinh phục trọn 10 điểm!", "ok");
  }

  // =========================================================================
  // INIT & EVENT WIRING (Safe bootstrap for mobile & older WebViews)
  // =========================================================================
  function init() {
    if (!DATA || !Array.isArray(QUESTIONS) || !el.gerundList || !el.modalList) {
      return;
    }

    el.studentName.value = state.studentName;
    el.studentClass.value = state.studentClass;

    el.studentName.addEventListener("input", (e) => {
      state.studentName = e.target.value;
      saveState();
      if (state.feedback.submitted) renderCertificate();
    });

    el.studentClass.addEventListener("input", (e) => {
      state.studentClass = e.target.value;
      saveState();
      if (state.feedback.submitted) renderCertificate();
    });

    el.studentComment.addEventListener("input", (e) => {
      state.feedback.comment = e.target.value;
      saveState();
    });

    // Cheatsheet toggles
    document.querySelectorAll(".cheat-toggle").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = document.getElementById(btn.dataset.target);
        if (target) target.classList.toggle("hidden");
      });
    });

    // Filter tabs
    document.querySelectorAll(".filter-tab").forEach((tab) => {
      tab.addEventListener("click", () => setFilter(tab.dataset.filter));
    });

    el.btnResetFilter.addEventListener("click", () => setFilter("all"));
    el.btnCheckAllTop.addEventListener("click", () => checkAllQuestions(false));
    el.btnCheckAllBottom.addEventListener("click", () => checkAllQuestions(false));

    el.btnFilterWrongBottom.addEventListener("click", () => {
      checkAllQuestions(true);
      setFilter("wrong");
      el.sectionGerund.parentElement.scrollIntoView({ behavior: "smooth", block: "start" });
    });

    el.btnFixRemaining.addEventListener("click", () => {
      const s = computeStats();
      setFilter(s.wrongCount > 0 ? "wrong" : "unanswered");
      document.querySelector(".sticky-hud").scrollIntoView({ behavior: "smooth", block: "start" });
    });

    el.btnJumpFinish.addEventListener("click", openCompletionSection);
    el.btnCompleteExercise.addEventListener("click", openCompletionSection);
    el.btnResetAll.addEventListener("click", resetAll);

    el.btnSubmitFeedback.addEventListener("click", submitFeedbackAndCreateCertificate);
    el.btnCopyReport.addEventListener("click", copyReportToClipboard);
    el.btnPrintReport.addEventListener("click", () => window.print());

    renderCheatsheets();
    renderAllQuestions();
    updateDashboardStats();
    applyFilter();

    if (state.completed) {
      el.completionSection.classList.remove("hidden");
      updateCompletionPanel();
      renderFeedbackControls();
      if (state.feedback.submitted) {
        renderCertificate();
      }
    }

    // Check live server connection + auto-flush pending offline submission
    function syncPendingSubmissionIfAny() {
      if (!state.feedback.pendingPayload) return;
      fetch("/api/submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(state.feedback.pendingPayload)
      })
        .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
        .then((result) => {
          if (result.ok && result.data && result.data.ok) {
            state.feedback.submissionId = result.data.id;
            state.feedback.submittedAt = result.data.submittedAt || state.feedback.submittedAt;
            state.feedback.serverSaved = true;
            state.feedback.pendingPayload = null;
            saveState();
            if (state.feedback.submitted) renderCertificate();
            showToast("✅ Có mạng trở lại! App đã tự động gửi bài nộp lên hệ thống Thầy Lực!", "ok");
          }
        })
        .catch(() => {});
    }

    function updateOnlineStatus() {
      if (!el.serverSyncBadge) return;
      if (!navigator.onLine) {
        el.serverSyncBadge.textContent = "📴 Chế độ Offline (tự gửi khi có mạng)";
        return;
      }
      fetch("/api/health")
        .then((res) => res.json())
        .then((d) => {
          if (d && d.ok) {
            el.serverSyncBadge.textContent = isStandaloneApp()
              ? "📱 App Độc Lập • 🟢 Đã kết nối 24/7"
              : "🟢 Đã kết nối nền tảng 24/7";
            syncPendingSubmissionIfAny();
          } else {
            el.serverSyncBadge.textContent = "🟡 Chế độ tự luyện offline";
          }
        })
        .catch(() => {
          el.serverSyncBadge.textContent = "📴 Chế độ Offline (tự gửi khi có mạng)";
        });
    }

    // Standalone PWA Service Worker + iOS/Android Install Flow
    function isStandaloneApp() {
      return (
        (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
        window.navigator.standalone === true
      );
    }

    let swReg = null;
    if ("serviceWorker" in navigator) {
      const hadController = Boolean(navigator.serviceWorker.controller);
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (!hadController) return;
        try {
          if (sessionStorage.getItem("e11_sw_reloaded_v18") === "1") return;
          sessionStorage.setItem("e11_sw_reloaded_v18", "1");
        } catch (_) {}
        window.location.reload();
      });
      navigator.serviceWorker
        .register("/sw.js")
        .then((reg) => {
          swReg = reg;
          if (typeof reg.update === "function") {
            reg.update().catch(() => {});
          }
        })
        .catch(() => {});
    }

    // =========================================================================
    // REAL-TIME EXERCISE AUTO-SYNC ENGINE (Zero Reinstall Needed!)
    // =========================================================================
    let isSyncingExercises = false;

    function applyCloudExercises(newVersion, rawQuestions, announceToast) {
      const focusedEl = document.activeElement;
      const focusedId = focusedEl && focusedEl.id ? focusedEl.id : null;
      const selStart = focusedEl && typeof focusedEl.selectionStart === "number" ? focusedEl.selectionStart : null;

      activeExercisesVersion = Number(newVersion || 1);
      QUESTIONS = hydrateQuestions(rawQuestions);
      saveCachedCloudExercises(activeExercisesVersion, rawQuestions);
      ensureAnswerSlots(state.answers);
      saveState();

      renderAllQuestions();
      updateDashboardStats();
      applyFilter();

      if (focusedId) {
        const restored = document.getElementById(focusedId);
        if (restored && typeof restored.focus === "function") {
          try {
            restored.focus({ preventScroll: true });
            if (selStart !== null && typeof restored.setSelectionRange === "function") {
              restored.setSelectionRange(selStart, selStart);
            }
          } catch (_) {}
        }
      }

      if (announceToast) {
        showToast(
          `🔔 Thầy Lực vừa cập nhật bài tập mới! App đã tự đồng bộ (${QUESTIONS.length} câu).`,
          "ok"
        );
      }
    }

    function checkExercisesRealtime(announceOnChange) {
      if (isSyncingExercises || !navigator.onLine) return;
      isSyncingExercises = true;

      fetch("/api/exercises/version?t=" + Date.now(), { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((verData) => {
          if (!verData || !verData.ok) return null;
          const serverVer = Number(verData.version || 1);
          if (serverVer === activeExercisesVersion) return null;
          return fetch("/api/exercises?t=" + Date.now(), { cache: "no-store" })
            .then((r) => (r.ok ? r.json() : null))
            .then((exData) => {
              if (exData && exData.ok) {
                applyCloudExercises(exData.version, exData.questions, announceOnChange);
              }
            });
        })
        .catch(() => {})
        .finally(() => {
          isSyncingExercises = false;
        });
    }

    // Sync silently on initial boot; show live toast on subsequent real-time updates!
    checkExercisesRealtime(false);
    setInterval(() => {
      if (document.visibilityState === "visible") {
        checkExercisesRealtime(true);
      }
    }, 15000);

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        checkExercisesRealtime(true);
        if (swReg && typeof swReg.update === "function") {
          swReg.update().catch(() => {});
        }
      }
    });

    window.addEventListener("online", () => {
      updateOnlineStatus();
      checkExercisesRealtime(true);
    });

    let deferredPrompt = null;
    const installBanner = document.getElementById("installAppBanner");
    const btnTriggerInstall = document.getElementById("btnTriggerInstall");
    const btnDismissInstall = document.getElementById("btnDismissInstall");
    const mnavInstallBtn = document.getElementById("mnavInstallBtn");
    const installModal = document.getElementById("installModal");
    const installModalBody = document.getElementById("installModalBody");
    const btnCloseInstallModal = document.getElementById("btnCloseInstallModal");

    const ua = navigator.userAgent || "";
    const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const isAndroid = /Android/i.test(ua);
    const isInAppBrowser = /Zalo|FBAN|FBAV|Instagram|Line|MicroMessenger/i.test(ua);

    function openInstallGuide() {
      if (deferredPrompt) {
        deferredPrompt.prompt();
        deferredPrompt.userChoice.then((choice) => {
          if (choice && choice.outcome === "accepted") {
            showToast("🎉 Đang cài App GenGap 11 về màn hình chính điện thoại!", "ok");
            if (installBanner) installBanner.classList.add("hidden");
          }
          deferredPrompt = null;
        });
        return;
      }

      if (!installModal || !installModalBody) return;
      let html = "";
      if (isInAppBrowser) {
        html = `
          <div style="background:var(--warn-soft); border:1px solid var(--warn-border); border-radius:12px; padding:12px; font-size:0.86rem; color:#78350f; margin-bottom:12px;">
            <strong>⚠️ Em đang mở trong Zalo / Messenger!</strong> Để cài thành App độc lập ra màn hình chính, hãy mở link này bằng trình duyệt gốc trên điện thoại trước:
          </div>
          <div class="install-step-list">
            <div class="install-step"><span class="install-step-num">1</span><div>Bấm dấu <strong>•••</strong> (hoặc biểu tượng <strong>⋮</strong>) ở góc trên cùng bên phải màn hình Zalo/Messenger.</div></div>
            <div class="install-step"><span class="install-step-num">2</span><div>Chọn <strong>Mở bằng Safari</strong> (nếu dùng iPhone) hoặc <strong>Mở bằng Chrome</strong> (nếu dùng Android).</div></div>
            <div class="install-step"><span class="install-step-num">3</span><div>Sau khi mở bằng Safari/Chrome, bấm lại nút <strong>📲 Tải / Cài App ngay</strong> là xong!</div></div>
          </div>`;
      } else if (isIOS) {
        html = `
          <p style="margin:0 0 8px; font-size:0.9rem; color:var(--ink-secondary);">Cài App <strong>GenGap 11</strong> độc lập trên <strong>iPhone / iPad (iOS)</strong> chỉ mất 5 giây (chạy toàn màn hình + làm bài cả khi mất mạng):</p>
          <div class="install-step-list">
            <div class="install-step"><span class="install-step-num">1</span><div>Mở trang này bằng trình duyệt <strong>Safari</strong> trên iPhone/iPad.</div></div>
            <div class="install-step"><span class="install-step-num">2</span><div>Bấm nút <strong>Chia sẻ (Share ⬆️)</strong> ở thanh dưới cùng màn hình Safari.</div></div>
            <div class="install-step"><span class="install-step-num">3</span><div>Vuốt lên và chọn <strong>“Thêm vào MH chính” (Add to Home Screen ➕)</strong> → bấm <strong>Thêm</strong> ở góc trên phải.</div></div>
          </div>
          <div style="font-size:0.83rem; color:var(--ok-main); font-weight:700;">✅ Biểu tượng App <strong>GenGap 11</strong> sẽ xuất hiện ngay trên màn hình iPhone như App tải từ App Store!</div>`;
      } else if (isAndroid) {
        html = `
          <p style="margin:0 0 8px; font-size:0.9rem; color:var(--ink-secondary);">Cài App <strong>GenGap 11</strong> độc lập trên <strong>Android (Samsung, Oppo, Xiaomi...)</strong>:</p>
          <div class="install-step-list">
            <div class="install-step"><span class="install-step-num">1</span><div>Mở trang này bằng trình duyệt <strong>Google Chrome</strong>.</div></div>
            <div class="install-step"><span class="install-step-num">2</span><div>Bấm biểu tượng dấu <strong>⋮</strong> ở góc trên bên phải Chrome.</div></div>
            <div class="install-step"><span class="install-step-num">3</span><div>Chọn <strong>“Cài đặt ứng dụng” (Install app)</strong> hoặc <strong>“Thêm vào màn hình chính”</strong> → bấm <strong>Cài đặt</strong>.</div></div>
          </div>
          <div style="font-size:0.83rem; color:var(--ok-main); font-weight:700;">✅ App <strong>GenGap 11</strong> sẽ được cài thẳng vào danh sách Ứng dụng Android (chạy cả khi không có mạng)!</div>`;
      } else {
        html = `
          <p style="margin:0 0 8px; font-size:0.9rem; color:var(--ink-secondary);">Bạn có thể cài App <strong>GenGap 11</strong> trên máy tính (Chrome / Edge) hoặc quét/mở trang <a href="/tai-app" style="color:var(--modern-main);font-weight:700;">/tai-app</a> trên điện thoại iOS &amp; Android:</p>
          <div class="install-step-list">
            <div class="install-step"><span class="install-step-num">1</span><div>Trên <strong>Chrome / Edge máy tính</strong>: bấm biểu tượng <strong>Cài đặt App (🖥️↓)</strong> ở góc phải thanh địa chỉ.</div></div>
            <div class="install-step"><span class="install-step-num">2</span><div>Trên <strong>iPhone (Safari)</strong>: bấm <strong>Chia sẻ (⬆️) → Thêm vào MH chính</strong>.</div></div>
            <div class="install-step"><span class="install-step-num">3</span><div>Trên <strong>Android (Chrome)</strong>: bấm <strong>⋮ → Cài đặt ứng dụng</strong>.</div></div>
          </div>`;
      }
      installModalBody.innerHTML = html + '<div style="margin-top:14px; text-align:right;"><a href="/tai-app" class="btn btn-ghost btn-sm">Xem trang Tải App &amp; Mã QR →</a></div>';
      installModal.classList.remove("hidden");
    }

    if (!isStandaloneApp() && installBanner) {
      let dismissed = false;
      try { dismissed = sessionStorage.getItem("gengap_install_dismissed") === "1"; } catch (_) {}
      if (!dismissed) installBanner.classList.remove("hidden");
    } else if (mnavInstallBtn) {
      mnavInstallBtn.classList.add("hidden");
    }

    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredPrompt = e;
      if (installBanner && !isStandaloneApp()) {
        installBanner.classList.remove("hidden");
      }
      if (btnTriggerInstall) {
        btnTriggerInstall.textContent = "📲 Cài App (1 chạm)";
      }
    });

    window.addEventListener("appinstalled", () => {
      deferredPrompt = null;
      if (installBanner) installBanner.classList.add("hidden");
      if (mnavInstallBtn) mnavInstallBtn.classList.add("hidden");
      showToast("🎉 Đã cài đặt thành công App GenGap 11 lên điện thoại!", "ok");
    });

    if (btnTriggerInstall) btnTriggerInstall.addEventListener("click", openInstallGuide);
    if (btnDismissInstall) {
      btnDismissInstall.addEventListener("click", () => {
        installBanner.classList.add("hidden");
        try { sessionStorage.setItem("gengap_install_dismissed", "1"); } catch (_) {}
      });
    }
    if (btnCloseInstallModal) {
      btnCloseInstallModal.addEventListener("click", () => installModal.classList.add("hidden"));
    }
    if (installModal) {
      installModal.addEventListener("click", (e) => {
        if (e.target === installModal) installModal.classList.add("hidden");
      });
    }

    // Slide-in Orange Top Navigation Menu Drawer (ONLY Part 1 & Part 2)
    const topDrawerOverlay = document.getElementById("topDrawerOverlay");
    const btnOpenTopDrawer = document.getElementById("btnOpenTopDrawer");
    const btnOpenWelcomeMenu = document.getElementById("btnOpenWelcomeMenu");
    const btnCloseTopDrawer = document.getElementById("btnCloseTopDrawer");
    const topDrawerBackdrop = document.getElementById("topDrawerBackdrop");
    const btnDrawerStart = document.getElementById("btnDrawerStart");

    // Animated 404 Noel Welcome Screen -> Tap "Bắt đầu ngay" to enter main exercises!
    const noelWelcome = document.getElementById("noelWelcomeScreen");
    const noelText404 = document.getElementById("noelText404");
    const noelOval = document.getElementById("noelOval");
    const noelHeroVideo = document.getElementById("noelHeroVideo");
    const btnEnterMainApp = document.getElementById("btnEnterMainApp");
    let welcomeActive = Boolean(noelWelcome && !noelWelcome.classList.contains("hidden"));

    function updateNoel404Scale() {
      if (!noelText404 || !noelOval || !welcomeActive) return;
      const h = noelText404.offsetHeight;
      if (h > 0) {
        const sy = window.innerHeight / h;
        noelText404.style.transform = `scale(1.15, ${sy * 1.4})`;
        noelOval.style.transform = `scaleY(${sy})`;
      }
    }

    // =========================================================================
    // STUDENT CODE LOGIN GATE & PERSONAL LEARNING PROFILE (LỚP 11C2: 11C201 -> 11C241)
    // =========================================================================
    let codeGateActive = false;

    function syncBodyScrollLock() {
      const topOpen = Boolean(topDrawerOverlay && topDrawerOverlay.classList.contains("open"));
      const lock = welcomeActive || codeGateActive || topOpen ? "hidden" : "";
      document.body.style.overflow = lock;
      document.documentElement.style.overflow = lock;
    }

    function openCodeGate(prefillCode, allowCancel) {
      if (!el.studentCodeGate) return;
      codeGateActive = true;
      el.studentCodeGate.classList.remove("hidden");
      if (el.studentCodeError) el.studentCodeError.classList.add("hidden");
      if (el.btnCancelCodeGate) {
        el.btnCancelCodeGate.classList.toggle("hidden", !(allowCancel && activeStudent && activeStudent.code));
      }
      if (el.studentCodeInput) {
        el.studentCodeInput.value = prefillCode || "";
        setTimeout(() => {
          try { el.studentCodeInput.focus(); } catch (_) {}
        }, 60);
      }
      syncBodyScrollLock();
    }

    function closeCodeGate() {
      if (!el.studentCodeGate) return;
      codeGateActive = false;
      el.studentCodeGate.classList.add("hidden");
      syncBodyScrollLock();
    }

    function countFilledAnswers(ansMap) {
      if (!ansMap || typeof ansMap !== "object") return 0;
      return Object.values(ansMap).filter((a) => a && (String(a.rawInput || "").trim().length > 0 || a.status !== "unanswered")).length;
    }

    function countDictationProgress(dictMap) {
      if (!dictMap || typeof dictMap !== "object") return 0;
      return Object.values(dictMap).filter((d) => d && (d.completed || (Array.isArray(d.revealed) && d.revealed.length > 0) || d.attempts > 0)).length;
    }

    function applyStudentCloudSession(student, progress, showWelcomeToast) {
      activeStudent = {
        stt: student.stt,
        code: student.code,
        name: student.name,
        className: student.className || "11C2",
        dob: student.dob || "",
        loginCount: (progress && progress.loginCount) || 1,
        lastLoginAt: (progress && progress.lastLoginAt) || null
      };
      lastCloudSavedAt = (progress && progress.updatedAt) || null;
      progressHistory = progress && Array.isArray(progress.history) ? progress.history : [];
      persistActiveStudent();

      // Compare Cloud progress vs local progress for THIS exact student code
      const localForStudent = loadState(STUDENT_STATE_PREFIX + student.code);
      const cloudAnswers = progress && progress.answers && typeof progress.answers === "object" ? progress.answers : {};
      const cloudDict = progress && progress.dictation && typeof progress.dictation === "object" ? sanitizeLocalDictationMap(progress.dictation) : {};
      const localDict = localForStudent.dictation && typeof localForStudent.dictation === "object" ? sanitizeLocalDictationMap(localForStudent.dictation) : {};

      const cloudHasData = countFilledAnswers(cloudAnswers) > 0 || Boolean(progress && progress.completed);
      const localHasData = countFilledAnswers(localForStudent.answers) > 0 || Boolean(localForStudent.completed);
      const cloudHasDict = countDictationProgress(cloudDict) > 0;
      const localHasDict = countDictationProgress(localDict) > 0;

      const nextState = createInitialState();
      nextState.studentName = activeStudent.name;
      nextState.studentClass = activeStudent.className;

      if (cloudHasData) {
        nextState.completed = Boolean(progress.completed);
        if (progress.feedback) {
          nextState.feedback = Object.assign({}, nextState.feedback, progress.feedback);
        }
        Object.keys(cloudAnswers).forEach((qid) => {
          nextState.answers[qid] = Object.assign(createEmptyAnswerSlot(), cloudAnswers[qid]);
        });
      } else if (localHasData) {
        nextState.completed = Boolean(localForStudent.completed);
        nextState.feedback = Object.assign({}, nextState.feedback, localForStudent.feedback || {});
        Object.keys(localForStudent.answers || {}).forEach((qid) => {
          nextState.answers[qid] = Object.assign(createEmptyAnswerSlot(), localForStudent.answers[qid]);
        });
      }

      // Merge dictation progress (preferring whichever has more progress per sentence)
      const mergedDict = Object.assign({}, localDict);
      Object.keys(cloudDict).forEach((sid) => {
        const cSlot = cloudDict[sid];
        const lSlot = mergedDict[sid];
        if (!lSlot || cSlot.completed || (cSlot.revealed.length >= lSlot.revealed.length && !lSlot.completed)) {
          mergedDict[sid] = cSlot;
        }
      });
      nextState.dictation = mergedDict;
      const cloudVocab = progress && progress.vocab && typeof progress.vocab === "object" ? progress.vocab : {};
      const localVocab = localForStudent.vocab && typeof localForStudent.vocab === "object" ? localForStudent.vocab : {};
      const mergedVocab = Object.assign({}, localVocab);
      Object.keys(cloudVocab).forEach((uid) => {
        const cv = cloudVocab[uid];
        const lv = mergedVocab[uid];
        if (!cv || typeof cv !== "object") return;
        if (!lv || typeof lv !== "object") {
          mergedVocab[uid] = cv;
          return;
        }
        mergedVocab[uid] = {
          masteredIds: Array.from(new Set([].concat(lv.masteredIds || [], cv.masteredIds || []))),
          completedRounds: Array.from(new Set([].concat(lv.completedRounds || [], cv.completedRounds || []))),
          clozeAnswers: Object.assign({}, lv.clozeAnswers || {}, cv.clozeAnswers || {}),
          clozeChecked: Boolean(cv.clozeChecked || lv.clozeChecked),
          confusingAnswers: Object.assign({}, lv.confusingAnswers || {}, cv.confusingAnswers || {})
        };
      });
      nextState.vocab = mergedVocab;

      ensureAnswerSlots(nextState.answers);
      state = nextState;

      // Render fresh UI for this student
      el.studentName.value = state.studentName;
      el.studentClass.value = state.studentClass;
      if (el.studentComment) el.studentComment.value = state.feedback.comment || "";

      saveState({ skipCloud: true });
      renderAllQuestions();
      updateDashboardStats();
      setFilter(state.activeFilter || "gerund");
      if (activeUnitId && activeUnitSkill === "listening" && getUnitListeningData(activeUnitId)) {
        renderListeningWorkspace(activeUnitId);
      }
      if (activeUnitId && activeUnitSkill === "vocab" && getUnitVocabData(activeUnitId) && typeof renderVocabWorkspace === "function") {
        renderVocabWorkspace(activeUnitId);
      }

      if (state.completed) {
        el.completionSection.classList.remove("hidden");
        updateCompletionPanel();
        renderFeedbackControls();
        if (state.feedback.submitted) {
          renderCertificate();
        } else {
          el.resultCertificate.classList.add("hidden");
        }
      } else {
        el.completionSection.classList.add("hidden");
        el.resultCertificate.classList.add("hidden");
      }

      // If local had unsynced work and cloud was empty, push it right up!
      if ((!cloudHasData && localHasData) || (!cloudHasDict && localHasDict)) {
        scheduleCloudProgressSave(250);
      }

      closeCodeGate();
      if (showWelcomeToast) {
        const sNow = computeStats();
        const extra = sNow.checkedCount > 0 ? ` — Đã khôi phục ${sNow.checkedCount}/${sNow.total} câu đã làm!` : "";
        showToast(`👋 Xin chào ${activeStudent.name}${extra}`, "ok");
      }
    }

    function loginWithStudentCode(rawCode, opts) {
      const silent = Boolean(opts && opts.silent);
      const source = (opts && opts.source) || "gate";
      const errEl = source === "welcome" ? el.welcomeCodeError : el.studentCodeError;
      const btnEl = source === "welcome" ? btnEnterMainApp : el.btnStudentCodeSubmit;
      const defaultBtnHtml = source === "welcome" ? '<span>Bắt đầu học</span><span aria-hidden="true">→</span>' : "Bắt đầu học →";

      const cleaned = String(rawCode || "").trim().toUpperCase().replace(/[\s\-_]+/g, "");
      if (!cleaned) {
        if (!silent && errEl) {
          errEl.textContent = "Vui lòng nhập mã học sinh của em (VD: 11A301, 11C201, 11C301)!";
          errEl.classList.remove("hidden");
        }
        return Promise.resolve(false);
      }

      if (!silent && btnEl) {
        btnEl.disabled = true;
        btnEl.textContent = "⏳ Đang mở...";
      }
      if (!silent && errEl) {
        errEl.classList.add("hidden");
      }

      return fetch("/api/student/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: cleaned, silent })
      })
        .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
        .then((result) => {
          if (!silent && btnEl) {
            btnEl.disabled = false;
            btnEl.innerHTML = defaultBtnHtml;
          }
          if (result.ok && result.data && result.data.ok && result.data.student) {
            applyStudentCloudSession(result.data.student, result.data.progress, !silent);
            if (el.welcomeCodeInput) el.welcomeCodeInput.value = result.data.student.code;
            if (source === "welcome" && welcomeActive) {
              enterMainApp(null);
            }
            return true;
          }
          if (!silent && errEl) {
            errEl.textContent =
              (result.data && result.data.error) ||
              "Mã học sinh không tồn tại! Hãy nhập đúng mã lớp 11A3, 11C2 hoặc 11C3.";
            errEl.classList.remove("hidden");
          }
          return false;
        })
        .catch(() => {
          if (!silent && btnEl) {
            btnEl.disabled = false;
            btnEl.innerHTML = defaultBtnHtml;
          }
          if (!silent && errEl) {
            errEl.textContent = "Không kết nối được máy chủ! Em kiểm tra lại mạng Wi-Fi/4G rồi thử lại nhé.";
            errEl.classList.remove("hidden");
          }
          return false;
        });
    }

    if (el.welcomeCodeForm) {
      el.welcomeCodeForm.addEventListener("submit", (e) => {
        e.preventDefault();
        loginWithStudentCode(el.welcomeCodeInput ? el.welcomeCodeInput.value : "", { silent: false, source: "welcome" });
      });
    }

    if (el.studentCodeForm) {
      el.studentCodeForm.addEventListener("submit", (e) => {
        e.preventDefault();
        loginWithStudentCode(el.studentCodeInput ? el.studentCodeInput.value : "", { silent: false, source: "gate" });
      });
    }

    if (el.btnCancelCodeGate) {
      el.btnCancelCodeGate.addEventListener("click", () => closeCodeGate());
    }

    if (el.btnManualSaveProgress) {
      el.btnManualSaveProgress.addEventListener("click", () => {
        flushCloudProgressNow(true);
      });
    }

    if (el.btnSwitchStudentCode) {
      el.btnSwitchStudentCode.addEventListener("click", () => {
        setTopDrawer(false);
        flushCloudProgressNow(false).finally(() => {
          openCodeGate("", true);
        });
      });
    }

    if (el.topbarStudentChip) {
      el.topbarStudentChip.addEventListener("click", () => {
        if (document.body.classList.contains("mode-hub")) {
          if (activeStudent) {
            const sNow = computeStats();
            showToast(`👋 Xin chào ${activeStudent.name} — Điểm hiện tại: ${sNow.score.toFixed(1)}/10`, "ok");
          }
        } else if (el.studentProfileCard && !el.studentProfileCard.classList.contains("hidden")) {
          el.studentProfileCard.scrollIntoView({ behavior: "smooth", block: "start" });
        } else {
          openCodeGate("", true);
        }
      });
    }

    // Check URL ?code=11A301 or previously remembered student session
    let urlStudentCode = "";
    try {
      const sp = new URLSearchParams(window.location.search);
      urlStudentCode = (sp.get("code") || "").trim().toUpperCase();
    } catch (_) {}

    if (urlStudentCode) {
      if (el.welcomeCodeInput) el.welcomeCodeInput.value = urlStudentCode;
      loginWithStudentCode(urlStudentCode, { silent: false, source: "welcome" });
    } else if (activeStudent && activeStudent.code) {
      if (el.welcomeCodeInput) el.welcomeCodeInput.value = activeStudent.code;
      updatePersonalProfileCard();
      loginWithStudentCode(activeStudent.code, { silent: true, source: "silent" });
    }

    // Flush progress when student switches away from tab / closes browser
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden" && activeStudent && activeStudent.code && cloudSaveTimer) {
        flushCloudProgressNow(false);
      }
    });

    function enterMainApp(jumpPart) {
      if (!welcomeActive || !noelWelcome) {
        if (!activeStudent) {
          openCodeGate("", false);
          return;
        }
        if (jumpPart) scrollToPart(jumpPart);
        return;
      }
      welcomeActive = false;
      noelWelcome.classList.add("noel-leaving");
      if (noelHeroVideo && typeof noelHeroVideo.pause === "function") {
        try { noelHeroVideo.pause(); } catch (_) {}
      }
      setTimeout(() => {
        noelWelcome.classList.add("hidden");
        if (!activeStudent) {
          openCodeGate("", false);
        } else {
          syncBodyScrollLock();
          if (jumpPart) scrollToPart(jumpPart);
        }
      }, 480);
    }

    function scrollToPart(part) {
      const targetPart = part === "modal" ? "modal" : "gerund";
      setFilter(targetPart);
      const target = targetPart === "modal" ? el.sectionModal : el.sectionGerund;
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    document.querySelectorAll(".part-nav-link, .part-switch-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        scrollToPart(btn.dataset.jump || "gerund");
      });
    });

    document.querySelectorAll(".part-finish-btn").forEach((btn) => {
      btn.addEventListener("click", () => openCompletionSection());
    });

    if (welcomeActive) {
      noelWelcome.dataset.wired = "1";
      syncBodyScrollLock();
      updateNoel404Scale();
      window.addEventListener("resize", updateNoel404Scale);
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(updateNoel404Scale);
      }
    }

    function setTopDrawer(open) {
      if (!topDrawerOverlay) return;
      topDrawerOverlay.classList.toggle("open", open);
      topDrawerOverlay.setAttribute("aria-hidden", open ? "false" : "true");
      syncBodyScrollLock();
    }

    if (btnOpenTopDrawer) btnOpenTopDrawer.addEventListener("click", () => setTopDrawer(true));
    if (btnOpenWelcomeMenu) btnOpenWelcomeMenu.addEventListener("click", () => setTopDrawer(true));
    if (btnCloseTopDrawer) btnCloseTopDrawer.addEventListener("click", () => setTopDrawer(false));
    if (topDrawerBackdrop) topDrawerBackdrop.addEventListener("click", () => setTopDrawer(false));
    if (btnDrawerStart) {
      btnDrawerStart.addEventListener("click", () => {
        setTopDrawer(false);
        openHubView();
      });
    }

    document.querySelectorAll(".drawer-unit-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const uid = btn.dataset.openUnit;
        setTopDrawer(false);
        if (uid) openUnitView(uid);
      });
    });

    if (el.btnBackToHub) el.btnBackToHub.addEventListener("click", openHubView);
    if (el.btnBackToHubInline) el.btnBackToHubInline.addEventListener("click", openHubView);
    if (el.btnPlaceholderBackHub) el.btnPlaceholderBackHub.addEventListener("click", openHubView);
    if (el.topbarLogoLink) {
      el.topbarLogoLink.addEventListener("click", (e) => {
        e.preventDefault();
        openHubView();
      });
    }
    if (el.drawerLogoLink) {
      el.drawerLogoLink.addEventListener("click", (e) => {
        e.preventDefault();
        setTopDrawer(false);
        openHubView();
      });
    }

    // =========================================================================
    // LISTENING DICTATION ENGINE (CHÉP CHÍNH TẢ • REPLAY • PARTIAL BLANK REVEAL)
    // =========================================================================
    const SKILL_META = {
      vocab: { icon: "📚", label: "Từ vựng", desc: "Hệ thống từ vựng trọng tâm & cụm từ theo chủ đề Unit" },
      listening: { icon: "🎧", label: "Listening (Chép chính tả)", desc: "Luyện nghe chép chính tả từng câu với âm thanh thực tế" },
      reading: { icon: "📖", label: "Reading", desc: "Luyện đọc hiểu & câu hỏi chuẩn định dạng đề kiểm tra Khối 11" },
      grammar: { icon: "📝", label: "Ngữ pháp", desc: "Bài tập viết lại câu và chuyên đề ngữ pháp trọng tâm" }
    };

    let dictUnitId = null;
    let dictTrackIdx = 0;
    let dictSentIdx = 0;
    let dictSpeed = 1.0;
    let dictIsPlaying = false;
    let dictRafId = null;
    let dictPendingSeek = null;

    function formatDictSec(sec) {
      const s = Math.max(0, Math.floor(sec || 0));
      const m = Math.floor(s / 60);
      const r = s % 60;
      return `${m}:${String(r).padStart(2, "0")}`;
    }

    function normalizeDictWordKey(word) {
      return String(word || "")
        .replace(/[\u2018\u2019\u201B\u0060]/g, "'")
        .toLowerCase()
        .replace(/^[^a-z0-9']+/, "")
        .replace(/[^a-z0-9']+$/, "");
    }

    function stripApos(w) {
      return String(w || "").replace(/'/g, "");
    }

    function preprocessDictationInput(rawStr, targetText) {
      let s = String(rawStr || "")
        .replace(/[\u2018\u2019\u201B\u0060]/g, "'")
        .replace(/[\u201C\u201D]/g, '"')
        .toLowerCase();
      s = s.replace(/\bt\.?\s*v\.?\b/g, "tv");
      s = s.replace(/\btelevision\b/g, "tv");
      s = s.replace(/\bheatwaves\b/g, "heat waves");
      s = s.replace(/\bfarther\b/g, "further");
      s = s.replace(/\btwenty[\s-]+fifty\b/g, "2050");
      const tLow = String(targetText || "").toLowerCase();
      if (tLow.includes("there's")) s = s.replace(/\bthere\s+is\b/g, "there's");
      if (tLow.includes("that's")) s = s.replace(/\bthat\s+is\b/g, "that's");
      if (tLow.includes("aren't")) s = s.replace(/\bare\s+not\b/g, "aren't");
      if (tLow.includes("you're")) s = s.replace(/\byou\s+are\b/g, "you're");
      return s;
    }

    function tokenizeDictationTarget(text) {
      const rawPieces = String(text || "").trim().split(/\s+/).filter(Boolean);
      const tokens = [];
      rawPieces.forEach((piece) => {
        const m = piece.match(/^([^A-Za-z0-9']*)([A-Za-z0-9']+(?:-[A-Za-z0-9']+)*)([^A-Za-z0-9']*)$/);
        if (m) {
          tokens.push({
            punctBefore: m[1] || "",
            display: m[2],
            norm: normalizeDictWordKey(m[2]),
            normPlain: stripApos(normalizeDictWordKey(m[2])),
            punctAfter: m[3] || ""
          });
        } else {
          const cleaned = normalizeDictWordKey(piece);
          if (cleaned) {
            tokens.push({
              punctBefore: "",
              display: piece,
              norm: cleaned,
              normPlain: stripApos(cleaned),
              punctAfter: ""
            });
          }
        }
      });
      return tokens;
    }

    function tokenizeDictationUser(rawInput, targetText) {
      const pre = preprocessDictationInput(rawInput, targetText);
      return pre
        .replace(/[^a-z0-9'\-\s]/g, " ")
        .split(/\s+/)
        .map((w) => normalizeDictWordKey(w))
        .filter(Boolean);
    }

    function dictWordsMatch(userWord, targetTok) {
      if (!userWord || !targetTok) return false;
      if (userWord === targetTok.norm) return true;
      return stripApos(userWord) === targetTok.normPlain;
    }

    // LCS alignment returning indices in targetList that matched userWords
    function lcsMatchIndices(userWords, targetList) {
      const m = userWords.length;
      const n = targetList.length;
      if (m === 0 || n === 0) return [];
      const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
      for (let i = m - 1; i >= 0; i--) {
        for (let j = n - 1; j >= 0; j--) {
          if (dictWordsMatch(userWords[i], targetList[j].tok)) {
            dp[i][j] = dp[i + 1][j + 1] + 1;
          } else {
            dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
          }
        }
      }
      const matchedOrigIndices = [];
      let i = 0;
      let j = 0;
      while (i < m && j < n) {
        if (dictWordsMatch(userWords[i], targetList[j].tok)) {
          matchedOrigIndices.push(targetList[j].origIdx);
          i++;
          j++;
        } else if (dp[i + 1][j] >= dp[i][j + 1]) {
          i++;
        } else {
          j++;
        }
      }
      return matchedOrigIndices;
    }

    function getCurrentDictTrackAndSentence() {
      const uData = getUnitListeningData(dictUnitId);
      if (!uData || !Array.isArray(uData.tracks) || !uData.tracks.length) return null;
      const track = uData.tracks[dictTrackIdx] || uData.tracks[0];
      if (!track || !Array.isArray(track.sentences) || !track.sentences.length) return null;
      const sent = track.sentences[dictSentIdx] || track.sentences[0];
      return { uData, track, sent };
    }

    function getDictationSlot(sentenceId) {
      if (!state.dictation || typeof state.dictation !== "object") {
        state.dictation = {};
      }
      if (!state.dictation[sentenceId]) {
        state.dictation[sentenceId] = {
          revealed: [],
          lastInput: "",
          completed: false,
          attempts: 0
        };
      }
      return state.dictation[sentenceId];
    }

    function stopDictationAudio() {
      dictIsPlaying = false;
      dictPendingSeek = null;
      if (dictRafId) {
        cancelAnimationFrame(dictRafId);
        dictRafId = null;
      }
      if (el.dictationSegmentAudio) {
        try { el.dictationSegmentAudio.pause(); } catch (_) {}
      }
      syncDictAudioVisuals();
    }

    function syncDictAudioVisuals() {
      const ctx = getCurrentDictTrackAndSentence();
      if (!ctx) return;
      const segDur = Math.max(0.5, (ctx.sent.end || 1) - (ctx.sent.start || 0));
      if (el.btnDictPlay) el.btnDictPlay.classList.toggle("is-playing", dictIsPlaying);
      if (el.dictPlayIcon) el.dictPlayIcon.textContent = dictIsPlaying ? "⏸" : "▶";
      if (el.dictPlayLabel) {
        el.dictPlayLabel.textContent = dictIsPlaying ? "Đang phát..." : `Nghe câu ${dictSentIdx + 1}`;
      }
      if (el.dictWaveBars) el.dictWaveBars.classList.toggle("is-playing", dictIsPlaying);

      let elapsed = 0;
      if (el.dictationSegmentAudio && dictIsPlaying) {
        elapsed = Math.max(0, Math.min(segDur, el.dictationSegmentAudio.currentTime - ctx.sent.start));
      }
      const pct = Math.max(0, Math.min(100, (elapsed / segDur) * 100));
      if (el.dictAudioProgressFill) el.dictAudioProgressFill.style.width = `${pct.toFixed(1)}%`;
      if (el.dictAudioTimeLabel) {
        el.dictAudioTimeLabel.textContent = `${formatDictSec(elapsed)} / ${formatDictSec(segDur)}`;
      }
    }

    function tickDictAudio() {
      const ctx = getCurrentDictTrackAndSentence();
      const audio = el.dictationSegmentAudio;
      if (!dictIsPlaying || !ctx || !audio) {
        dictRafId = null;
        return;
      }
      if (audio.currentTime >= ctx.sent.end - 0.04 || audio.ended) {
        try { audio.pause(); } catch (_) {}
        dictIsPlaying = false;
        dictRafId = null;
        if (el.dictAudioProgressFill) el.dictAudioProgressFill.style.width = "100%";
        if (el.btnDictPlay) el.btnDictPlay.classList.remove("is-playing");
        if (el.dictPlayIcon) el.dictPlayIcon.textContent = "▶";
        if (el.dictPlayLabel) el.dictPlayLabel.textContent = `Nghe câu ${dictSentIdx + 1}`;
        if (el.dictWaveBars) el.dictWaveBars.classList.remove("is-playing");
        return;
      }
      syncDictAudioVisuals();
      dictRafId = requestAnimationFrame(tickDictAudio);
    }

    function playDictationSegment(forceRestart) {
      const ctx = getCurrentDictTrackAndSentence();
      const audio = el.dictationSegmentAudio;
      if (!ctx || !audio) return;

      // Pause full preview player if user had it playing
      if (el.dictFullAudioPlayer && !el.dictFullAudioPlayer.paused) {
        try { el.dictFullAudioPlayer.pause(); } catch (_) {}
      }

      if (!forceRestart && dictIsPlaying) {
        stopDictationAudio();
        return;
      }

      const targetSrc = ctx.uData.audioUrl;
      if (!audio.dataset.loadedSrc || audio.dataset.loadedSrc !== targetSrc) {
        audio.src = targetSrc;
        audio.dataset.loadedSrc = targetSrc;
      }

      const startSec = Number(ctx.sent.start || 0);
      const endSec = Number(ctx.sent.end || startSec + 4);
      audio.playbackRate = dictSpeed;

      const seekAndBegin = () => {
        try {
          if (forceRestart || audio.currentTime < startSec || audio.currentTime >= endSec - 0.12) {
            audio.currentTime = startSec;
          }
        } catch (_) {}
      };

      dictIsPlaying = true;
      syncDictAudioVisuals();

      if (audio.readyState >= 1) {
        seekAndBegin();
      } else {
        dictPendingSeek = startSec;
      }

      const p = audio.play();
      if (p && typeof p.then === "function") {
        p.then(() => {
          audio.playbackRate = dictSpeed;
          if (dictPendingSeek !== null && audio.readyState >= 1) {
            try { audio.currentTime = dictPendingSeek; } catch (_) {}
            dictPendingSeek = null;
          }
          if (dictRafId) cancelAnimationFrame(dictRafId);
          dictRafId = requestAnimationFrame(tickDictAudio);
        }).catch(() => {
          dictIsPlaying = false;
          syncDictAudioVisuals();
          showToast("🎧 Em hãy chạm nút ▶ Nghe câu để bật âm thanh trên thiết bị nhé!", "fun");
        });
      } else {
        if (dictRafId) cancelAnimationFrame(dictRafId);
        dictRafId = requestAnimationFrame(tickDictAudio);
      }
    }

    if (el.dictationSegmentAudio) {
      el.dictationSegmentAudio.addEventListener("loadedmetadata", () => {
        if (dictPendingSeek !== null) {
          try {
            el.dictationSegmentAudio.currentTime = dictPendingSeek;
            el.dictationSegmentAudio.playbackRate = dictSpeed;
          } catch (_) {}
          dictPendingSeek = null;
        }
      });
      el.dictationSegmentAudio.addEventListener("pause", () => {
        if (dictIsPlaying) {
          dictIsPlaying = false;
          if (dictRafId) {
            cancelAnimationFrame(dictRafId);
            dictRafId = null;
          }
          syncDictAudioVisuals();
        }
      });
    }

    if (el.dictFullAudioPlayer) {
      el.dictFullAudioPlayer.addEventListener("play", () => {
        if (dictIsPlaying) stopDictationAudio();
      });
    }

    function renderDictationBlanks(tokens, revealedArr, shakeUnsolved) {
      if (!el.dictationBlanksGrid) return;
      const revealedSet = new Set(revealedArr || []);
      el.dictationBlanksGrid.innerHTML = tokens
        .map((tok, idx) => {
          const isSolved = revealedSet.has(idx);
          const shakeCls = !isSolved && shakeUnsolved ? " is-shake" : "";
          const inner = isSolved
            ? `<span class="dict-slot-num">✓</span><span>${escapeHtml(tok.display)}</span>`
            : `<span class="dict-slot-num">${idx + 1}</span><span class="dict-slot-blank-line" aria-hidden="true"></span>`;
          return `
            <span class="dict-slot-wrap">
              ${tok.punctBefore ? `<span class="dict-punct">${escapeHtml(tok.punctBefore)}</span>` : ""}
              <span class="dict-slot${isSolved ? " is-solved" : ""}${shakeCls}" aria-label="${isSolved ? escapeHtml(tok.display) : `Ô trống số ${idx + 1}`}">${inner}</span>
              ${tok.punctAfter ? `<span class="dict-punct">${escapeHtml(tok.punctAfter)}</span>` : ""}
            </span>
          `;
        })
        .join("");
    }

    function renderListeningWorkspace(unitId, keepPosition) {
      const uData = getUnitListeningData(unitId);
      if (!uData || !el.listeningWorkspace) return;
      const unitChanged = dictUnitId !== unitId;
      dictUnitId = unitId;
      if (unitChanged && !keepPosition) {
        dictTrackIdx = 0;
        dictSentIdx = 0;
      }

      // Preload audio URL cleanly
      if (el.dictationSegmentAudio && el.dictationSegmentAudio.dataset.loadedSrc !== uData.audioUrl) {
        el.dictationSegmentAudio.src = uData.audioUrl;
        el.dictationSegmentAudio.dataset.loadedSrc = uData.audioUrl;
        try { el.dictationSegmentAudio.load(); } catch (_) {}
      }
      if (el.dictFullAudioPlayer && el.dictFullAudioPlayer.dataset.loadedSrc !== uData.audioUrl) {
        el.dictFullAudioPlayer.src = uData.audioUrl;
        el.dictFullAudioPlayer.dataset.loadedSrc = uData.audioUrl;
      }

      const overall = computeDictationStats(unitId);
      if (el.dictUnitBadge) el.dictUnitBadge.textContent = `🎧 ${uData.codeLabel} • LISTENING — CHÉP CHÍNH TẢ`;
      if (el.dictTitle) el.dictTitle.textContent = uData.title;
      if (el.dictSubtitle) el.dictSubtitle.textContent = uData.subtitle;
      if (el.dictOverallCount) el.dictOverallCount.textContent = `${overall.completedCount} / ${overall.totalCount} câu`;

      // Render Track Tabs
      if (el.dictationTrackTabs) {
        el.dictationTrackTabs.innerHTML = uData.tracks
          .map((tr, idx) => {
            const doneInTr = tr.sentences.filter((s) => state.dictation[s.id] && state.dictation[s.id].completed).length;
            return `
              <button type="button" class="dict-track-btn${idx === dictTrackIdx ? " active" : ""}" data-track-idx="${idx}" role="tab" aria-selected="${idx === dictTrackIdx}">
                <span>${idx === 0 ? "🎧" : "🎙️"} ${escapeHtml(tr.badge)}: ${escapeHtml(tr.title)}</span>
                <span class="dict-track-done-pill">${doneInTr}/${tr.sentences.length}</span>
              </button>
            `;
          })
          .join("");

        el.dictationTrackTabs.querySelectorAll(".dict-track-btn").forEach((btn) => {
          btn.addEventListener("click", () => {
            stopDictationAudio();
            dictTrackIdx = parseInt(btn.dataset.trackIdx, 10) || 0;
            dictSentIdx = 0;
            renderListeningWorkspace(unitId, true);
          });
        });
      }

      renderActiveDictationSentence(false);
      updatePersonalProfileCard();
    }

    function renderActiveDictationSentence(shakeUnsolved) {
      const ctx = getCurrentDictTrackAndSentence();
      if (!ctx) return;
      const { track, sent } = ctx;
      const tokens = tokenizeDictationTarget(sent.text);
      const totalWords = tokens.length;
      const slot = getDictationSlot(sent.id);
      const solvedCount = slot.revealed.length;
      const isComplete = slot.completed || (totalWords > 0 && solvedCount >= totalWords);
      if (isComplete && !slot.completed) slot.completed = true;

      if (el.dictTrackDesc) el.dictTrackDesc.textContent = track.desc || "";

      const doneInTrack = track.sentences.filter((s) => state.dictation[s.id] && state.dictation[s.id].completed).length;
      if (el.dictTrackProgressText) {
        el.dictTrackProgressText.textContent = `${doneInTrack} / ${track.sentences.length} câu đúng trọn vẹn`;
      }

      // Render Sentence Pills Navigator
      if (el.dictationSentencePills) {
        el.dictationSentencePills.innerHTML = track.sentences
          .map((s, idx) => {
            const st = state.dictation[s.id];
            const isDone = Boolean(st && st.completed);
            const isPartial = !isDone && Boolean(st && Array.isArray(st.revealed) && st.revealed.length > 0);
            const cls =
              "dict-sent-pill" +
              (isDone ? " is-done" : isPartial ? " is-partial" : "") +
              (idx === dictSentIdx ? " is-active" : "");
            return `<button type="button" class="${cls}" data-sent-idx="${idx}" title="Câu ${idx + 1}">${isDone ? "✓ " : ""}${idx + 1}</button>`;
          })
          .join("");

        el.dictationSentencePills.querySelectorAll(".dict-sent-pill").forEach((btn) => {
          btn.addEventListener("click", () => {
            stopDictationAudio();
            dictSentIdx = parseInt(btn.dataset.sentIdx, 10) || 0;
            renderActiveDictationSentence(false);
          });
        });
      }

      if (el.dictationActiveCard) el.dictationActiveCard.classList.toggle("is-complete", isComplete);
      if (el.dictSentenceBadge) el.dictSentenceBadge.textContent = `Câu ${dictSentIdx + 1} / ${track.sentences.length}`;
      if (el.dictBlankCountBadge) el.dictBlankCountBadge.textContent = `📝 ${totalWords} ô trống cần điền`;
      if (el.dictBlankCountInline) el.dictBlankCountInline.textContent = String(totalWords);
      if (el.dictWordMatchBadge) el.dictWordMatchBadge.textContent = `Đúng: ${solvedCount} / ${totalWords} từ`;

      if (el.dictStatusPill) {
        if (isComplete) {
          el.dictStatusPill.className = "status-badge status-correct";
          el.dictStatusPill.textContent = "✓ Hoàn thành";
        } else if (solvedCount > 0 || slot.attempts > 0) {
          el.dictStatusPill.className = "status-badge status-wrong";
          el.dictStatusPill.textContent = `Còn ${totalWords - solvedCount} ô trống`;
        } else {
          el.dictStatusPill.className = "status-badge status-unanswered";
          el.dictStatusPill.textContent = "Chưa làm";
        }
      }

      renderDictationBlanks(tokens, slot.revealed, Boolean(shakeUnsolved));
      if (el.dictationInput) {
        el.dictationInput.value = slot.lastInput || "";
      }

      // Update Feedback Box (NEVER reveals unsolved answers!)
      if (el.dictationFeedbackBox) {
        if (isComplete) {
          el.dictationFeedbackBox.className = "dict-feedback is-complete";
          el.dictationFeedbackBox.innerHTML = `
            <div>🎉 <strong>Chính xác 100%!</strong> Em đã nghe và chép đúng trọn vẹn cả ${totalWords}/${totalWords} từ của câu này!</div>
            ${sent.vi ? `<div class="dict-vi-meaning">🇻🇳 <strong>Nghĩa tiếng Việt:</strong> ${escapeHtml(sent.vi)}</div>` : ""}
          `;
        } else if (slot.attempts > 0) {
          const left = totalWords - solvedCount;
          el.dictationFeedbackBox.className = "dict-feedback is-partial";
          el.dictationFeedbackBox.innerHTML = `
            🎧 Em đã điền đúng <strong>${solvedCount} / ${totalWords} từ</strong> (đã hiện màu xanh ở trên).
            Còn <strong>${left} ô trống</strong> chưa khớp — em bấm <strong>🔁 Replay (Nghe lại)</strong> hoặc bật tốc độ chậm <strong>🐢 0.75x</strong> rồi gõ tiếp nhé!
          `;
        } else {
          el.dictationFeedbackBox.className = "dict-feedback hidden";
          el.dictationFeedbackBox.innerHTML = "";
        }
      }

      // Prev / Next state
      if (el.btnDictPrev) el.btnDictPrev.disabled = dictSentIdx <= 0;
      if (el.btnDictNext) {
        const isLast = dictSentIdx >= track.sentences.length - 1;
        el.btnDictNext.textContent = isLast ? "Chuyển sang bài nghe khác →" : `Câu ${dictSentIdx + 2} tiếp theo →`;
      }

      syncDictAudioVisuals();
    }

    function checkCurrentDictationAnswer() {
      const ctx = getCurrentDictTrackAndSentence();
      if (!ctx) return;
      const { uData, sent } = ctx;
      const rawInput = el.dictationInput ? el.dictationInput.value : "";
      const userWords = tokenizeDictationUser(rawInput, sent.text);
      if (userWords.length === 0) {
        showToast("✍️ Em hãy nghe câu trên rồi gõ nội dung nghe được trước khi bấm Kiểm tra nhé!", "fun");
        if (el.dictationInput) el.dictationInput.focus();
        return;
      }

      const tokens = tokenizeDictationTarget(sent.text);
      const slot = getDictationSlot(sent.id);
      const prevSet = new Set(slot.revealed || []);
      const prevCount = prevSet.size;

      // 1) Align user's full input against ALL target words via LCS
      const fullTargets = tokens.map((tok, origIdx) => ({ tok, origIdx }));
      const matchedFull = lcsMatchIndices(userWords, fullTargets);
      matchedFull.forEach((idx) => prevSet.add(idx));

      // 2) Also support typing ONLY the remaining missing words for quick iterative correction!
      const unsolvedTargets = tokens
        .map((tok, origIdx) => ({ tok, origIdx }))
        .filter((item) => !prevSet.has(item.origIdx));
      if (unsolvedTargets.length > 0 && prevCount > 0 && userWords.length <= unsolvedTargets.length + 2) {
        const matchedMissing = lcsMatchIndices(userWords, unsolvedTargets);
        matchedMissing.forEach((idx) => prevSet.add(idx));
      }

      const nextRevealed = Array.from(prevSet).sort((a, b) => a - b);
      const newlyUnlocked = nextRevealed.length - prevCount;
      const remaining = tokens.length - nextRevealed.length;

      slot.revealed = nextRevealed;
      slot.lastInput = rawInput;
      slot.attempts = (slot.attempts || 0) + 1;
      slot.completed = remaining === 0 && tokens.length > 0;

      saveState({ syncDelayMs: 450 });
      renderListeningWorkspace(uData.unitId, true);
      if (!slot.completed) {
        renderActiveDictationSentence(true);
      }

      if (slot.completed) {
        showToast(`🎉 Xuất sắc! Hoàn thành câu ${dictSentIdx + 1} (${tokens.length}/${tokens.length} từ)!`, "ok");
      } else if (newlyUnlocked > 0) {
        showToast(`✅ Mở khóa thêm +${newlyUnlocked} từ đúng! Còn ${remaining} ô trống nữa nhé!`, "ok");
      } else {
        showToast(`🔁 Chưa khớp thêm ô trống nào — bấm Nghe lại (0.75x) để nghe kỹ hơn nhé!`, "fun");
      }
    }

    // Bind Dictation Studio Buttons
    if (el.btnDictPlay) el.btnDictPlay.addEventListener("click", () => playDictationSegment(false));
    if (el.btnDictReplay) el.btnDictReplay.addEventListener("click", () => playDictationSegment(true));
    if (el.btnDictReplay2) el.btnDictReplay2.addEventListener("click", () => playDictationSegment(true));
    if (el.btnDictCheck) el.btnDictCheck.addEventListener("click", checkCurrentDictationAnswer);

    if (el.btnDictResetOne) {
      el.btnDictResetOne.addEventListener("click", () => {
        const ctx = getCurrentDictTrackAndSentence();
        if (!ctx) return;
        stopDictationAudio();
        state.dictation[ctx.sent.id] = { revealed: [], lastInput: "", completed: false, attempts: 0 };
        saveState({ syncDelayMs: 450 });
        renderListeningWorkspace(ctx.uData.unitId, true);
        if (el.dictationInput) el.dictationInput.focus();
        showToast("↺ Đã xóa trắng câu này để em nghe và chép lại từ đầu!", "ok");
      });
    }

    if (el.dictationInput) {
      el.dictationInput.addEventListener("input", () => {
        const ctx = getCurrentDictTrackAndSentence();
        if (!ctx) return;
        const slot = getDictationSlot(ctx.sent.id);
        slot.lastInput = el.dictationInput.value;
      });
      el.dictationInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          checkCurrentDictationAnswer();
        }
      });
    }

    document.querySelectorAll(".dict-speed-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const spd = parseFloat(btn.dataset.speed || "1") || 1;
        dictSpeed = spd;
        document.querySelectorAll(".dict-speed-btn").forEach((b) => {
          b.classList.toggle("active", b === btn);
        });
        if (el.dictationSegmentAudio) el.dictationSegmentAudio.playbackRate = dictSpeed;
        showToast(`🎚️ Tốc độ đọc: ${spd}x`, "ok");
      });
    });

    if (el.btnToggleFullAudio && el.dictFullAudioWrap) {
      el.btnToggleFullAudio.addEventListener("click", () => {
        const isHidden = el.dictFullAudioWrap.classList.contains("hidden");
        el.dictFullAudioWrap.classList.toggle("hidden", !isHidden);
        el.btnToggleFullAudio.textContent = isHidden ? "🔽 Ẩn trình phát cả bài" : "🎵 Nghe trước cả bài";
      });
    }

    if (el.btnDictPrev) {
      el.btnDictPrev.addEventListener("click", () => {
        if (dictSentIdx <= 0) return;
        stopDictationAudio();
        dictSentIdx--;
        renderActiveDictationSentence(false);
      });
    }

    if (el.btnDictNext) {
      el.btnDictNext.addEventListener("click", () => {
        const ctx = getCurrentDictTrackAndSentence();
        if (!ctx) return;
        stopDictationAudio();
        if (dictSentIdx < ctx.track.sentences.length - 1) {
          dictSentIdx++;
          renderActiveDictationSentence(false);
        } else if (ctx.uData.tracks.length > 1) {
          dictTrackIdx = (dictTrackIdx + 1) % ctx.uData.tracks.length;
          dictSentIdx = 0;
          renderListeningWorkspace(ctx.uData.unitId, true);
        }
      });
    }

    // =========================================================================
    // FULL-SCREEN 10-UNIT HUB ↔ 4-SKILL UNIT DETAIL NAVIGATION (#E5E8CE & #789575)
    // =========================================================================
    let currentHubUnitIdx = 1; // Default focused card: Unit 2
    const themeColorMeta = document.querySelector('meta[name="theme-color"]');

    function applyHubAmbientBackground() {
      const units = Array.isArray(window.UNIT_CAROUSEL_DATA) ? window.UNIT_CAROUSEL_DATA : [];
      const u = units[currentHubUnitIdx] || units[0];
      if (!u) return;
      if (document.body.classList.contains("mode-hub")) {
        document.body.style.backgroundColor = u.themeColor || "#7c0e19";
        if (themeColorMeta && u.themeColor) themeColorMeta.setAttribute("content", u.themeColor);
      }
    }

    function openHubView() {
      stopDictationAudio();
      if (el.dictFullAudioPlayer && !el.dictFullAudioPlayer.paused) {
        try { el.dictFullAudioPlayer.pause(); } catch (_) {}
      }
      activeUnitId = null;
      document.body.classList.remove("mode-unit", "in-unit-2");
      document.body.classList.add("mode-hub");
      if (el.unitHubScreen) el.unitHubScreen.classList.remove("hidden");
      if (el.unitDetailShell) el.unitDetailShell.classList.add("hidden");
      if (el.btnBackToHub) el.btnBackToHub.classList.add("hidden");
      applyHubAmbientBackground();
      window.scrollTo({ top: 0, behavior: "auto" });
    }

    function findUnitMetaById(unitId) {
      const list = Array.isArray(window.UNIT_CAROUSEL_DATA) ? window.UNIT_CAROUSEL_DATA : [];
      return list.find((u) => u.id === unitId) || null;
    }

    // =========================================================================
    // VOCABULARY 2-STAGE LAB ENGINE (FLASHCARDS + MATCHING + CLOZE + PAIRS)
    // =========================================================================
    let vocabActiveUnitId = null;
    let vocabStage = 1; // 1 or 2
    let vocabSub1 = "flashcards"; // 'flashcards' | 'matching' | 'wordlist'
    let vocabSub2 = "cloze"; // 'cloze' | 'confusing'
    let vfcFilter = "all"; // 'all' | 'unmastered' | 'mastered'
    let vfcDeck = [];
    let vfcIndex = 0;
    let vmatchRoundId = 1;
    let vmatchLeftOrder = [];
    let vmatchRightOrder = [];
    let vmatchSelectedLeft = null;
    let vmatchSelectedRight = null;
    let vmatchMatchedIds = new Set();
    let vclozeActiveBlank = null;
    let vocabEventsBound = false;

    function stopVocabSpeech() {
      try {
        if (window.speechSynthesis) window.speechSynthesis.cancel();
      } catch (_) {}
    }

    function speakVocabWord(text, rate) {
      const clean = String(text || "").trim();
      if (!clean) return;
      if (!("speechSynthesis" in window)) {
        showToast("Trình duyệt này chưa hỗ trợ đọc phát âm tự động.", "fun");
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(clean);
        utter.lang = "en-US";
        utter.rate = typeof rate === "number" ? rate : 0.95;
        const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
        const enVoice =
          voices.find((v) => /^en[-_]US/i.test(v.lang) && /Google|Samantha|Jenny|Natural|Aria/i.test(v.name)) ||
          voices.find((v) => /^en[-_](US|GB)/i.test(v.lang)) ||
          voices.find((v) => /^en/i.test(v.lang));
        if (enVoice) utter.voice = enVoice;
        window.speechSynthesis.speak(utter);
      } catch (_) {
        showToast("Không phát được âm thanh trên thiết bị này.", "fun");
      }
    }

    function shuffleCopy(arr) {
      const copy = arr.slice();
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = copy[i];
        copy[i] = copy[j];
        copy[j] = tmp;
      }
      return copy;
    }

    function updateVocabSummaryHeader() {
      const vData = getUnitVocabData(vocabActiveUnitId);
      if (!vData) return;
      const vs = computeVocabStats(vocabActiveUnitId);
      const pctEl = document.getElementById("vocabOverallPct");
      const detailEl = document.getElementById("vocabOverallDetail");
      const s1El = document.getElementById("vStage1Status");
      const s2El = document.getElementById("vStage2Status");
      if (pctEl) pctEl.textContent = `${vs.pct}%`;
      if (detailEl) detailEl.textContent = `${vs.masteredCount}/${vs.totalWords} thẻ • ${vs.roundsDone}/${vs.totalRounds} lượt ghép`;
      if (s1El) s1El.textContent = `Đã thuộc ${vs.masteredCount}/${vs.totalWords} thẻ • Hoàn thành ${vs.roundsDone}/${vs.totalRounds} lượt ghép`;
      if (s2El) s2El.textContent = `Cloze ${vs.clozeCorrect}/${vs.clozeTotal} đúng • Cặp từ dễ nhầm ${vs.confusingCorrect}/${vs.confusingTotal} đúng`;
      updatePersonalProfileCard();
    }

    function rebuildVocabFlashcardDeck(keepCurrentId) {
      const vData = getUnitVocabData(vocabActiveUnitId);
      if (!vData) return;
      const prog = getVocabUnitProgress(vocabActiveUnitId);
      const masteredSet = new Set(prog.masteredIds);
      const allWords = vData.words || [];

      let filtered = allWords;
      if (vfcFilter === "unmastered") {
        filtered = allWords.filter((w) => !masteredSet.has(w.id));
      } else if (vfcFilter === "mastered") {
        filtered = allWords.filter((w) => masteredSet.has(w.id));
      }

      const prevId = keepCurrentId && vfcDeck[vfcIndex] ? vfcDeck[vfcIndex].id : null;
      vfcDeck = filtered.slice();
      if (prevId) {
        const foundIdx = vfcDeck.findIndex((w) => w.id === prevId);
        vfcIndex = foundIdx >= 0 ? foundIdx : 0;
      } else if (vfcIndex >= vfcDeck.length) {
        vfcIndex = Math.max(0, vfcDeck.length - 1);
      }

      document.querySelectorAll("[data-vfc-filter]").forEach((btn) => {
        const f = btn.dataset.vfcFilter;
        btn.classList.toggle("active", f === vfcFilter);
        if (f === "all") btn.textContent = `Tất cả (${allWords.length})`;
        if (f === "unmastered") btn.textContent = `Chưa thuộc (${allWords.length - masteredSet.size})`;
        if (f === "mastered") btn.textContent = `Đã thuộc (${masteredSet.size})`;
      });
    }

    function renderVocabFlashcard() {
      const cardEl = document.getElementById("vfcCard");
      const counterEl = document.getElementById("vfcCounter");
      if (!cardEl) return;

      cardEl.classList.remove("is-flipped");

      if (!vfcDeck.length) {
        if (counterEl) counterEl.textContent = "0 / 0 thẻ";
        const wordEl = document.getElementById("vfcWord");
        const ipaEl = document.getElementById("vfcIpa");
        const numEl = document.getElementById("vfcFrontNum");
        const posEl = document.getElementById("vfcFrontPos");
        const tagEl = document.getElementById("vfcMasteredTag");
        if (numEl) numEl.textContent = "🎉";
        if (posEl) posEl.textContent = vfcFilter === "unmastered" ? "Hoàn tất" : "Trống";
        if (tagEl) tagEl.classList.add("hidden");
        if (wordEl) {
          wordEl.textContent =
            vfcFilter === "unmastered"
              ? "Em đã thuộc hết 30/30 từ!"
              : "Chưa có từ nào trong mục này";
        }
        if (ipaEl) {
          ipaEl.textContent =
            vfcFilter === "unmastered"
              ? "Chuyển sang Ghép cặp nhanh hoặc Giai đoạn 2 nhé!"
              : "Bấm 'Tất cả' để xem lại bộ 30 thẻ.";
        }
        return;
      }

      const item = vfcDeck[vfcIndex];
      const prog = getVocabUnitProgress(vocabActiveUnitId);
      const isMastered = prog.masteredIds.includes(item.id);

      if (counterEl) counterEl.textContent = `Thẻ ${vfcIndex + 1} / ${vfcDeck.length}`;
      const numEl = document.getElementById("vfcFrontNum");
      const posEl = document.getElementById("vfcFrontPos");
      const tagEl = document.getElementById("vfcMasteredTag");
      const wordEl = document.getElementById("vfcWord");
      const ipaEl = document.getElementById("vfcIpa");
      const backWordEl = document.getElementById("vfcBackWord");
      const meaningEl = document.getElementById("vfcMeaning");
      const exEnEl = document.getElementById("vfcExampleEn");
      const exViEl = document.getElementById("vfcExampleVi");

      if (numEl) numEl.textContent = `#${String(item.num).padStart(2, "0")}`;
      if (posEl) posEl.textContent = item.pos;
      if (tagEl) tagEl.classList.toggle("hidden", !isMastered);
      if (wordEl) wordEl.textContent = item.word;
      if (ipaEl) ipaEl.textContent = item.ipa;
      if (backWordEl) backWordEl.textContent = `${item.word} (${item.pos}) ${item.ipa}`;
      if (meaningEl) meaningEl.textContent = item.vi;
      if (exEnEl) exEnEl.textContent = `💡 ${item.exampleEn}`;
      if (exViEl) exViEl.textContent = `→ ${item.exampleVi}`;
    }

    function renderVocabWordTable() {
      const tbody = document.getElementById("vocabFullTableBody");
      const vData = getUnitVocabData(vocabActiveUnitId);
      if (!tbody || !vData) return;

      tbody.innerHTML = (vData.words || [])
        .map(
          (w) => `
          <tr>
            <td><strong>${w.num}</strong></td>
            <td class="vlist-word">${escapeHtml(w.word)}</td>
            <td><span class="vfc-pos-pill">${escapeHtml(w.pos)}</span></td>
            <td class="vlist-ipa">${escapeHtml(w.ipa)}</td>
            <td>${escapeHtml(w.vi)}</td>
            <td><button type="button" class="vmatch-mini-audio" data-speak-word="${escapeHtml(w.word)}" title="Nghe phát âm ${escapeHtml(w.word)}">🔊</button></td>
          </tr>`
        )
        .join("");

      tbody.querySelectorAll("[data-speak-word]").forEach((btn) => {
        btn.addEventListener("click", () => speakVocabWord(btn.dataset.speakWord, 0.95));
      });
    }

    function initVocabMatchingRound(roundId) {
      const vData = getUnitVocabData(vocabActiveUnitId);
      if (!vData) return;
      vmatchRoundId = roundId;
      const roundWords = (vData.words || []).filter((w) => w.round === roundId);
      vmatchLeftOrder = shuffleCopy(roundWords);
      vmatchRightOrder = shuffleCopy(roundWords);
      vmatchSelectedLeft = null;
      vmatchSelectedRight = null;
      vmatchMatchedIds = new Set();
      renderVocabMatchingBoard();
    }

    function renderVocabMatchingBoard() {
      const vData = getUnitVocabData(vocabActiveUnitId);
      if (!vData) return;
      const prog = getVocabUnitProgress(vocabActiveUnitId);

      const tabsEl = document.getElementById("vmatchRoundTabs");
      const descEl = document.getElementById("vmatchRoundDesc");
      const leftEl = document.getElementById("vmatchLeftCol");
      const rightEl = document.getElementById("vmatchRightCol");
      const scoreEl = document.getElementById("vmatchScorePill");
      const clearEl = document.getElementById("vmatchClearBanner");
      if (!tabsEl || !leftEl || !rightEl) return;

      tabsEl.innerHTML = (vData.matchingRounds || [])
        .map((r) => {
          const isDone = prog.completedRounds.includes(r.id);
          const isAct = r.id === vmatchRoundId;
          return `<button type="button" class="vmatch-round-btn ${isAct ? "active" : ""} ${isDone ? "is-done" : ""}" data-vmround="${r.id}">${isDone ? "✅ " : ""}${escapeHtml(r.title)}</button>`;
        })
        .join("");

      tabsEl.querySelectorAll("[data-vmround]").forEach((btn) => {
        btn.addEventListener("click", () => {
          initVocabMatchingRound(parseInt(btn.dataset.vmround, 10));
        });
      });

      const curRound = (vData.matchingRounds || []).find((r) => r.id === vmatchRoundId);
      if (descEl) {
        descEl.textContent = curRound ? `Chủ điểm lượt này: ${curRound.desc}` : "";
      }
      if (scoreEl) {
        scoreEl.textContent = `Đã ghép: ${vmatchMatchedIds.size} / ${vmatchLeftOrder.length}`;
      }

      leftEl.innerHTML = vmatchLeftOrder
        .map((w) => {
          const matched = vmatchMatchedIds.has(w.id);
          const selected = vmatchSelectedLeft === w.id;
          return `
            <button type="button" class="vmatch-item ${matched ? "is-matched" : ""} ${selected ? "is-selected" : ""}" data-vm-left="${w.id}" ${matched ? "disabled" : ""}>
              <span class="vmatch-word-meta">
                <span>${matched ? "✓ " : ""}${escapeHtml(w.word)} <small style="opacity:.7;">(${escapeHtml(w.pos)})</small></span>
                <span class="vmatch-word-sub">${escapeHtml(w.ipa)}</span>
              </span>
              <span class="vmatch-mini-audio" data-vm-audio="${escapeHtml(w.word)}" role="button" tabindex="0" title="Nghe phát âm">🔊</span>
            </button>`;
        })
        .join("");

      rightEl.innerHTML = vmatchRightOrder
        .map((w) => {
          const matched = vmatchMatchedIds.has(w.id);
          const selected = vmatchSelectedRight === w.id;
          return `
            <button type="button" class="vmatch-item ${matched ? "is-matched" : ""} ${selected ? "is-selected" : ""}" data-vm-right="${w.id}" ${matched ? "disabled" : ""}>
              <span>${matched ? "✓ " : ""}${escapeHtml(w.vi)}</span>
            </button>`;
        })
        .join("");

      leftEl.querySelectorAll("[data-vm-audio]").forEach((audioBtn) => {
        audioBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          speakVocabWord(audioBtn.dataset.vmAudio, 0.95);
        });
      });

      leftEl.querySelectorAll("[data-vm-left]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const id = btn.dataset.vmLeft;
          if (vmatchMatchedIds.has(id)) return;
          vmatchSelectedLeft = vmatchSelectedLeft === id ? null : id;
          evaluateVocabMatchPair();
        });
      });

      rightEl.querySelectorAll("[data-vm-right]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const id = btn.dataset.vmRight;
          if (vmatchMatchedIds.has(id)) return;
          vmatchSelectedRight = vmatchSelectedRight === id ? null : id;
          evaluateVocabMatchPair();
        });
      });

      const roundCleared = vmatchLeftOrder.length > 0 && vmatchMatchedIds.size === vmatchLeftOrder.length;
      if (clearEl) {
        if (roundCleared) {
          const totalRounds = (vData.matchingRounds || []).length;
          const hasNext = vmatchRoundId < totalRounds;
          clearEl.classList.remove("hidden");
          clearEl.innerHTML = `
            <span>🎉 Xuất sắc! Em đã ghép đúng trọn vẹn ${vmatchLeftOrder.length}/${vmatchLeftOrder.length} cặp của Lượt ${vmatchRoundId}!</span>
            <button type="button" id="btnVmatchNextAction" class="btn btn-primary btn-sm">
              ${hasNext ? `Sang Lượt ${vmatchRoundId + 1} →` : "🚀 Hoàn tất Giai đoạn 1 — Sang Giai đoạn 2 →"}
            </button>`;
          const nextBtn = document.getElementById("btnVmatchNextAction");
          if (nextBtn) {
            nextBtn.addEventListener("click", () => {
              if (hasNext) {
                initVocabMatchingRound(vmatchRoundId + 1);
              } else {
                setVocabStage(2);
              }
            });
          }
        } else {
          clearEl.classList.add("hidden");
          clearEl.innerHTML = "";
        }
      }
    }

    function evaluateVocabMatchPair() {
      if (!vmatchSelectedLeft || !vmatchSelectedRight) {
        renderVocabMatchingBoard();
        return;
      }

      if (vmatchSelectedLeft === vmatchSelectedRight) {
        const matchedId = vmatchSelectedLeft;
        vmatchMatchedIds.add(matchedId);
        vmatchSelectedLeft = null;
        vmatchSelectedRight = null;

        const vData = getUnitVocabData(vocabActiveUnitId);
        const wordObj = vData && (vData.words || []).find((w) => w.id === matchedId);
        if (wordObj) speakVocabWord(wordObj.word, 1.0);

        if (vmatchMatchedIds.size === vmatchLeftOrder.length) {
          const prog = getVocabUnitProgress(vocabActiveUnitId);
          if (!prog.completedRounds.includes(vmatchRoundId)) {
            prog.completedRounds.push(vmatchRoundId);
          }
          vmatchLeftOrder.forEach((w) => {
            if (!prog.masteredIds.includes(w.id)) prog.masteredIds.push(w.id);
          });
          saveState();
          updateVocabSummaryHeader();
          showToast(`🎉 Hoàn thành Lượt ${vmatchRoundId} ghép cặp!`, "ok");
        }
        renderVocabMatchingBoard();
      } else {
        const leftId = vmatchSelectedLeft;
        const rightId = vmatchSelectedRight;
        renderVocabMatchingBoard();
        const lNode = document.querySelector(`[data-vm-left="${leftId}"]`);
        const rNode = document.querySelector(`[data-vm-right="${rightId}"]`);
        if (lNode) lNode.classList.add("is-wrong");
        if (rNode) rNode.classList.add("is-wrong");
        setTimeout(() => {
          vmatchSelectedLeft = null;
          vmatchSelectedRight = null;
          renderVocabMatchingBoard();
        }, 420);
      }
    }

    function getAllClozeBlanks(vData) {
      const blanks = [];
      ((vData && vData.clozeTest && vData.clozeTest.paragraphs) || []).forEach((p) => {
        p.forEach((seg) => {
          if (seg.type === "blank") blanks.push(seg);
        });
      });
      return blanks;
    }

    function renderVocabCloze() {
      const vData = getUnitVocabData(vocabActiveUnitId);
      if (!vData || !vData.clozeTest) return;
      const prog = getVocabUnitProgress(vocabActiveUnitId);
      const cloze = vData.clozeTest;
      const blanks = getAllClozeBlanks(vData);

      const titleEl = document.getElementById("vclozeTitle");
      const instEl = document.getElementById("vclozeInstruction");
      const bankEl = document.getElementById("vclozeWordBank");
      const passEl = document.getElementById("vclozePassage");
      const pillEl = document.getElementById("vclozeScorePill");
      const resEl = document.getElementById("vclozeResultBanner");
      const expEl = document.getElementById("vclozeExplainList");

      if (titleEl) titleEl.textContent = `📝 ${cloze.title}`;
      if (instEl) instEl.textContent = cloze.instruction;

      const usedWords = new Set(
        Object.values(prog.clozeAnswers || {})
          .filter(Boolean)
          .map((w) => w.toLowerCase())
      );

      if (!vclozeActiveBlank || prog.clozeAnswers[vclozeActiveBlank]) {
        const firstEmpty = blanks.find((b) => !prog.clozeAnswers[b.id]);
        vclozeActiveBlank = firstEmpty ? firstEmpty.id : null;
      }

      if (bankEl) {
        bankEl.innerHTML = (cloze.wordBank || [])
          .map((word) => {
            const isUsed = usedWords.has(word.toLowerCase());
            return `<button type="button" class="vcloze-chip ${isUsed ? "is-used" : ""}" draggable="${isUsed ? "false" : "true"}" data-vcloze-word="${escapeHtml(word)}" ${isUsed ? "disabled" : ""}>${escapeHtml(word)}</button>`;
          })
          .join("");

        bankEl.querySelectorAll("[data-vcloze-word]").forEach((chip) => {
          chip.addEventListener("click", () => {
            const word = chip.dataset.vclozeWord;
            const targetId = vclozeActiveBlank || (blanks.find((b) => !prog.clozeAnswers[b.id]) || {}).id;
            if (!targetId) {
              showToast("Em đã điền đủ tất cả chỗ trống rồi — hãy bấm Kiểm tra nhé!", "fun");
              return;
            }
            prog.clozeAnswers[targetId] = word;
            prog.clozeChecked = false;
            saveState();
            renderVocabCloze();
            updateVocabSummaryHeader();
          });

          chip.addEventListener("dragstart", (e) => {
            if (e.dataTransfer) {
              e.dataTransfer.setData("text/plain", chip.dataset.vclozeWord || "");
              e.dataTransfer.effectAllowed = "move";
            }
          });
        });
      }

      let blankCounter = 0;
      if (passEl) {
        passEl.innerHTML = (cloze.paragraphs || [])
          .map((para) => {
            const inner = para
              .map((seg) => {
                if (seg.type === "text") return escapeHtml(seg.value);
                blankCounter++;
                const val = prog.clozeAnswers[seg.id] || "";
                const isAct = vclozeActiveBlank === seg.id;
                let stateCls = val ? "is-filled" : "";
                if (prog.clozeChecked) {
                  stateCls =
                    val.toLowerCase() === seg.answer.toLowerCase() ? "is-correct" : "is-wrong";
                }
                const label = val ? val : `(${blankCounter}) ______`;
                return `<button type="button" class="vcloze-blank ${stateCls} ${isAct && !prog.clozeChecked ? "is-active" : ""}" data-vcloze-blank="${seg.id}" title="${escapeHtml(seg.hint || "")}">${escapeHtml(label)}</button>`;
              })
              .join("");
            return `<p>${inner}</p>`;
          })
          .join("");

        passEl.querySelectorAll("[data-vcloze-blank]").forEach((slot) => {
          slot.addEventListener("click", () => {
            const bid = slot.dataset.vclozeBlank;
            if (prog.clozeAnswers[bid]) {
              delete prog.clozeAnswers[bid];
              prog.clozeChecked = false;
              vclozeActiveBlank = bid;
              saveState();
              renderVocabCloze();
              updateVocabSummaryHeader();
            } else {
              vclozeActiveBlank = bid;
              renderVocabCloze();
            }
          });

          slot.addEventListener("dragover", (e) => {
            e.preventDefault();
            slot.classList.add("is-dragover");
          });
          slot.addEventListener("dragleave", () => {
            slot.classList.remove("is-dragover");
          });
          slot.addEventListener("drop", (e) => {
            e.preventDefault();
            slot.classList.remove("is-dragover");
            const droppedWord = e.dataTransfer ? e.dataTransfer.getData("text/plain") : "";
            if (!droppedWord) return;
            const bid = slot.dataset.vclozeBlank;
            Object.keys(prog.clozeAnswers).forEach((k) => {
              if ((prog.clozeAnswers[k] || "").toLowerCase() === droppedWord.toLowerCase()) {
                delete prog.clozeAnswers[k];
              }
            });
            prog.clozeAnswers[bid] = droppedWord;
            prog.clozeChecked = false;
            saveState();
            renderVocabCloze();
            updateVocabSummaryHeader();
          });
        });
      }

      const filledCount = blanks.filter((b) => Boolean(prog.clozeAnswers[b.id])).length;
      if (pillEl) {
        if (prog.clozeChecked) {
          const correctCount = blanks.filter(
            (b) => (prog.clozeAnswers[b.id] || "").toLowerCase() === b.answer.toLowerCase()
          ).length;
          pillEl.textContent = `Đúng: ${correctCount} / ${blanks.length}`;
        } else {
          pillEl.textContent = `Đã điền: ${filledCount} / ${blanks.length}`;
        }
      }

      if (resEl && expEl) {
        if (prog.clozeChecked) {
          const correctCount = blanks.filter(
            (b) => (prog.clozeAnswers[b.id] || "").toLowerCase() === b.answer.toLowerCase()
          ).length;
          resEl.classList.remove("hidden", "is-ok", "is-warn");
          if (correctCount === blanks.length) {
            resEl.classList.add("is-ok");
            resEl.textContent = `🎉 Tuyệt vời! Em đã điền chính xác cả ${blanks.length}/${blanks.length} chỗ trống trong bài Field Trip!`;
          } else {
            resEl.classList.add("is-warn");
            resEl.textContent = `📊 Em đúng ${correctCount}/${blanks.length} chỗ trống. Chạm vào các ô màu đỏ để rút từ ra và thử lại, hoặc xem giải thích bên dưới nhé!`;
          }
          expEl.classList.remove("hidden");
          expEl.innerHTML = blanks
            .map((b, i) => {
              const userVal = prog.clozeAnswers[b.id] || "(trống)";
              const ok = userVal.toLowerCase() === b.answer.toLowerCase();
              return `
                <div class="vcloze-explain-item ${ok ? "is-ok" : "is-wrong"}">
                  <div><strong>Chỗ trống (${i + 1}):</strong> ${ok ? "✅ " + escapeHtml(b.answer) : `❌ Em chọn "${escapeHtml(userVal)}" → Gợi ý: ${escapeHtml(b.hint)}`}</div>
                  ${ok ? `<div style="margin-top:3px;color:var(--ink-secondary);">${escapeHtml(b.explanation)}</div>` : ""}
                </div>`;
            })
            .join("");
        } else {
          resEl.classList.add("hidden");
          expEl.classList.add("hidden");
        }
      }
    }

    function renderVocabConfusingQuiz() {
      const vData = getUnitVocabData(vocabActiveUnitId);
      if (!vData) return;
      const prog = getVocabUnitProgress(vocabActiveUnitId);
      const listEl = document.getElementById("vconfQuizList");
      const scoreEl = document.getElementById("vconfScorePill");
      if (!listEl) return;

      const items = vData.confusingQuiz || [];
      let correctCount = 0;
      items.forEach((q) => {
        if (prog.confusingAnswers[q.id] === q.answer) correctCount++;
      });
      if (scoreEl) scoreEl.textContent = `Đúng: ${correctCount} / ${items.length}`;

      listEl.innerHTML = items
        .map((q, idx) => {
          const picked = prog.confusingAnswers[q.id] || "";
          const isAnswered = Boolean(picked);
          const isRight = picked === q.answer;
          const optsHtml = (q.options || [])
            .map((opt) => {
              let cls = "";
              if (isAnswered) {
                if (opt === q.answer) cls = "is-correct";
                else if (opt === picked) cls = "is-wrong";
              }
              return `<button type="button" class="vconf-opt-btn ${cls}" data-vconf-q="${q.id}" data-vconf-opt="${escapeHtml(opt)}">${escapeHtml(opt)}</button>`;
            })
            .join("");

          const explainHtml = isAnswered
            ? `<div class="vconf-explain ${isRight ? "" : "is-wrong"}">
                <strong>${isRight ? "✅ Chính xác!" : `❌ Chưa đúng — Đáp án đúng là "${escapeHtml(q.answer)}".`}</strong>
                ${escapeHtml(q.explanation)}
              </div>`
            : "";

          return `
            <article class="vconf-card">
              <div class="vconf-card-head">
                <span class="vconf-num">Câu ${idx + 1} / ${items.length}</span>
                <span class="vconf-pair-tag">⚖️ ${escapeHtml(q.pairLabel)}</span>
              </div>
              <div class="vconf-sentence">${escapeHtml(q.sentence)}</div>
              <div class="vconf-options">${optsHtml}</div>
              ${explainHtml}
            </article>`;
        })
        .join("");

      listEl.querySelectorAll("[data-vconf-q]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const qid = btn.dataset.vconfQ;
          const opt = btn.dataset.vconfOpt;
          prog.confusingAnswers[qid] = opt;
          saveState();
          renderVocabConfusingQuiz();
          updateVocabSummaryHeader();
        });
      });
    }

    function setVocabStage(stageNum) {
      vocabStage = stageNum === 2 ? 2 : 1;
      const p1 = document.getElementById("vocabStage1Panel");
      const p2 = document.getElementById("vocabStage2Panel");
      const b1 = document.getElementById("btnVocabStage1");
      const b2 = document.getElementById("btnVocabStage2");

      if (p1) p1.classList.toggle("hidden", vocabStage !== 1);
      if (p2) p2.classList.toggle("hidden", vocabStage !== 2);
      if (b1) {
        b1.classList.toggle("active", vocabStage === 1);
        b1.setAttribute("aria-selected", String(vocabStage === 1));
      }
      if (b2) {
        b2.classList.toggle("active", vocabStage === 2);
        b2.setAttribute("aria-selected", String(vocabStage === 2));
      }

      if (vocabStage === 1) {
        setVocabSub1(vocabSub1);
      } else {
        setVocabSub2(vocabSub2);
      }
    }

    function setVocabSub1(subKey) {
      vocabSub1 = subKey || "flashcards";
      document.querySelectorAll("[data-vsub1]").forEach((btn) => {
        const act = btn.dataset.vsub1 === vocabSub1;
        btn.classList.toggle("active", act);
        btn.setAttribute("aria-selected", String(act));
      });
      const pFc = document.getElementById("vocabFlashcardsPane");
      const pMt = document.getElementById("vocabMatchingPane");
      const pWl = document.getElementById("vocabWordlistPane");
      if (pFc) pFc.classList.toggle("hidden", vocabSub1 !== "flashcards");
      if (pMt) pMt.classList.toggle("hidden", vocabSub1 !== "matching");
      if (pWl) pWl.classList.toggle("hidden", vocabSub1 !== "wordlist");

      if (vocabSub1 === "flashcards") {
        rebuildVocabFlashcardDeck(true);
        renderVocabFlashcard();
      } else if (vocabSub1 === "matching") {
        if (!vmatchLeftOrder.length) initVocabMatchingRound(vmatchRoundId);
        else renderVocabMatchingBoard();
      } else if (vocabSub1 === "wordlist") {
        renderVocabWordTable();
      }
    }

    function setVocabSub2(subKey) {
      vocabSub2 = subKey || "cloze";
      document.querySelectorAll("[data-vsub2]").forEach((btn) => {
        const act = btn.dataset.vsub2 === vocabSub2;
        btn.classList.toggle("active", act);
        btn.setAttribute("aria-selected", String(act));
      });
      const pCl = document.getElementById("vocabClozePane");
      const pCf = document.getElementById("vocabConfusingPane");
      if (pCl) pCl.classList.toggle("hidden", vocabSub2 !== "cloze");
      if (pCf) pCf.classList.toggle("hidden", vocabSub2 !== "confusing");

      if (vocabSub2 === "cloze") renderVocabCloze();
      else renderVocabConfusingQuiz();
    }

    function bindVocabEventsOnce() {
      if (vocabEventsBound) return;
      vocabEventsBound = true;

      document.querySelectorAll("[data-vstage]").forEach((btn) => {
        btn.addEventListener("click", () => setVocabStage(parseInt(btn.dataset.vstage, 10)));
      });
      document.querySelectorAll("[data-vsub1]").forEach((btn) => {
        btn.addEventListener("click", () => setVocabSub1(btn.dataset.vsub1));
      });
      document.querySelectorAll("[data-vsub2]").forEach((btn) => {
        btn.addEventListener("click", () => setVocabSub2(btn.dataset.vsub2));
      });

      const cardEl = document.getElementById("vfcCard");
      if (cardEl) {
        cardEl.addEventListener("click", () => {
          if (!vfcDeck.length) return;
          cardEl.classList.toggle("is-flipped");
        });
        cardEl.addEventListener("keydown", (e) => {
          if (e.code === "Space" || e.key === "Enter") {
            e.preventDefault();
            if (vfcDeck.length) cardEl.classList.toggle("is-flipped");
          } else if (e.key === "ArrowRight") {
            const n = document.getElementById("btnVfcNext");
            if (n) n.click();
          } else if (e.key === "ArrowLeft") {
            const p = document.getElementById("btnVfcPrev");
            if (p) p.click();
          }
        });
      }

      const speakNow = (rate) => (e) => {
        e.stopPropagation();
        if (vfcDeck[vfcIndex]) speakVocabWord(vfcDeck[vfcIndex].word, rate);
      };
      const btnSpeak = document.getElementById("btnVfcSpeak");
      const btnSpeakSlow = document.getElementById("btnVfcSpeakSlow");
      const btnSpeakBack = document.getElementById("btnVfcSpeakBack");
      if (btnSpeak) btnSpeak.addEventListener("click", speakNow(0.95));
      if (btnSpeakSlow) btnSpeakSlow.addEventListener("click", speakNow(0.7));
      if (btnSpeakBack) btnSpeakBack.addEventListener("click", speakNow(0.95));

      document.querySelectorAll("[data-vfc-filter]").forEach((btn) => {
        btn.addEventListener("click", () => {
          vfcFilter = btn.dataset.vfcFilter || "all";
          vfcIndex = 0;
          rebuildVocabFlashcardDeck(false);
          renderVocabFlashcard();
        });
      });

      const btnShuffle = document.getElementById("btnVfcShuffle");
      if (btnShuffle) {
        btnShuffle.addEventListener("click", () => {
          vfcDeck = shuffleCopy(vfcDeck);
          vfcIndex = 0;
          renderVocabFlashcard();
          showToast("🔀 Đã xáo trộn thứ tự thẻ!", "ok");
        });
      }

      const btnPrev = document.getElementById("btnVfcPrev");
      const btnNext = document.getElementById("btnVfcNext");
      if (btnPrev) {
        btnPrev.addEventListener("click", () => {
          if (!vfcDeck.length) return;
          vfcIndex = (vfcIndex - 1 + vfcDeck.length) % vfcDeck.length;
          renderVocabFlashcard();
        });
      }
      if (btnNext) {
        btnNext.addEventListener("click", () => {
          if (!vfcDeck.length) return;
          vfcIndex = (vfcIndex + 1) % vfcDeck.length;
          renderVocabFlashcard();
        });
      }

      const btnMastered = document.getElementById("btnVfcMastered");
      const btnReview = document.getElementById("btnVfcNeedReview");
      if (btnMastered) {
        btnMastered.addEventListener("click", () => {
          if (!vfcDeck.length) return;
          const item = vfcDeck[vfcIndex];
          const prog = getVocabUnitProgress(vocabActiveUnitId);
          if (!prog.masteredIds.includes(item.id)) prog.masteredIds.push(item.id);
          saveState();
          if (vfcFilter === "unmastered") {
            rebuildVocabFlashcardDeck(false);
          } else {
            rebuildVocabFlashcardDeck(true);
            if (vfcDeck.length > 1) vfcIndex = (vfcIndex + 1) % vfcDeck.length;
          }
          renderVocabFlashcard();
          updateVocabSummaryHeader();
        });
      }
      if (btnReview) {
        btnReview.addEventListener("click", () => {
          if (!vfcDeck.length) return;
          const item = vfcDeck[vfcIndex];
          const prog = getVocabUnitProgress(vocabActiveUnitId);
          prog.masteredIds = prog.masteredIds.filter((id) => id !== item.id);
          saveState();
          rebuildVocabFlashcardDeck(vfcFilter !== "mastered");
          if (vfcDeck.length > 1 && vfcFilter !== "mastered") {
            vfcIndex = (vfcIndex + 1) % vfcDeck.length;
          }
          renderVocabFlashcard();
          updateVocabSummaryHeader();
        });
      }

      const btnGoMatch = document.getElementById("btnGoToMatching");
      if (btnGoMatch) btnGoMatch.addEventListener("click", () => setVocabSub1("matching"));

      const btnResetRound = document.getElementById("btnVmatchResetRound");
      if (btnResetRound) btnResetRound.addEventListener("click", () => initVocabMatchingRound(vmatchRoundId));

      const btnClozeCheck = document.getElementById("btnVclozeCheck");
      if (btnClozeCheck) {
        btnClozeCheck.addEventListener("click", () => {
          const prog = getVocabUnitProgress(vocabActiveUnitId);
          prog.clozeChecked = true;
          saveState();
          renderVocabCloze();
          updateVocabSummaryHeader();
        });
      }
      const btnClozeReset = document.getElementById("btnVclozeReset");
      if (btnClozeReset) {
        btnClozeReset.addEventListener("click", () => {
          const prog = getVocabUnitProgress(vocabActiveUnitId);
          prog.clozeAnswers = {};
          prog.clozeChecked = false;
          vclozeActiveBlank = null;
          saveState();
          renderVocabCloze();
          updateVocabSummaryHeader();
        });
      }
      const btnGoConf = document.getElementById("btnGoToConfusing");
      if (btnGoConf) btnGoConf.addEventListener("click", () => setVocabSub2("confusing"));

      const btnConfReset = document.getElementById("btnVconfReset");
      if (btnConfReset) {
        btnConfReset.addEventListener("click", () => {
          const prog = getVocabUnitProgress(vocabActiveUnitId);
          prog.confusingAnswers = {};
          saveState();
          renderVocabConfusingQuiz();
          updateVocabSummaryHeader();
        });
      }
    }

    function renderVocabWorkspace(unitId) {
      const vData = getUnitVocabData(unitId);
      if (!vData) return;
      bindVocabEventsOnce();

      const switchedUnit = vocabActiveUnitId !== unitId;
      vocabActiveUnitId = unitId;

      const badgeEl = document.getElementById("vocabUnitBadge");
      const titleEl = document.getElementById("vocabTitle");
      const subEl = document.getElementById("vocabSubtitle");
      if (badgeEl) badgeEl.textContent = `📚 ${vData.codeLabel} • TỪ VỰNG — 2 GIAI ĐOẠN`;
      if (titleEl) titleEl.textContent = vData.title;
      if (subEl) subEl.textContent = vData.subtitle;

      if (switchedUnit) {
        vocabStage = 1;
        vocabSub1 = "flashcards";
        vocabSub2 = "cloze";
        vfcFilter = "all";
        vfcIndex = 0;
        vmatchRoundId = 1;
        vmatchLeftOrder = [];
        vmatchRightOrder = [];
      }

      rebuildVocabFlashcardDeck(!switchedUnit);
      setVocabStage(vocabStage);
      updateVocabSummaryHeader();
    }

    function updateUnitSkillBadges(unitId) {
      const setBadge = (node, text) => {
        if (!node) return;
        if (text) {
          node.textContent = text;
          node.classList.remove("hidden");
        } else {
          node.textContent = "";
          node.classList.add("hidden");
        }
      };
      const vData = getUnitVocabData(unitId);
      const vocabCount = vData && Array.isArray(vData.words) ? vData.words.length : 0;
      setBadge(el.skillBadgeVocab, vocabCount > 0 ? `${vocabCount} từ` : "");
      setBadge(el.skillBadgeReading, "");
      const listeningCount = getAllListeningSentences(unitId).length;
      setBadge(el.skillBadgeListening, listeningCount > 0 ? `${listeningCount} câu` : "");
      setBadge(el.skillBadgeGrammar, unitId === "unit-2" ? `${QUESTIONS.length} câu` : "");
    }

    function selectUnitSkill(skillKey) {
      const unit = findUnitMetaById(activeUnitId);
      if (!unit) return;
      if (skillKey !== "listening") {
        stopDictationAudio();
        if (el.dictFullAudioPlayer && !el.dictFullAudioPlayer.paused) {
          try { el.dictFullAudioPlayer.pause(); } catch (_) {}
        }
      }
      if (skillKey !== "vocab") {
        stopVocabSpeech();
      }
      activeUnitSkill = skillKey || "vocab";

      if (el.unitSkillTabs) {
        el.unitSkillTabs.querySelectorAll(".unit-skill-tab").forEach((btn) => {
          const isAct = btn.dataset.skill === activeUnitSkill;
          btn.classList.toggle("active", isAct);
          btn.setAttribute("aria-selected", String(isAct));
        });
      }

      const hasUnit2Grammar = activeUnitId === "unit-2" && activeUnitSkill === "grammar";
      const hasListening = activeUnitSkill === "listening" && Boolean(getUnitListeningData(activeUnitId));
      const hasVocab = activeUnitSkill === "vocab" && Boolean(getUnitVocabData(activeUnitId));

      if (hasUnit2Grammar) {
        document.body.classList.add("in-unit-2");
        if (el.unit2Workspace) el.unit2Workspace.classList.remove("hidden");
        if (el.listeningWorkspace) el.listeningWorkspace.classList.add("hidden");
        if (el.vocabWorkspace) el.vocabWorkspace.classList.add("hidden");
        if (el.unitPlaceholderView) el.unitPlaceholderView.classList.add("hidden");
        setFilter(state.activeFilter || "gerund");
      } else if (hasListening) {
        document.body.classList.remove("in-unit-2");
        if (el.unit2Workspace) el.unit2Workspace.classList.add("hidden");
        if (el.listeningWorkspace) el.listeningWorkspace.classList.remove("hidden");
        if (el.vocabWorkspace) el.vocabWorkspace.classList.add("hidden");
        if (el.unitPlaceholderView) el.unitPlaceholderView.classList.add("hidden");
        renderListeningWorkspace(activeUnitId, false);
      } else if (hasVocab) {
        document.body.classList.remove("in-unit-2");
        if (el.unit2Workspace) el.unit2Workspace.classList.add("hidden");
        if (el.listeningWorkspace) el.listeningWorkspace.classList.add("hidden");
        if (el.vocabWorkspace) el.vocabWorkspace.classList.remove("hidden");
        if (el.unitPlaceholderView) el.unitPlaceholderView.classList.add("hidden");
        renderVocabWorkspace(activeUnitId);
      } else {
        document.body.classList.remove("in-unit-2");
        if (el.unit2Workspace) el.unit2Workspace.classList.add("hidden");
        if (el.listeningWorkspace) el.listeningWorkspace.classList.add("hidden");
        if (el.vocabWorkspace) el.vocabWorkspace.classList.add("hidden");
        if (el.unitPlaceholderView) el.unitPlaceholderView.classList.remove("hidden");

        const sMeta = SKILL_META[activeUnitSkill] || SKILL_META.vocab;
        if (el.placeholderUnitIcon) el.placeholderUnitIcon.textContent = sMeta.icon;
        if (el.placeholderUnitBadge) {
          el.placeholderUnitBadge.textContent = `${unit.codeLabel} • ${sMeta.label.toUpperCase()}`;
        }
        if (el.placeholderUnitTitle) {
          el.placeholderUnitTitle.textContent = `${unit.title} — ${sMeta.label}`;
        }
        if (el.placeholderUnitDesc) {
          el.placeholderUnitDesc.textContent = `${sMeta.desc}. Nội dung mục ${sMeta.label} của ${unit.codeLabel} đang được Thầy Lực chuẩn bị và sẽ tự động đồng bộ ngay khi có đề mới.`;
        }
      }

      updatePersonalProfileCard();
    }

    if (el.unitSkillTabs) {
      el.unitSkillTabs.querySelectorAll(".unit-skill-tab").forEach((btn) => {
        btn.addEventListener("click", () => {
          selectUnitSkill(btn.dataset.skill || "vocab");
        });
      });
    }

    function openUnitView(unitId, preferredSkill) {
      const unit = findUnitMetaById(unitId);
      if (!unit) return;
      activeUnitId = unit.id;
      document.body.classList.remove("mode-hub");
      document.body.classList.add("mode-unit");
      document.body.style.backgroundColor = "";
      if (themeColorMeta) themeColorMeta.setAttribute("content", "#991b1b");

      if (el.unitHubScreen) el.unitHubScreen.classList.add("hidden");
      if (el.unitDetailShell) el.unitDetailShell.classList.remove("hidden");
      if (el.btnBackToHub) el.btnBackToHub.classList.remove("hidden");
      if (el.activeUnitBreadcrumb) {
        el.activeUnitBreadcrumb.textContent = `${unit.codeLabel} • ${unit.title.toUpperCase()}`;
      }

      updateUnitSkillBadges(unit.id);
      const initialSkill = preferredSkill || unit.defaultSkill || "vocab";
      selectUnitSkill(initialSkill);

      window.scrollTo({ top: 0, behavior: "smooth" });
    }

    // =========================================================================
    // 5-UNIT EXPANDING PILL CAROUSEL (FULL-SCREEN DYNAMIC COLOR STAGE!)
    // =========================================================================
    function initUnitCarousel() {
      const units = Array.isArray(window.UNIT_CAROUSEL_DATA) ? window.UNIT_CAROUSEL_DATA : [];
      const stageEl = document.getElementById("unitCarouselSection");
      const navEl = document.getElementById("unitStageNav");
      const trackEl = document.getElementById("unitPillTrack");
      const footerTitle = document.getElementById("unitFooterTitle");
      const footerMeta = document.getElementById("unitFooterMeta");
      const footerDesc = document.getElementById("unitFooterDesc");
      const btnPrev = document.getElementById("btnUnitPrev");
      const btnNext = document.getElementById("btnUnitNext");
      if (!units.length || !stageEl || !navEl || !trackEl) return;

      let activeIdx = units.findIndex((u) => u.ready);
      if (activeIdx < 0) activeIdx = 0;

      navEl.innerHTML = units
        .map(
          (u, i) =>
            `<button type="button" class="unit-nav-tab${i === activeIdx ? " active" : ""}" role="tab" aria-selected="${i === activeIdx}" data-unit-idx="${i}">${escapeHtml(u.codeLabel)}</button>`
        )
        .join("");

      trackEl.innerHTML = units
        .map((u, i) => {
          const isAct = i === activeIdx;
          const mediaHtml = u.coverImage
            ? `<img class="unit-card-cover-img" src="${escapeHtml(u.coverImage)}" alt="${escapeHtml(u.codeLabel + " — " + u.title)}" loading="eager" />`
            : `<div class="unit-card-art" aria-hidden="true">
                 <span class="unit-art-watermark">${escapeHtml(u.number)}</span>
                 <span class="unit-art-ring"></span>
                 <span class="unit-art-emoji">${u.icon}</span>
               </div>`;

          const ctaHtml = u.ready
            ? `<button type="button" class="unit-exp-cta" data-enter-unit="${escapeHtml(u.id)}">Vào làm bài ngay <span aria-hidden="true">→</span></button>`
            : `<button type="button" class="unit-exp-cta is-soon" data-enter-unit="${escapeHtml(u.id)}">Mở ${escapeHtml(u.codeLabel)} <span aria-hidden="true">→</span></button>`;

          return `
            <article class="unit-pill-card${isAct ? " active" : ""}" data-unit-idx="${i}" tabindex="0" role="button" aria-label="${escapeHtml(u.codeLabel + ": " + u.title)}" aria-pressed="${isAct}">
              <div class="unit-card-bg" style="background: ${u.cardArtBg};">${mediaHtml}</div>
              <div class="unit-card-scrim" aria-hidden="true"></div>
              <span class="unit-collapsed-tag"><span class="u-tag-full">${escapeHtml(u.codeLabel)}</span><span class="u-tag-short">${escapeHtml(u.number)}</span></span>
              <div class="unit-expanded-body">
                <span class="unit-exp-eyebrow${u.ready ? " is-ready" : ""}">${escapeHtml(u.codeLabel)} • ${escapeHtml(u.badgeText)}</span>
                <h3 class="unit-exp-title">${escapeHtml(u.title)}</h3>
                <p class="unit-exp-desc">${escapeHtml(u.shortDesc)}</p>
                ${ctaHtml}
              </div>
            </article>
          `;
        })
        .join("");

      const cardNodes = Array.from(trackEl.querySelectorAll(".unit-pill-card"));
      const tabNodes = Array.from(navEl.querySelectorAll(".unit-nav-tab"));

      function setActiveUnit(nextIdx) {
        const len = units.length;
        activeIdx = ((nextIdx % len) + len) % len;
        currentHubUnitIdx = activeIdx;
        const unit = units[activeIdx];

        // Shift ENTIRE page background dynamically just like the reference video!
        applyHubAmbientBackground();

        cardNodes.forEach((node, idx) => {
          const isNow = idx === activeIdx;
          node.classList.toggle("active", isNow);
          node.setAttribute("aria-pressed", String(isNow));
        });

        tabNodes.forEach((tab, idx) => {
          const isNow = idx === activeIdx;
          tab.classList.toggle("active", isNow);
          tab.setAttribute("aria-selected", String(isNow));
        });

        // Smoothly glide active card & nav tab into center on narrow phone screens
        try {
          if (cardNodes[activeIdx] && trackEl.scrollWidth > trackEl.clientWidth + 8) {
            cardNodes[activeIdx].scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
          }
          if (tabNodes[activeIdx] && navEl.scrollWidth > navEl.clientWidth + 8) {
            tabNodes[activeIdx].scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
          }
        } catch (_) {}

        if (footerTitle) footerTitle.textContent = `${unit.codeLabel} — ${unit.title.toUpperCase()}`;
        if (footerMeta) {
          footerMeta.textContent = unit.ready
            ? `GLOBAL SUCCESS 11 • ${QUESTIONS.length} CÂU BÀI TẬP • THẦY LỰC`
            : `GLOBAL SUCCESS 11 • SẮP CẬP NHẬT BÀI TẬP • THẦY LỰC`;
        }
        if (footerDesc) footerDesc.textContent = unit.footerDesc;
      }

      cardNodes.forEach((node, idx) => {
        node.addEventListener("click", (e) => {
          const enterBtn = e.target.closest("[data-enter-unit]");
          if (enterBtn) {
            e.stopPropagation();
            openUnitView(enterBtn.dataset.enterUnit);
            return;
          }
          if (idx !== activeIdx) {
            setActiveUnit(idx);
          } else {
            openUnitView(units[idx].id);
          }
        });

        node.addEventListener("keydown", (e) => {
          if (e.key === "ArrowRight") {
            e.preventDefault();
            setActiveUnit(activeIdx + 1);
            cardNodes[activeIdx].focus();
          } else if (e.key === "ArrowLeft") {
            e.preventDefault();
            setActiveUnit(activeIdx - 1);
            cardNodes[activeIdx].focus();
          } else if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            if (idx !== activeIdx) setActiveUnit(idx);
            else openUnitView(units[idx].id);
          }
        });
      });

      tabNodes.forEach((tab, idx) => {
        tab.addEventListener("click", () => setActiveUnit(idx));
      });

      if (btnPrev) btnPrev.addEventListener("click", () => setActiveUnit(activeIdx - 1));
      if (btnNext) btnNext.addEventListener("click", () => setActiveUnit(activeIdx + 1));

      // Smooth touch swipe left/right on phones
      let touchStartX = null;
      let touchStartY = null;
      trackEl.addEventListener(
        "touchstart",
        (e) => {
          if (!e.touches || e.touches.length !== 1) return;
          touchStartX = e.touches[0].clientX;
          touchStartY = e.touches[0].clientY;
        },
        { passive: true }
      );
      trackEl.addEventListener(
        "touchend",
        (e) => {
          if (touchStartX === null || !e.changedTouches || !e.changedTouches.length) return;
          const dx = e.changedTouches[0].clientX - touchStartX;
          const dy = e.changedTouches[0].clientY - touchStartY;
          touchStartX = null;
          touchStartY = null;
          if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.2) {
            setActiveUnit(dx < 0 ? activeIdx + 1 : activeIdx - 1);
          }
        },
        { passive: true }
      );

      setActiveUnit(activeIdx);
    }

    initUnitCarousel();
    openHubView();

    // Mobile Bottom App Navigation Bar bindings (ONLY inside Unit 2: Back 5 Unit, Part 1, Part 2, Submit)
    document.querySelectorAll(".mnav-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const action = btn.dataset.mnav;
        if (action === "hub") {
          openHubView();
          return;
        }
        document.querySelectorAll(".mnav-btn").forEach((b) => b.classList.remove("mnav-active"));
        btn.classList.add("mnav-active");
        if (action === "gerund") {
          scrollToPart("gerund");
        } else if (action === "modal") {
          scrollToPart("modal");
        } else if (action === "check") {
          checkAllQuestions(false);
        } else if (action === "finish") {
          openCompletionSection();
        }
      });
    });

    function initTetRandomRingMotion() {
      const welcomeEl = document.getElementById("noelWelcomeScreen");
      const svgEl = document.getElementById("tetEmblemSvg");
      if (!welcomeEl || !svgEl) return;
      if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

      const specs = [
        { role: "outer-ring", minDeg: 36, maxDeg: 135, minSec: 6.5, maxSec: 13.5 },
        { role: "pearl-ring", minDeg: 55, maxDeg: 185, minSec: 5.5, maxSec: 11.5 },
        { role: "tet-filigree", minDeg: 45, maxDeg: 160, minSec: 7.0, maxSec: 14.5 },
        { role: "inner-ring", minDeg: 50, maxDeg: 175, minSec: 5.8, maxSec: 12.0 },
        { role: "inner-dash", minDeg: 75, maxDeg: 230, minSec: 4.8, maxSec: 10.0 },
        { role: "inner-mandala", minDeg: 42, maxDeg: 155, minSec: 6.8, maxSec: 13.8 },
        { role: "mai-left", minDeg: 90, maxDeg: 290, minSec: 3.6, maxSec: 7.8 },
        { role: "mai-right", minDeg: 90, maxDeg: 290, minSec: 3.6, maxSec: 7.8 }
      ];
      const easings = [
        "cubic-bezier(0.45, 0.05, 0.55, 0.95)",
        "cubic-bezier(0.37, 0, 0.63, 1)",
        "cubic-bezier(0.42, 0, 0.28, 1)",
        "cubic-bezier(0.25, 0.46, 0.45, 0.94)"
      ];

      document.documentElement.classList.add("tet-rings-js");

      specs.forEach((spec, idx) => {
        const node = svgEl.querySelector(`[data-spin-role="${spec.role}"]`);
        if (!node) return;
        let currentAngle = Math.round((Math.random() - 0.5) * 40);
        let lastDir = idx % 2 === 0 ? 1 : -1;
        node.style.transform = `rotate(${currentAngle}deg)`;

        function scheduleNextTurn(initialDelayMs) {
          setTimeout(() => {
            if (!document.body.contains(welcomeEl) || welcomeEl.classList.contains("hidden")) {
              return;
            }
            // Random direction with higher chance to alternate for organic swirling feel
            const dir = Math.random() < 0.62 ? -lastDir : lastDir;
            lastDir = dir;
            const delta = spec.minDeg + Math.random() * (spec.maxDeg - spec.minDeg);
            const durSec = spec.minSec + Math.random() * (spec.maxSec - spec.minSec);
            const pauseMs = 150 + Math.random() * 650;
            const ease = easings[Math.floor(Math.random() * easings.length)];

            currentAngle += dir * delta;
            node.style.transition = `transform ${durSec.toFixed(2)}s ${ease}`;
            node.style.transform = `rotate(${currentAngle.toFixed(1)}deg)`;

            scheduleNextTurn(Math.round(durSec * 1000 + pauseMs));
          }, initialDelayMs);
        }

        scheduleNextTurn(80 + idx * 110);
      });
    }

    initTetRandomRingMotion();

    window.addEventListener("online", updateOnlineStatus);
    window.addEventListener("offline", updateOnlineStatus);
    updateOnlineStatus();

    // Only switch from no-js fallback to full interactive mode AFTER everything mounts cleanly!
    document.documentElement.classList.remove("no-js");
    document.documentElement.classList.add("js-enabled");
  }

  function safeBoot() {
    try {
      init();
    } catch (err) {
      // Keep pre-rendered HTML exercises visible if a restricted mobile WebView throws an error
      if (typeof console !== "undefined" && console.error) {
        console.error("Init fallback:", err);
      }
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", safeBoot);
  } else {
    safeBoot();
  }
})();
