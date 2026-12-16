// GET /api/verify?id=&key=&session_id=  -> {ok, link, emailed}
// Confirms the Stripe payment server-side, marks the book paid, emails the link (once).
const L = require("./_lib");
module.exports = async (req, res) => {
  if (!L.sbReady() || !L.stripeReady()) return res.status(503).json({ error: "not_configured" });
  const q = req.query || {};
  if (!L.UUID.test(q.id || "") || !/^cs_[\w]+$/.test(q.session_id || "")) return res.status(400).json({ error: "bad_params" });
  const book = await L.getBook(q.id);
  if (!book || !L.sameKey(book.key, q.key)) return res.status(403).json({ error: "forbidden" });
  const r = await fetch("https://api.stripe.com/v1/checkout/sessions/" + q.session_id, { headers: { Authorization: "Bearer " + L.env("STRIPE_SECRET_KEY") } });
  const s = await r.json();
  if (!r.ok) return res.status(502).json({ error: "stripe", status: r.status });
  if (s.payment_status !== "paid" || !s.metadata || s.metadata.book_id !== book.id) return res.status(402).json({ error: "not_paid" });
  if (!book.paid) await L.patchBook(book.id, { paid: true, stripe_session: s.id });
  const link = L.siteUrl(req) + "/b/" + book.id;
  let emailed = !!book.sent;
  if (!book.sent && L.env("RESEND_API_KEY") && L.env("FROM_EMAIL")) {
    const en = book.lang === "en", from = L.esc(book.from_name || (en ? "someone who loves you" : "شخص يحبك")), to = L.esc(book.to_name || "");
    const subject = en ? "A gift is waiting for you" : "وصلتك هدية خاصة";
    const fromName = en ? "Lawwenha" : "لوّنها";
    const subject = en ? "Your colouring book is ready" : "كتاب التلوين الخاص بك جاهز";
    const text = en
      ? `For ${to}\n\n${from} made you a colouring book of your own story. Colour every page and the last page opens with a surprise.\n\nOpen your book: ${link}\n`
      : `إلى ${to}\n\n${from} جهّز لك كتاب تلوين من قصتكم. لوّني كل الصفحات وتنفتح لك الصفحة الأخيرة بمفاجأة.\n\nافتحي كتابك من هنا:\n${link}\n`;
    const html = en
      ? `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Your colouring book</title></head><body style="margin:0;padding:0;background:#F2EBDD"><div style="display:none;max-height:0;overflow:hidden">${from} made you a colouring book. Open the link inside.</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F2EBDD"><tr><td align="center" style="padding:28px 14px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border:1px solid #E3DAC6;border-radius:14px"><tr><td style="padding:28px 24px;font-family:Arial,Helvetica,sans-serif;color:#1E2A25;text-align:center"><h1 style="margin:0 0 12px;font-size:22px;color:#1E2A25">For ${to}</h1><p style="margin:0 0 18px;font-size:16px;line-height:1.7">${from} made you a colouring book of your own story. Colour every page and the last page opens with a surprise.</p><p style="margin:0 0 22px"><a href="${link}" style="background:#1B4D3E;color:#FFFFFF;padding:13px 26px;border-radius:10px;text-decoration:none;display:inline-block;font-weight:bold">Open your book</a></p><p style="margin:0;font-size:13px;line-height:1.6;color:#5F7468">If the button does not work, copy this link into your browser:<br><a href="${link}" style="color:#1B4D3E;word-break:break-all">${link}</a></p><p style="margin:22px 0 0;font-size:12px;color:#8A9A90">This is a one-time delivery email for the gift you sent.</p></td></tr></table></td></tr></table></body></html>`
      : `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>كتاب التلوين</title></head><body style="margin:0;padding:0;background:#F2EBDD"><div style="display:none;max-height:0;overflow:hidden">${from} جهّز لك كتاب تلوين. افتحي الرابط داخله.</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F2EBDD"><tr><td align="center" style="padding:28px 14px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border:1px solid #E3DAC6;border-radius:14px"><tr><td style="padding:28px 24px;font-family:Tahoma,Arial,sans-serif;color:#1E2A25;text-align:center"><h1 style="margin:0 0 12px;font-size:22px;color:#1E2A25">إلى ${to}</h1><p style="margin:0 0 18px;font-size:16px;line-height:1.9">${from} جهّز لك كتاب تلوين من قصتكم. لوّني كل الصفحات وتنفتح لك الصفحة الأخيرة بمفاجأة.</p><p style="margin:0 0 22px"><a href="${link}" style="background:#1B4D3E;color:#FFFFFF;padding:13px 26px;border-radius:10px;text-decoration:none;display:inline-block;font-weight:bold">افتحي كتابك</a></p><p style="margin:0;font-size:13px;line-height:1.8;color:#5F7468">إن لم يعمل الزر، انسخي هذا الرابط في المتصفح:<br><a href="${link}" style="color:#1B4D3E;word-break:break-all">${link}</a></p><p style="margin:22px 0 0;font-size:12px;color:#8A9A90">هذه رسالة تسليم لمرة واحدة تخص الهدية التي أرسلتها.</p></td></tr></table></td></tr></table></body></html>`;
    const m = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: "Bearer " + L.env("RESEND_API_KEY"), "Content-Type": "application/json" }, body: JSON.stringify({ from: L.env("FROM_EMAIL"), to: [book.email], subject, html, text, reply_to: L.env("REPLY_TO") || L.env("FROM_EMAIL"), headers: { "X-Entity-Ref-ID": book.id, "Auto-Submitted": "auto-generated" } }) });
    if (m.ok) { emailed = true; await L.patchBook(book.id, { sent: true }); }
    else console.error("[resend]", m.status, (await m.text()).slice(0, 300));
  }
  return res.status(200).json({ ok: true, link, emailed });
};
