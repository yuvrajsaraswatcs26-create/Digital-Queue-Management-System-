import React, { useCallback, useEffect, useRef, useState } from "react";
import { AuthPage } from "./components/AuthPage";
import { CounterConsolePage } from "./components/CounterConsolePage";
import { JoinQueuePage } from "./components/JoinQueuePage";
import { LiveBoardPage } from "./components/LiveBoardPage";
import { MyTokenPage } from "./components/MyTokenPage";
import { QueueBot } from "./components/QueueBot";
import { queueEngine, TURN_SECONDS, type TokenStatus, type User } from "./lib/queueStore";
import {
  cancelSpeech,
  formatPositionAnnouncement,
  speakText,
  startRing,
  stopRing,
  subscribeRing,
  unlockAudio,
} from "./lib/sound";

type Route = "join" | "token" | "board" | "console" | "auth";

interface ToastItem {
  id: number;
  message: string;
  type: "ok" | "err" | "warn" | "";
}

interface ConfirmDialogState {
  title: string;
  message: string;
  resolve: (value: boolean) => void;
}

const VALID_ROUTES: Route[] = ["join", "token", "board", "console", "auth"];

function readHashRoute(): Route {
  const raw = window.location.hash.slice(1) as Route;
  return VALID_ROUTES.includes(raw) ? raw : "join";
}

