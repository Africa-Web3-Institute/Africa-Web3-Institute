// The newsletter mailing list: everyone published editions are emailed to.
// Used on the Newsletter page and (compact) on the superadmin dashboard.
import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Download, Mail } from "lucide-react";
import { newsletterApi } from "../../api/api";
import { Badge, Button, DataState, EmptyState, SearchInput, Select, Table, fmtDate, rowsOf, useApiData } from "../ui";

const STATUS = {
  active: { label: "Active", tone: "green" },
  unsubscribed: { label: "Unsubscribed", tone: "gray" },
  sample: { label: "Sample · not emailed", tone: "yellow" },
};

const sourceLabel = (s) => (s || "website").replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export const exportSubscribersCsv = (rows) => {
  const header = "email,name,status,source,subscribedAt\n";
  const body = rows.map((s) => [s.email, s.name, s.status, s.source, s.subscribedAt].map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([header + body], { type: "text/csv" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `awi-newsletter-subscribers-${new Date().toISOString().slice(0, 10)}.csv` });
  a.click();
  URL.revokeObjectURL(url);
};

export default function SubscriberList({ compact = false, actions = null, reloadKey = 0 }) {
  const { data, loading, error, reload } = useApiData(() => newsletterApi.getList(), [reloadKey]);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState(compact ? "active" : "all");
  const all = rowsOf(data);
  const counts = all.reduce((acc, s) => ((acc[s.status] = (acc[s.status] || 0) + 1), acc), {});
  const rows = all.filter((s) => {
    const q = query.trim().toLowerCase();
    return (status === "all" || s.status === status) && (!q || `${s.email} ${s.name || ""}`.toLowerCase().includes(q));
  });
  const shown = compact ? rows.slice(0, 8) : rows;

  return (
    <div>
      <div className={`flex flex-col sm:flex-row gap-3 ${compact ? "mb-3" : "p-4 border-b border-gray-700"}`}>
        <SearchInput value={query} onChange={setQuery} placeholder="Search email or name…" className="flex-1" />
        <div className="sm:w-56">
          <Select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            options={[
              { value: "all", label: `All (${all.length})` },
              { value: "active", label: `Active (${counts.active || 0})` },
              { value: "unsubscribed", label: `Unsubscribed (${counts.unsubscribed || 0})` },
              { value: "sample", label: `Sample data (${counts.sample || 0})` },
            ]}
          />
        </div>
        <Button icon={Download} onClick={() => exportSubscribersCsv(rows)} disabled={!rows.length}>CSV</Button>
        {actions}
      </div>
      <DataState loading={loading} error={error} onRetry={reload} data={data} isEmpty={rows.length === 0} empty={<EmptyState title={all.length ? "No subscribers match" : "No subscribers yet"} description={all.length ? undefined : "People who sign up on the website will appear here."} />}>
        {compact ? (
          <ul className="divide-y divide-gray-700/60">
            {shown.map((s) => (
              <li key={s.id} className="flex items-center gap-3 py-2.5">
                <span className="w-8 h-8 rounded-full bg-gray-700 flex items-center justify-center shrink-0"><Mail className="w-3.5 h-3.5 text-gray-300" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm text-gray-200 truncate">{s.email}</span>
                  <span className="block text-[11px] text-gray-500">{sourceLabel(s.source)} · {fmtDate(s.subscribedAt)}</span>
                </span>
                <Badge tone={STATUS[s.status]?.tone || "gray"}>{STATUS[s.status]?.label || s.status}</Badge>
              </li>
            ))}
          </ul>
        ) : (
          <Table
            rows={shown}
            columns={[
              { key: "email", label: "Email", render: (s) => <span className="text-white">{s.email}</span> },
              { key: "name", label: "Name", render: (s) => s.name || "—" },
              { key: "source", label: "Signed up from", render: (s) => <span className="text-gray-300">{sourceLabel(s.source)}</span> },
              { key: "status", label: "Status", render: (s) => <Badge tone={STATUS[s.status]?.tone || "gray"}>{STATUS[s.status]?.label || s.status}</Badge> },
              { key: "subscribedAt", label: "Subscribed", render: (s) => fmtDate(s.subscribedAt) },
            ]}
          />
        )}
        {compact && rows.length > shown.length && (
          <Link to="/admin/newsletter?tab=subscribers" className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-yellow-400 hover:text-yellow-300">
            See all {rows.length} <ArrowRight className="w-3 h-3" />
          </Link>
        )}
      </DataState>
    </div>
  );
}
