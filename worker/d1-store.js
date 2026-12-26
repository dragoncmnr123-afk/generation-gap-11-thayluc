import { ROSTER_STUDENTS, INITIAL_NETLIFY_PROGRESS } from "./roster-data.js";

const DEFAULT_PIN = "thayluc11";
const ROSTER_SEED_VERSION = "real_v1";

export function formatVNTime(date = new Date()) {
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      hour12: false,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

function safeJsonParse(raw, fallback) {
  if (!raw || typeof raw !== "string") return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

async function timingSafePinEqual(provided, expected) {
  const encoder = new TextEncoder();
  const [providedHash, expectedHash] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(String(provided || ""))),
    crypto.subtle.digest("SHA-256", encoder.encode(String(expected || ""))),
  ]);
  return crypto.subtle.timingSafeEqual(providedHash, expectedHash);
}

function chunkArray(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) {
    out.push(arr.slice(i, i + size));
  }
  return out;
}

export class D1ClassStore {
  constructor(db, env) {
    this.db = db;
    this.env = env;
  }

  async ensureInitialized() {
    const initialPin =
      typeof this.env?.TEACHER_PIN === "string" && this.env.TEACHER_PIN.trim()
        ? this.env.TEACHER_PIN.trim()
        : DEFAULT_PIN;

    await this.db.batch([
      this.db.prepare(`
        CREATE TABLE IF NOT EXISTS settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        )
      `),
      this.db.prepare(`
        CREATE TABLE IF NOT EXISTS students (
          code TEXT PRIMARY KEY,
          stt INTEGER NOT NULL,
          name TEXT NOT NULL,
          class_name TEXT NOT NULL,
          dob TEXT NOT NULL DEFAULT ''
        )
      `),
      this.db.prepare(`
        CREATE TABLE IF NOT EXISTS student_progress (
          code TEXT PRIMARY KEY,
          status TEXT NOT NULL DEFAULT 'not_started',
          login_count INTEGER NOT NULL DEFAULT 0,
          last_login_at TEXT,
          updated_at TEXT,
          updated_iso TEXT,
          answers_json TEXT,
          dictation_json TEXT,
          vocab_json TEXT,
          dictation_completed INTEGER NOT NULL DEFAULT 0,
          dictation_total INTEGER NOT NULL DEFAULT 33,
          total_questions INTEGER NOT NULL DEFAULT 20,
          checked_count INTEGER NOT NULL DEFAULT 0,
          final_score REAL NOT NULL DEFAULT 0,
          first_try_score REAL NOT NULL DEFAULT 0,
          completed INTEGER NOT NULL DEFAULT 0,
          feedback_json TEXT,
          details_json TEXT,
          history_json TEXT
        )
      `),
      this.db.prepare(`
        CREATE TABLE IF NOT EXISTS submissions (
          id TEXT PRIMARY KEY,
          student_code TEXT NOT NULL DEFAULT '',
          student_name TEXT NOT NULL,
          student_class TEXT NOT NULL DEFAULT 'Khối 11',
          final_score REAL NOT NULL DEFAULT 0,
          first_try_score REAL NOT NULL DEFAULT 0,
          correct_count INTEGER NOT NULL DEFAULT 0,
          first_try_correct_count INTEGER NOT NULL DEFAULT 0,
          gerund_correct INTEGER NOT NULL DEFAULT 0,
          modal_correct INTEGER NOT NULL DEFAULT 0,
          total_questions INTEGER NOT NULL DEFAULT 20,
          handsome_id TEXT NOT NULL DEFAULT '',
          handsome_label TEXT NOT NULL DEFAULT '',
          difficulty_id TEXT NOT NULL DEFAULT '',
          difficulty_label TEXT NOT NULL DEFAULT '',
          comment TEXT NOT NULL DEFAULT '',
          answers_json TEXT,
          details_json TEXT,
          submitted_at TEXT NOT NULL,
          submitted_iso TEXT NOT NULL
        )
      `),
      this.db
        .prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('teacher_pin', ?)")
        .bind(initialPin),
      this.db.prepare(
        "INSERT OR IGNORE INTO settings (key, value) VALUES ('exercises_version', '1')"
      ),
      this.db.prepare(
        "INSERT OR IGNORE INTO settings (key, value) VALUES ('exercises_updated_at', '')"
      ),
    ]);

    const seedVer = await this.#getSetting("roster_seed_version", "");
    if (seedVer !== ROSTER_SEED_VERSION) {
      await this.#seedRosterAndInitialProgress();
    }
  }