export default function App() {
  const [user, setUser] = useState<User | null>(() => queueEngine.getUser());
  const [route, setRoute] = useState<Route>(() => readHashRoute());
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmDlg, setConfirmDlg] = useState<ConfirmDialogState | null>(null);

  const [simulateCrowd, setSimulateCrowd] = useState(true);
  const [autoCounter, setAutoCounter] = useState(true);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [ringing, setRinging] = useState(false);

  const watchRef = useRef<{
    id: string | null;
    status: TokenStatus | null;
    ahead: number | null;
  }>({ id: null, status: null, ahead: null });

  const toast = useCallback(
    (message: string, type: "ok" | "err" | "warn" | "" = "") => {
      const id = Date.now() + Math.random();
      setToasts((prev) => [...prev, { id, message, type }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3800);
    },
    []
  );

  const confirm = useCallback((title: string, message: string): Promise<boolean> => {
    return new Promise((resolve) => {
      setConfirmDlg({ title, message, resolve });
    });
  }, []);

  const navigate = useCallback(
    (target: string) => {
      let next = (VALID_ROUTES.includes(target as Route) ? target : "join") as Route;
      const currentUser = queueEngine.getUser();
      if (next === "token" && !currentUser) {
        toast("Please log in to see your token", "warn");
        next = "auth";
      }
      if (next === "console" && (!currentUser || currentUser.role !== "staff")) {
        toast("Counter Console is for staff only", "err");
        next = currentUser ? "join" : "auth";
      }
      if (`#${next}` !== window.location.hash) {
        window.location.hash = next;
      }
      setRoute(next);
    },
    [toast]
  );

  useEffect(() => {
    const unsubUser = queueEngine.subscribe(() => {
      setUser(queueEngine.getUser());
    });
    const unsubRing = subscribeRing(setRinging);

    const onHash = () => {
      navigate(readHashRoute());
    };
    window.addEventListener("hashchange", onHash);
    navigate(readHashRoute());

    return () => {
      unsubUser();
      unsubRing();
      window.removeEventListener("hashchange", onHash);
    };
  }, [navigate]);

  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  // Poll for token called status -> ring + voice announcement
  useEffect(() => {
    const timer = window.setInterval(async () => {
      if (!user || user.role === "staff") {
        watchRef.current = { id: null, status: null, ahead: null };
        stopRing();
        return;
      }

      const t = await queueEngine.mine().catch(() => null);
      const status = t?.st ?? null;
      const id = t?.id ?? null;
      const prev = watchRef.current;

      if (id && id === prev.id && prev.status === "waiting" && status === "called") {
        startRing(voiceEnabled);
        toast("Your turn! Please go to the counter.", "ok");
        if (voiceEnabled && t) {
          window.setTimeout(() => speakText(formatPositionAnnouncement(t), 2), 4600);
        }
      }

      if (status !== "called") {
        stopRing();
      }

      if (t && status === "waiting" && t.ahead !== prev.ahead && voiceEnabled) {
        speakText(formatPositionAnnouncement(t), 1);
      }

      watchRef.current = {
        id,
        status,
        ahead: status === "waiting" && t ? t.ahead : null,
      };
    }, 2000);

    return () => window.clearInterval(timer);
  }, [user, voiceEnabled, toast]);

  // Auto counter simulation (every 15 seconds)
  useEffect(() => {
    if (!autoCounter) return;
    const timer = window.setInterval(() => {
      queueEngine.tickAutoCounter();
    }, TURN_SECONDS * 1000);
    return () => window.clearInterval(timer);
  }, [autoCounter]);

  // Crowd simulation (every 7 seconds)
  useEffect(() => {
    if (!simulateCrowd) return;
    const timer = window.setInterval(() => {
      queueEngine.tickCrowd();
    }, 7000);
    return () => window.clearInterval(timer);
  }, [simulateCrowd]);

  const handleSpeakPosition = async () => {
    const t = await queueEngine.mine().catch(() => null);
    if (!t || (t.st !== "waiting" && t.st !== "called")) {
      toast("Join a queue first, then I can tell you your position", "warn");
      return;
    }
    if (!speakText(formatPositionAnnouncement(t), 2)) {
      toast("Voice is not supported in this browser", "warn");
    }
  };

  const navLinks: Array<[Route, string]> = [
    ["join", "Join Queue"],
    ["token", "My Token"],
    ["board", "Live Board"],
  ];
  if (user?.role === "staff") {
    navLinks.push(["console", "Counter Console"]);
  }

  return (
    <>
      <header className="sticky top-0 z-20 backdrop-blur-[14px] bg-[#05070a]/78 border-b border-[rgba(70,120,255,0.2)]">
        <div className="max-w-[1100px] mx-auto px-4 py-2.5 flex items-center gap-3.5 flex-wrap">
          <button
            type="button"
            onClick={() => navigate("join")}
            className="font-extrabold text-[1.2rem] tracking-tight bg-transparent border-0 text-[#e8eefc] cursor-pointer p-0 whitespace-nowrap shrink-0"
          >
            Queue<span className="grad">Flow</span>
          </button>

          <nav
            aria-label="Main"
            className="flex gap-1 items-center flex-wrap ml-auto"
          >
            {navLinks.map(([r, label]) => (
              <button
                key={r}
                type="button"
                onClick={() => navigate(r)}
                className={`px-3 py-1.5 rounded-full text-[0.92rem] bg-transparent border-0 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  route === r
                    ? "text-white bg-[#3b82f6]/22"
                    : "text-[#8a98b5] hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}

            {user ? (
              <>
                <span className="text-xs text-[#22e08a] mx-1.5 whitespace-nowrap">
                  {user.name}
                </span>
                <button
                  type="button"
                  className="qf-btn ghost sm"
                  onClick={() => {
                    queueEngine.logout();
                    toast("Logged out");
                    navigate("join");
                  }}
                >
                  Logout
                </button>
              </>
            ) : (
              <button
                type="button"
                className="qf-btn sm"
                onClick={() => navigate("auth")}
              >
                Login
              </button>
            )}
          </nav>
        </div>
      </header>

      <main className="max-w-[1100px] mx-auto px-4 pt-5 pb-24">
        {route === "join" && (
          <JoinQueuePage
            user={user}
            onNavigate={navigate}
            onToast={toast}
            onConfirm={confirm}
          />
        )}
        {route === "token" && (
          <MyTokenPage
            onNavigate={navigate}
            onToast={toast}
            onConfirm={confirm}
            onStopRing={stopRing}
            onSpeakPosition={() => void handleSpeakPosition()}
          />
        )}
        {route === "board" && <LiveBoardPage />}
        {route === "console" && (
          <CounterConsolePage onToast={toast} onConfirm={confirm} />
        )}
        {route === "auth" && (
          <AuthPage
            onSuccess={(loggedInUser) =>
              navigate(loggedInUser.role === "staff" ? "console" : "join")
            }
            onToast={toast}
          />
        )}
      </main>

      <footer className="fixed left-0 right-0 bottom-0 px-4 py-2 bg-[#05070a]/90 border-t border-[rgba(70,120,255,0.2)] text-xs text-[#8a98b5] flex gap-3.5 justify-center flex-wrap items-center z-20">
        <span className="inline-flex items-center gap-1.5">
          <i className="qf-dot" /> Demo mode: built-in simulator + Gemini AI routes
        </span>
        <label className="inline-flex items-center gap-1 cursor-pointer">
          <input
            type="checkbox"
            checked={simulateCrowd}
            onChange={(e) => setSimulateCrowd(e.target.checked)}
          />
          Simulate crowd
        </label>
        <label className="inline-flex items-center gap-1 cursor-pointer">
          <input
            type="checkbox"
            checked={autoCounter}
            onChange={(e) => setAutoCounter(e.target.checked)}
          />
          Auto counter ({TURN_SECONDS} s per person)
        </label>
        <label className="inline-flex items-center gap-1 cursor-pointer">
          <input
            type="checkbox"
            checked={voiceEnabled}
            onChange={(e) => {
              const checked = e.target.checked;
              setVoiceEnabled(checked);
              if (checked) {
                speakText("Voice announcements are on.", 1);
              } else {
                cancelSpeech();
              }
            }}
          />
          🔊 Voice
        </label>
        <button
          type="button"
          className="qf-btn ghost sm"
          onClick={() => startRing(voiceEnabled)}
        >
          Test ring
        </button>
      </footer>

      {ringing && (
        <div
          role="alert"
          className="fixed left-3 right-3 top-[76px] z-40 flex gap-3 justify-center items-center flex-wrap p-3 rounded-[14px] bg-gradient-to-r from-[#3b82f6] to-[#22e08a] text-[#03140c] font-extrabold max-w-[560px] mx-auto shadow-[0_0_40px_rgba(34,224,138,0.55)]"
        >
          <span>🔔 It’s your turn! Please go to the counter</span>
          <button
            type="button"
            className="qf-btn sm !bg-[#03140c] !text-white"
            onClick={stopRing}
          >
            Stop ringing
          </button>
        </div>
      )}

      <QueueBot user={user} voiceEnabled={voiceEnabled} onNavigate={navigate} />

      <div
        aria-live="polite"
        className="fixed right-3 bottom-16 grid gap-2 z-50 max-w-[calc(100vw-24px)]"
      >
        {toasts.map((t) => {
          const borderColor =
            t.type === "ok"
              ? "border-[#22e08a]"
              : t.type === "err"
                ? "border-[#ff5d6c]"
                : t.type === "warn"
                  ? "border-[#ffbf47]"
                  : "border-[#3b82f6]";
          return (
            <div
              key={t.id}
              className={`bg-[#0b1322] border ${borderColor} border-l-[5px] px-4 py-2.5 rounded-xl slide-in shadow-[0_8px_30px_rgba(0,0,0,0.65)]`}
            >
              {t.message}
            </div>
          );
        })}
      </div>

      {confirmDlg && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#0b1322] text-[#e8eefc] border border-[rgba(70,120,255,0.2)] rounded-[18px] p-5 max-w-[380px] w-full">
            <h3 className="text-lg font-bold m-0 mb-1.5">{confirmDlg.title}</h3>
            <p className="text-[#8a98b5] text-sm m-0 mb-4">{confirmDlg.message}</p>
            <div className="flex justify-between items-center gap-2.5">
              <button
                type="button"
                className="qf-btn ghost"
                onClick={() => {
                  confirmDlg.resolve(false);
                  setConfirmDlg(null);
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="qf-btn"
                onClick={() => {
                  confirmDlg.resolve(true);
                  setConfirmDlg(null);
                }}
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
