// @ts-nocheck
// FILE TỰ SINH bằng `npm run build:remind` từ main.ts. Đừng sửa tay: sửa main.ts hoặc src/lib/reminders.ts rồi build lại.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
// src/lib/date.ts
const pad = (n) => String(n).padStart(2, "0");
/** Date → 'YYYY-MM-DD' theo giờ máy */
const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function parseISO(iso) {
	const [y, m, d] = iso.split("-").map(Number);
	return new Date(y, m - 1, d);
}
function addDays(iso, n) {
	const d = parseISO(iso);
	d.setDate(d.getDate() + n);
	return toISO(d);
}
const weekday = (iso) => parseISO(iso).getDay();
function addMinutes(hm, mins) {
	const [h, m] = hm.split(":").map(Number);
	const t = ((h * 60 + m + mins) % 1440 + 1440) % 1440;
	return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
}
// src/lib/schedule.ts
/** Thành viên còn học của khung lịch (bỏ bé tạm nghỉ / đã dừng) */
function activeMembers(db, slot) {
	return slot.members.filter((m) => db.students.find((s) => s.id === m.studentId)?.status === "active");
}
/**
* Các buổi còn thiếu theo lịch cố định trong [from, to] (gồm 2 đầu).
* Không sinh trùng: một buổi đã có cùng slotId + slotDate (kể cả đã huỷ / đã dời) thì bỏ qua.
*/
function missingSessions(db, from, to, newId) {
	const have = new Set(db.sessions.filter((s) => s.slotId).map((s) => s.slotId + "|" + s.slotDate));
	const out = [];
	for (const slot of db.slots) {
		const fam = db.families.find((f) => f.id === slot.familyId);
		if (!fam || fam.archived) continue;
		const members = activeMembers(db, slot);
		if (!members.length) continue;
		let d = from < slot.from ? slot.from : from;
		const shift = (slot.weekday - weekday(d) + 7) % 7;
		d = addDays(d, shift);
		for (; d <= to; d = addDays(d, 7)) {
			if (slot.until && d >= slot.until) break;
			if (have.has(slot.id + "|" + d)) continue;
			out.push({
				id: newId(),
				familyId: slot.familyId,
				slotId: slot.id,
				slotDate: d,
				date: d,
				start: slot.start,
				minutes: slot.minutes,
				kind: "regular",
				status: "planned",
				attendees: members.map((m) => ({
					studentId: m.studentId,
					present: true,
					fee: m.fee
				}))
			});
		}
	}
	return out;
}
const toMin = (hm) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
function dueReminders(db, date, nowMin, lead, hideNames) {
	const families = db.families ?? [];
	const students = db.students ?? [];
	const sessions = (db.sessions ?? []).filter((s) => s.date === date);
	const virtual = missingSessions({
		...db,
		families,
		students,
		slots: db.slots ?? [],
		sessions: db.sessions ?? []
	}, date, date, () => "");
	const out = [];
	for (const s of [...sessions, ...virtual]) {
		if (s.status !== "planned") continue;
		const fam = families.find((f) => f.id === s.familyId);
		if (!fam || fam.archived) continue;
		const kids = s.attendees.map((a) => students.find((x) => x.id === a.studentId)?.name).filter(Boolean).join(" + ") || fam.name;
		const start = toMin(s.start);
		const end = start + s.minutes;
		const key = s.id || `${s.slotId}|${s.slotDate}`;
		const hash = s.id ? `#/?s=${encodeURIComponent(s.id)}` : `#/?slot=${encodeURIComponent(s.slotId || "")}&d=${s.slotDate}`;
		if (start - lead <= nowMin && nowMin < start) {
			const left = start - nowMin;
			out.push({
				key,
				kind: "before",
				hash,
				title: hideNames ? `Sắp tới buổi dạy ${s.start}` : `${s.start} dạy ${kids}`,
				body: hideNames ? `Còn ${left} phút nữa` : `${fam.name}${s.online ? " · online" : ""} · còn ${left} phút`
			});
		}
		if (end <= nowMin && nowMin < end + 180) out.push({
			key,
			kind: "after",
			hash,
			title: hideNames ? "Chốt buổi dạy?" : `Chốt buổi ${kids}?`,
			body: `Buổi ${s.start}–${addMinutes(s.start, s.minutes)} chưa ghi. Chạm để chốt.`
		});
	}
	return out;
}
/** Giờ Việt Nam (UTC+7, không có giờ mùa hè) từ thời điểm UTC */
function vnNow(ms = Date.now()) {
	const d = new Date(ms + 252e5);
	return {
		date: d.toISOString().slice(0, 10),
		min: d.getUTCHours() * 60 + d.getUTCMinutes()
	};
}
// supabase/functions/remind/main.ts
/**
* Edge Function "remind": cron gọi 5 phút/lần, gửi thông báo nhắc buổi dạy (Web Push).
* File này là MÃ NGUỒN. Đừng dán file này lên Supabase: chạy `npm run build:remind`
* để gộp với src/lib/reminders.ts thành index.ts, rồi dán index.ts vào dashboard.
*
* Secrets cần đặt trong Supabase (Edge Functions → Secrets):
*   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, CRON_SECRET
* SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY do Supabase tự cung cấp.
*/
const env = (k) => {
	const v = Deno.env.get(k);
	if (!v) throw new Error("Thiếu secret " + k);
	return v;
};
Deno.serve(async (req) => {
	if (req.headers.get("x-cron-secret") !== env("CRON_SECRET")) return new Response("forbidden", { status: 403 });
	webpush.setVapidDetails("https://vanhieu251206.github.io/pinlesson/", env("VAPID_PUBLIC_KEY"), env("VAPID_PRIVATE_KEY"));
	const sb = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
	const { data: subs, error } = await sb.from("push_subscriptions").select("endpoint, user_id, p256dh, auth, lead_min, hide_names");
	if (error) return new Response(error.message, { status: 500 });
	if (!subs?.length) return Response.json({ sent: 0 });
	const users = [...new Set(subs.map((s) => s.user_id))];
	const { data: rows } = await sb.from("pinlesson_db").select("user_id, data").in("user_id", users);
	const dbOf = new Map((rows ?? []).map((r) => [r.user_id, r.data]));
	const { data: logs } = await sb.from("push_log").select("endpoint, key, kind").gte("at", (/* @__PURE__ */ new Date(Date.now() - 1728e5)).toISOString());
	const sent = new Set((logs ?? []).map((l) => `${l.endpoint}|${l.key}|${l.kind}`));
	const now = vnNow();
	let count = 0;
	const gone = [];
	const done = [];
	for (const s of subs) {
		const db = dbOf.get(s.user_id);
		if (!db) continue;
		for (const r of dueReminders(db, now.date, now.min, s.lead_min, s.hide_names)) {
			if (sent.has(`${s.endpoint}|${r.key}|${r.kind}`)) continue;
			try {
				await webpush.sendNotification({
					endpoint: s.endpoint,
					keys: {
						p256dh: s.p256dh,
						auth: s.auth
					}
				}, JSON.stringify({
					title: r.title,
					body: r.body,
					hash: r.hash,
					tag: `${r.key}|${r.kind}`
				}), {
					TTL: 900,
					urgency: "high"
				});
				done.push({
					endpoint: s.endpoint,
					key: r.key,
					kind: r.kind
				});
				count++;
			} catch (e) {
				const code = e.statusCode;
				if (code === 404 || code === 410) {
					gone.push(s.endpoint);
					break;
				}
				console.error("push lỗi", code, e.message);
			}
		}
	}
	if (gone.length) await sb.from("push_subscriptions").delete().in("endpoint", gone);
	const keep = done.filter((d) => !gone.includes(d.endpoint));
	if (keep.length) await sb.from("push_log").upsert(keep);
	await sb.from("push_log").delete().lt("at", (/* @__PURE__ */ new Date(Date.now() - 2592e5)).toISOString());
	return Response.json({
		sent: count,
		removed: gone.length
	});
});