  async #seedRosterAndInitialProgress() {
    // Upsert all 125 students in clean batches
    for (const chunk of chunkArray(ROSTER_STUDENTS, 45)) {
      await this.db.batch(
        chunk.map((s) =>
          this.db
            .prepare(
              `INSERT INTO students (code, stt, name, class_name, dob)
               VALUES (?, ?, ?, ?, '')
               ON CONFLICT(code) DO UPDATE SET
                 stt = excluded.stt,
                 name = excluded.name,
                 class_name = excluded.class_name`
            )
            .bind(s.code, s.stt, s.name, s.className)
        )
      );
    }

    // Seed historical Netlify progress without overwriting newer D1 progress
    for (const chunk of chunkArray(INITIAL_NETLIFY_PROGRESS, 30)) {
      await this.db.batch(
        chunk.map((p) => {
          const fbJson = JSON.stringify({
            handsomeLabel: p.handsomeLabel || "",
            comment: p.comment || "",
            submitted: p.status === "submitted",
          });
          const historyJson = p.updatedAt
            ? JSON.stringify([
                {
                  at: p.updatedAt,
                  status: p.status,
                  checkedCount: p.checkedCount,
                  total: p.totalQuestions,
                  score: p.finalScore,
                },
              ])
            : "[]";
          return this.db
            .prepare(
              `INSERT OR IGNORE INTO student_progress (
                code, status, login_count, last_login_at, updated_at, updated_iso,
                answers_json, dictation_json, vocab_json, dictation_completed, dictation_total,
                total_questions, checked_count, final_score, first_try_score,
                completed, feedback_json, details_json, history_json
              ) VALUES (?, ?, 1, ?, ?, NULL, '{}', '{}', '{}', 0, 33, ?, ?, ?, ?, ?, ?, '[]', ?)`
            )
            .bind(
              p.code,
              p.status,
              p.updatedAt,
              p.updatedAt,
              p.totalQuestions,
              p.checkedCount,
              p.finalScore,
              p.firstTryScore,
              p.checkedCount >= p.totalQuestions ? 1 : 0,
              fbJson,
              historyJson
            );
        })
      );
    }

