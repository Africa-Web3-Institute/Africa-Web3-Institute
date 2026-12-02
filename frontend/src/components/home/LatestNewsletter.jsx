// Homepage: the latest newsletter editions (published from the admin console), with a
// signup. Hidden until there's at least one edition, so the page never shows an empty block.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Calendar, Clock, Mail } from "lucide-react";
import { useLanguage } from "../../lib/LanguageContext";
import { newsletterApi } from "../../api/api";
import Reveal from "../common/Reveal";

const COPY = {
  en: {
    eyebrow: "The AWI Newsletter",
    heading: "Intelligence briefs, straight to your inbox",
    sub: "Policy shifts, market data and what they mean for Africa's Web3 ecosystem.",
    latest: "Latest edition",
    issue: "Issue",
    read: "Read this edition",
    archive: "Browse all editions",
    placeholder: "Your email address",
    cta: "Subscribe",
    success: "You're subscribed. The next edition will land in your inbox.",
    already: "You're already on the list. Thank you!",
    invalid: "Please enter a valid email address.",
    failed: "We couldn't subscribe you just now. Please try again.",
  },
  fr: {
    eyebrow: "La newsletter de l'AWI",
    heading: "Des notes de veille, directement dans votre boîte mail",
    sub: "Évolutions réglementaires, données de marché et leur portée pour l'écosystème Web3 africain.",
    latest: "Dernière édition",
    issue: "Numéro",
    read: "Lire cette édition",
    archive: "Voir toutes les éditions",
    placeholder: "Votre adresse e-mail",
    cta: "S'abonner",
    success: "Vous êtes abonné. La prochaine édition arrivera dans votre boîte mail.",
    already: "Vous êtes déjà inscrit. Merci !",
    invalid: "Veuillez entrer une adresse e-mail valide.",
    failed: "L'inscription n'a pas abouti. Veuillez réessayer.",
  },
};

const fmt = (d, lang) => {
  const date = d ? new Date(`${String(d).slice(0, 10)}T00:00:00`) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString(lang === "fr" ? "fr-FR" : "en-GB", { day: "numeric", month: "long", year: "numeric" }) : d || "";
};

