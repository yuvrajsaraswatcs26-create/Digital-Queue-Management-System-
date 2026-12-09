import React, { useEffect, useState } from "react";
import {
  padToken,
  queueEngine,
  type ApiError,
  type QueueSummary,
  type SourceKind,
  type User,
} from "../lib/queueStore";
import { OfficeBuildingSvg, SourceTag, StatusBadge } from "./OfficeArtwork";

interface JoinQueuePageProps {
  user: User | null;
  onNavigate: (route: string) => void;
  onToast: (msg: string, type?: "ok" | "err" | "warn" | "") => void;
  onConfirm: (title: string, msg: string) => Promise<boolean>;
}

export function JoinQueuePage({
  user,
  onNavigate,
  onToast,
  onConfirm,
}: JoinQueuePageProps) {
  const [queues, setQueues] = useState<QueueSummary[] | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [joinedBanner, setJoinedBanner] = useState<{
    queueName: string;
    seq: number;
    ahead: number;
  } | null>(null);

  // Checklist form state
  const [selectedOffice, setSelectedOffice] = useState<string>("Admissions Office");
  const [purpose, setPurpose] = useState("");
  const [prepErr, setPrepErr] = useState("");
  const [prepLoading, setPrepLoading] = useState(false);
  const [checklist, setChecklist] = useState<{
    items: string[];
    message: string;
    source: SourceKind;
    checked: boolean[];
  } | null>(null);

  const loadQueues = async () => {
    try {
      const list = await queueEngine.queues();
      setQueues(list);
      setLoadErr(null);
      if (list.length > 0 && !list.some((q) => q.name === selectedOffice)) {
        setSelectedOffice(list[0].name);
      }
    } catch {
      setLoadErr("Couldn’t load queues.");
    }
  };

  useEffect(() => {
    void loadQueues();
    const unsub = queueEngine.subscribe(() => {
      void loadQueues();
    });
    const timer = window.setInterval(() => {
      void loadQueues();
    }, 5000);
    return () => {
      unsub();
      window.clearInterval(timer);
    };
  }, []);

  const handleJoin = async (qId: string) => {
    if (!user) {
      onToast("Log in to join a queue", "warn");
      onNavigate("auth");
      return;
    }
    const q = queues?.find((x) => x.id === qId);
    if (!q) return;
    const confirmed = await onConfirm(
      `Join ${q.name}?`,
      "You’ll receive the next available token number."
    );
    if (!confirmed) return;

    try {
      const token = await queueEngine.join(qId);
      setJoinedBanner({ queueName: q.name, seq: token.seq, ahead: token.ahead });
      onToast(`You’re in! Token ${padToken(token.seq)}`, "ok");
      void loadQueues();
    } catch (e) {
      const err = e as ApiError;
      onToast(err.message || "Could not join queue", err.status === 409 ? "warn" : "err");
    }
  };

  const handleSimJoin = async () => {
    const openQ = queues?.find((q) => q.status === "open");
    if (!openQ) {
      onToast("No open queue available", "warn");
      return;
    }
    try {
      const [first, second] = await queueEngine.simJoin(openQ.id);
      onToast(
        `Two simultaneous requests got ${padToken(first.seq)} and ${padToken(second.seq)}`,
        "ok"
      );
      void loadQueues();
    } catch (e) {
      const err = e as ApiError;
      onToast(err.message || "Simulation failed", "err");
    }
  };

  const handleChecklistSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const p = purpose.trim();
    setPrepErr("");
    if (p.length < 3) {
      setPrepErr("Please describe your purpose (at least 3 characters).");
      return;
    }
    setPrepLoading(true);
    try {
      const res = await queueEngine.prepareChecklist(selectedOffice, p);
      setChecklist({
        items: res.items,
        message: res.message,
        source: res.source,
        checked: res.items.map(() => false),
      });
    } catch {
      onToast("Assistant unavailable.", "err");
    } finally {
      setPrepLoading(false);
    }
  };

  const toggleCheckItem = (idx: number) => {
    if (!checklist) return;
    const nextChecked = checklist.checked.map((c, i) => (i === idx ? !c : c));
    const doneCount = nextChecked.filter(Boolean).length;
    setChecklist({ ...checklist, checked: nextChecked });
    if (doneCount === checklist.items.length) {
      onToast("All set! You’re ready for your visit 🎉", "ok");
    }
  };

  const checkedCount = checklist ? checklist.checked.filter(Boolean).length : 0;
  const totalItems = checklist ? checklist.items.length : 0;
  const progressPct = totalItems > 0 ? (checkedCount / totalItems) * 100 : 0;

  return (
    <div>
      <section className="pt-2 pb-5">
        <p className="inline-flex items-center gap-2 text-xs font-semibold tracking-[0.12em] uppercase text-[#22e08a] m-0">
          <i className="qf-dot" /> Live · GLA University
        </p>
        <h1 className="text-[clamp(2rem,6vw,3.5rem)] font-extrabold leading-[1.06] tracking-tight my-2 text-balance">
          Skip the crowd.
          <br />
          <span className="grad">Hold your place.</span>
        </h1>
        <p className="text-[#8a98b5] max-w-xl">
          Join an office queue from your phone and watch your turn get closer in real time.
        </p>
      </section>

      <div className="grid gap-5">
        <div>
          {joinedBanner && (
            <div className="qf-card border-[#22e08a] text-center mb-4">
              <small className="text-[#8a98b5]">
                Your token for {joinedBanner.queueName}
              </small>
              <div className="qf-big pop !text-[5rem] font-num">
                {padToken(joinedBanner.seq)}
              </div>
              <p className="my-2">
                <b>{joinedBanner.ahead}</b>{" "}
                {joinedBanner.ahead === 1 ? "person" : "people"} ahead of you
              </p>
              <button
                type="button"
                className="qf-btn mt-1"
                onClick={() => onNavigate("token")}
              >
                Open My Token
              </button>
            </div>
          )}

          {loadErr ? (
            <div
              className="text-center p-7 border border-dashed border-[#ff5d6c] rounded-2xl text-[#ff5d6c]"
              role="alert"
            >
              {loadErr}
              <br />
              <button
                type="button"
                className="qf-btn ghost sm mt-3"
                onClick={() => void loadQueues()}
              >
                Try again
              </button>
            </div>
          ) : !queues ? (
            <div className="grid gap-3.5 grid-cols-[repeat(auto-fit,minmax(min(100%,340px),1fr))] mb-3.5">
              <div className="qf-card sk-shimmer" />
              <div className="qf-card sk-shimmer" />
            </div>
          ) : queues.length === 0 ? (
            <div className="text-center p-7 border border-dashed border-[rgba(70,120,255,0.2)] rounded-2xl text-[#8a98b5]">
              No queues are open today.
            </div>
          ) : (
            <div className="grid gap-3.5 grid-cols-[repeat(auto-fit,minmax(min(100%,340px),1fr))] mb-3.5">
              {queues.map((q) => (
                <article key={q.id} className="qf-card">
                  <div className="flex justify-between items-center gap-3 flex-wrap">
                    <div className="flex gap-4 items-center">
                      <span className="qo">
                        <OfficeBuildingSvg
                          kind={/account/i.test(q.name) ? "acc" : "adm"}
                          isOpen={Boolean(q.serving)}
                        />
                      </span>
                      <h3 className="text-[1.45rem] font-bold m-0">{q.name}</h3>
                    </div>
                    <StatusBadge status={q.status} />
                  </div>

                  <div className="flex gap-6 my-3.5">
                    <div>
                      <b className="block text-[1.9rem] leading-none font-num">{q.waiting}</b>
                      <small className="text-[#8a98b5]">waiting</small>
                    </div>
                    <div>
                      <b className="block text-[1.9rem] leading-none font-num">
                        {padToken(q.serving)}
                      </b>
                      <small className="text-[#8a98b5]">now serving</small>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="qf-btn w-full"
                    disabled={q.status !== "open"}
                    onClick={() => void handleJoin(q.id)}
                  >
                    Join Queue
                  </button>
                </article>
              ))}
            </div>
          )}

          <button
            type="button"
            className="qf-btn ghost sm"
            onClick={() => void handleSimJoin()}
          >
            Demo: fire 2 simultaneous joins
          </button>
        </div>

        <aside className="qf-card">
          <h3 className="text-xl font-bold mb-1">What should I bring?</h3>
          <p className="text-[#8a98b5] mt-0 mb-3 text-sm">
            Get a quick document checklist.
          </p>
          <form onSubmit={(e) => void handleChecklistSubmit(e)} noValidate>
            <label htmlFor="pq" className="block text-sm text-[#8a98b5]">
              Office
            </label>
            <select
              id="pq"
              value={selectedOffice}
              onChange={(e) => setSelectedOffice(e.target.value)}
              className="w-full text-[#e8eefc] bg-black/45 border border-[rgba(70,120,255,0.2)] rounded-[10px] px-3 py-2.5 mt-1 mb-2"
            >
              {(queues ?? [
                { id: "q1", name: "Admissions Office" },
                { id: "q2", name: "Accounts Office" },
              ]).map((q) => (
                <option key={q.id} value={q.name}>
                  {q.name}
                </option>
              ))}
            </select>

            <label htmlFor="pp" className="block text-sm text-[#8a98b5]">
              Purpose of your visit
            </label>
            <input
              id="pp"
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              placeholder="e.g. fee refund, admission form"
              className="w-full text-[#e8eefc] bg-black/45 border border-[rgba(70,120,255,0.2)] rounded-[10px] px-3 py-2.5 mt-1 mb-2"
            />
            <p className="text-[#ff5d6c] text-sm min-h-[1.1em] m-0 mb-2">{prepErr}</p>
            <button type="submit" className="qf-btn w-full" disabled={prepLoading}>
              {prepLoading ? "Preparing checklist..." : "Get checklist"}
            </button>
          </form>

          {prepLoading && (
            <p className="text-[#8a98b5] mt-3 text-sm">Preparing your checklist...</p>
          )}

          {!prepLoading && checklist && (
            <div className="mt-3">
              <div className="h-1.5 rounded-full bg-white/10 overflow-hidden my-1.5">
                <span
                  className="block h-full rounded-full bg-gradient-to-r from-[#3b82f6] to-[#22e08a] transition-all duration-500"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <small className="text-[#8a98b5]">
                <b className="text-[#e8eefc]">{checkedCount}</b> / {totalItems} ready
              </small>
              <ul className="list-none p-0 my-2">
                {checklist.items.map((item, idx) => (
                  <li key={item} style={{ animationDelay: `${idx * 0.1}s` }}>
                    <label className="flex gap-2.5 items-center px-2.5 py-2 my-1 rounded-[10px] border border-[rgba(70,120,255,0.2)] text-[#e8eefc] cursor-pointer text-[0.95rem] hover:bg-[#3b82f6]/10 transition">
                      <input
                        type="checkbox"
                        checked={checklist.checked[idx] ?? false}
                        onChange={() => toggleCheckItem(idx)}
                        className="sr-only"
                      />
                      <span className="chk-bx">
                        <svg viewBox="0 0 20 20" aria-hidden="true">
                          <path d="M4 10.5l4 4 8-9" />
                        </svg>
                      </span>
                      <span className="chk-tx">{item}</span>
                    </label>
                  </li>
                ))}
              </ul>
              <p className="text-[#8a98b5] text-sm my-1.5">{checklist.message}</p>
              <SourceTag source={checklist.source} />
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
