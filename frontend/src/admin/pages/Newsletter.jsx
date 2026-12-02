import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { CheckCircle2, Copy, Download, Eye, FlaskConical, Link2, MailWarning, MousePointerClick, Plus, RefreshCw, Send, Users } from "lucide-react";
import { API_BASE_URL, newsletterApi } from "../../api/api";
import {
  Badge, Button, Card, DataState, EmptyState, Field, IconButton, Input, Modal, Notice, PageHeader, SearchInput, Select,
  StatCard, Table, Tabs, Textarea, fmtDate, fmtNumber, rowsOf, useApiData, useCurrentUser,
} from "../ui";
import SubscriberList from "../components/SubscriberList";

const SEGMENTS = ["general", "policy_makers", "investors", "developers", "researchers"];
const segmentLabel = (s) => (s || "general").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export default function Newsletter() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") || "overview";
  const setTab = (t) => setParams(t === "overview" ? {} : { tab: t }, { replace: true });
  return (
    <div>
      <PageHeader title="Newsletter" description="Publish editions to the website and to subscribers' inboxes, and see who's on the list." />
      <EmailStatus />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "overview", label: "Overview" },
          { value: "subscribers", label: "Subscribers" },
          { value: "editions", label: "Editions archive" },
          { value: "campaigns", label: "Campaigns" },
        ]}
      />
      {tab === "overview" && <Overview />}
      {tab === "subscribers" && <Subscribers />}
      {tab === "editions" && <Editions />}
      {tab === "campaigns" && <Campaigns />}
    </div>
  );
}

/* ── Email set-up status ────────────────────────────────────────────────── */

function EmailStatus() {
  const { data, reload } = useApiData(() => newsletterApi.emailStatus());
  const [checking, setChecking] = useState(false);
  if (!data) return null;
  const subs = data.subscribers || {};
  const check = async () => {
    setChecking(true);
    try {
      const res = await newsletterApi.emailStatus(true);
      if (res.verify?.ok) toast.success("Connected: the mail server accepted the sign-in");
      else toast.error(res.verify?.error || "Couldn't connect to the mail server");
      reload();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setChecking(false);
    }
  };
  return data.configured ? (
    <div className="mb-6 rounded-xl border border-emerald-500/30 bg-emerald-500/[0.06] px-4 py-3 flex flex-wrap items-center gap-3 text-sm">
      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
      <span className="text-gray-200">Email is connected. Editions are sent from <b className="text-white">{data.from}</b> to {fmtNumber(subs.active)} active subscriber{subs.active === 1 ? "" : "s"}.</span>
      <Button className="ml-auto" loading={checking} onClick={check}>Test connection</Button>
    </div>
  ) : (
    <Notice tone="warn">
      <MailWarning className="w-4 h-4 inline -mt-0.5 mr-1" />
      <b>Email isn't connected yet.</b> Publishing still adds editions to the website archive, but nothing is emailed until the SMTP settings for
      {" "}<b>{data.replyTo}</b> are added in Railway (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS). {fmtNumber(subs.active)} active subscriber{subs.active === 1 ? " is" : "s are"} waiting.
    </Notice>
  );
}

/* ── Overview ───────────────────────────────────────────────────────────── */

