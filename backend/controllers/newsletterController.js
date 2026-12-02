import { dbGet, dbAll, dbRun } from '../db/init.js';
import { emailConfigured, emailStatus, verifyEmail, sendMail, renderNewsletter, unsubscribeUrl, unsubscribeToken, apiUrl, siteUrl, MAIN_EMAIL } from '../lib/mailer.js';

// 1x1 transparent PNG pixel Buffer
const TRANSPARENT_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);

// ==========================================
// NEWSLETTER SUBSCRIPTION (Public)
// ==========================================
export const subscribe = async (req, res) => {
  try {
    const { email, name = "", source = "website", segment = "general" } = req.body;

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ 
        success: false, 
        error: "Please provide a valid email address.",
        message: "Please enter a valid email address."
      });
    }

    const cleanEmail = email.trim().toLowerCase();

    // Check newsletter_subscribers
    const existing = await dbGet("SELECT * FROM newsletter_subscribers WHERE email = ?", [cleanEmail]);
    if (existing) {
      if (existing.status !== "active") {
        existing.wasInactive = true;
        await dbRun("UPDATE newsletter_subscribers SET status = 'active' WHERE email = ?", [cleanEmail]);
      }
    } else {
      await dbRun(
        "INSERT INTO newsletter_subscribers (email, name, status, source) VALUES (?, ?, 'active', ?)",
        [cleanEmail, name || "", source || "website"]
      );
    }

    // Also mirror to subscribers table for campaign intelligence
    const existingSub = await dbGet("SELECT * FROM subscribers WHERE email = ?", [cleanEmail]);
    if (existingSub) {
      await dbRun("UPDATE subscribers SET name = ?, status = 'active' WHERE id = ?", [name || existingSub.name, existingSub.id]);
    } else {
      await dbRun(
        "INSERT INTO subscribers (email, name, segment, status) VALUES (?, ?, ?, 'active')",
        [cleanEmail, name || "", segment || "general"]
      );
    }

    if (existing && existing.status === "active") {
      return res.status(200).json({
        success: true,
        alreadySubscribed: true,
        message: "You are already subscribed to the Africa Web3 Institute newsletter."
      });
    }

    res.status(201).json({
      success: true,
      message: existing?.wasInactive
        ? "Welcome back! You're subscribed to the Africa Web3 Institute newsletter again."
        : "Thank you for subscribing! You will receive our next intelligence brief."
    });
  } catch (err) {
    console.error("Newsletter subscribe error:", err);
    res.status(500).json({ success: false, error: "Subscription failed. Please try again." });
  }
};

