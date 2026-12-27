import { D1ClassStore, formatVNTime } from "./d1-store.js";

const MAX_BODY_BYTES = 1_048_576; // 1 MiB cap for bounded JSON API payloads
const MEDIA_EXTENSIONS = /\.(png|jpe?g|webp|gif|svg|ico|mp3|wav|m4a|ogg|aac|mp4|webm)$/i;

const MIME_BY_EXT = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  svg: "image/svg+xml",
  ico: "image/x-icon",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  ogg: "audio/ogg",
  aac: "audio/aac",
  mp4: "video/mp4",
  webm: "video/webm",
};

function guessContentType(key, fallback = "application/octet-stream") {
  const ext = String(key || "").split(".").pop()?.toLowerCase() || "";
  return MIME_BY_EXT[ext] || fallback;
}

function sanitizeMediaKey(raw) {
  const cleaned = decodeURIComponent(String(raw || ""))
    .replace(/^\/+/, "")
    .replace(/\/+/g, "/");
  if (!cleaned || cleaned.includes("..") || cleaned.includes("\\")) {
    return null;
  }
  return cleaned;
}

function isMediaPathname(pathname) {
  if (pathname.startsWith("/media/") || pathname.startsWith("/audio/") || pathname.startsWith("/icons/")) {
    return true;
  }
  return (
    pathname === "/tet-hat.svg" ||
    pathname === "/santa-hat.svg" ||
    pathname === "/icon.svg" ||
    pathname === "/404/santa-hat.svg"
  );
}

