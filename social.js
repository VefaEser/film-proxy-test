// social.js — Yorumlar, mesajlar, öneriler + girişsiz admin iletişim formu.
// Faz 3: CORS temizlendi + /contact-admin IP bazlı rate limit
// Faz 6: /social/messages POST → kullanıcı başına saatte 20 mesaj limiti (spam engelleme)
import { getCurrentUserWithAdminBridge } from "./auth.js";
import SETTINGS from "./settings.js";

const CORS = { "Access-Control-Allow-Methods": SETTINGS.cors.allowMethods.join(","), "Access-Control-Allow-Headers": SETTINGS.cors.allowHeaders.join(",") };
function jsonRes(data, status = 200) { return new Response(JSON.stringify(data), { status, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" } }); }
function jsonErr(msg, status = 500) { return jsonRes({ error: String(msg) }, status); }
function safeJSON(t, fb = null) { try { return JSON.parse(t); } catch { return fb; } }

const CONTACT_ADMIN_WINDOW_SEC = SETTINGS.social.contactAdminRateLimit.windowSeconds;
const CONTACT_ADMIN_MAX_PER_WINDOW = SETTINGS.social.contactAdminRateLimit.maxRequests;
const MESSAGES_WINDOW_SEC = SETTINGS.social.messagesRateLimit.windowSeconds;
const MESSAGES_MAX_PER_WINDOW = SETTINGS.social.messagesRateLimit.maxRequests;

export async function handleSocial(request, env, ctx) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/social/, "");
  const sess = await getCurrentUserWithAdminBridge(env, request);
  const now = () => Math.floor(Date.now() / 1000);

  // Girişsiz admin iletişim formu
  if (path === "/contact-admin" && request.method === "POST") {
    const ip = request.headers.get("CF-Connecting-IP") || "";
    if (ip && env.DB) {
      try {
        const since = now() - CONTACT_ADMIN_WINDOW_SEC;
        const row = await env.DB.prepare("SELECT COUNT(*) AS c FROM admin_messages WHERE ip = ? AND created_at > ?").bind(ip, since).first();
        if (Number(row?.c || 0) >= CONTACT_ADMIN_MAX_PER_WINDOW) {
          return jsonErr("Çok fazla mesaj gönderdiniz. Lütfen 1 saat sonra tekrar deneyin.", 429);
        }
      } catch (e) { console.warn("contact-admin rate limit check:", e.message); }
    }
    let body; try { body = await request.json(); } catch { return jsonErr("Geçersiz JSON", 400); }
    const email = String(body.email || "").trim();
    const subject = String(body.subject || "").trim().slice(0, 200);
    const content = String(body.content || "").trim();
    if (!content || content.length < 5) return jsonErr("Mesaj en az 5 karakter olmalı", 400);
    if (content.length > 2000) return jsonErr("Mesaj çok uzun", 400);
    try {
      await env.DB.prepare(
        `INSERT INTO admin_messages (email, subject, content, ip, created_at) VALUES (?, ?, ?, ?, ?)`
      ).bind(email || null, subject || null, content, ip, now()).run();
      return jsonRes({ ok: true, message: "Mesajınız admin'e iletildi." });
    } catch (e) { return jsonErr("Mesaj kaydedilemedi: " + e.message, 500); }
  }

  if (path.startsWith("/comments/") && request.method === "GET") {
    const movieId = decodeURIComponent(path.replace("/comments/", ""));
    const { results } = await env.DB.prepare(
      `SELECT c.id, c.content, c.created_at, u.username, u.register_number FROM comments c JOIN users u ON u.id = c.user_id WHERE c.movie_id = ? AND c.status = 'approved' ORDER BY c.created_at DESC LIMIT 100`
    ).bind(movieId).all();
    return jsonRes({ movieId, comments: results || [] });
  }

  if (path.startsWith("/comments/") && request.method === "POST") {
    if (!sess) return jsonErr("Giriş gerekli", 401);
    const movieId = decodeURIComponent(path.replace("/comments/", ""));
    let body; try { body = await request.json(); } catch { return jsonErr("Geçersiz JSON", 400); }
    const content = String(body.content || "").trim();
    if (content.length < 3 || content.length > 2000) return jsonErr("Yorum 3-2000 karakter", 400);
    const result = await env.DB.prepare(`INSERT INTO comments (movie_id, user_id, content, status, created_at, updated_at) VALUES (?, ?, ?, 'pending', ?, ?)`).bind(movieId, sess.user_id, content, now(), now()).run();
    return jsonRes({ ok: true, id: result.meta.last_row_id, status: "pending", message: "Yorumunuz onay kuyruğuna alındı." });
  }

  if (path.startsWith("/comments/") && request.method === "PUT") {
    if (!sess) return jsonErr("Giriş gerekli", 401);
    const id = parseInt(path.replace("/comments/", ""));
    let body; try { body = await request.json(); } catch { return jsonErr("Geçersiz JSON", 400); }
    const content = String(body.content || "").trim();
    if (content.length < 3 || content.length > 2000) return jsonErr("Yorum 3-2000 karakter", 400);
    const c = await env.DB.prepare("SELECT user_id, status FROM comments WHERE id = ?").bind(id).first();
    if (!c) return jsonErr("Yorum bulunamadı", 404);
    if (c.user_id !== sess.user_id) return jsonErr("Yetkisiz", 403);
    if (c.status !== "pending") return jsonErr("Sadece onay bekleyen yorum düzenlenebilir", 400);
    await env.DB.prepare("UPDATE comments SET content = ?, updated_at = ? WHERE id = ?").bind(content, now(), id).run();
    return jsonRes({ ok: true });
  }

  if (path.startsWith("/comments/") && request.method === "DELETE") {
    if (!sess) return jsonErr("Giriş gerekli", 401);
    const id = parseInt(path.replace("/comments/", ""));
    const c = await env.DB.prepare("SELECT user_id FROM comments WHERE id = ?").bind(id).first();
    if (!c) return jsonErr("Yorum bulunamadı", 404);
    if (c.user_id !== sess.user_id && !sess.is_admin) return jsonErr("Yetkisiz", 403);
    await env.DB.prepare("DELETE FROM comments WHERE id = ?").bind(id).run();
    return jsonRes({ ok: true });
  }

  if (path === "/messages" && request.method === "GET") {
    if (!sess) return jsonErr("Giriş gerekli", 401);
    const { results } = await env.DB.prepare(
      `SELECT m.id, m.from_user_id, m.content, m.read_at, m.created_at, u.username AS from_username FROM messages m JOIN users u ON u.id = m.from_user_id WHERE m.to_user_id = ? ORDER BY m.created_at DESC LIMIT 100`
    ).bind(sess.user_id).all();
    return jsonRes({ messages: results || [] });
  }

  if (path === "/messages" && request.method === "POST") {
    if (!sess) return jsonErr("Giriş gerekli", 401);
    try {
      const since = now() - MESSAGES_WINDOW_SEC;
      const row = await env.DB.prepare("SELECT COUNT(*) AS c FROM messages WHERE from_user_id = ? AND created_at > ?").bind(sess.user_id, since).first();
      if (Number(row?.c || 0) >= MESSAGES_MAX_PER_WINDOW) {
        return jsonErr("Çok fazla mesaj gönderdiniz. Lütfen 1 saat sonra tekrar deneyin.", 429);
      }
    } catch (e) { console.warn("messages rate limit check:", e.message); }

    let body; try { body = await request.json(); } catch { return jsonErr("Geçersiz JSON", 400); }
    const toUsername = String(body.toUsername || "").trim();
    const content = String(body.content || "").trim();
    if (!toUsername || !content) return jsonErr("Alıcı ve içerik gerekli", 400);
    if (content.length > 5000) return jsonErr("Mesaj çok uzun", 400);
    if (sess.username && toUsername.toLowerCase() === String(sess.username).toLowerCase()) return jsonErr("Kendinize mesaj gönderemezsiniz", 400);
    const to = await env.DB.prepare("SELECT id FROM users WHERE username = ? COLLATE NOCASE AND deleted_at IS NULL").bind(toUsername).first();
    if (!to) return jsonErr("Alıcı bulunamadı", 404);
    if (to.id === sess.user_id) return jsonErr("Kendinize mesaj gönderemezsiniz", 400);
    await env.DB.prepare(`INSERT INTO messages (from_user_id, to_user_id, content, created_at) VALUES (?, ?, ?, ?)`).bind(sess.user_id, to.id, content, now()).run();
    return jsonRes({ ok: true });
  }

  if (path.startsWith("/edit-suggestions/") && request.method === "POST") {
    if (!sess) return jsonErr("Giriş gerekli", 401);
    const movieId = decodeURIComponent(path.replace("/edit-suggestions/", ""));
    let body; try { body = await request.json(); } catch { return jsonErr("Geçersiz JSON", 400); }

    const suggestions = body.suggestions && typeof body.suggestions === "object" && !Array.isArray(body.suggestions)
      ? body.suggestions
      : {};
    const entries = Object.entries(suggestions).filter(([, value]) => value !== null && value !== undefined);

    // Tek SQL INSERT: DB.batch() bağımlılığını kaldırır.
    if (entries.length > 100) return jsonErr("Tek istekte en fazla 100 alan önerilebilir", 400);

    if (entries.length) {
      const valuesSql = entries.map(() => "(?, ?, ?, ?, 'pending', ?)").join(", ");
      const params = [];
      const createdAt = now();

      for (const [field, value] of entries) {
        params.push(movieId, sess.user_id, String(field).slice(0, 100), JSON.stringify(value), createdAt);
      }

      await env.DB.prepare(
        `INSERT INTO edit_suggestions (movie_id, user_id, field, suggested_value_json, status, created_at) VALUES ${valuesSql}`
      ).bind(...params).run();
    }

    return jsonRes({ ok: true, count: entries.length, message: "Önerileriniz kaydedildi, teşekkürler." });
  }

  if (path.startsWith("/edit-suggestions/") && request.method === "GET") {
    if (!sess) return jsonErr("Giriş gerekli", 401);
    const movieId = decodeURIComponent(path.replace("/edit-suggestions/", ""));
    const { results } = await env.DB.prepare(`SELECT field, suggested_value_json, status, created_at FROM edit_suggestions WHERE movie_id = ? AND user_id = ? ORDER BY created_at DESC`).bind(movieId, sess.user_id).all();
    const map = {};
    for (const r of results || []) map[r.field] = safeJSON(r.suggested_value_json, null);
    return jsonRes({ movieId, suggestions: map });
  }

  return jsonErr("Social route bulunamadı", 404);
}
