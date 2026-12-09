import React, { useEffect, useRef, useState } from "react";
import { padToken, queueEngine, type SourceKind, type User } from "../lib/queueStore";
import { speakText } from "../lib/sound";
import { SourceTag } from "./OfficeArtwork";

interface QueueBotProps {
  user: User | null;
  voiceEnabled: boolean;
  onNavigate: (route: string) => void;
}

interface BotMessage {
  id: string;
  role: "me" | "bot";
  text: string;
  source?: SourceKind;
  loading?: boolean;
  links?: Array<{ label: string; route: string }>;
}

const QUICK_CHIPS = [
  "How do I join a queue?",
  "Which office should I visit?",
  "What should I bring?",
  "What do token statuses mean?",
  "How long will I wait?",
];

const NAV_RULES: Array<[RegExp, string, string]> = [
  [/join|queue|office|fee|refund|scholar|admission|course|bring|document/, "Open Join Queue", "join"],
  [/token|status|wait|position|called|cancel/, "Open My Token", "token"],
  [/board|screen|serving/, "Open Live Board", "board"],
];

function mockBotReply(q: string): string {
  const k = q.toLowerCase();
  const has = (r: RegExp) => r.test(k);
  if (has(/status|mean|called|served|no.?show/)) {
    return "Waiting = you’re in line. Called = go to the counter now (the app rings loudly). Served = you’re done. Cancelled = you left the line. No-show = you didn’t reach the counter when called.";
  }
  if (has(/cancel/)) {
    return "Open My Token and press Cancel token (only while you’re waiting). You can rejoin later, but you’ll get a new, later number.";
  }
  if (has(/ring|sound|notify|alert/)) {
    return "When your token is called, the app rings loudly and shows a banner. Tap once anywhere on the page so your browser allows sound, and keep this tab open.";
  }
  if (has(/board|screen|tv/)) {
    return "The Live Board shows who is being served right now and the next 5 tokens for each office. It updates by itself every few seconds.";
  }
  if (has(/login|log in|register|sign|password/)) {
    return "Tap Login at the top, then Continue with Google for one-tap sign-in, or Register with your name, email and a password of 6+ characters.";
  }
  if (has(/wait|long|time|minute|when/)) {
    return "Once you join, My Token shows an estimated wait based on how fast the counter is moving. Check the Live Board to see who is being served now.";
  }
  if (has(/fee|refund|scholar|receipt|account/)) {
    return "Fees, refunds, scholarships and receipts are handled by the Accounts Office. Join the Accounts queue from the Join Queue page.";
  }
  if (has(/admission|admit|course|enrol|branch/)) {
    return "Admission forms, marksheets and enrolment are handled by the Admissions Office. Join the Admissions queue from the Join Queue page.";
  }
  if (has(/bring|document|paper|need/)) {
    return "Usually: your student ID or admit card, a passport-size photo and copies of your documents. For a tailored list, use the “What should I bring?” box on Join Queue.";
  }
  if (has(/join|queue|token|start|how/)) {
    return "Log in (or register), open Join Queue, pick Admissions or Accounts, press Join Queue and confirm. You’ll get a token number and your live place in line.";
  }
  if (has(/office|where|which/)) {
    return "Admissions Office: admission forms, marksheets, enrolment. Accounts Office: fees, refunds, scholarships, receipts. Tell me your reason and I’ll point you to the right one.";
  }
  return "I can help with joining a queue, token statuses, which office to visit, documents to bring and wait times. Try one of the buttons below!";
}

async function buildLiveContext(user: User | null): Promise<string> {
  const qs = await queueEngine.queues();
  let s =
    "Queues now: " +
    qs
      .map(
        (q) =>
          `${q.name} (${q.status}, ${q.waiting} waiting, now serving ${padToken(q.serving)})`
      )
      .join("; ");

  if (!user) {
    s += ". Visitor is not logged in.";
  } else if (user.role !== "staff") {
    const t = await queueEngine.mine();
    if (t) {
      s += `. Visitor's token: ${padToken(t.seq)} at ${t.queue}, status ${t.st}${
        t.st === "waiting" ? `, ${t.ahead} people ahead` : ""
      }.`;
    } else {
      s += ". Visitor has no active token.";
    }
  }
  return s;
}