function Overview() {
  const { data, loading, error, reload } = useApiData(() => newsletterApi.getAnalytics());
  const r = data?.report;
  const segments = Object.entries(r?.segmentBreakdown || {}).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...segments.map(([, n]) => n));

  return (
    <DataState loading={loading} error={error} onRetry={reload} data={data}>
      {r && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <StatCard icon={Users} label="Active subscribers" value={fmtNumber(r.totalSubscribers)} />
            <StatCard icon={Send} tone="blue" label="Campaigns logged" value={fmtNumber(r.totalCampaignsSent)} hint={`${fmtNumber(r.totalEmailsSent)} recipients in total`} />
            <StatCard icon={Eye} tone="green" label="Open rate" value={`${r.averageOpenRatePercent}%`} hint={`${fmtNumber(r.totalOpens)} opens`} />
            <StatCard icon={MousePointerClick} tone="purple" label="Click-through rate" value={`${r.clickThroughRatePercent}%`} hint={`${fmtNumber(r.totalClicks)} clicks`} />
          </div>
          <Card title="Subscribers by audience">
            {segments.length === 0 ? (
              <EmptyState title="No subscribers yet" />
            ) : (
              <ul className="space-y-3">
                {segments.map(([seg, n]) => (
                  <li key={seg}>
                    <div className="flex justify-between text-sm mb-1">
                      <span className="text-gray-300">{segmentLabel(seg)}</span>
                      <span className="text-gray-400">{fmtNumber(n)}</span>
                    </div>
                    <div className="h-2 rounded-full bg-gray-700 overflow-hidden">
                      <div className="h-full bg-yellow-500 rounded-full" style={{ width: `${(n / max) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
    </DataState>
  );
}

/* ── Subscribers ────────────────────────────────────────────────────────── */

function Subscribers() {
  const [adding, setAdding] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  return (
    <>
      <Card padded={false} title="Mailing list" actions={<span className="text-xs text-gray-400">Published editions are emailed to every <b>Active</b> address.</span>}>
        <SubscriberList reloadKey={reloadKey} actions={<Button variant="primary" icon={Plus} onClick={() => setAdding(true)}>Add subscriber</Button>} />
      </Card>
      <p className="mt-3 text-xs text-gray-500">
        "Sample · not emailed" addresses came with the site's demo data. They're never emailed; if one of them signs up for real, it becomes Active.
      </p>
      <AddSubscriber open={adding} onClose={() => setAdding(false)} onSaved={() => setReloadKey((k) => k + 1)} />
    </>
  );
}

function AddSubscriber({ open, onClose, onSaved }) {
  const [form, setForm] = useState({ email: "", name: "", segment: "general" });
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) return toast.error("Enter a valid email address");
    setBusy(true);
    try {
      const res = await newsletterApi.addSubscriber(form);
      toast.success(res?.message || "Subscriber added");
      setForm({ email: "", name: "", segment: "general" });
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} title="Add subscriber" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={submit}>Add</Button></>}>
      <Field label="Email" required><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
      <Field label="Name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
      <Field label="Audience" hint="Used to target campaigns."><Select value={form.segment} onChange={(e) => setForm({ ...form, segment: e.target.value })} options={SEGMENTS.map((s) => ({ value: s, label: segmentLabel(s) }))} /></Field>
    </Modal>
  );
}

/* ── Editions archive ───────────────────────────────────────────────────── */

function Editions() {
  const { data, loading, error, reload } = useApiData(() => newsletterApi.getNewsletters());
  const [composing, setComposing] = useState(false);
  const [viewing, setViewing] = useState(null);
  const rows = rowsOf(data);

  const view = async (row) => {
    try {
      setViewing(await newsletterApi.getById(row.id));
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <>
      <Card
        padded={false}
        title="Published editions"
        actions={
          <div className="flex gap-2">
            <Button icon={RefreshCw} onClick={reload}>Refresh</Button>
            <Button variant="primary" icon={Plus} onClick={() => setComposing(true)}>Publish edition</Button>
          </div>
        }
      >
        <DataState loading={loading} error={error} onRetry={reload} data={data} isEmpty={rows.length === 0} empty={<EmptyState title="No editions published yet" />}>
          <Table
            rows={rows}
            onRowClick={view}
            columns={[
              { key: "edition", label: "#", render: (n) => n.edition ?? "—", className: "w-12" },
              { key: "title", label: "Title", render: (n) => <span className="text-white">{n.title}</span> },
              { key: "description", label: "Summary", render: (n) => <span className="line-clamp-2 text-gray-400">{n.description || "—"}</span> },
              { key: "date", label: "Date", render: (n) => fmtDate(n.date) },
              { key: "readTime", label: "Read time" },
              { key: "email", label: "Emailed", render: (n) => <EmailBadge n={n} /> },
            ]}
          />
        </DataState>
      </Card>
      <Compose open={composing} onClose={() => setComposing(false)} onSaved={reload} nextEdition={Math.max(0, ...rows.map((r) => Number(r.edition) || 0)) + 1} />
      <Modal open={!!viewing} wide title={viewing ? `${viewing.edition ? `#${viewing.edition} · ` : ""}${viewing.title}` : ""} onClose={() => setViewing(null)}>
        {viewing && (
          <>
            <p className="text-xs text-gray-500">{fmtDate(viewing.date)} · {viewing.readTime}</p>
            {viewing.description && <p className="text-sm text-gray-300">{viewing.description}</p>}
            <div className="text-sm text-gray-200 whitespace-pre-wrap bg-gray-900/60 border border-gray-700 rounded-lg p-4">{viewing.content || "No content."}</div>
            {viewing.url && viewing.url !== "#" && <a className="text-sm text-yellow-400 hover:underline" href={viewing.url} target="_blank" rel="noreferrer">Open link</a>}
          </>
        )}
      </Modal>
    </>
  );
}

const EMAIL_STATE = {
  sending: { label: "Sending…", tone: "blue" },
  sent: { label: "Sent", tone: "green" },
  partial: { label: "Partly sent", tone: "yellow" },
  failed: { label: "Failed", tone: "red" },
  not_configured: { label: "Not emailed (email not set up)", tone: "gray" },
  no_subscribers: { label: "No subscribers", tone: "gray" },
  skipped: { label: "Website only", tone: "gray" },
};
function EmailBadge({ n }) {
  if (!n.emailStatus) return <span className="text-gray-500 text-xs">—</span>;
  const st = EMAIL_STATE[n.emailStatus] || { label: n.emailStatus, tone: "gray" };
  const counts = ["sending", "sent", "partial", "failed"].includes(n.emailStatus) ? ` · ${fmtNumber(n.emailSent || 0)}/${fmtNumber(n.emailRecipients || 0)}` : "";
  return <Badge tone={st.tone}>{st.label}{counts}</Badge>;
}

function Compose({ open, onClose, onSaved, nextEdition }) {
  const { user } = useCurrentUser();
  const status = useApiData(() => (open ? newsletterApi.emailStatus() : Promise.resolve(null)), [open]);
  const configured = !!status.data?.configured;
  const active = status.data?.subscribers?.active || 0;
  const [sendEmail, setSendEmail] = useState(true);
  const [testing, setTesting] = useState(false);
  const [testTo, setTestTo] = useState("");
  const blank = { title: "", edition: "", date: new Date().toISOString().slice(0, 10), description: "", content: "", readTime: "4 min read", url: "" };
  const [form, setForm] = useState(blank);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const submit = async () => {
    if (!form.title.trim()) return toast.error("A title is required");
    setBusy(true);
    try {
      const res = await newsletterApi.sendNewsletter({ ...form, edition: form.edition || nextEdition, sendEmail: configured && sendEmail });
      toast.success(res?.message || "Edition published");
      setForm(blank);
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };
  const sendTest = async () => {
    if (!form.title.trim()) return toast.error("Add a title before sending a test");
    setTesting(true);
    try {
      const res = await newsletterApi.sendTest({ ...form, edition: form.edition || nextEdition, to: testTo.trim() || undefined });
      toast.success(res?.message || "Test sent");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setTesting(false);
    }
  };
  const emailing = configured && sendEmail && active > 0;
  const publishLabel = emailing ? `Publish & email ${fmtNumber(active)} subscriber${active === 1 ? "" : "s"}` : "Publish to website";
  return (
    <Modal open={open} wide title="Publish a newsletter edition" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" icon={Send} loading={busy} onClick={submit}>{publishLabel}</Button></>}>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Field label="Title" required className="sm:col-span-2"><Input value={form.title} onChange={set("title")} /></Field>
        <Field label="Edition #"><Input type="number" placeholder={String(nextEdition)} value={form.edition} onChange={set("edition")} /></Field>
        <Field label="Date"><Input type="date" value={form.date} onChange={set("date")} /></Field>
        <Field label="Read time"><Input value={form.readTime} onChange={set("readTime")} /></Field>
        <Field label="Link (optional)"><Input type="url" placeholder="https://…" value={form.url} onChange={set("url")} /></Field>
      </div>
      <Field label="Summary" hint="Shown in the archive list and at the top of the email."><Textarea value={form.description} onChange={set("description")} /></Field>
      <Field label="Content" hint='Leave a blank line between paragraphs. Start a line with "## " for a heading or "- " for a bullet.'><Textarea value={form.content} onChange={set("content")} style={{ minHeight: 200 }} /></Field>
      <div className="rounded-xl border border-gray-700 bg-gray-900/40 p-4 space-y-3">
        <p className="text-sm font-semibold text-white">Where it goes</p>
        <p className="text-xs text-gray-400">✓ The website's newsletter archive (and the homepage), as soon as you publish.</p>
        {configured ? (
          <>
            <label className="flex items-center gap-2 text-sm text-gray-200 cursor-pointer">
              <input type="checkbox" className="accent-yellow-500" checked={sendEmail} onChange={(e) => setSendEmail(e.target.checked)} />
              Email it to {fmtNumber(active)} active subscriber{active === 1 ? "" : "s"}, from {status.data?.from}
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <Input value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder={`Send a test to ${status.data?.replyTo || user?.email || ""}`} />
              <Button icon={FlaskConical} loading={testing} onClick={sendTest}>Send test</Button>
            </div>
          </>
        ) : (
          <p className="text-xs text-yellow-300">Email isn't connected yet, so this edition won't be emailed. Add the SMTP settings in Railway to start sending.</p>
        )}
      </div>
    </Modal>
  );
}

/* ── Campaigns ──────────────────────────────────────────────────────────── */

function Campaigns() {
  const { data, loading, error, reload } = useApiData(() => newsletterApi.getCampaigns());
  const [creating, setCreating] = useState(false);
  const [tracking, setTracking] = useState(null);
  const rows = rowsOf(data);
  const rate = (a, b) => (b ? `${((a / b) * 100).toFixed(1)}%` : "—");

  return (
    <>
      <Card padded={false} title="Campaigns" actions={<Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>Log campaign</Button>}>
        <DataState loading={loading} error={error} onRetry={reload} data={data} isEmpty={rows.length === 0} empty={<EmptyState title="No campaigns logged yet" />}>
          <Table
            rows={rows}
            columns={[
              { key: "title", label: "Campaign", render: (c) => <div><p className="text-white">{c.title}</p><p className="text-xs text-gray-500">{c.subject}</p></div> },
              { key: "segment", label: "Audience", render: (c) => <Badge tone="blue">{c.segment === "all" ? "All" : segmentLabel(c.segment)}</Badge> },
              { key: "totalSent", label: "Recipients", render: (c) => fmtNumber(c.totalSent) },
              { key: "opens", label: "Opens", render: (c) => `${fmtNumber(c.opens)} (${rate(c.opens, c.totalSent)})` },
              { key: "clicks", label: "Clicks", render: (c) => `${fmtNumber(c.clicks)} (${rate(c.clicks, c.opens)})` },
              { key: "sentAt", label: "Date", render: (c) => fmtDate(c.sentAt) },
              { key: "actions", label: "", className: "w-10", render: (c) => <IconButton icon={Link2} label="Tracking links" onClick={() => setTracking(c)} /> },
            ]}
          />
        </DataState>
      </Card>
      <NewCampaign open={creating} onClose={() => setCreating(false)} onSaved={reload} />
      <TrackingLinks campaign={tracking} onClose={() => setTracking(null)} />
    </>
  );
}

function NewCampaign({ open, onClose, onSaved }) {
  const [form, setForm] = useState({ title: "", subject: "", segment: "all" });
  const [busy, setBusy] = useState(false);
  const options = useMemo(() => [{ value: "all", label: "All subscribers" }, ...SEGMENTS.map((s) => ({ value: s, label: segmentLabel(s) }))], []);
  const submit = async () => {
    if (!form.title.trim() || !form.subject.trim()) return toast.error("Title and subject are required");
    setBusy(true);
    try {
      const res = await newsletterApi.createCampaign(form);
      toast.success(`Campaign logged for ${fmtNumber(res?.totalSent)} subscribers`);
      setForm({ title: "", subject: "", segment: "all" });
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} title="Log a campaign" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={submit}>Log campaign</Button></>}>
      <p className="text-xs text-gray-400">Records the campaign and its audience size for reporting. Opens and clicks are counted when tracked links are used in the email.</p>
      <Field label="Campaign name" required><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
      <Field label="Email subject" required><Input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} /></Field>
      <Field label="Audience"><Select value={form.segment} onChange={(e) => setForm({ ...form, segment: e.target.value })} options={options} /></Field>
    </Modal>
  );
}

// Open/click tracking URLs to paste into a campaign email. {{subscriber_id}} is
// replaced per recipient by whatever tool sends the email.
function TrackingLinks({ campaign, onClose }) {
  if (!campaign) return null;
  const base = `${API_BASE_URL}/track`;
  const links = [
    { label: "Open-tracking pixel", hint: "Add as a 1×1 image at the bottom of the email.", value: `<img src="${base}/open/${campaign.id}/{{subscriber_id}}" width="1" height="1" alt="" />` },
    { label: "Tracked link", hint: "Use instead of a plain link; replace the url= value with your destination.", value: `${base}/click/${campaign.id}/{{subscriber_id}}?url=https://www.africaweb3institute.org/publications` },
  ];
  const copy = async (text) => {
    try { await navigator.clipboard.writeText(text); toast.success("Copied"); } catch { toast.error("Couldn't copy"); }
  };
  return (
    <Modal open wide title={`Tracking links · ${campaign.title}`} onClose={onClose}>
      <p className="text-xs text-gray-400">Paste these into the campaign email so opens and clicks are counted here. Replace <code className="text-yellow-300">{"{{subscriber_id}}"}</code> with each recipient's subscriber ID (most email tools can merge this in).</p>
      {links.map((l) => (
        <div key={l.label}>
          <p className="text-xs font-medium text-gray-300 mb-1">{l.label}</p>
          <div className="flex gap-2">
            <code className="flex-1 text-xs text-gray-200 bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 break-all">{l.value}</code>
            <IconButton icon={Copy} label="Copy" onClick={() => copy(l.value)} />
          </div>
          <p className="text-xs text-gray-500 mt-1">{l.hint}</p>
        </div>
      ))}
    </Modal>
  );
}
