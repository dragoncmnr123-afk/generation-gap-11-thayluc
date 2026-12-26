import { DurableObject } from "cloudflare:workers";
import { ROSTER_STUDENTS, INITIAL_NETLIFY_PROGRESS } from "./roster-data.js";

const DEFAULT_PIN = "thayluc11";
const STORE_INSTANCE_NAME = "english11-main";
const ROSTER_SEED_VERSION = "real_v1";
const MAX_BODY_BYTES = 1_048_576; // 1 MiB cap for bounded JSON payloads

function formatVNTime(date = new Date()) {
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

function csvCell(value) {
  let s = value == null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) {
    s = "'" + s;
  }
  if (/[",\r\n]/.test(s)) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

function buildCsv(headers, rows) {
  const lines = [headers.map(csvCell).join(",")];
  for (const row of rows) {
    lines.push(row.map(csvCell).join(","));
  }
  return "\uFEFF" + lines.join("\r\n");
}

function jsonResponse(data, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}

function csvResponse(content, filename) {
  return new Response(content, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

async function readJsonBody(request) {
  const lenHeader = request.headers.get("content-length");
  if (lenHeader && Number(lenHeader) > MAX_BODY_BYTES) {
    throw Object.assign(new Error("Payload too large"), { status: 413 });
  }
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) {
    throw Object.assign(new Error("Payload too large"), { status: 413 });
  }
  if (!text.trim()) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw Object.assign(new Error("Dữ liệu JSON không hợp lệ"), { status: 400 });
  }
}

export class ClassStore extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx.blockConcurrencyWhile(async () => {
      this.#initSchema();
      this.#seedDefaults();
    });
  }

  #initSchema() {
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS students (
        code TEXT PRIMARY KEY,
        stt INTEGER NOT NULL,
        name TEXT NOT NULL,
        class_name TEXT NOT NULL,
        dob TEXT NOT NULL DEFAULT ''
      );

      CREATE TABLE IF NOT EXISTS student_progress (
        code TEXT PRIMARY KEY,
        status TEXT NOT NULL DEFAULT 'not_started',
        login_count INTEGER NOT NULL DEFAULT 0,
        last_login_at TEXT,
        updated_at TEXT,
        updated_iso TEXT,
        answers_json TEXT,
        dictation_json TEXT,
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
      );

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
      );
    `);
  }

  #seedDefaults() {
    const initialPin =
      typeof this.env?.TEACHER_PIN === "string" && this.env.TEACHER_PIN.trim()
        ? this.env.TEACHER_PIN.trim()
        : DEFAULT_PIN;

    this.ctx.storage.sql.exec(
      "INSERT OR IGNORE INTO settings (key, value) VALUES ('teacher_pin', ?)",
      initialPin
    );
    this.ctx.storage.sql.exec(
      "INSERT OR IGNORE INTO settings (key, value) VALUES ('exercises_version', '1')"
    );
    this.ctx.storage.sql.exec(
      "INSERT OR IGNORE INTO settings (key, value) VALUES ('exercises_updated_at', '')"
    );

    const seedVer = this.#getSetting("roster_seed_version", "");
    if (seedVer !== ROSTER_SEED_VERSION) {
      for (const s of ROSTER_STUDENTS) {
        this.ctx.storage.sql.exec(
          `INSERT INTO students (code, stt, name, class_name, dob)
           VALUES (?, ?, ?, ?, '')
           ON CONFLICT(code) DO UPDATE SET
             stt = excluded.stt,
             name = excluded.name,
             class_name = excluded.class_name`,
          s.code,
          s.stt,
          s.name,
          s.className
        );
      }

      for (const p of INITIAL_NETLIFY_PROGRESS) {
        const existingRows = this.ctx.storage.sql
          .exec("SELECT code, checked_count, answers_json FROM student_progress WHERE code = ?", p.code)
          .toArray();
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

        if (existingRows.length === 0) {
          this.ctx.storage.sql.exec(
            `INSERT INTO student_progress (
              code, status, login_count, last_login_at, updated_at, updated_iso,
              answers_json, dictation_json, dictation_completed, dictation_total,
              total_questions, checked_count, final_score, first_try_score,
              completed, feedback_json, details_json, history_json
            ) VALUES (?, ?, 1, ?, ?, NULL, '{}', '{}', 0, 33, ?, ?, ?, ?, ?, ?, '[]', ?)`,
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
        } else {
          const cur = existingRows[0];
          const curAnswersEmpty = !cur.answers_json || cur.answers_json === "{}";
          if (Number(cur.checked_count || 0) === 0 && curAnswersEmpty && p.checkedCount > 0) {
            this.ctx.storage.sql.exec(
              `UPDATE student_progress
               SET status = ?, updated_at = ?, total_questions = ?, checked_count = ?,
                   final_score = ?, first_try_score = ?, completed = ?,
                   feedback_json = ?, history_json = ?
               WHERE code = ?`,
              p.status,
              p.updatedAt,
              p.totalQuestions,
              p.checkedCount,
              p.finalScore,
              p.firstTryScore,
              p.checkedCount >= p.totalQuestions ? 1 : 0,
              fbJson,
              historyJson,
              p.code
            );
          }
        }
      }

      this.#setSetting("roster_seed_version", ROSTER_SEED_VERSION);
    }
  }

  #getSetting(key, fallback = "") {
    const rows = this.ctx.storage.sql
      .exec("SELECT value FROM settings WHERE key = ?", key)
      .toArray();
    return rows.length > 0 ? String(rows[0].value) : fallback;
  }

  #setSetting(key, value) {
    this.ctx.storage.sql.exec(
      "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      key,
      String(value)
    );
  }

  async verifyTeacherPin(providedPin) {
    const expectedPin = this.#getSetting(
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
    this.#setSetting("teacher_pin", cleaned);
    return { ok: true };
  }

  async getExercisesVersion() {
    const version = Number(this.#getSetting("exercises_version", "1")) || 1;
    const updatedAt = this.#getSetting("exercises_updated_at", "") || null;
    const raw = this.#getSetting("exercises_json", "");
    const hasCustom = raw.trim().length > 0;
    return { ok: true, version, updatedAt, hasCustom };
  }

  async getExercises() {
    const version = Number(this.#getSetting("exercises_version", "1")) || 1;
    const updatedAt = this.#getSetting("exercises_updated_at", "") || null;
    const raw = this.#getSetting("exercises_json", "");
    const questions = raw ? safeJsonParse(raw, null) : null;
    const hasCustom = Array.isArray(questions) && questions.length > 0;
    return {
      ok: true,
      version,
      updatedAt,
      hasCustom,
      questions: hasCustom ? questions : null,
    };
  }

  async saveExercises(questions) {
    if (!Array.isArray(questions) || questions.length === 0) {
      return { ok: false, error: "Danh sách câu hỏi không hợp lệ hoặc trống." };
    }
    const nextVersion = (Number(this.#getSetting("exercises_version", "1")) || 1) + 1;
    const updatedAt = formatVNTime();
    this.#setSetting("exercises_version", String(nextVersion));
    this.#setSetting("exercises_updated_at", updatedAt);
    this.#setSetting("exercises_json", JSON.stringify(questions));
    return { ok: true, version: nextVersion, updatedAt, questions };
  }

  async resetExercises() {
    const nextVersion = (Number(this.#getSetting("exercises_version", "1")) || 1) + 1;
    const updatedAt = formatVNTime();
    this.#setSetting("exercises_version", String(nextVersion));
    this.#setSetting("exercises_updated_at", updatedAt);
    this.ctx.storage.sql.exec("DELETE FROM settings WHERE key = 'exercises_json'");
    return { ok: true, version: nextVersion, updatedAt };
  }

  async studentLogin(rawCode, silent = false) {
    const code = String(rawCode || "").trim().toUpperCase();
    if (!code) {
      return { ok: false, status: 400, error: "Vui lòng nhập mã học sinh!" };
    }

    const studentRows = this.ctx.storage.sql
      .exec("SELECT code, stt, name, class_name, dob FROM students WHERE code = ?", code)
      .toArray();
    if (studentRows.length === 0) {
      return {
        ok: false,
        status: 404,
        error: "Mã học sinh không tồn tại! Hãy nhập đúng mã lớp 11A3, 11C2 hoặc 11C3.",
      };
    }

    const st = studentRows[0];
    const nowText = formatVNTime();
    const nowIso = new Date().toISOString();

    const progRows = this.ctx.storage.sql
      .exec("SELECT * FROM student_progress WHERE code = ?", code)
      .toArray();
    let prog = progRows[0] || null;

    if (!prog) {
      const loginCount = 1;
      this.ctx.storage.sql.exec(
        `INSERT INTO student_progress (
          code, status, login_count, last_login_at, updated_at, updated_iso,
          answers_json, dictation_json, feedback_json, details_json, history_json
        ) VALUES (?, 'started', ?, ?, ?, ?, '{}', '{}', '{}', '[]', '[]')`,
        code,
        loginCount,
        nowText,
        nowText,
        nowIso
      );
      prog = this.ctx.storage.sql
        .exec("SELECT * FROM student_progress WHERE code = ?", code)
        .one();
    } else if (!silent) {
      const nextCount = Number(prog.login_count || 0) + 1;
      const nextStatus = prog.status === "not_started" ? "started" : prog.status;
      this.ctx.storage.sql.exec(
        "UPDATE student_progress SET login_count = ?, last_login_at = ?, status = ? WHERE code = ?",
        nextCount,
        nowText,
        nextStatus,
        code
      );
      prog = this.ctx.storage.sql
        .exec("SELECT * FROM student_progress WHERE code = ?", code)
        .one();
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

    const studentRows = this.ctx.storage.sql
      .exec("SELECT code FROM students WHERE code = ?", code)
      .toArray();
    if (studentRows.length === 0) {
      return { ok: false, status: 404, error: "Mã học sinh không tồn tại." };
    }

    const nowText = formatVNTime();
    const nowIso = new Date().toISOString();
    const existingRows = this.ctx.storage.sql
      .exec("SELECT * FROM student_progress WHERE code = ?", code)
      .toArray();
    const existing = existingRows[0] || null;

    const stats = payload.stats || {};
    const dictationStats = payload.dictationStats || {};
    const feedback = payload.feedback || {};
    const checkedCount = Number(stats.checkedCount || 0);
    const totalQuestions = Number(stats.total || 20);
    const finalScore = Number(Number(stats.score || 0).toFixed(1));
    const firstTryScore = Number(Number(stats.firstTryScore || 0).toFixed(1));
    const dictationCompleted = Number(dictationStats.completed || 0);
    const dictationTotal = Number(dictationStats.total || 33);
    const completed = payload.completed ? 1 : 0;

    let status = "started";
    if (feedback.submitted || existing?.status === "submitted") {
      status = "submitted";
    } else if (checkedCount > 0 || dictationCompleted > 0 || completed) {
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

    this.ctx.storage.sql.exec(
      `INSERT INTO student_progress (
        code, status, login_count, last_login_at, updated_at, updated_iso,
        answers_json, dictation_json, dictation_completed, dictation_total,
        total_questions, checked_count, final_score, first_try_score,
        completed, feedback_json, details_json, history_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(code) DO UPDATE SET
        status = excluded.status,
        updated_at = excluded.updated_at,
        updated_iso = excluded.updated_iso,
        answers_json = excluded.answers_json,
        dictation_json = excluded.dictation_json,
        dictation_completed = excluded.dictation_completed,
        dictation_total = excluded.dictation_total,
        total_questions = excluded.total_questions,
        checked_count = excluded.checked_count,
        final_score = excluded.final_score,
        first_try_score = excluded.first_try_score,
        completed = excluded.completed,
        feedback_json = excluded.feedback_json,
        details_json = excluded.details_json,
        history_json = excluded.history_json`,
      code,
      status,
      loginCount,
      lastLoginAt,
      nowText,
      nowIso,
      JSON.stringify(payload.answers || {}),
      JSON.stringify(payload.dictation || {}),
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
    );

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
        const existingSub = this.ctx.storage.sql
          .exec("SELECT id FROM submissions WHERE student_code = ? ORDER BY submitted_iso DESC LIMIT 1", studentCode)
          .toArray();
        id = existingSub.length > 0
          ? existingSub[0].id
          : `SUB-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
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

    this.ctx.storage.sql.exec(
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
        submitted_iso = excluded.submitted_iso`,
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
    );

    if (studentCode) {
      const existingProgRows = this.ctx.storage.sql
        .exec("SELECT * FROM student_progress WHERE code = ?", studentCode)
        .toArray();
      const existingProg = existingProgRows[0] || null;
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
      this.ctx.storage.sql.exec(
        `INSERT INTO student_progress (
          code, status, login_count, last_login_at, updated_at, updated_iso,
          answers_json, dictation_json, dictation_completed, dictation_total,
          total_questions, checked_count, final_score, first_try_score,
          completed, feedback_json, details_json, history_json
        ) VALUES (?, 'submitted', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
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
          history_json = excluded.history_json`,
        studentCode,
        existingProg ? Number(existingProg.login_count || 1) : 1,
        existingProg?.last_login_at || submittedAt,
        submittedAt,
        submittedIso,
        JSON.stringify(answers),
        existingProg?.dictation_json || "{}",
        Number(existingProg?.dictation_completed || 0),
        Number(existingProg?.dictation_total || 33),
        totalQuestions,
        totalQuestions,
        finalScore,
        firstTryScore,
        JSON.stringify(feedbackObj),
        JSON.stringify(details),
        JSON.stringify(history.slice(-20))
      );
    }

    return { ok: true, status: 200, id, submittedAt };
  }

  async listSubmissions() {
    const rows = this.ctx.storage.sql
      .exec("SELECT * FROM submissions ORDER BY submitted_iso DESC")
      .toArray();
    const submissions = rows.map((r) => ({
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
      storagePath: "Cloudflare Durable Object (SQLite)",
      tunnelUrl: "",
      serverTime: formatVNTime(),
    };
  }

  async deleteSubmission(subId) {
    this.ctx.storage.sql.exec("DELETE FROM submissions WHERE id = ?", subId);
    return { ok: true };
  }

  async clearAllSubmissions() {
    this.ctx.storage.sql.exec("DELETE FROM submissions");
    return { ok: true };
  }

  async getRoster() {
    const rows = this.ctx.storage.sql
      .exec(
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
      .toArray();

    let submitted = 0;
    let inProgress = 0;
    let notStarted = 0;

    const students = rows.map((r) => {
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
    this.ctx.storage.sql.exec("DELETE FROM student_progress WHERE code = ?", code);
    this.ctx.storage.sql.exec("DELETE FROM submissions WHERE student_code = ?", code);
    return { ok: true };
  }

  async importRoster(studentsList) {
    if (!Array.isArray(studentsList) || studentsList.length === 0) {
      return { ok: false, error: "Danh sách học sinh trống hoặc không hợp lệ." };
    }
    let updated = 0;
    for (const item of studentsList) {
      const code = String(item?.code || "").trim().toUpperCase();
      const name = String(item?.name || "").trim();
      const className = String(item?.className || "").trim();
      const stt = Number(item?.stt || 0);
      const dob = String(item?.dob || "").trim();
      if (!code || !name || !className) continue;
      this.ctx.storage.sql.exec(
        `INSERT INTO students (code, stt, name, class_name, dob)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(code) DO UPDATE SET
           stt = excluded.stt,
           name = excluded.name,
           class_name = excluded.class_name,
           dob = excluded.dob`,
        code,
        stt,
        name,
        className,
        dob
      );
      updated++;
    }
    return { ok: true, updated };
  }
}

function getStore(env) {
  return env.CLASS_STORE.getByName(STORE_INSTANCE_NAME);
}

async function requireTeacherAuth(request, url, store) {
  const pin =
    request.headers.get("X-Teacher-Pin") ||
    url.searchParams.get("pin") ||
    "";
  const valid = await store.verifyTeacherPin(pin);
  if (!valid) {
    return jsonResponse({ ok: false, error: "Mã PIN giáo viên không chính xác!" }, 401);
  }
  return null;
}

async function handleApiRequest(request, env, url) {
  const path = url.pathname;
  const method = request.method.toUpperCase();

  if (method === "OPTIONS") {
    return new Response(null, { status: 204 });
  }

  const store = getStore(env);
  const isGet = method === "GET" || method === "HEAD";

  // Public health & exercise sync endpoints
  if (isGet && path === "/api/health") {
    return jsonResponse({
      ok: true,
      platform: "cloudflare-workers",
      serverTime: formatVNTime(),
    });
  }

  if (isGet && path === "/api/exercises/version") {
    return jsonResponse(await store.getExercisesVersion());
  }

  if (isGet && path === "/api/exercises") {
    return jsonResponse(await store.getExercises());
  }

  // Student endpoints
  if (method === "POST" && path === "/api/student/login") {
    const body = await readJsonBody(request);
    const res = await store.studentLogin(body.code, Boolean(body.silent));
    return jsonResponse(res, res.status || (res.ok ? 200 : 400));
  }

  if (method === "POST" && path === "/api/student/progress") {
    const body = await readJsonBody(request);
    const res = await store.saveStudentProgress(body);
    return jsonResponse(res, res.status || (res.ok ? 200 : 400));
  }

  if (method === "POST" && path === "/api/submissions") {
    const body = await readJsonBody(request);
    const res = await store.saveSubmission(body);
    return jsonResponse(res, res.status || (res.ok ? 200 : 400));
  }

  // Teacher login
  if (method === "POST" && path === "/api/teacher/login") {
    const body = await readJsonBody(request);
    const valid = await store.verifyTeacherPin(body.pin);
    if (!valid) {
      return jsonResponse({ ok: false, error: "Mã PIN không chính xác!" }, 401);
    }
    return jsonResponse({ ok: true });
  }

  // Protected teacher routes
  if (path.startsWith("/api/teacher/")) {
    const authErr = await requireTeacherAuth(request, url, store);
    if (authErr) return authErr;

    if (method === "POST" && path === "/api/teacher/pin") {
      const body = await readJsonBody(request);
      const res = await store.setTeacherPin(body.newPin);
      return jsonResponse(res, res.ok ? 200 : 400);
    }

    if (isGet && path === "/api/teacher/submissions") {
      return jsonResponse(await store.listSubmissions());
    }

    if (method === "DELETE" && path === "/api/teacher/submissions") {
      return jsonResponse(await store.clearAllSubmissions());
    }

    if (method === "DELETE" && path.startsWith("/api/teacher/submissions/")) {
      const subId = decodeURIComponent(path.slice("/api/teacher/submissions/".length));
      return jsonResponse(await store.deleteSubmission(subId));
    }

    if (isGet && path === "/api/teacher/roster") {
      return jsonResponse(await store.getRoster());
    }

    if (method === "POST" && path === "/api/teacher/roster/import") {
      const body = await readJsonBody(request);
      const res = await store.importRoster(body.students);
      return jsonResponse(res, res.ok ? 200 : 400);
    }

    if (method === "DELETE" && path.startsWith("/api/teacher/progress/")) {
      const code = decodeURIComponent(path.slice("/api/teacher/progress/".length));
      return jsonResponse(await store.resetStudentProgress(code));
    }

    if (method === "POST" && path === "/api/teacher/exercises") {
      const body = await readJsonBody(request);
      const res = await store.saveExercises(body.questions);
      return jsonResponse(res, res.ok ? 200 : 400);
    }

    if (method === "POST" && path === "/api/teacher/exercises/reset") {
      return jsonResponse(await store.resetExercises());
    }

    if (isGet && path === "/api/teacher/roster-codes.csv") {
      const cls = url.searchParams.get("class") || "all";
      const roster = await store.getRoster();
      const filtered = roster.students.filter((s) => cls === "all" || s.className === cls);
      const csv = buildCsv(
        ["STT", "MaCode", "HoVaTen", "Lop", "LinkTruyCapNhanh"],
        filtered.map((s) => [s.stt, s.code, s.name, s.className, `${url.origin}/?code=${s.code}`])
      );
      return csvResponse(csv, `MaCode_HocSinh_${cls}.csv`);
    }

    if (isGet && path === "/api/teacher/roster-progress.csv") {
      const cls = url.searchParams.get("class") || "all";
      const roster = await store.getRoster();
      const filtered = roster.students.filter((s) => cls === "all" || s.className === cls);
      const csv = buildCsv(
        [
          "STT",
          "Mã Code",
          "Họ và tên",
          "Lớp",
          "Trạng thái",
          "Câu đã làm",
          "Tổng câu",
          "Điểm sau sửa",
          "Điểm lần đầu",
          "Listening U5",
          "Cập nhật lúc",
        ],
        filtered.map((s) => [
          s.stt,
          s.code,
          s.name,
          s.className,
          s.status,
          s.checkedCount,
          s.totalQuestions,
          s.finalScore,
          s.firstTryScore,
          `${s.dictationCompleted}/${s.dictationTotal}`,
          s.updatedAt || s.lastLoginAt || "",
        ])
      );
      return csvResponse(csv, `tien-trinh-${cls}.csv`);
    }

    if (isGet && path === "/api/teacher/export.csv") {
      const data = await store.listSubmissions();
      const csv = buildCsv(
        [
          "Mã bài nộp",
          "Mã HS",
          "Họ và tên",
          "Lớp",
          "Điểm sau sửa",
          "Điểm lần đầu",
          "Gerund",
          "Modal",
          "Bình chọn Thầy Lực",
          "Cảm nhận đề",
          "Lời nhắn",
          "Thời gian nộp",
        ],
        data.submissions.map((s) => [
          s.id,
          s.studentCode,
          s.studentName,
          s.studentClass,
          s.finalScore,
          s.firstTryScore,
          `${s.gerundCorrect}/10`,
          `${s.modalCorrect}/10`,
          s.handsomeLabel,
          s.difficultyLabel,
          s.comment,
          s.submittedAt,
        ])
      );
      return csvResponse(csv, "bai-nop-english11.csv");
    }
  }

  return jsonResponse({ ok: false, error: "API endpoint không tồn tại." }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/api/")) {
      try {
        console.log(
          JSON.stringify({
            message: "api_request",
            method: request.method,
            path: url.pathname,
          })
        );
        return await handleApiRequest(request, env, url);
      } catch (err) {
        const status = err && typeof err.status === "number" ? err.status : 500;
        const message = err instanceof Error ? err.message : String(err);
        console.error(
          JSON.stringify({
            message: "api_error",
            method: request.method,
            path: url.pathname,
            status,
            error: message,
          })
        );
        return jsonResponse(
          { ok: false, error: status >= 500 ? "Lỗi máy chủ nội bộ." : message },
          status
        );
      }
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response("Not Found", { status: 404 });
  },
};