function pathnameToR2Key(pathname) {
  if (pathname.startsWith("/media/")) {
    return sanitizeMediaKey(pathname.slice("/media/".length));
  }
  return sanitizeMediaKey(pathname.slice(1));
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

async function getD1Store(env) {
  if (!env.DB) {
    throw Object.assign(new Error("Cloudflare D1 binding (DB) chưa được cấu hình."), { status: 500 });
  }
  const store = new D1ClassStore(env.DB, env);
  await store.ensureInitialized();
  return store;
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

async function handleR2MediaRequest(request, env, url) {
  const method = request.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    return new Response("Method Not Allowed", {
      status: 405,
      headers: { Allow: "GET, HEAD" },
    });
  }

  const key = pathnameToR2Key(url.pathname);
  if (!key) {
    return new Response("Invalid media path", { status: 400 });
  }

  if (env.MEDIA_BUCKET) {
    if (method === "HEAD") {
      const head = await env.MEDIA_BUCKET.head(key);
      if (head) {
        const headers = new Headers();
        head.writeHttpMetadata(headers);
        if (!headers.has("Content-Type")) {
          headers.set("Content-Type", guessContentType(key));
        }
        headers.set("ETag", head.httpEtag);
        headers.set("Content-Length", String(head.size));
        headers.set("Accept-Ranges", "bytes");
        headers.set("Cache-Control", headers.get("Cache-Control") || "public, max-age=31536000, immutable");
        headers.set("X-Media-Source", "cloudflare-r2");
        return new Response(null, { status: 200, headers });
      }
    } else {
      const ifNoneMatch = request.headers.get("If-None-Match");
      const rangeHeaders = request.headers.has("If-Range") ? undefined : request.headers;
      let object;
      try {
        object = await env.MEDIA_BUCKET.get(key, {
          range: rangeHeaders,
          onlyIf: ifNoneMatch ? { etagDoesNotMatch: ifNoneMatch } : undefined,
        });
      } catch (error) {
        if (error instanceof Error && error.message.endsWith("(10039)")) {
          const head = await env.MEDIA_BUCKET.head(key);
          if (!head) {
            return new Response("Media Not Found", { status: 404 });
          }
          return new Response("Range Not Satisfiable", {
            status: 416,
            headers: { "Content-Range": `bytes */${head.size}` },
          });
        }
        throw error;
      }

      if (object) {
        const headers = new Headers();
        object.writeHttpMetadata(headers);
        if (!headers.has("Content-Type")) {
          headers.set("Content-Type", guessContentType(key));
        }
        headers.set("ETag", object.httpEtag);
        headers.set("Accept-Ranges", "bytes");
        headers.set("Cache-Control", headers.get("Cache-Control") || "public, max-age=31536000, immutable");
        headers.set("X-Media-Source", "cloudflare-r2");

        // Conditional 304 Not Modified when body is omitted by onlyIf
        if (!("body" in object) || !object.body) {
          return new Response(null, { status: 304, headers });
        }

        const range = object.range;
        if (
          range &&
          "offset" in range &&
          typeof range.offset === "number" &&
          typeof range.length === "number" &&
          range.length > 0 &&
          range.length < object.size
        ) {
          const end = range.offset + range.length - 1;
          headers.set("Content-Range", `bytes ${range.offset}-${end}/${object.size}`);
          headers.set("Content-Length", String(range.length));
          return new Response(object.body, { status: 206, headers });
        }

        headers.set("Content-Length", String(object.size));
        return new Response(object.body, { status: 200, headers });
      }
    }
  }

  // Fallback to static assets during zero-downtime migration if object isn't in R2 yet
  if (env.ASSETS && !url.pathname.startsWith("/media/")) {
    return env.ASSETS.fetch(request);
  }

  return new Response("Media Not Found", { status: 404 });
}

async function handleApiRequest(request, env, url) {
  const path = url.pathname;
  const method = request.method.toUpperCase();
  const isGet = method === "GET" || method === "HEAD";

  if (method === "OPTIONS") {
    return new Response(null, { status: 204 });
  }

  // Public health check
  if (isGet && path === "/api/health") {
    const store = await getD1Store(env);
    const ex = await store.getExercisesVersion();
    return jsonResponse({
      ok: true,
      platform: "cloudflare-workers",
      database: "cloudflare-d1",
      media: env.MEDIA_BUCKET ? "cloudflare-r2" : "assets",
      exercisesVersion: ex.version,
      serverTime: formatVNTime(),
    });
  }

  const store = await getD1Store(env);

  if (isGet && path === "/api/exercises/version") {
    return jsonResponse(await store.getExercisesVersion());
  }

  if (isGet && path === "/api/exercises") {
    return jsonResponse(await store.getExercises());
  }

  // Student endpoints (stored in Cloudflare D1)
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

    // --- R2 Media management endpoints ---
    if (isGet && path === "/api/teacher/media") {
      if (!env.MEDIA_BUCKET) {
        return jsonResponse({ ok: false, error: "R2 binding MEDIA_BUCKET chưa được cấu hình." }, 500);
      }
      const prefix = url.searchParams.get("prefix") || undefined;
      const listed = await env.MEDIA_BUCKET.list({ prefix, limit: 1000 });
      const objects = (listed.objects || []).map((obj) => ({
        key: obj.key,
        size: obj.size,
        etag: obj.httpEtag,
        uploaded: obj.uploaded,
        contentType: obj.httpMetadata?.contentType || guessContentType(obj.key),
        url: `${url.origin}/${obj.key}`,
      }));
      return jsonResponse({ ok: true, count: objects.length, objects });
    }

    if (method === "PUT" && path.startsWith("/api/teacher/media/")) {
      if (!env.MEDIA_BUCKET) {
        return jsonResponse({ ok: false, error: "R2 binding MEDIA_BUCKET chưa được cấu hình." }, 500);
      }
      const key = sanitizeMediaKey(path.slice("/api/teacher/media/".length));
      if (!key || !MEDIA_EXTENSIONS.test(key)) {
        return jsonResponse(
          { ok: false, error: "Tên file media không hợp lệ (chỉ hỗ trợ ảnh và audio)." },
          400
        );
      }
      const contentType = request.headers.get("Content-Type") || guessContentType(key);
      const putResult = await env.MEDIA_BUCKET.put(key, request.body, {
        httpMetadata: {
          contentType,
          cacheControl: "public, max-age=31536000, immutable",
        },
      });
      return jsonResponse({
        ok: true,
        key,
        size: putResult?.size ?? null,
        etag: putResult?.httpEtag ?? null,
        contentType,
        url: `${url.origin}/${key}`,
      });
    }

    if (method === "DELETE" && path.startsWith("/api/teacher/media/")) {
      if (!env.MEDIA_BUCKET) {
        return jsonResponse({ ok: false, error: "R2 binding MEDIA_BUCKET chưa được cấu hình." }, 500);
      }
      const key = sanitizeMediaKey(path.slice("/api/teacher/media/".length));
      if (!key) {
        return jsonResponse({ ok: false, error: "Tên file media không hợp lệ." }, 400);
      }
      await env.MEDIA_BUCKET.delete(key);
      return jsonResponse({ ok: true, deleted: key });
    }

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

    if (isMediaPathname(url.pathname)) {
      try {
        return await handleR2MediaRequest(request, env, url);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(
          JSON.stringify({
            message: "r2_media_error",
            method: request.method,
            path: url.pathname,
            error: message,
          })
        );
        return new Response("Internal Media Error", { status: 500 });
      }
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response("Not Found", { status: 404 });
  },
};
