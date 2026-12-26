/**
 * CỔNG QUẢN TRỊ GIÁO VIÊN — THE GENERATION GAP ENGLISH 11 (THẦY LỰC)
 */
(function () {
  "use strict";

  var DATA = window.APP_DATA;
  var PIN_STORAGE_KEY = "gen_gap_teacher_pin_session_v1";
  var state = {
    pin: "",
    submissions: [],
    rosterStudents: [],
    rosterSummary: { submitted: 0, inProgress: 0, notStarted: 125 },
    questions: serializeBuiltInQuestions(DATA.questions),
    exercisesVersion: 1,
    exercisesUpdatedAt: null,
    hasCustomExercises: false,
    editorFilter: "all",
    storagePath: "",
    tunnelUrl: "",
    serverTime: "",
    refreshTimer: null
  };

  function serializeBuiltInQuestions(list) {
    return (list || []).map(function (q) {
      var traps = [];
      if (Array.isArray(q.commonTraps)) {
        q.commonTraps.forEach(function (t) {
          if (t && t.tip) {
            if (t.patternStr) traps.push({ patternStr: t.patternStr, tip: t.tip });
            else if (t.pattern && t.pattern.source) traps.push({ patternStr: t.pattern.source, tip: t.tip });
          }
        });
      }
      return {
        id: q.id,
        part: q.part,
        number: q.number,
        level: q.level,
        levelLabel: q.levelLabel,
        original: q.original,
        starter: q.starter || null,
        hintAfter: q.hintAfter || null,
        formulaHint: q.formulaHint || "",
        modelAnswer: q.modelAnswer,
        acceptedAnswers: Array.isArray(q.acceptedAnswers) ? q.acceptedAnswers.slice() : [q.modelAnswer],
        explanation: q.explanation || "",
        commonTraps: traps
      };
    });
  }

  var el = {
    loginGate: document.getElementById("loginGate"),
    loginForm: document.getElementById("loginForm"),
    pinInput: document.getElementById("pinInput"),
    loginError: document.getElementById("loginError"),
    teacherApp: document.getElementById("teacherApp"),
    serverStatusPill: document.getElementById("serverStatusPill"),
    autoRefreshCheck: document.getElementById("autoRefreshCheck"),
    btnRefreshNow: document.getElementById("btnRefreshNow"),
    btnLogout: document.getElementById("btnLogout"),
    studentShareUrl: document.getElementById("studentShareUrl"),
    teacherShareUrl: document.getElementById("teacherShareUrl"),
    btnCopyStudentUrl: document.getElementById("btnCopyStudentUrl"),
    btnCopyTeacherUrl: document.getElementById("btnCopyTeacherUrl"),
    btnOpenStudentUrl: document.getElementById("btnOpenStudentUrl"),
    kpiTotalSubs: document.getElementById("kpiTotalSubs"),
    kpiClassCount: document.getElementById("kpiClassCount"),
    kpiAvgFinal: document.getElementById("kpiAvgFinal"),
    kpiAvgFirst: document.getElementById("kpiAvgFirst"),
    kpiHandsomeRate: document.getElementById("kpiHandsomeRate"),
    kpiHandsomeSub: document.getElementById("kpiHandsomeSub"),
    kpiHardestQ: document.getElementById("kpiHardestQ"),
    kpiHardestSub: document.getElementById("kpiHardestSub"),
    tabSubCount: document.getElementById("tabSubCount"),
    tabRosterDone: document.getElementById("tabRosterDone"),
    tabRosterTotal: document.getElementById("tabRosterTotal"),
    rosterCountSubmitted: document.getElementById("rosterCountSubmitted"),
    rosterCountInProgress: document.getElementById("rosterCountInProgress"),
    rosterCountNotStarted: document.getElementById("rosterCountNotStarted"),
    searchRoster: document.getElementById("searchRoster"),
    filterRosterClass: document.getElementById("filterRosterClass"),
    filterRosterStatus: document.getElementById("filterRosterStatus"),
    btnExportRosterCodes: document.getElementById("btnExportRosterCodes"),
    btnExportRosterProgress: document.getElementById("btnExportRosterProgress"),
    rosterTableBody: document.getElementById("rosterTableBody"),
    tabQCount: document.getElementById("tabQCount"),
    editorSyncMeta: document.getElementById("editorSyncMeta"),
    btnOpenAddQ: document.getElementById("btnOpenAddQ"),
    btnResetDefaultQ: document.getElementById("btnResetDefaultQ"),
    qEditorForm: document.getElementById("qEditorForm"),
    qFormTitle: document.getElementById("qFormTitle"),
    qEditIndex: document.getElementById("qEditIndex"),
    qPart: document.getElementById("qPart"),
    qLevel: document.getElementById("qLevel"),
    qOriginal: document.getElementById("qOriginal"),
    qStarter: document.getElementById("qStarter"),
    qHintAfter: document.getElementById("qHintAfter"),
    qModelAnswer: document.getElementById("qModelAnswer"),
    qAcceptedExtra: document.getElementById("qAcceptedExtra"),
    qFormulaHint: document.getElementById("qFormulaHint"),
    qExplanation: document.getElementById("qExplanation"),
    btnCancelQForm: document.getElementById("btnCancelQForm"),
    btnCancelQForm2: document.getElementById("btnCancelQForm2"),
    btnSaveQCloud: document.getElementById("btnSaveQCloud"),
    editorQuestionList: document.getElementById("editorQuestionList"),
    searchStudent: document.getElementById("searchStudent"),
    filterClass: document.getElementById("filterClass"),
    sortOrder: document.getElementById("sortOrder"),
    btnExportCsv: document.getElementById("btnExportCsv"),
    emptySubsBox: document.getElementById("emptySubsBox"),
    tableWrap: document.getElementById("tableWrap"),
    subsTableBody: document.getElementById("subsTableBody"),
    handsomeStatsBars: document.getElementById("handsomeStatsBars"),
    commentsWall: document.getElementById("commentsWall"),
    questionAccuracyList: document.getElementById("questionAccuracyList"),
    storagePathDisplay: document.getElementById("storagePathDisplay"),
    lastSyncTime: document.getElementById("lastSyncTime"),
    changePinForm: document.getElementById("changePinForm"),
    newPinInput: document.getElementById("newPinInput"),
    btnClearAllSubs: document.getElementById("btnClearAllSubs"),
    answerKeyContainer: document.getElementById("answerKeyContainer"),
    detailModal: document.getElementById("detailModal"),
    modalStudentTitle: document.getElementById("modalStudentTitle"),
    modalStudentMeta: document.getElementById("modalStudentMeta"),
    modalBody: document.getElementById("modalBody"),
    btnCloseModal: document.getElementById("btnCloseModal"),
    toastContainer: document.getElementById("toastContainer")
  };

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showToast(msg, variant) {
    var node = document.createElement("div");
    node.className = "toast " + (variant === "ok" ? "toast-ok" : variant === "fun" ? "toast-fun" : "");
    node.textContent = msg;
    el.toastContainer.appendChild(node);
    setTimeout(function () {
      node.style.opacity = "0";
      setTimeout(function () { node.remove(); }, 250);
    }, 3000);
  }

  function copyText(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        showToast(successMsg, "ok");
      }).catch(function () {
        fallbackCopy(text, successMsg);
      });
    } else {
      fallbackCopy(text, successMsg);
    }
  }

  function fallbackCopy(text, successMsg) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      showToast(successMsg, "ok");
    } catch (_) {}
    ta.remove();
  }

  // =========================================================================
  // AUTH & API
  // =========================================================================
  function attemptLogin(pin, silent) {
    fetch("/api/teacher/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin: pin })
    })
      .then(function (r) { return r.json().then(function (d) { return { status: r.status, data: d }; }); })
      .then(function (res) {
        if (res.status === 200 && res.data.ok) {
          state.pin = pin;
          try { sessionStorage.setItem(PIN_STORAGE_KEY, pin); } catch (_) {}
          el.loginError.classList.add("hidden");
          el.loginGate.classList.add("hidden");
          el.teacherApp.classList.remove("hidden");
          updateShareLinks();
          loadCloudExercises(function () {
            renderEditorList();
            renderAnswerKey();
            loadSubmissions(false);
            loadRosterProgress(true);
          });
          startAutoRefresh();
        } else if (!silent) {
          el.loginError.textContent = (res.data && res.data.error) || "Mã PIN không chính xác!";
          el.loginError.classList.remove("hidden");
        }
      })
      .catch(function () {
        if (!silent) {
          el.loginError.textContent = "Không kết nối được máy chủ. Hãy kiểm tra app server đang chạy!";
          el.loginError.classList.remove("hidden");
        }
      });
  }

  function loadCloudExercises(cb) {
    fetch("/api/exercises?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (data && data.ok) {
          state.exercisesVersion = data.version || 1;
          state.exercisesUpdatedAt = data.updatedAt || null;
          state.hasCustomExercises = Boolean(data.hasCustom && Array.isArray(data.questions));
          state.questions = state.hasCustomExercises
            ? serializeBuiltInQuestions(data.questions)
            : serializeBuiltInQuestions(DATA.questions);
        }
        if (cb) cb();
      })
      .catch(function () {
        if (cb) cb();
      });
  }

  function pushQuestionsToCloud(nextList, successMsg) {
    if (el.btnSaveQCloud) {
      el.btnSaveQCloud.disabled = true;
      el.btnSaveQCloud.textContent = "⏳ Đang đồng bộ lên Cloud 24/7...";
    }
    fetch("/api/teacher/exercises", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Teacher-Pin": state.pin
      },
      body: JSON.stringify({ questions: nextList })
    })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
      .then(function (res) {
        if (el.btnSaveQCloud) {
          el.btnSaveQCloud.disabled = false;
          el.btnSaveQCloud.textContent = "🚀 Lưu & Cập nhật ngay cho App Học sinh";
        }
        if (res.ok && res.data && res.data.ok) {
          state.questions = serializeBuiltInQuestions(res.data.questions);
          state.exercisesVersion = res.data.version;
          state.exercisesUpdatedAt = res.data.updatedAt;
          state.hasCustomExercises = true;
          closeQForm();
          renderEditorList();
          renderAnswerKey();
          renderAnalytics();
          showToast(successMsg || "✅ Đã lưu! App của học sinh sẽ tự động cập nhật trong ~15 giây!", "ok");
        } else {
          showToast((res.data && res.data.error) || "Không lưu được danh sách câu hỏi.", "fun");
        }
      })
      .catch(function () {
        if (el.btnSaveQCloud) {
          el.btnSaveQCloud.disabled = false;
          el.btnSaveQCloud.textContent = "🚀 Lưu & Cập nhật ngay cho App Học sinh";
        }
        showToast("Lỗi mạng khi lưu bài tập lên Cloud!", "fun");
      });
  }

  function openQForm(editIdx) {
    el.qEditIndex.value = String(editIdx);
    if (editIdx >= 0 && state.questions[editIdx]) {
      var q = state.questions[editIdx];
      el.qFormTitle.textContent = "✏️ Chỉnh sửa câu hỏi (" + (q.part === "gerund" ? "Gerund Câu " : "Modal Câu ") + q.number + ")";
      el.qPart.value = q.part;
      el.qLevel.value = q.level || "medium";
      el.qOriginal.value = q.original || "";
      el.qStarter.value = q.starter || "";
      el.qHintAfter.value = q.hintAfter || "";
      el.qModelAnswer.value = q.modelAnswer || "";
      var extras = (q.acceptedAnswers || []).filter(function (a) { return a !== q.modelAnswer; });
      el.qAcceptedExtra.value = extras.join("\n");
      el.qFormulaHint.value = q.formulaHint || "";
      el.qExplanation.value = q.explanation || "";
    } else {
      el.qFormTitle.textContent = "➕ Thêm câu hỏi mới (tự động đồng bộ về App Học sinh)";
      el.qPart.value = state.editorFilter === "modal" ? "modal" : "gerund";
      el.qLevel.value = "medium";
      el.qOriginal.value = "";
      el.qStarter.value = "";
      el.qHintAfter.value = "";
      el.qModelAnswer.value = "";
      el.qAcceptedExtra.value = "";
      el.qFormulaHint.value = "";
      el.qExplanation.value = "";
    }
    el.qEditorForm.classList.remove("hidden");
    el.qOriginal.focus();
  }

  function closeQForm() {
    el.qEditorForm.classList.add("hidden");
  }

  function renderEditorList() {
    var qs = state.questions;
    var gCount = qs.filter(function (q) { return q.part === "gerund"; }).length;
    var mCount = qs.filter(function (q) { return q.part === "modal"; }).length;
    if (el.tabQCount) el.tabQCount.textContent = String(qs.length);
    if (el.editorSyncMeta) {
      el.editorSyncMeta.textContent =
        "Hiện có " + qs.length + " câu (" + gCount + " Gerund + " + mCount + " Modal Verbs)" +
        (state.exercisesUpdatedAt ? (" • Cập nhật Cloud lúc: " + state.exercisesUpdatedAt) : " • Bộ 20 câu chuẩn mặc định");
    }

    var filtered = qs
      .map(function (q, idx) { return { q: q, idx: idx }; })
      .filter(function (item) {
        if (state.editorFilter === "all") return true;
        return item.q.part === state.editorFilter;
      });

    el.editorQuestionList.innerHTML = filtered.map(function (item) {
      var q = item.q;
      var idx = item.idx;
      var partCls = q.part === "gerund" ? "q-num-gerund" : "q-num-modal";
      var label = (q.part === "gerund" ? "Gerund • Câu " : "Modal • Câu ") + q.number;
      var stars = q.level === "easy" ? "★" : q.level === "hard" ? "★★★" : "★★";
      var hintHtml = q.hintAfter ? ' <span class="hint-after-badge" style="font-size:0.78rem;">(' + esc(q.hintAfter) + ')</span>' : "";
      var starterHtml = q.starter ? '<div style="font-size:0.8rem;color:var(--retro-dark);font-weight:700;">Đầu câu: → ' + esc(q.starter) + ' ...</div>' : "";

      return '<div class="editor-q-card">' +
        '<div class="editor-q-main">' +
          '<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:6px;">' +
            '<span class="q-num ' + partCls + '">' + label + '</span>' +
            '<span class="level-badge level-' + esc(q.level) + '">' + esc(q.levelLabel) + ' ' + stars + '</span>' +
          '</div>' +
          '<div style="font-weight:700;font-size:0.92rem;margin-bottom:4px;">' + esc(q.original) + hintHtml + '</div>' +
          starterHtml +
          '<div style="color:var(--ok-main);font-weight:700;font-size:0.85rem;margin-top:3px;">✅ ' + esc(q.modelAnswer) + '</div>' +
          '<div style="color:var(--ink-muted);font-size:0.8rem;margin-top:2px;">' + esc(q.explanation || "") + '</div>' +
        '</div>' +
        '<div class="editor-q-actions">' +
          '<button type="button" class="btn btn-ghost btn-sm btn-eq-edit" data-idx="' + idx + '">✏️ Sửa</button>' +
          '<button type="button" class="btn btn-ghost btn-sm btn-eq-up" data-idx="' + idx + '" title="Đưa lên">⬆️</button>' +
          '<button type="button" class="btn btn-ghost btn-sm btn-eq-down" data-idx="' + idx + '" title="Đưa xuống">⬇️</button>' +
          '<button type="button" class="btn btn-warning btn-sm btn-eq-del" data-idx="' + idx + '">🗑️</button>' +
        '</div>' +
      '</div>';
    }).join("");

    el.editorQuestionList.querySelectorAll(".btn-eq-edit").forEach(function (b) {
      b.addEventListener("click", function () { openQForm(parseInt(b.dataset.idx, 10)); });
    });
    el.editorQuestionList.querySelectorAll(".btn-eq-up").forEach(function (b) {
      b.addEventListener("click", function () {
        var i = parseInt(b.dataset.idx, 10);
        if (i <= 0) return;
        var copy = state.questions.slice();
        var tmp = copy[i - 1]; copy[i - 1] = copy[i]; copy[i] = tmp;
        pushQuestionsToCloud(copy, "✅ Đã đổi thứ tự & đồng bộ cho App Học sinh!");
      });
    });
    el.editorQuestionList.querySelectorAll(".btn-eq-down").forEach(function (b) {
      b.addEventListener("click", function () {
        var i = parseInt(b.dataset.idx, 10);
        if (i >= state.questions.length - 1) return;
        var copy = state.questions.slice();
        var tmp = copy[i + 1]; copy[i + 1] = copy[i]; copy[i] = tmp;
        pushQuestionsToCloud(copy, "✅ Đã đổi thứ tự & đồng bộ cho App Học sinh!");
      });
    });
    el.editorQuestionList.querySelectorAll(".btn-eq-del").forEach(function (b) {
      b.addEventListener("click", function () {
        var i = parseInt(b.dataset.idx, 10);
        if (state.questions.length <= 1) {
          showToast("Cần giữ lại ít nhất 1 câu hỏi trong đề!", "fun");
          return;
        }
        if (!window.confirm("Thầy chắc chắn muốn xóa câu này và cập nhật ngay cho App Học sinh?")) return;
        var copy = state.questions.slice();
        copy.splice(i, 1);
        pushQuestionsToCloud(copy, "🗑️ Đã xóa câu hỏi & cập nhật tự động cho App Học sinh!");
      });
    });
  }

  function loadSubmissions(silent) {
    if (!state.pin) return;
    fetch("/api/teacher/submissions", {
      headers: { "X-Teacher-Pin": state.pin }
    })
      .then(function (r) {
        if (r.status === 401) {
          logout();
          throw new Error("Unauthorized");
        }
        return r.json();
      })
      .then(function (data) {
        if (!data || !data.ok) return;
        state.submissions = Array.isArray(data.submissions) ? data.submissions : [];
        state.storagePath = data.storagePath || "";
        state.tunnelUrl = data.tunnelUrl || "";
        state.serverTime = data.serverTime || "";

        el.serverStatusPill.textContent = "🟢 Máy chủ đang hoạt động";
        el.storagePathDisplay.textContent = state.storagePath || "storage/submissions.json";
        el.lastSyncTime.textContent = state.serverTime || new Date().toLocaleString("vi-VN");
        updateShareLinks();
        renderAllDashboard();
        loadRosterProgress(true);
        if (!silent) showToast("Đã đồng bộ dữ liệu mới nhất!", "ok");
      })
      .catch(function () {
        el.serverStatusPill.textContent = "🔴 Mất kết nối máy chủ";
      });
  }

  function loadRosterProgress(silent) {
    if (!state.pin) return;
    fetch("/api/teacher/roster", {
      headers: { "X-Teacher-Pin": state.pin }
    })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (!data || !data.ok) return;
        state.rosterStudents = Array.isArray(data.students) ? data.students : [];
        state.rosterSummary = data.summary || { submitted: 0, inProgress: 0, notStarted: state.rosterStudents.length };
        renderRosterTable();
        if (!silent) showToast("Đã cập nhật tiến trình lớp 11C2!", "ok");
      })
      .catch(function () {});
  }

  function renderRosterTable() {
    if (!el.rosterTableBody) return;
    var allTotal = state.rosterStudents.length || 125;
    var allSubmitted = state.rosterStudents.filter(function (s) { return s.status === "submitted"; }).length;
    if (el.tabRosterDone) el.tabRosterDone.textContent = String(allSubmitted);
    if (el.tabRosterTotal) el.tabRosterTotal.textContent = String(allTotal);

    var clsFilter = el.filterRosterClass ? el.filterRosterClass.value : "all";
    var inClass = state.rosterStudents.filter(function (stu) {
      if (clsFilter !== "all" && stu.className !== clsFilter) return false;
      return true;
    });

    var clsTotal = inClass.length;
    var clsSubmitted = 0;
    var clsInProg = 0;
    var clsIdle = 0;
    inClass.forEach(function (stu) {
      if (stu.status === "submitted") clsSubmitted++;
      else if (stu.status === "in_progress" || stu.status === "started") clsInProg++;
      else clsIdle++;
    });

    if (el.rosterCountSubmitted) el.rosterCountSubmitted.textContent = clsSubmitted + " / " + clsTotal;
    if (el.rosterCountInProgress) el.rosterCountInProgress.textContent = clsInProg + " / " + clsTotal;
    if (el.rosterCountNotStarted) el.rosterCountNotStarted.textContent = clsIdle + " / " + clsTotal;

    var q = (el.searchRoster ? el.searchRoster.value : "").trim().toLowerCase();
    var stFilter = el.filterRosterStatus ? el.filterRosterStatus.value : "all";

    var list = inClass.filter(function (stu) {
      if (stFilter === "submitted" && stu.status !== "submitted") return false;
      if (stFilter === "in_progress" && stu.status !== "in_progress" && stu.status !== "started") return false;
      if (stFilter === "not_started" && stu.status !== "not_started") return false;
      if (q) {
        var hay = (stu.name + " " + stu.code + " " + stu.className + " " + stu.stt).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    if (list.length === 0) {
      el.rosterTableBody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding:22px; color:var(--ink-muted);">Không tìm thấy học sinh phù hợp bộ lọc.</td></tr>';
      return;
    }

    el.rosterTableBody.innerHTML = list.map(function (stu) {
      var stLabel = stu.status === "submitted"
        ? "🟢 Đã nộp"
        : stu.status === "in_progress"
          ? "🔵 Đang làm"
          : stu.status === "started"
            ? "🟡 Đã vào"
            : "⚪ Chưa làm";
      var tot = Number(stu.totalQuestions || 20);
      var chk = Number(stu.checkedCount || 0);
      var pct = tot > 0 ? Math.min(100, Math.round((chk / tot) * 100)) : 0;
      var fs = Number(stu.finalScore || 0);
      var f1 = Number(stu.firstTryScore || 0);
      var hasScore = stu.status === "submitted" || chk > 0;
      var pillCls = fs >= 8 ? "score-hi" : fs >= 5 ? "score-mid" : "score-lo";

      var dDone = Number(stu.dictationCompleted || 0);
      var dTot = Number(stu.dictationTotal || 33);
      var listenBadge = dDone > 0
        ? '<div style="margin-top:4px;font-size:0.72rem;font-weight:700;color:#15803d;">🎧 Listening U5: ' + dDone + '/' + dTot + ' câu</div>'
        : '';

      return '<tr>' +
        '<td><strong>' + stu.stt + '</strong></td>' +
        '<td><button type="button" class="code-copy-pill btn-copy-stu-code" data-code="' + esc(stu.code) + '" title="Bấm để sao chép mã">' + esc(stu.code) + '</button></td>' +
        '<td><strong>' + esc(stu.name) + '</strong><br/><span style="font-size:0.74rem;color:var(--ink-muted);">NS: ' + esc(stu.dob || "") + '</span></td>' +
        '<td>' + esc(stu.className || "11C2") + '</td>' +
        '<td><span class="rstatus-pill rstatus-' + esc(stu.status) + '">' + stLabel + '</span></td>' +
        '<td class="mini-prog-cell">' +
          '<div class="mini-prog-label">' + chk + '/' + tot + ' câu (' + pct + '%)</div>' +
          '<div class="mini-prog-track"><div class="mini-prog-fill" style="width:' + pct + '%;"></div></div>' +
          listenBadge +
        '</td>' +
        '<td>' + (hasScore ? '<span class="score-pill ' + pillCls + '">' + fs.toFixed(1) + '</span>' : '<span style="color:var(--ink-muted);">—</span>') + '</td>' +
        '<td>' + (hasScore ? f1.toFixed(1) : '<span style="color:var(--ink-muted);">—</span>') + '</td>' +
        '<td style="white-space:nowrap;font-size:0.77rem;color:var(--ink-muted);">' + esc(stu.updatedAt || stu.lastLoginAt || "—") + '</td>' +
        '<td><div class="row-actions">' +
          '<button type="button" class="btn btn-ghost btn-sm btn-view-roster" data-code="' + esc(stu.code) + '">👁️ Xem</button>' +
          (stu.status !== "not_started" ? '<button type="button" class="btn btn-warning btn-sm btn-reset-roster" data-code="' + esc(stu.code) + '" title="Xóa tiến trình của HS này">↺</button>' : '') +
        '</div></td>' +
      '</tr>';
    }).join("");

    el.rosterTableBody.querySelectorAll(".btn-copy-stu-code").forEach(function (btn) {
      btn.addEventListener("click", function () {
        copyText(btn.dataset.code, "Đã sao chép mã học sinh: " + btn.dataset.code + " 📋");
      });
    });

    el.rosterTableBody.querySelectorAll(".btn-view-roster").forEach(function (btn) {
      btn.addEventListener("click", function () {
        openRosterStudentModal(btn.dataset.code);
      });
    });

    el.rosterTableBody.querySelectorAll(".btn-reset-roster").forEach(function (btn) {
      btn.addEventListener("click", function () {
        resetStudentProgress(btn.dataset.code);
      });
    });
  }

  function openRosterStudentModal(code) {
    var stu = state.rosterStudents.find(function (s) { return s.code === code; });
    if (!stu) return;
    el.modalStudentTitle.textContent = stu.name + " — Lớp " + stu.className + " (" + stu.code + ")";
    el.modalStudentMeta.textContent =
      "STT: " + stu.stt + " | NS: " + (stu.dob || "—") +
      " | Điểm hiện tại: " + Number(stu.finalScore || 0).toFixed(1) + "/10" +
      " | Lần đầu: " + Number(stu.firstTryScore || 0).toFixed(1) + "/10" +
      " | Cập nhật: " + (stu.updatedAt || stu.lastLoginAt || "Chưa vào học");

    var historyHtml = Array.isArray(stu.history) && stu.history.length
      ? '<div style="margin-top:6px;font-size:0.8rem;"><strong>🕒 Lịch sử gần đây:</strong> ' +
        stu.history.slice(-4).reverse().map(function (h) {
          return esc(h.at) + " (" + (h.status === "submitted" ? "Nộp bài" : (h.checkedCount + "/" + h.total + " câu")) + ", " + Number(h.score || 0).toFixed(1) + "đ)";
        }).join(" • ") + '</div>'
      : "";

    var headerInfo = '<div class="detail-q-row ok">' +
      '<strong>🆔 Mã đăng nhập cá nhân:</strong> <code>' + esc(stu.code) + '</code> • <strong>Số lần truy cập:</strong> ' + Number(stu.loginCount || 0) + '<br/>' +
      '<strong>💖 "Thầy Lực đẹp trai không?":</strong> ' + esc(stu.handsomeLabel || "(Chưa trả lời)") + '<br/>' +
      '<strong>💌 Lời nhắn:</strong> ' + esc(stu.comment || "(Không có)") +
      historyHtml +
    '</div>';

    var detailMap = {};
    if (Array.isArray(stu.details)) {
      stu.details.forEach(function (d) { detailMap[d.id] = d; });
    }

    var rows = state.questions.map(function (q) {
      var d = detailMap[q.id] || {};
      var cls = d.status === "correct" ? "ok" : d.status === "wrong" ? "bad" : "none";
      var badge = d.status === "correct"
        ? (d.everWrong ? "✓ Tự sửa đúng" : "✓ Đúng lần đầu")
        : (d.status === "wrong" ? "✗ Chưa đúng" : "○ Chưa làm");
      var label = (q.part === "gerund" ? "Gerund Câu " : "Modal Câu ") + q.number;
      return '<div class="detail-q-row ' + cls + '">' +
        '<div style="display:flex;justify-content:space-between;gap:8px;font-weight:700;">' +
          '<span>' + label + '</span><span>' + badge + '</span>' +
        '</div>' +
        '<div style="color:var(--ink-muted);font-size:0.8rem;margin:2px 0;">Đề: ' + esc(q.original) + (q.hintAfter ? " (" + esc(q.hintAfter) + ")" : "") + '</div>' +
        '<div><strong>HS viết:</strong> ' + esc(d.answer || "(Để trống)") + '</div>' +
        '<div style="color:var(--ok-main);font-size:0.82rem;"><strong>Đáp án chuẩn:</strong> ' + esc(q.modelAnswer) + '</div>' +
      '</div>';
    }).join("");

    el.modalBody.innerHTML = headerInfo + rows;
    el.detailModal.classList.remove("hidden");
  }

  function resetStudentProgress(code) {
    if (!window.confirm("Thầy muốn xóa tiến trình và bài nộp của mã " + code + " để học sinh làm lại từ đầu?")) return;
    fetch("/api/teacher/progress/" + encodeURIComponent(code), {
      method: "DELETE",
      headers: { "X-Teacher-Pin": state.pin }
    })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (res && res.ok) {
          showToast("↺ Đã đặt lại tiến trình cho mã " + code, "ok");
          loadSubmissions(true);
          loadRosterProgress(true);
        }
      });
  }

  function updateShareLinks() {
    var base = state.tunnelUrl && state.tunnelUrl.indexOf("http") === 0
      ? state.tunnelUrl.replace(/\/+$/, "")
      : window.location.origin;

    var studentLink = base + "/";
    var teacherLink = base + "/teacher";
    el.studentShareUrl.value = studentLink;
    el.teacherShareUrl.value = teacherLink;
    el.btnOpenStudentUrl.href = studentLink;
  }

  function startAutoRefresh() {
    stopAutoRefresh();
    if (el.autoRefreshCheck.checked) {
      state.refreshTimer = setInterval(function () {
        loadSubmissions(true);
      }, 5000);
    }
  }

  function stopAutoRefresh() {
    if (state.refreshTimer) {
      clearInterval(state.refreshTimer);
      state.refreshTimer = null;
    }
  }

  function logout() {
    stopAutoRefresh();
    state.pin = "";
    try { sessionStorage.removeItem(PIN_STORAGE_KEY); } catch (_) {}
    el.teacherApp.classList.add("hidden");
    el.loginGate.classList.remove("hidden");
    el.pinInput.value = "";
  }

  // =========================================================================
  // RENDER DASHBOARD
  // =========================================================================
  function renderAllDashboard() {
    var subs = state.submissions;
    el.tabSubCount.textContent = String(subs.length);
    el.kpiTotalSubs.textContent = String(subs.length);

    // Distinct classes
    var classSet = {};
    subs.forEach(function (s) {
      var cls = (s.studentClass || "Khối 11").trim();
      classSet[cls] = true;
    });
    var classes = Object.keys(classSet).sort();
    el.kpiClassCount.textContent = subs.length
      ? ("Từ " + classes.length + " lớp: " + classes.slice(0, 4).join(", "))
      : "Chưa có bài nộp nào";

    // Rebuild class filter dropdown preserving selection
    var prevClass = el.filterClass.value;
    el.filterClass.innerHTML = '<option value="all">Tất cả các lớp (' + subs.length + ')</option>' +
      classes.map(function (c) {
        return '<option value="' + esc(c) + '">' + esc(c) + '</option>';
      }).join("");
    if (classes.indexOf(prevClass) >= 0) el.filterClass.value = prevClass;

    // Average scores & Handsome rate
    if (subs.length > 0) {
      var sumFinal = 0;
      var sumFirst = 0;
      var handsomeYes = 0;
      subs.forEach(function (s) {
        sumFinal += Number(s.finalScore || 0);
        sumFirst += Number(s.firstTryScore || 0);
        if (s.handsomeId && s.handsomeId !== "opt-tease") handsomeYes++;
      });
      el.kpiAvgFinal.textContent = (sumFinal / subs.length).toFixed(1) + " / 10";
      el.kpiAvgFirst.textContent = "Điểm TB lần đầu: " + (sumFirst / subs.length).toFixed(1) + " / 10";
      var rate = Math.round((handsomeYes / subs.length) * 100);
      el.kpiHandsomeRate.textContent = rate + "%";
      el.kpiHandsomeSub.textContent = handsomeYes + "/" + subs.length + " HS bình chọn đẹp trai 😍";
    } else {
      el.kpiAvgFinal.textContent = "—";
      el.kpiAvgFirst.textContent = "Điểm TB lần đầu: —";
      el.kpiHandsomeRate.textContent = "—";
      el.kpiHandsomeSub.textContent = "Đang chờ bình chọn";
    }

    renderSubmissionsTable();
    renderAnalytics();
  }

  function renderSubmissionsTable() {
    var query = (el.searchStudent.value || "").trim().toLowerCase();
    var clsFilter = el.filterClass.value;
    var sort = el.sortOrder.value;

    var list = state.submissions.filter(function (s) {
      if (clsFilter !== "all" && (s.studentClass || "Khối 11") !== clsFilter) return false;
      if (query && (s.studentName || "").toLowerCase().indexOf(query) === -1) return false;
      return true;
    });

    list.sort(function (a, b) {
      if (sort === "score_desc") return Number(b.finalScore || 0) - Number(a.finalScore || 0);
      if (sort === "score_asc") return Number(a.finalScore || 0) - Number(b.finalScore || 0);
      if (sort === "name_asc") return String(a.studentName || "").localeCompare(String(b.studentName || ""), "vi");
      return String(b.submittedIso || "").localeCompare(String(a.submittedIso || ""));
    });

    if (list.length === 0) {
      el.emptySubsBox.classList.remove("hidden");
      el.tableWrap.classList.add("hidden");
      return;
    }

    el.emptySubsBox.classList.add("hidden");
    el.tableWrap.classList.remove("hidden");

    el.subsTableBody.innerHTML = list.map(function (s, idx) {
      var fs = Number(s.finalScore || 0);
      var f1 = Number(s.firstTryScore || 0);
      var pillCls = fs >= 8 ? "score-hi" : fs >= 5 ? "score-mid" : "score-lo";
      return '<tr>' +
        '<td>' + (idx + 1) + '</td>' +
        '<td><strong>' + esc(s.studentName) + '</strong><br/><span style="font-size:0.75rem;color:var(--ink-muted);">' + esc(s.id) + '</span></td>' +
        '<td>' + esc(s.studentClass || "Khối 11") + '</td>' +
        '<td><span class="score-pill ' + pillCls + '">' + fs.toFixed(1) + '</span></td>' +
        '<td>' + f1.toFixed(1) + '</td>' +
        '<td>' + esc(s.gerundCorrect || 0) + '/10</td>' +
        '<td>' + esc(s.modalCorrect || 0) + '/10</td>' +
        '<td style="max-width:210px;">' + esc(s.handsomeLabel || "—") + '</td>' +
        '<td style="white-space:nowrap;font-size:0.78rem;color:var(--ink-muted);">' + esc(s.submittedAt || "") + '</td>' +
        '<td><div class="row-actions">' +
          '<button type="button" class="btn btn-ghost btn-sm btn-view-detail" data-id="' + esc(s.id) + '">👁️ Chi tiết</button>' +
          '<button type="button" class="btn btn-warning btn-sm btn-del-sub" data-id="' + esc(s.id) + '">🗑️</button>' +
        '</div></td>' +
      '</tr>';
    }).join("");

    el.subsTableBody.querySelectorAll(".btn-view-detail").forEach(function (btn) {
      btn.addEventListener("click", function () {
        openStudentModal(btn.dataset.id);
      });
    });

    el.subsTableBody.querySelectorAll(".btn-del-sub").forEach(function (btn) {
      btn.addEventListener("click", function () {
        deleteSubmission(btn.dataset.id);
      });
    });
  }

  function renderAnalytics() {
    var subs = state.submissions;

    // 1. Handsome Poll Breakdown
    var counts = {};
    DATA.handsomeOptions.forEach(function (o) { counts[o.id] = 0; });
    subs.forEach(function (s) {
      if (s.handsomeId && counts[s.handsomeId] != null) counts[s.handsomeId]++;
    });

    el.handsomeStatsBars.innerHTML = DATA.handsomeOptions.map(function (o) {
      var c = counts[o.id] || 0;
      var pct = subs.length ? Math.round((c / subs.length) * 100) : 0;
      return '<div>' +
        '<div class="poll-row-head"><span>' + o.emoji + ' ' + esc(o.label) + '</span><span>' + c + ' HS (' + pct + '%)</span></div>' +
        '<div class="poll-track"><div class="poll-fill" style="width:' + pct + '%;"></div></div>' +
      '</div>';
    }).join("");

    // 2. Comments Wall
    var withComments = subs.filter(function (s) { return (s.comment || "").trim().length > 0; });
    if (withComments.length === 0) {
      el.commentsWall.innerHTML = '<p class="panel-note">Chưa có lời nhắn nào từ học sinh.</p>';
    } else {
      el.commentsWall.innerHTML = withComments.map(function (s) {
        return '<div class="comment-bubble">' +
          '<div class="comment-bubble-meta">' + esc(s.studentName) + ' (' + esc(s.studentClass) + ') • ' + esc(s.submittedAt) + ' • ' + esc(s.difficultyLabel || "") + '</div>' +
          '<div>' + esc(s.comment) + '</div>' +
        '</div>';
      }).join("");
    }

    // 3. Per-Question First-Try Accuracy
    var hardest = null;
    var accHtml = state.questions.map(function (q) {
      var total = 0;
      var firstOk = 0;
      var finalOk = 0;
      subs.forEach(function (s) {
        if (!Array.isArray(s.details)) return;
        var found = s.details.find(function (d) { return d.id === q.id; });
        if (found) {
          total++;
          if (found.firstTryCorrect === true) firstOk++;
          if (found.status === "correct") finalOk++;
        }
      });
      var pctFirst = total ? Math.round((firstOk / total) * 100) : 0;
      var pctFinal = total ? Math.round((finalOk / total) * 100) : 0;
      var label = (q.part === "gerund" ? "Gerund Câu " : "Modal Câu ") + q.number;

      if (total > 0 && (hardest === null || pctFirst < hardest.pct)) {
        hardest = { label: label, pct: pctFirst, text: q.original };
      }

      var barColor = pctFirst >= 75 ? "var(--ok-main)" : pctFirst >= 45 ? "var(--retro-ochre)" : "var(--err-main)";
      return '<div class="acc-item">' +
        '<div class="acc-head"><span>' + label + ' (' + esc(q.levelLabel) + ')</span><span>Lần đầu: ' + (total ? pctFirst + "%" : "—") + ' • Sau sửa: ' + (total ? pctFinal + "%" : "—") + '</span></div>' +
        '<div class="acc-qtext" title="' + esc(q.original) + '">' + esc(q.original) + '</div>' +
        '<div class="poll-track"><div class="poll-fill" style="width:' + pctFirst + '%; background:' + barColor + ';"></div></div>' +
      '</div>';
    }).join("");

    el.questionAccuracyList.innerHTML = accHtml;

    if (hardest) {
      el.kpiHardestQ.textContent = hardest.label;
      el.kpiHardestSub.textContent = "Chỉ " + hardest.pct + "% HS đúng ngay lần đầu";
    } else {
      el.kpiHardestQ.textContent = "—";
      el.kpiHardestSub.textContent = "Thống kê tự động từ bài nộp";
    }
  }

  function renderAnswerKey() {
    el.answerKeyContainer.innerHTML = state.questions.map(function (q) {
      var label = (q.part === "gerund" ? "Phần 1 • Gerund Câu " : "Phần 2 • Modal Verbs Câu ") + q.number;
      var hint = q.hintAfter ? ' <span class="hint-after-badge" style="font-size:0.78rem;">(' + esc(q.hintAfter) + ')</span>' : "";
      return '<div class="key-item">' +
        '<div><strong>' + label + '</strong> — <em>' + esc(q.levelLabel) + '</em></div>' +
        '<div style="margin-top:4px;">Đề: ' + esc(q.original) + hint + '</div>' +
        '<div class="key-model">✅ Đáp án chuẩn: ' + esc(q.modelAnswer) + '</div>' +
        '<div style="font-size:0.82rem;color:var(--ink-secondary);"><strong>Giải thích:</strong> ' + esc(q.explanation) + '</div>' +
      '</div>';
    }).join("");
  }

  function openStudentModal(subId) {
    var sub = state.submissions.find(function (s) { return s.id === subId; });
    if (!sub) return;
    el.modalStudentTitle.textContent = sub.studentName + " — Lớp " + (sub.studentClass || "Khối 11");
    el.modalStudentMeta.textContent = "Điểm sau sửa: " + Number(sub.finalScore || 0).toFixed(1) + "/10 | Lần đầu: " +
      Number(sub.firstTryScore || 0).toFixed(1) + "/10 | Nộp lúc: " + (sub.submittedAt || "");

    var headerInfo = '<div class="detail-q-row ok">' +
      '<strong>💖 Trả lời "Thầy Lực đẹp trai không?":</strong> ' + esc(sub.handsomeLabel || "—") + '<br/>' +
      '<strong>📊 Cảm nhận đề:</strong> ' + esc(sub.difficultyLabel || "—") + '<br/>' +
      '<strong>💌 Lời nhắn:</strong> ' + esc(sub.comment || "(Không có)") +
    '</div>';

    var detailMap = {};
    if (Array.isArray(sub.details)) {
      sub.details.forEach(function (d) { detailMap[d.id] = d; });
    }

    var rows = state.questions.map(function (q) {
      var d = detailMap[q.id] || {};
      var cls = d.status === "correct" ? "ok" : d.status === "wrong" ? "bad" : "none";
      var badge = d.status === "correct"
        ? (d.everWrong ? "✓ Tự sửa đúng" : "✓ Đúng lần đầu")
        : (d.status === "wrong" ? "✗ Chưa đúng" : "○ Chưa làm");
      var label = (q.part === "gerund" ? "Gerund Câu " : "Modal Câu ") + q.number;
      return '<div class="detail-q-row ' + cls + '">' +
        '<div style="display:flex;justify-content:space-between;gap:8px;font-weight:700;">' +
          '<span>' + label + '</span><span>' + badge + '</span>' +
        '</div>' +
        '<div style="color:var(--ink-muted);font-size:0.8rem;margin:2px 0;">Đề: ' + esc(q.original) + (q.hintAfter ? " (" + esc(q.hintAfter) + ")" : "") + '</div>' +
        '<div><strong>HS viết:</strong> ' + esc(d.answer || "(Để trống)") + '</div>' +
        '<div style="color:var(--ok-main);font-size:0.82rem;"><strong>Đáp án chuẩn:</strong> ' + esc(q.modelAnswer) + '</div>' +
      '</div>';
    }).join("");

    el.modalBody.innerHTML = headerInfo + rows;
    el.detailModal.classList.remove("hidden");
  }

  function deleteSubmission(subId) {
    if (!window.confirm("Thầy có chắc muốn xóa bài nộp mã " + subId + " này không?")) return;
    fetch("/api/teacher/submissions/" + encodeURIComponent(subId), {
      method: "DELETE",
      headers: { "X-Teacher-Pin": state.pin }
    })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (res.ok) {
          showToast("Đã xóa bài nộp " + subId, "ok");
          loadSubmissions(true);
        }
      });
  }

  // =========================================================================
  // EVENTS
  // =========================================================================
  el.loginForm.addEventListener("submit", function (e) {
    e.preventDefault();
    attemptLogin(el.pinInput.value.trim(), false);
  });

  el.btnLogout.addEventListener("click", logout);
  el.btnRefreshNow.addEventListener("click", function () { loadSubmissions(false); });
  el.autoRefreshCheck.addEventListener("change", startAutoRefresh);

  el.btnCopyStudentUrl.addEventListener("click", function () {
    copyText(el.studentShareUrl.value, "Đã sao chép Link gửi Học sinh! Dán vào Zalo lớp ngay nhé 📋");
  });
  el.btnCopyTeacherUrl.addEventListener("click", function () {
    copyText(el.teacherShareUrl.value, "Đã sao chép Link Cổng Giáo Viên! 📋");
  });

  document.querySelectorAll(".teacher-tab").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var target = btn.dataset.tab;
      document.querySelectorAll(".teacher-tab").forEach(function (b) { b.classList.toggle("active", b === btn); });
      ["roster", "submissions", "editor", "analytics", "key"].forEach(function (k) {
        var panel = document.getElementById("tab-" + k);
        if (panel) panel.classList.toggle("hidden", k !== target);
      });
    });
  });

  if (el.btnOpenAddQ) {
    el.btnOpenAddQ.addEventListener("click", function () { openQForm(-1); });
  }
  if (el.btnCancelQForm) el.btnCancelQForm.addEventListener("click", closeQForm);
  if (el.btnCancelQForm2) el.btnCancelQForm2.addEventListener("click", closeQForm);

  document.querySelectorAll("[data-efilter]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      state.editorFilter = btn.dataset.efilter;
      document.querySelectorAll("[data-efilter]").forEach(function (b) { b.classList.toggle("active", b === btn); });
      renderEditorList();
    });
  });

  if (el.qEditorForm) {
    el.qEditorForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var idx = parseInt(el.qEditIndex.value, 10);
      var part = el.qPart.value === "modal" ? "modal" : "gerund";
      var level = el.qLevel.value || "medium";
      var levelLabel = level === "easy" ? "Dễ" : level === "hard" ? "Khó" : "Trung bình";
      var original = el.qOriginal.value.trim();
      var modelAnswer = el.qModelAnswer.value.trim();
      if (!original || !modelAnswer) {
        showToast("Vui lòng nhập đầy đủ Câu gốc và Đáp án chuẩn!", "fun");
        return;
      }

      var extras = el.qAcceptedExtra.value
        .split(/\r?\n/)
        .map(function (s) { return s.trim(); })
        .filter(Boolean);
      var accepted = [modelAnswer];
      extras.forEach(function (ex) {
        if (accepted.indexOf(ex) === -1) accepted.push(ex);
      });

      var copy = state.questions.slice();
      var existing = idx >= 0 && copy[idx] ? copy[idx] : null;
      var qObj = {
        id: existing ? existing.id : ((part === "gerund" ? "g" : "m") + "_" + Date.now()),
        part: part,
        number: existing ? existing.number : 99,
        level: level,
        levelLabel: levelLabel,
        original: original,
        starter: part === "gerund" ? (el.qStarter.value.trim() || null) : null,
        hintAfter: part === "modal" ? (el.qHintAfter.value.trim() || null) : (el.qHintAfter.value.trim() || null),
        formulaHint: el.qFormulaHint.value.trim(),
        modelAnswer: modelAnswer,
        acceptedAnswers: accepted,
        explanation: el.qExplanation.value.trim(),
        commonTraps: existing && Array.isArray(existing.commonTraps) ? existing.commonTraps : []
      };

      if (idx >= 0 && copy[idx]) {
        copy[idx] = qObj;
        pushQuestionsToCloud(copy, "✅ Đã sửa câu hỏi! App học sinh sẽ tự động cập nhật trong ~15 giây!");
      } else {
        copy.push(qObj);
        pushQuestionsToCloud(copy, "🎉 Đã thêm câu hỏi mới! App học sinh sẽ tự động cập nhật trong ~15 giây!");
      }
    });
  }

  if (el.btnResetDefaultQ) {
    el.btnResetDefaultQ.addEventListener("click", function () {
      if (!window.confirm("Thầy muốn khôi phục lại bộ 20 câu Generation Gap mặc định ban đầu? App học sinh cũng sẽ tự động cập nhật lại 20 câu gốc.")) return;
      fetch("/api/teacher/exercises/reset", {
        method: "POST",
        headers: { "X-Teacher-Pin": state.pin }
      })
        .then(function (r) { return r.json(); })
        .then(function (res) {
          if (res && res.ok) {
            state.questions = serializeBuiltInQuestions(DATA.questions);
            state.exercisesVersion = res.version;
            state.exercisesUpdatedAt = res.updatedAt;
            state.hasCustomExercises = false;
            closeQForm();
            renderEditorList();
            renderAnswerKey();
            renderAnalytics();
            showToast("↺ Đã khôi phục bộ 20 câu mặc định & đồng bộ cho học sinh!", "ok");
          }
        });
    });
  }

  el.searchStudent.addEventListener("input", renderSubmissionsTable);
  el.filterClass.addEventListener("change", renderSubmissionsTable);
  el.sortOrder.addEventListener("change", renderSubmissionsTable);

  if (el.searchRoster) el.searchRoster.addEventListener("input", renderRosterTable);
  if (el.filterRosterClass) el.filterRosterClass.addEventListener("change", renderRosterTable);
  if (el.filterRosterStatus) el.filterRosterStatus.addEventListener("change", renderRosterTable);
  if (el.btnExportRosterCodes) {
    el.btnExportRosterCodes.addEventListener("click", function () {
      var cls = el.filterRosterClass ? el.filterRosterClass.value : "all";
      window.location.href = "/api/teacher/roster-codes.csv?pin=" + encodeURIComponent(state.pin) + "&class=" + encodeURIComponent(cls);
    });
  }
  if (el.btnExportRosterProgress) {
    el.btnExportRosterProgress.addEventListener("click", function () {
      var cls = el.filterRosterClass ? el.filterRosterClass.value : "all";
      window.location.href = "/api/teacher/roster-progress.csv?pin=" + encodeURIComponent(state.pin) + "&class=" + encodeURIComponent(cls);
    });
  }

  el.btnExportCsv.addEventListener("click", function () {
    window.location.href = "/api/teacher/export.csv?pin=" + encodeURIComponent(state.pin);
  });

  el.changePinForm.addEventListener("submit", function (e) {
    e.preventDefault();
    var newPin = el.newPinInput.value.trim();
    fetch("/api/teacher/pin", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Teacher-Pin": state.pin },
      body: JSON.stringify({ newPin: newPin })
    })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (res.ok) {
          state.pin = newPin;
          try { sessionStorage.setItem(PIN_STORAGE_KEY, newPin); } catch (_) {}
          el.newPinInput.value = "";
          showToast("Đã đổi mã PIN giáo viên thành công!", "ok");
        } else {
          showToast(res.error || "Không đổi được mã PIN.", "fun");
        }
      });
  });

  el.btnClearAllSubs.addEventListener("click", function () {
    if (!window.confirm("Thầy có CHẮC CHẮN muốn xóa TOÀN BỘ danh sách bài nộp hiện tại không? Hành động này không thể hoàn tác!")) return;
    fetch("/api/teacher/submissions", {
      method: "DELETE",
      headers: { "X-Teacher-Pin": state.pin }
    })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (res.ok) {
          showToast("Đã làm trống toàn bộ kho bài nộp!", "ok");
          loadSubmissions(true);
        }
      });
  });

  el.btnCloseModal.addEventListener("click", function () {
    el.detailModal.classList.add("hidden");
  });
  el.detailModal.addEventListener("click", function (e) {
    if (e.target === el.detailModal) el.detailModal.classList.add("hidden");
  });

  // Auto-login if session PIN exists
  try {
    var savedPin = sessionStorage.getItem(PIN_STORAGE_KEY);
    if (savedPin) attemptLogin(savedPin, true);
  } catch (_) {}
})();