export default function LatestNewsletter() {
  const { language } = useLanguage();
  const C = COPY[language] || COPY.en;
  const [editions, setEditions] = useState([]);
  const [email, setEmail] = useState("");
  const [state, setState] = useState({ type: "", text: "" });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    newsletterApi
      .getNewsletters()
      .then((d) => setEditions(Array.isArray(d) ? d : Array.isArray(d?.data) ? d.data : []))
      .catch(() => setEditions([]));
  }, []);

  if (!editions.length) return null;
  const [lead, ...rest] = editions;
  const linkFor = (e) => (e.url && e.url !== "#" ? e.url : "/newsletters/archive");
  const isExternal = (e) => /^https?:\/\//.test(linkFor(e));

  const subscribe = async (ev) => {
    ev.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setState({ type: "error", text: C.invalid });
    setBusy(true);
    try {
      const res = await newsletterApi.subscribe({ email: email.trim(), source: "homepage-newsletter" });
      setState({ type: "ok", text: res?.alreadySubscribed ? C.already : C.success });
      setEmail("");
    } catch {
      setState({ type: "error", text: C.failed });
    } finally {
      setBusy(false);
    }
  };

  const EditionLink = ({ e, className, style, children }) =>
    isExternal(e) ? (
      <a href={linkFor(e)} target="_blank" rel="noreferrer" className={className} style={style}>{children}</a>
    ) : (
      <Link to={linkFor(e)} className={className} style={style}>{children}</Link>
    );

  return (
    <section className="py-20 lg:py-24 border-b border-border" style={{ backgroundColor: "#F8F7F2" }}>
      <div className="max-w-7xl mx-auto px-6 lg:px-8">
        <Reveal className="text-center mb-10 lg:mb-12">
          <p className="text-xs font-semibold tracking-[0.22em] uppercase mb-3" style={{ color: "#D4A017" }}>{C.eyebrow}</p>
          <h2 className="text-3xl md:text-4xl font-bold text-secondary">{C.heading}</h2>
          <p className="mt-3 text-muted-foreground max-w-2xl mx-auto">{C.sub}</p>
        </Reveal>

        <div className="grid gap-5 lg:gap-6 lg:grid-cols-5">
          {/* Latest edition */}
          <Reveal className="lg:col-span-3">
            <article className="h-full rounded-2xl overflow-hidden flex flex-col" style={{ backgroundColor: "#0B1437" }}>
              <div className="p-7 lg:p-9 flex-1 flex flex-col">
                <div className="flex flex-wrap items-center gap-3 text-[0.75rem]" style={{ color: "#CBD5E1" }}>
                  <span className="px-2.5 py-1 rounded-full font-bold tracking-wider uppercase" style={{ backgroundColor: "rgba(212,160,23,0.15)", color: "#D4A017" }}>{C.latest}</span>
                  {lead.edition && <span>{C.issue} #{lead.edition}</span>}
                  {lead.date && <span className="inline-flex items-center gap-1"><Calendar className="w-3.5 h-3.5" /> {fmt(lead.date, language)}</span>}
                  {lead.readTime && <span className="inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> {lead.readTime}</span>}
                </div>
                <h3 className="mt-4 text-2xl lg:text-[1.75rem] font-bold leading-snug text-white">{lead.title}</h3>
                {lead.description && <p className="mt-3 text-[0.95rem] leading-relaxed" style={{ color: "#CBD5E1" }}>{lead.description}</p>}
                <div className="mt-auto pt-7 flex flex-wrap gap-3">
                  <EditionLink e={lead} className="inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold hover:opacity-90 transition-opacity" style={{ backgroundColor: "#D4A017", color: "#0B1437" }}>
                    {C.read} <ArrowRight className="w-4 h-4" />
                  </EditionLink>
                  <Link to="/newsletters/archive" className="inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold text-white border border-white/20 hover:border-white/50 transition-colors">
                    {C.archive}
                  </Link>
                </div>
              </div>
            </article>
          </Reveal>

          {/* Earlier editions + signup */}
          <Reveal className="lg:col-span-2 flex flex-col gap-5">
            {rest.slice(0, 2).map((e) => (
              <EditionLink key={e.id} e={e} className="group block bg-white border border-border rounded-2xl p-5 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg hover:border-[#D4A017]/40">
                <p className="text-[0.72rem] text-muted-foreground">
                  {e.edition ? `${C.issue} #${e.edition} · ` : ""}{fmt(e.date, language)}
                </p>
                <p className="mt-1.5 font-bold text-secondary leading-snug group-hover:text-[#B8860B] transition-colors">{e.title}</p>
              </EditionLink>
            ))}
            <form onSubmit={subscribe} className="bg-white border border-border rounded-2xl p-5">
              <p className="flex items-center gap-2 font-semibold text-secondary"><Mail className="w-4 h-4" style={{ color: "#D4A017" }} /> {C.cta}</p>
              <div className="mt-3 flex gap-2">
                <input
                  type="email"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); setState({ type: "", text: "" }); }}
                  placeholder={C.placeholder}
                  aria-label={C.placeholder}
                  className="min-w-0 flex-1 rounded-lg border border-gray-300 bg-[#F9FAFB] px-3.5 py-2.5 text-sm text-[#111827] placeholder:text-[#9CA3AF] outline-none focus:border-[#D4A017]"
                />
                <button type="submit" disabled={busy} className="shrink-0 rounded-lg px-4 py-2.5 text-sm font-semibold disabled:opacity-60" style={{ backgroundColor: "#D4A017", color: "#0B1437" }}>
                  {busy ? "…" : C.cta}
                </button>
              </div>
              {state.text && <p className={`mt-2 text-xs ${state.type === "ok" ? "text-[#B8860B] font-semibold" : "text-red-600"}`}>{state.text}</p>}
            </form>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