    await this.#setSetting("roster_seed_version", ROSTER_SEED_VERSION);
  }

  async #getSetting(key, fallback = "") {
    const row = await this.db
      .prepare("SELECT value FROM settings WHERE key = ?")
      .bind(key)
      .first();
    return row && row.value != null ? String(row.value) : fallback;
  }

  async #setSetting(key, value) {
    await this.db
      .prepare(
        "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
      )
      .bind(key, String(value))
      .run();
  }

  async verifyTeacherPin(providedPin) {
    const expectedPin = await this.#getSetting(
      "teacher_pin",
      typeof this.env?.TEACHER_PIN === "string" && this.env.TEACHER_PIN.trim()
        ? this.env.TEACHER_PIN.trim()
        : DEFAULT_PIN
    );
    return timingSafePinEqual(providedPin, expectedPin);
  }

  async setTeacherPin(newPin) {
    const cleaned = String(newPin || "").trim();
    if (cleaned.length < 4 || cleaned.length > 64) {
      return { ok: false, error: "Mã PIN phải có từ 4 đến 64 ký tự." };
    }
    await this.#setSetting("teacher_pin", cleaned);
    return { ok: true };
  }

  async getExercisesVersion() {
    const [verStr, updatedAtRaw, rawJson] = await Promise.all([
      this.#getSetting("exercises_version", "1"),
      this.#getSetting("exercises_updated_at", ""),
      this.#getSetting("exercises_json", ""),
    ]);
    return {
      ok: true,
      version: Number(verStr) || 1,
      updatedAt: updatedAtRaw || null,
      hasCustom: rawJson.trim().length > 0,
    };
  }

  async getExercises() {
    const [verStr, updatedAtRaw, rawJson] = await Promise.all([
      this.#getSetting("exercises_version", "1"),
      this.#getSetting("exercises_updated_at", ""),
      this.#getSetting("exercises_json", ""),
    ]);
    const questions = rawJson ? safeJsonParse(rawJson, null) : null;
    const hasCustom = Array.isArray(questions) && questions.length > 0;
    return {
      ok: true,
      version: Number(verStr) || 1,
      updatedAt: updatedAtRaw || null,
      hasCustom,
      questions: hasCustom ? questions : null,
    };
  }

  async saveExercises(questions) {
    if (!Array.isArray(questions) || questions.length === 0) {
      return { ok: false, error: "Danh sách câu hỏi không hợp lệ hoặc trống." };
    }
    const curVer = Number(await this.#getSetting("exercises_version", "1")) || 1;
    const nextVersion = curVer + 1;
    const updatedAt = formatVNTime();
    await this.db.batch([
      this.db
        .prepare(
          "INSERT INTO settings (key, value) VALUES ('exercises_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
        )
        .bind(String(nextVersion)),
      this.db
        .prepare(
          "INSERT INTO settings (key, value) VALUES ('exercises_updated_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
        )
        .bind(updatedAt),
      this.db
        .prepare(
          "INSERT INTO settings (key, value) VALUES ('exercises_json', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
        )
        .bind(JSON.stringify(questions)),
    ]);
    return { ok: true, version: nextVersion, updatedAt, questions };
  }

  async resetExercises() {
    const curVer = Number(await this.#getSetting("exercises_version", "1")) || 1;
    const nextVersion = curVer + 1;
    const updatedAt = formatVNTime();
    await this.db.batch([
      this.db
        .prepare(
          "INSERT INTO settings (key, value) VALUES ('exercises_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
        )
        .bind(String(nextVersion)),
      this.db
        .prepare(
          "INSERT INTO settings (key, value) VALUES ('exercises_updated_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
        )
        .bind(updatedAt),
      this.db.prepare("DELETE FROM settings WHERE key = 'exercises_json'"),
    ]);
    return { ok: true, version: nextVersion, updatedAt };
  }

  async studentLogin(rawCode, silent = false) {
    const code = String(rawCode || "").trim().toUpperCase();
    if (!code) {
      return { ok: false, status: 400, error: "Vui lòng nhập mã học sinh!" };
    }

    const st = await this.db
      .prepare("SELECT code, stt, name, class_name, dob FROM students WHERE code = ?")
      .bind(code)
      .first();
    if (!st) {
      return {
        ok: false,
        status: 404,
        error: "Mã học sinh không tồn tại! Hãy nhập đúng mã lớp 11A3, 11C2 hoặc 11C3.",
      };
    }

    const nowText = formatVNTime();
    const nowIso = new Date().toISOString();

    let prog = await this.db
      .prepare("SELECT * FROM student_progress WHERE code = ?")
      .bind(code)
      .first();

    if (!prog) {
      await this.db
        .prepare(
          `INSERT INTO student_progress (
            code, status, login_count, last_login_at, updated_at, updated_iso,
            answers_json, dictation_json, vocab_json, feedback_json, details_json, history_json
          ) VALUES (?, 'started', 1, ?, ?, ?, '{}', '{}', '{}', '{}', '[]', '[]')`
        )
        .bind(code, nowText, nowText, nowIso)
        .run();
      prog = await this.db
        .prepare("SELECT * FROM student_progress WHERE code = ?")
        .bind(code)
        .first();
    } else if (!silent) {
      const nextCount = Number(prog.login_count || 0) + 1;
      const nextStatus = prog.status === "not_started" ? "started" : prog.status;
      await this.db
        .prepare(
          "UPDATE student_progress SET login_count = ?, last_login_at = ?, status = ? WHERE code = ?"
        )
        .bind(nextCount, nowText, nextStatus, code)
        .run();
      prog = await this.db
        .prepare("SELECT * FROM student_progress WHERE code = ?")
        .bind(code)
        .first();
    }

    return {
      ok: true,
      status: 200,
      student: {
        stt: Number(st.stt),
        code: st.code,
        name: st.name,
        className: st.class_name,
        dob: st.dob || "",
      },
      progress: {
        status: prog.status,
        loginCount: Number(prog.login_count || 1),
        lastLoginAt: prog.last_login_at || nowText,
        updatedAt: prog.updated_at || null,
        answers: safeJsonParse(prog.answers_json, {}),
        dictation: safeJsonParse(prog.dictation_json, {}),
        vocab: safeJsonParse(prog.vocab_json, {}),
        completed: Boolean(prog.completed),
        feedback: safeJsonParse(prog.feedback_json, {}),
        details: safeJsonParse(prog.details_json, []),
        history: safeJsonParse(prog.history_json, []),
      },
    };
  }

  async saveStudentProgress(payload) {
    const code = String(payload?.code || "").trim().toUpperCase();
    if (!code) {
      return { ok: false, status: 400, error: "Thiếu mã học sinh." };
    }

    const st = await this.db
      .prepare("SELECT code FROM students WHERE code = ?")
      .bind(code)
      .first();
    if (!st) {
      return { ok: false, status: 404, error: "Mã học sinh không tồn tại." };
    }

    const nowText = formatVNTime();
    const nowIso = new Date().toISOString();
    const existing = await this.db
      .prepare("SELECT * FROM student_progress WHERE code = ?")
      .bind(code)
      .first();

    const stats = payload.stats || {};
    const dictationStats = payload.dictationStats || {};
    const feedback = payload.feedback || {};
    const checkedCount = Number(stats.checkedCount || 0);
    const totalQuestions = Number(stats.total || 20);
    const finalScore = Number(Number(stats.score || 0).toFixed(1));
    const firstTryScore = Number(Number(stats.firstTryScore || 0).toFixed(1));
    const dictationCompleted = Number(dictationStats.completedCount ?? dictationStats.completed ?? 0);
    const dictationTotal = Number(dictationStats.totalCount ?? dictationStats.total ?? 33);
    const completed = payload.completed ? 1 : 0;

    const vocabPayload =
      payload.vocab && typeof payload.vocab === "object"
        ? payload.vocab
        : safeJsonParse(existing?.vocab_json, {});

    const hasVocabActivity = Object.values(vocabPayload || {}).some(
      (u) =>
        u &&
        ((Array.isArray(u.masteredIds) && u.masteredIds.length > 0) ||
          (Array.isArray(u.completedRounds) && u.completedRounds.length > 0) ||
          (u.clozeAnswers && Object.keys(u.clozeAnswers).length > 0) ||
          (u.confusingAnswers && Object.keys(u.confusingAnswers).length > 0))
    );

    let status = "started";
    if (feedback.submitted || existing?.status === "submitted") {
      status = "submitted";
    } else if (checkedCount > 0 || dictationCompleted > 0 || completed || hasVocabActivity) {
      status = "in_progress";
    }

    const history = safeJsonParse(existing?.history_json, []);
    const lastEntry = history[history.length - 1];
    const shouldAppend =
      !lastEntry ||
      lastEntry.checkedCount !== checkedCount ||
      lastEntry.score !== finalScore ||
      lastEntry.status !== status;
    if (shouldAppend) {
      history.push({
        at: nowText,
        status,
        checkedCount,
        total: totalQuestions,
        score: finalScore,
      });
    }
    const trimmedHistory = history.slice(-20);

    const loginCount = existing ? Number(existing.login_count || 1) : 1;
    const lastLoginAt = existing?.last_login_at || nowText;

    await this.db
      .prepare(
        `INSERT INTO student_progress (
          code, status, login_count, last_login_at, updated_at, updated_iso,
          answers_json, dictation_json, vocab_json, dictation_completed, dictation_total,
          total_questions, checked_count, final_score, first_try_score,
          completed, feedback_json, details_json, history_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(code) DO UPDATE SET
          status = excluded.status,
          updated_at = excluded.updated_at,
          updated_iso = excluded.updated_iso,
          answers_json = excluded.answers_json,
          dictation_json = excluded.dictation_json,
          vocab_json = excluded.vocab_json,
          dictation_completed = excluded.dictation_completed,
          dictation_total = excluded.dictation_total,
          total_questions = excluded.total_questions,
          checked_count = excluded.checked_count,
          final_score = excluded.final_score,
          first_try_score = excluded.first_try_score,
          completed = excluded.completed,
          feedback_json = excluded.feedback_json,
          details_json = excluded.details_json,
          history_json = excluded.history_json`
      )
      .bind(
        code,
        status,
        loginCount,
        lastLoginAt,
        nowText,
        nowIso,
        JSON.stringify(payload.answers || {}),
        JSON.stringify(payload.dictation || {}),
        JSON.stringify(vocabPayload || {}),
        dictationCompleted,
        dictationTotal,
        totalQuestions,
        checkedCount,
        finalScore,
        firstTryScore,
        completed,
        JSON.stringify(feedback),
        JSON.stringify(Array.isArray(payload.details) ? payload.details : []),
        JSON.stringify(trimmedHistory)
      )
      .run();

    return { ok: true, status: 200, savedAt: nowText, history: trimmedHistory };
  }

  async saveSubmission(payload) {
    const studentName = String(payload?.studentName || "").trim();
    if (!studentName) {
      return { ok: false, status: 400, error: "Vui lòng nhập họ và tên học sinh." };
    }

    const studentCode = String(payload?.studentCode || "").trim().toUpperCase();
    const studentClass = String(payload?.studentClass || "Khối 11").trim() || "Khối 11";
    const now = new Date();
    const submittedAt = formatVNTime(now);
    const submittedIso = now.toISOString();

    let id = String(payload?.submissionId || "").trim();
    if (!id || id.length > 64) {
      if (studentCode) {
        const existingSub = await this.db
          .prepare(
            "SELECT id FROM submissions WHERE student_code = ? ORDER BY submitted_iso DESC LIMIT 1"
          )
          .bind(studentCode)
          .first();
        id = existingSub?.id || `SUB-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      } else {
        id = `SUB-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      }
    }

    const finalScore = Number(Number(payload?.finalScore || 0).toFixed(1));
    const firstTryScore = Number(Number(payload?.firstTryScore || 0).toFixed(1));
    const correctCount = Number(payload?.correctCount || 0);
    const firstTryCorrectCount = Number(payload?.firstTryCorrectCount || 0);
    const gerundCorrect = Number(payload?.gerundCorrect || 0);
    const modalCorrect = Number(payload?.modalCorrect || 0);
    const totalQuestions = Number(payload?.totalQuestions || 20);
    const handsomeId = String(payload?.handsomeId || "");
    const handsomeLabel = String(payload?.handsomeLabel || "");
    const difficultyId = String(payload?.difficultyId || "");
    const difficultyLabel = String(payload?.difficultyLabel || "");
    const comment = String(payload?.comment || "");
    const answers = payload?.answers || {};
    const details = Array.isArray(payload?.details) ? payload.details : [];

    const stmts = [
      this.db
        .prepare(
          `INSERT INTO submissions (
            id, student_code, student_name, student_class,
            final_score, first_try_score, correct_count, first_try_correct_count,
            gerund_correct, modal_correct, total_questions,
            handsome_id, handsome_label, difficulty_id, difficulty_label,
            comment, answers_json, details_json, submitted_at, submitted_iso
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            student_code = excluded.student_code,
            student_name = excluded.student_name,
            student_class = excluded.student_class,
            final_score = excluded.final_score,
            first_try_score = excluded.first_try_score,
            correct_count = excluded.correct_count,
            first_try_correct_count = excluded.first_try_correct_count,
            gerund_correct = excluded.gerund_correct,
            modal_correct = excluded.modal_correct,
            total_questions = excluded.total_questions,
            handsome_id = excluded.handsome_id,
            handsome_label = excluded.handsome_label,
            difficulty_id = excluded.difficulty_id,
            difficulty_label = excluded.difficulty_label,
            comment = excluded.comment,
            answers_json = excluded.answers_json,
            details_json = excluded.details_json,
            submitted_at = excluded.submitted_at,
            submitted_iso = excluded.submitted_iso`
        )
        .bind(
          id,
          studentCode,
          studentName,
          studentClass,
          finalScore,
          firstTryScore,
          correctCount,
          firstTryCorrectCount,
          gerundCorrect,
          modalCorrect,
          totalQuestions,
          handsomeId,
          handsomeLabel,
          difficultyId,
          difficultyLabel,
          comment,
          JSON.stringify(answers),
          JSON.stringify(details),
          submittedAt,
          submittedIso
        ),
    ];

    if (studentCode) {
      const existingProg = await this.db
        .prepare("SELECT * FROM student_progress WHERE code = ?")
        .bind(studentCode)
        .first();
      const history = safeJsonParse(existingProg?.history_json, []);
      history.push({
        at: submittedAt,
        status: "submitted",
        checkedCount: totalQuestions,
        total: totalQuestions,
        score: finalScore,
      });
      const feedbackObj = {
        handsomeId,
        handsomeLabel,
        difficultyId,
        difficultyLabel,
        comment,
        submitted: true,
        submittedAt,
        submissionId: id,
        serverSaved: true,
      };
      stmts.push(
        this.db
          .prepare(
            `INSERT INTO student_progress (
              code, status, login_count, last_login_at, updated_at, updated_iso,
              answers_json, dictation_json, vocab_json, dictation_completed, dictation_total,
              total_questions, checked_count, final_score, first_try_score,
              completed, feedback_json, details_json, history_json
            ) VALUES (?, 'submitted', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
            ON CONFLICT(code) DO UPDATE SET
              status = 'submitted',
              updated_at = excluded.updated_at,
              updated_iso = excluded.updated_iso,
              answers_json = excluded.answers_json,
              total_questions = excluded.total_questions,
              checked_count = excluded.checked_count,
              final_score = excluded.final_score,
              first_try_score = excluded.first_try_score,
              completed = 1,
              feedback_json = excluded.feedback_json,
              details_json = excluded.details_json,
              history_json = excluded.history_json`
          )
          .bind(
            studentCode,
            existingProg ? Number(existingProg.login_count || 1) : 1,
            existingProg?.last_login_at || submittedAt,
            submittedAt,
            submittedIso,
            JSON.stringify(answers),
            existingProg?.dictation_json || "{}",
            existingProg?.vocab_json || "{}",
            Number(existingProg?.dictation_completed || 0),
            Number(existingProg?.dictation_total || 33),
            totalQuestions,
            totalQuestions,
            finalScore,
            firstTryScore,
            JSON.stringify(feedbackObj),
            JSON.stringify(details),
            JSON.stringify(history.slice(-20))
          )
      );
    }

    await this.db.batch(stmts);
    return { ok: true, status: 200, id, submittedAt };
  }

  async listSubmissions() {
    const { results } = await this.db
      .prepare("SELECT * FROM submissions ORDER BY submitted_iso DESC")
      .all();
    const submissions = (results || []).map((r) => ({
      id: r.id,
      studentCode: r.student_code || "",
      studentName: r.student_name,
      studentClass: r.student_class || "Khối 11",
      finalScore: Number(r.final_score || 0),
      firstTryScore: Number(r.first_try_score || 0),
      correctCount: Number(r.correct_count || 0),
      firstTryCorrectCount: Number(r.first_try_correct_count || 0),
      gerundCorrect: Number(r.gerund_correct || 0),
      modalCorrect: Number(r.modal_correct || 0),
      totalQuestions: Number(r.total_questions || 20),
      handsomeId: r.handsome_id || "",
      handsomeLabel: r.handsome_label || "",
      difficultyId: r.difficulty_id || "",
      difficultyLabel: r.difficulty_label || "",
      comment: r.comment || "",
      answers: safeJsonParse(r.answers_json, {}),
      details: safeJsonParse(r.details_json, []),
      submittedAt: r.submitted_at,
      submittedIso: r.submitted_iso,
    }));

    return {
      ok: true,
      submissions,
      storagePath: "Cloudflare D1 (SQL) + R2 Media",
      tunnelUrl: "",
      serverTime: formatVNTime(),
    };
  }

  async deleteSubmission(subId) {
    await this.db.prepare("DELETE FROM submissions WHERE id = ?").bind(subId).run();
    return { ok: true };
  }

  async clearAllSubmissions() {
    await this.db.prepare("DELETE FROM submissions").run();
    return { ok: true };
  }

  async getRoster() {
    const { results } = await this.db
      .prepare(
        `SELECT
          s.code, s.stt, s.name, s.class_name, s.dob,
          p.status, p.login_count, p.last_login_at, p.updated_at,
          p.dictation_completed, p.dictation_total,
          p.total_questions, p.checked_count,
          p.final_score, p.first_try_score,
          p.feedback_json, p.details_json, p.history_json
        FROM students s
        LEFT JOIN student_progress p ON s.code = p.code
        ORDER BY s.class_name ASC, s.stt ASC`
      )
      .all();

    let submitted = 0;
    let inProgress = 0;
    let notStarted = 0;

    const students = (results || []).map((r) => {
      const status = r.status || "not_started";
      if (status === "submitted") submitted++;
      else if (status === "in_progress" || status === "started") inProgress++;
      else notStarted++;

      const fb = safeJsonParse(r.feedback_json, {});
      return {
        stt: Number(r.stt),
        code: r.code,
        name: r.name,
        className: r.class_name,
        dob: r.dob || "",
        status,
        loginCount: Number(r.login_count || 0),
        lastLoginAt: r.last_login_at || null,
        updatedAt: r.updated_at || null,
        dictationCompleted: Number(r.dictation_completed || 0),
        dictationTotal: Number(r.dictation_total || 33),
        totalQuestions: Number(r.total_questions || 20),
        checkedCount: Number(r.checked_count || 0),
        finalScore: Number(r.final_score || 0),
        firstTryScore: Number(r.first_try_score || 0),
        handsomeLabel: fb.handsomeLabel || "",
        comment: fb.comment || "",
        details: safeJsonParse(r.details_json, []),
        history: safeJsonParse(r.history_json, []),
      };
    });

    return {
      ok: true,
      students,
      summary: { submitted, inProgress, notStarted },
    };
  }

  async resetStudentProgress(rawCode) {
    const code = String(rawCode || "").trim().toUpperCase();
    await this.db.batch([
      this.db.prepare("DELETE FROM student_progress WHERE code = ?").bind(code),
      this.db.prepare("DELETE FROM submissions WHERE student_code = ?").bind(code),
    ]);
    return { ok: true };
  }

  async importRoster(studentsList) {
    if (!Array.isArray(studentsList) || studentsList.length === 0) {
      return { ok: false, error: "Danh sách học sinh trống hoặc không hợp lệ." };
    }
    const valid = studentsList
      .map((item) => ({
        code: String(item?.code || "").trim().toUpperCase(),
        name: String(item?.name || "").trim(),
        className: String(item?.className || "").trim(),
        stt: Number(item?.stt || 0),
        dob: String(item?.dob || "").trim(),
      }))
      .filter((x) => x.code && x.name && x.className);

    for (const chunk of chunkArray(valid, 45)) {
      await this.db.batch(
        chunk.map((s) =>
          this.db
            .prepare(
              `INSERT INTO students (code, stt, name, class_name, dob)
               VALUES (?, ?, ?, ?, ?)
               ON CONFLICT(code) DO UPDATE SET
                 stt = excluded.stt,
                 name = excluded.name,
                 class_name = excluded.class_name,
                 dob = excluded.dob`
            )
            .bind(s.code, s.stt, s.name, s.className, s.dob)
        )
      );
    }
    return { ok: true, updated: valid.length };
  }
}