export function QueueBot({ user, voiceEnabled, onNavigate }: QueueBotProps) {
  const [open, setOpen] = useState(false);
  const [nudgeVisible, setNudgeVisible] = useState(false);
  const [greeted, setGreeted] = useState(false);
  const [messages, setMessages] = useState<BotMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);

  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const showTimer = window.setTimeout(() => {
      if (!open && !greeted) {
        setNudgeVisible(true);
        window.setTimeout(() => setNudgeVisible(false), 8000);
      }
    }, 4000);
    return () => window.clearTimeout(showTimer);
  }, []);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, open]);

  const toggleOpen = (force?: boolean) => {
    const next = force === undefined ? !open : force;
    setOpen(next);
    setNudgeVisible(false);
    if (next) {
      if (!greeted) {
        setGreeted(true);
        setMessages([
          {
            id: "greet",
            role: "bot",
            text: "Hi! I’m QueueBot 👋 New to QueueFlow? I can explain how tokens work, which office to visit and what to bring.",
          },
        ]);
      }
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
  };

  const sendMessage = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || busy) return;

    setBusy(true);
    setInput("");
    const userMsgId = `u-${Date.now()}`;
    const botMsgId = `b-${Date.now()}`;

    const historySnapshot = messages
      .filter((m) => !m.loading && m.id !== "greet")
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: "me", text },
      { id: botMsgId, role: "bot", text: "", loading: true },
    ]);

    let replyText = "";
    let source: SourceKind = "mock";

    try {
      const liveContext = await buildLiveContext(user);
      const res = await fetch("/api/bot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          liveContext,
          history: historySnapshot,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { text?: string };
        if (data.text && data.text.trim()) {
          replyText = data.text.trim();
          source = "api";
        }
      }
    } catch {
      // Fallback to mock
    }

    if (!replyText) {
      await new Promise((r) => setTimeout(r, 450));
      replyText = mockBotReply(text);
      source = "mock";
    }

    if (voiceEnabled) {
      speakText(replyText, 1);
    }

    const links = NAV_RULES.filter(([rx]) => rx.test(text.toLowerCase()))
      .slice(0, 2)
      .map(([, label, route]) => ({ label, route }));

    setMessages((prev) =>
      prev.map((m) =>
        m.id === botMsgId
          ? { ...m, text: replyText, source, loading: false, links }
          : m
      )
    );
    setBusy(false);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => toggleOpen()}
        aria-label="Open QueueBot help assistant"
        aria-expanded={open}
        className="botfab fixed right-3.5 bottom-[78px] z-44 w-[58px] h-[58px] rounded-full border-0 cursor-pointer bg-gradient-to-br from-[#3b82f6] to-[#22e08a] grid place-items-center shadow-[0_8px_28px_rgba(59,130,246,0.5)]"
      >
        <svg viewBox="0 0 40 40" width="32" height="32" aria-hidden="true">
          <line
            x1="20"
            y1="6"
            x2="20"
            y2="10"
            stroke="#03140c"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <circle className="bot-ant" cx="20" cy="4.5" r="2.6" fill="#03140c" />
          <rect x="6" y="10" width="28" height="23" rx="8" fill="#03140c" />
          <circle className="bot-eye" cx="14" cy="21" r="3.4" fill="#22e08a" />
          <circle className="bot-eye" cx="26" cy="21" r="3.4" fill="#22e08a" />
          <path
            d="M14 28q6 3 12 0"
            stroke="#3b82f6"
            strokeWidth="2"
            fill="none"
            strokeLinecap="round"
          />
        </svg>
      </button>

      {nudgeVisible && !open && (
        <div className="fixed right-20 bottom-[90px] z-44 bg-[#0b1322] border border-[#22e08a] rounded-xl px-3 py-2 text-sm slide-in">
          New here? Ask me anything 👋
        </div>
      )}

      {open && (
        <section
          role="dialog"
          aria-label="QueueBot assistant"
          className="fixed right-3 bottom-[148px] z-45 w-[min(380px,calc(100vw-24px))] h-[min(480px,calc(100vh-220px))] min-h-[260px] flex flex-col bg-[#08101e] border border-[rgba(70,120,255,0.2)] rounded-[18px] shadow-[0_20px_60px_rgba(0,0,0,0.75)] overflow-hidden"
        >
          <div className="flex items-center gap-1.5 px-3.5 py-3 border-b border-[rgba(70,120,255,0.2)] bg-gradient-to-r from-[#3b82f6]/20 to-[#22e08a]/12">
            <b>🤖 QueueBot</b>
            <small className="text-[#8a98b5]"> · guide for new visitors</small>
            <button
              type="button"
              className="qf-btn ghost sm ml-auto"
              aria-label="Close assistant"
              onClick={() => toggleOpen(false)}
            >
              ✕
            </button>
          </div>

          <div
            ref={listRef}
            aria-live="polite"
            className="flex-1 overflow-y-auto p-3 flex flex-col gap-2.5"
          >
            {messages.map((m) => (
              <div
                key={m.id}
                className={`max-w-[90%] ${m.role === "me" ? "self-end" : ""}`}
              >
                <div
                  className={`px-3 py-2 rounded-[14px] whitespace-pre-wrap text-[0.92rem] ${
                    m.role === "me"
                      ? "bg-gradient-to-r from-[#3b82f6] to-[#1fb589] text-[#03140c] font-semibold"
                      : "bg-[#3b82f6]/14 border border-[rgba(70,120,255,0.2)]"
                  }`}
                >
                  {m.loading ? (
                    <span className="typing-dots inline-flex gap-1 py-1">
                      <i />
                      <i />
                      <i />
                    </span>
                  ) : (
                    m.text
                  )}
                </div>
                {!m.loading && m.source && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5 items-center">
                    <SourceTag source={m.source} />
                    {m.links?.map((link) => (
                      <button
                        key={link.route}
                        type="button"
                        className="text-xs text-[#e8eefc] bg-transparent border border-[#22e08a] rounded-full px-2.5 py-1 cursor-pointer hover:bg-[#22e08a]/15"
                        onClick={() => {
                          onNavigate(link.route);
                          if (window.innerWidth < 700) toggleOpen(false);
                        }}
                      >
                        {link.label} →
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="flex gap-1.5 overflow-x-auto px-3 py-1.5">
            {QUICK_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                className="flex-none text-xs text-[#e8eefc] bg-transparent border border-[#22e08a] rounded-full px-3 py-1 cursor-pointer hover:bg-[#22e08a]/15 whitespace-nowrap"
                onClick={() => void sendMessage(chip)}
              >
                {chip}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            autoComplete="off"
            className="flex gap-2 px-3 py-2.5 border-t border-[rgba(70,120,255,0.2)]"
          >
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about tokens, offices, documents…"
              aria-label="Message to QueueBot"
              maxLength={200}
              className="flex-1 text-[#e8eefc] bg-black/45 border border-[rgba(70,120,255,0.2)] rounded-[10px] px-3 py-2 m-0"
            />
            <button type="submit" className="qf-btn sm" disabled={busy}>
              Send
            </button>
          </form>
        </section>
      )}
    </>
  );
}