export const addSubscriber = async (req, res) => {
  const { email, name, segment } = req.body;

  if (!email) return res.status(400).json({ error: 'Email address is required.' });

  try {
    const cleanEmail = email.trim().toLowerCase();
    const existing = await dbGet('SELECT * FROM subscribers WHERE email = ?', [cleanEmail]);
    if (existing) {
      // Update segment/name if already subscribed
      await dbRun(
        'UPDATE subscribers SET name = ?, segment = ?, status = "active" WHERE id = ?',
        [name || existing.name, segment || existing.segment, existing.id]
      );
      return res.status(200).json({ success: true, message: 'Subscriber preference updated', subscriberId: existing.id });
    }

    await dbRun(
      'INSERT INTO subscribers (email, name, segment) VALUES (?, ?, ?)',
      [cleanEmail, name || '', segment || 'general']
    );

    // Also mirror to newsletter_subscribers
    const existingNl = await dbGet('SELECT * FROM newsletter_subscribers WHERE email = ?', [cleanEmail]);
    if (!existingNl) {
      await dbRun(
        "INSERT INTO newsletter_subscribers (email, name, status, source) VALUES (?, ?, 'active', 'campaign')",
        [cleanEmail, name || '']
      );
    }

    const newSub = await dbGet('SELECT * FROM subscribers WHERE email = ?', [cleanEmail]);
    res.status(201).json({ success: true, message: 'Subscribed successfully', subscriberId: newSub ? newSub.id : null });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// ==========================================
// NEWSLETTERS ARCHIVE (Public)
// ==========================================
export const getNewsletters = async (req, res) => {
  try {
    const newsletters = await dbAll("SELECT * FROM newsletters WHERE status = 'sent' ORDER BY edition DESC, date DESC");
    res.status(200).json(newsletters);
  } catch (err) {
    console.error("Error fetching newsletters:", err);
    res.status(500).json({ error: "Failed to retrieve newsletters" });
  }
};

export const getNewsletterById = async (req, res) => {
  try {
    const { id } = req.params;
    const newsletter = await dbGet("SELECT * FROM newsletters WHERE id = ?", [id]);
    if (!newsletter) return res.status(404).json({ error: "Newsletter not found" });
    res.status(200).json(newsletter);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// ==========================================
// SUBSCRIBERS (Admin)
// ==========================================
export const getSubscribers = async (req, res) => {
  const { segment, status } = req.query || {};

  try {
    let query = 'SELECT * FROM subscribers';
    const params = [];
    const conditions = [];

    if (segment && segment !== 'all') {
      conditions.push('segment = ?');
      params.push(segment);
    }

    if (status) {
      conditions.push('status = ?');
      params.push(status);
    }

    if (conditions.length > 0) {
      query += ' WHERE ' + conditions.join(' AND ');
    }

    query += ' ORDER BY subscribedAt DESC';

    let subscribers = await dbAll(query, params);

    // If subscribers table is empty, fall back to newsletter_subscribers
    if (!subscribers || subscribers.length === 0) {
      subscribers = await dbAll('SELECT * FROM newsletter_subscribers ORDER BY subscribedAt DESC');
    }

    res.status(200).json({ success: true, data: subscribers, count: subscribers.length });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
};

const EDITION_FIELDS = (body) => {
  const { title, edition, date, description, content, readTime, url } = body || {};
  return {
    title: String(title || '').trim(),
    edition: edition ? Number(edition) : null,
    date: date || new Date().toISOString().split('T')[0],
    description: description || '',
    content: content || '',
    readTime: readTime || '4 min read',
    url: url || '#',
  };
};

const activeRecipients = () =>
  dbAll("SELECT id, email, name FROM newsletter_subscribers WHERE status = 'active' ORDER BY id");

// Sends one edition to every active subscriber, one at a time, recording progress on the edition
const deliver = async (req, newsletterId, edition, recipients, campaignId) => {
  let sent = 0;
  let failed = 0;
  const base = apiUrl(req);
  for (const r of recipients) {
    try {
      const sub = await dbGet('SELECT id FROM subscribers WHERE LOWER(email) = ?', [r.email.toLowerCase()]);
      const unsubscribe = unsubscribeUrl(req, r.email);
      const pixel = campaignId && sub ? `${base}/track/open/${campaignId}/${sub.id}` : null;
      const { html, text } = renderNewsletter({ edition, unsubscribe, pixel });
      await sendMail({
        to: r.email,
        subject: edition.title,
        html,
        text,
        headers: { 'List-Unsubscribe': `<${unsubscribe}>, <mailto:${MAIN_EMAIL}?subject=unsubscribe>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      });
      sent++;
    } catch (err) {
      failed++;
      console.error(`Newsletter to ${r.email} failed:`, err.message);
    }
    if ((sent + failed) % 10 === 0) {
      await dbRun('UPDATE newsletters SET emailSent = ?, emailFailed = ? WHERE id = ?', [sent, failed, newsletterId]);
    }
    await new Promise((resolve) => setTimeout(resolve, 300)); // gentle pace for the mail server
  }
  const status = failed === 0 ? 'sent' : sent === 0 ? 'failed' : 'partial';
  await dbRun('UPDATE newsletters SET emailStatus = ?, emailSent = ?, emailFailed = ?, emailedAt = CURRENT_TIMESTAMP WHERE id = ?', [status, sent, failed, newsletterId]);
  if (campaignId) await dbRun("UPDATE newsletter_campaigns SET totalSent = ?, status = 'sent' WHERE id = ?", [sent, campaignId]);
  console.log(`📧 Newsletter #${newsletterId}: ${sent} sent, ${failed} failed`);
};

// Publish an edition: it appears in the website archive straight away and, when email is set up
// (and "sendEmail" isn't false), it is emailed to every active subscriber in the background.
export const sendNewsletter = async (req, res) => {
  try {
    const edition = EDITION_FIELDS(req.body);
    if (!edition.title) return res.status(400).json({ success: false, error: 'Title is required' });
    const wantsEmail = req.body?.sendEmail !== false;
    const recipients = await activeRecipients();
    const canEmail = wantsEmail && emailConfigured() && recipients.length > 0;
    const emailState = !wantsEmail ? 'skipped' : !emailConfigured() ? 'not_configured' : recipients.length === 0 ? 'no_subscribers' : 'sending';

    await dbRun(
      "INSERT INTO newsletters (title, edition, date, description, content, readTime, url, status, emailStatus, emailRecipients, publishedBy) VALUES (?, ?, ?, ?, ?, ?, ?, 'sent', ?, ?, ?)",
      [edition.title, edition.edition, edition.date, edition.description, edition.content, edition.readTime, edition.url, emailState, canEmail ? recipients.length : 0, req.user?.email || null]
    );
    const row = await dbGet('SELECT * FROM newsletters ORDER BY id DESC LIMIT 1');

    let campaignId = null;
    if (canEmail) {
      await dbRun(
        "INSERT INTO newsletter_campaigns (title, subject, segment, sentAt, totalSent, status) VALUES (?, ?, 'all', ?, 0, 'sending')",
        [edition.title, edition.title, new Date().toISOString()]
      );
      campaignId = (await dbGet('SELECT id FROM newsletter_campaigns ORDER BY id DESC LIMIT 1'))?.id || null;
      await dbRun('UPDATE newsletters SET campaignId = ? WHERE id = ?', [campaignId, row.id]);
      deliver(req, row.id, { ...edition, id: row.id }, recipients, campaignId).catch((err) => console.error('Newsletter delivery stopped:', err.message));
    }

    const message = canEmail
      ? `Published to the website. Emailing ${recipients.length} subscriber${recipients.length === 1 ? '' : 's'} now.`
      : emailState === 'not_configured'
        ? 'Published to the website. Email sending isn\'t set up yet, so no emails were sent.'
        : emailState === 'no_subscribers'
          ? 'Published to the website. There are no active subscribers to email yet.'
          : 'Published to the website only (email not sent).';

    res.locals.activityAction = 'send';
    res.locals.activitySummary = `${edition.title} — ${canEmail ? `emailing ${recipients.length} subscriber${recipients.length === 1 ? '' : 's'}` : 'website only'}`;
    res.status(201).json({ success: true, message, newsletterId: row.id, emailStatus: emailState, recipients: canEmail ? recipients.length : 0 });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
};

// Send a preview of a draft to one address (default: the main AWI mailbox)
export const sendTestNewsletter = async (req, res) => {
  try {
    const edition = EDITION_FIELDS(req.body);
    if (!edition.title) return res.status(400).json({ success: false, error: 'Add a title before sending a test' });
    if (!emailConfigured()) return res.status(400).json({ success: false, error: "Email sending isn't set up yet. Add the SMTP settings in Railway first." });
    const to = String(req.body?.to || MAIN_EMAIL).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return res.status(400).json({ success: false, error: 'Enter a valid email address' });
    const { html, text } = renderNewsletter({ edition, unsubscribe: unsubscribeUrl(req, to), pixel: null });
    await sendMail({ to, subject: `[Test] ${edition.title}`, html, text });
    res.locals.activityAction = 'send';
    res.locals.activitySummary = `Test email: ${edition.title} → ${to}`;
    res.status(200).json({ success: true, message: `Test email sent to ${to}` });
  } catch (err) {
    res.status(502).json({ success: false, error: `The mail server refused the test: ${err.message}` });
  }
};

// Is email set up? (?verify=1 also checks the SMTP sign-in)
export const getEmailStatus = async (req, res) => {
  const status = emailStatus();
  const counts = await dbGet(
    "SELECT SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active, SUM(CASE WHEN status = 'unsubscribed' THEN 1 ELSE 0 END) AS unsubscribed, SUM(CASE WHEN status = 'sample' THEN 1 ELSE 0 END) AS sample FROM newsletter_subscribers"
  );
  const verify = req.query.verify === '1' ? await verifyEmail() : null;
  res.status(200).json({ ...status, verify, subscribers: { active: counts?.active || 0, unsubscribed: counts?.unsubscribed || 0, sample: counts?.sample || 0 }, siteUrl: siteUrl() });
};

// Everyone on the newsletter list (the addresses editions are emailed to)
export const getNewsletterList = async (req, res) => {
  try {
    const rows = await dbAll('SELECT id, email, name, status, source, subscribedAt FROM newsletter_subscribers ORDER BY subscribedAt DESC, id DESC');
    res.status(200).json({ success: true, data: rows, count: rows.length });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
};

const unsubscribePage = (title, body) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head>
<body style="margin:0;font-family:Arial,Helvetica,sans-serif;background:#f3f5f9;color:#1f2937">
<div style="max-width:520px;margin:12vh auto;background:#fff;border-radius:12px;padding:32px;text-align:center">
<p style="margin:0;color:#D4A017;font-size:12px;letter-spacing:2px;text-transform:uppercase;font-weight:bold">Africa Web3 Institute</p>
<h1 style="font-size:22px;color:#0B1437">${title}</h1><p style="line-height:1.6;color:#4b5563">${body}</p>
<p><a href="${siteUrl()}" style="color:#0B1437;font-weight:bold">Go to the website</a></p></div></body></html>`;

// Link in every newsletter email (GET), and one-click unsubscribe from mail apps (POST)
export const unsubscribe = async (req, res) => {
  const email = String(req.query.email || req.body?.email || '').trim().toLowerCase();
  const token = String(req.query.token || req.body?.token || '');
  if (!email || token !== unsubscribeToken(email)) {
    return res.status(400).type('html').send(unsubscribePage('Link not valid', `This unsubscribe link isn't valid. Email <a href="mailto:${MAIN_EMAIL}">${MAIN_EMAIL}</a> and we'll remove you.`));
  }
  try {
    await dbRun("UPDATE newsletter_subscribers SET status = 'unsubscribed' WHERE LOWER(email) = ?", [email]);
    await dbRun("UPDATE subscribers SET status = 'unsubscribed' WHERE LOWER(email) = ?", [email]);
    await dbRun("INSERT INTO activity_log (userEmail, userName, userRole, action, entityType, summary) VALUES (?, ?, 'subscriber', 'update', 'Newsletter subscriber', 'Unsubscribed')", [email, email]);
    res.status(200).type('html').send(unsubscribePage("You've been unsubscribed", `${email.replace(/[<>&"]/g, '')} won't receive the Africa Web3 Institute newsletter any more. Changed your mind? You can subscribe again on our website.`));
  } catch (err) {
    res.status(500).type('html').send(unsubscribePage('Something went wrong', `Please email <a href="mailto:${MAIN_EMAIL}">${MAIN_EMAIL}</a> and we'll remove you.`));
  }
};

// ==========================================
// CAMPAIGNS & TRACKING
// ==========================================
export const getCampaigns = async (req, res) => {
  try {
    const campaigns = await dbAll('SELECT * FROM newsletter_campaigns ORDER BY createdAt DESC');
    res.status(200).json({ data: campaigns });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

export const createCampaign = async (req, res) => {
  const { title, subject, segment } = req.body;

  if (!title || !subject) {
    return res.status(400).json({ error: 'Title and subject are required.' });
  }

  try {
    let countRow;
    if (!segment || segment === 'all') {
      countRow = await dbGet("SELECT COUNT(*) as count FROM subscribers WHERE status = 'active'");
    } else {
      countRow = await dbGet("SELECT COUNT(*) as count FROM subscribers WHERE status = 'active' AND segment = ?", [segment]);
    }

    const totalSent = countRow ? countRow.count : 0;
    const nowStr = new Date().toISOString();

    await dbRun(
      'INSERT INTO newsletter_campaigns (title, subject, segment, sentAt, totalSent, status) VALUES (?, ?, ?, ?, ?, ?)',
      [title, subject, segment || 'all', nowStr, totalSent, 'sent']
    );

    res.status(201).json({ success: true, message: 'Newsletter campaign dispatched', totalSent });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// Open Tracking Pixel
export const trackOpen = async (req, res) => {
  const { campaignId, subscriberId } = req.params;
  const userAgent = req.headers['user-agent'] || 'Unknown';
  const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1';

  try {
    const campaignIdInt = parseInt(campaignId, 10);
    const subscriberIdInt = parseInt(subscriberId, 10);

    if (!isNaN(campaignIdInt) && !isNaN(subscriberIdInt)) {
      await dbRun(
        'INSERT INTO newsletter_opens (campaignId, subscriberId, userAgent, ip) VALUES (?, ?, ?, ?)',
        [campaignIdInt, subscriberIdInt, userAgent, typeof ip === 'string' ? ip : '127.0.0.1']
      );

      await dbRun(
        'UPDATE newsletter_campaigns SET opens = opens + 1 WHERE id = ?',
        [campaignIdInt]
      );

      await dbRun(
        'UPDATE subscribers SET lastEngagedAt = CURRENT_TIMESTAMP WHERE id = ?',
        [subscriberIdInt]
      );
    }
  } catch (err) {
    console.error('Newsletter open tracking failed silently:', err.message);
  }

  res.writeHead(200, {
    'Content-Type': 'image/png',
    'Content-Length': TRANSPARENT_PNG.length,
    'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
    'Pragma': 'no-cache',
    'Expires': '0'
  });
  res.end(TRANSPARENT_PNG);
};

// Click Redirect Tracking
export const trackClick = async (req, res) => {
  const { campaignId, subscriberId } = req.params;
  const targetUrl = req.query.url || req.query.target || 'https://africaweb3institute.org';
  const userAgent = req.headers['user-agent'] || 'Unknown';
  const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1';

  try {
    const campaignIdInt = parseInt(campaignId, 10);
    const subscriberIdInt = parseInt(subscriberId, 10);

    if (!isNaN(campaignIdInt) && !isNaN(subscriberIdInt)) {
      await dbRun(
        'INSERT INTO newsletter_clicks (campaignId, subscriberId, targetUrl, userAgent, ip) VALUES (?, ?, ?, ?, ?)',
        [campaignIdInt, subscriberIdInt, targetUrl, userAgent, typeof ip === 'string' ? ip : '127.0.0.1']
      );

      await dbRun(
        'UPDATE newsletter_campaigns SET clicks = clicks + 1 WHERE id = ?',
        [campaignIdInt]
      );

      await dbRun(
        'UPDATE subscribers SET lastEngagedAt = CURRENT_TIMESTAMP WHERE id = ?',
        [subscriberIdInt]
      );
    }
  } catch (err) {
    console.error('Newsletter click tracking failed silently:', err.message);
  }

  res.redirect(302, targetUrl);
};

// Newsletter Intelligence & Analytics Report
export const getNewsletterAnalytics = async (req, res) => {
  try {
    const totalSubsRow = await dbGet('SELECT COUNT(*) as count FROM subscribers WHERE status = "active"');
    const segmentRows = await dbAll('SELECT segment, COUNT(*) as count FROM subscribers GROUP BY segment');
    const campaigns = await dbAll('SELECT * FROM newsletter_campaigns');

    let totalSent = 0;
    let totalOpens = 0;
    let totalClicks = 0;

    campaigns.forEach(c => {
      totalSent += c.totalSent || 0;
      totalOpens += c.opens || 0;
      totalClicks += c.clicks || 0;
    });

    const openRate = totalSent > 0 ? ((totalOpens / totalSent) * 100).toFixed(1) : 0;
    const ctrRate = totalOpens > 0 ? ((totalClicks / totalOpens) * 100).toFixed(1) : 0;

    const segmentBreakdown = {};
    segmentRows.forEach(r => { segmentBreakdown[r.segment] = r.count; });

    res.status(200).json({
      report: {
        totalSubscribers: totalSubsRow ? totalSubsRow.count : 0,
        segmentBreakdown,
        totalCampaignsSent: campaigns.length,
        totalEmailsSent: totalSent,
        totalOpens,
        totalClicks,
        averageOpenRatePercent: parseFloat(openRate),
        clickThroughRatePercent: parseFloat(ctrRate),
        trackingActive: true
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
