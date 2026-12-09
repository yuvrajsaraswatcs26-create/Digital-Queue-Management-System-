import React, { useEffect, useRef, useState } from "react";
import {
  formatDuration,
  formatWaitSeconds,
  padToken,
  queueEngine,
  TURN_SECONDS,
  type QueueStats,
  type QueueSummary,
} from "../lib/queueStore";
import { StatusBadge } from "./OfficeArtwork";

export function LiveBoardPage() {
  const [queues, setQueues] = useState<QueueSummary[]>([]);
  const [stats, setStats] = useState<QueueStats[] | null>(null);
  const [boardQ, setBoardQ] = useState<string>("all");
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [tvMode, setTvMode] = useState(false);

  const prevServedRef = useRef<Record<string, number>>({});
  const [plusPop, setPlusPop] = useState<Record<string, number>>({});

  const loadBoard = async () => {
    try {
      const [qs, st] = await Promise.all([queueEngine.queues(), queueEngine.stats()]);
      setQueues(qs);
      setStats(st);
      setLoadErr(null);

      const pops: Record<string, number> = {};
      st.forEach((s) => {
        const prev = prevServedRef.current[s.id];
        if (prev !== undefined && s.served > prev) {
          pops[s.id] = s.served - prev;
        }
        prevServedRef.current[s.id] = s.served;
      });
      if (Object.keys(pops).length > 0) {
        setPlusPop(pops);
        window.setTimeout(() => setPlusPop({}), 1200);
      }
    } catch {
      setLoadErr("Board unavailable.");
    }
  };

  useEffect(() => {
    void loadBoard();
    const unsub = queueEngine.subscribe(() => {
      void loadBoard();
    });
    const timer = window.setInterval(() => {
      void loadBoard();
    }, 3000);
    return () => {
      unsub();
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    document.body.classList.toggle("tv", tvMode);
    return () => {
      document.body.classList.remove("tv");
    };
  }, [tvMode]);

  const toggleFullscreen = () => {
    const next = !tvMode;
    setTvMode(next);
    try {
      if (document.fullscreenElement) {
        void document.exitFullscreen();
      } else {
        void document.documentElement.requestFullscreen();
      }
    } catch {
      // Fullscreen may be restricted in iframe
    }
  };

  const view =
    stats && (boardQ === "all" ? stats : stats.filter((s) => s.id === boardQ));

  const totalServed = view ? view.reduce((acc, s) => acc + s.served, 0) : 0;
  const maxServed = view ? Math.max(1, ...view.map((s) => s.served)) : 1;

  const ranked = view
    ? [...view].sort((a, b) => b.served - a.served || a.name.localeCompare(b.name))
    : [];

  const rankIndexMap: Record<string, number> = {};
  ranked.forEach((s, idx) => {
    rankIndexMap[s.id] = idx;
  });

  const recentlyServed = view
    ? view
        .flatMap((s) =>
          s.recent.map((x) => ({
            ...x,
            name: s.name,
            key: `${s.id}-${x.seq}`,
          }))
        )
        .sort((a, b) => b.at - a.at)
        .slice(0, 6)
    : [];

  return (
    <div>
      <div className="flex justify-between items-center gap-3 flex-wrap">
        <h1 className="text-[2rem] font-extrabold m-0 flex items-center gap-2.5">
          Live <span className="grad">Board</span> <i className="qf-dot" />
        </h1>
        <div className="flex items-center gap-2.5">
          <select
            aria-label="Queue"
            value={boardQ}
            onChange={(e) => setBoardQ(e.target.value)}
            className="text-[#e8eefc] bg-black/45 border border-[rgba(70,120,255,0.2)] rounded-[10px] px-3 py-2 m-0"
          >
            <option value="all">All queues</option>
            {queues.map((q) => (
              <option key={q.id} value={q.id}>
                {q.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="qf-btn ghost sm"
            onClick={toggleFullscreen}
          >
            {tvMode ? "Exit TV mode" : "Full screen"}
          </button>
        </div>
      </div>

      <div className="mt-4 space-y-4">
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
              onClick={() => void loadBoard()}
            >
              Try again
            </button>
          </div>
        ) : !view ? (
          <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(300px,1fr))]">
            <div className="qf-card sk-shimmer" />
            <div className="qf-card sk-shimmer" />
          </div>
        ) : (
          <>
            <section className="qf-card">
              <div className="flex justify-between items-center gap-3 flex-wrap">
                <h2 className="text-xl font-bold m-0">
                  🏆 Leaderboard{" "}
                  <small className="text-[#8a98b5] font-normal">· served today</small>
                </h2>
                <div className="text-right">
                  <b className="block text-[2.4rem] leading-none text-[#22e08a] font-num">
                    {totalServed}
                  </b>
                  <small className="text-[#8a98b5]">total served</small>
                </div>
              </div>

              <div
                className="relative mt-3.5"
                style={{ height: `${view.length * 84}px` }}
              >
                {view.map((s) => {
                  const rank = rankIndexMap[s.id] ?? 0;
                  const pct = Math.max(4, (s.served / maxServed) * 100);
                  return (
                    <div
                      key={s.id}
                      className="lr-row"
                      data-k={rank + 1}
                      style={{ transform: `translateY(${rank * 84}px)` }}
                    >
                      <span className="lr-rk flex-none w-11 h-11 rounded-full grid place-items-center font-black text-lg bg-[#0b1322] border-2 border-[#3b82f6]">
                        {rank === 0 ? "👑" : rank + 1}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex justify-between items-center gap-2">
                          <b className="truncate">{s.name}</b>
                          <StatusBadge status={s.status} />
                        </div>
                        <div className="h-[9px] rounded-full bg-white/10 my-1.5 overflow-hidden">
                          <span className="pbar-fill" style={{ width: `${pct}%` }} />
                        </div>
                        <small className="text-[#8a98b5] block truncate font-num">
                          {s.waiting} waiting · {TURN_SECONDS} sec per turn · {s.noshow} no-show
                        </small>
                      </div>
                      <div className="text-center min-w-[64px] relative">
                        <b className="block text-[2rem] leading-none text-[#22e08a] font-num">
                          {s.served}
                        </b>
                        <small className="text-[#8a98b5]">served</small>
                        {plusPop[s.id] && (
                          <span className="plus-pop">+{plusPop[s.id]}</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(300px,1fr))]">
              {view.map((s) => (
                <section key={s.id} className="qf-card text-center">
                  <div className="flex justify-between items-center gap-2 flex-wrap mb-2">
                    <h2 className="text-xl font-bold m-0">{s.name}</h2>
                    <StatusBadge status={s.status} />
                  </div>
                  <small className="text-[#8a98b5] tracking-wider uppercase text-xs">
                    NOW SERVING
                  </small>
                  <div key={s.now ?? "none"} className="qf-giant pop font-num">
                    {padToken(s.now)}
                  </div>
                  <div className="text-left mt-2">
                    <small className="text-[#8a98b5] tracking-wider uppercase text-xs">
                      NEXT UP
                    </small>
                    {s.next.length > 0 ? (
                      s.next.map((seq, idx) => (
                        <div
                          key={seq}
                          className="flex items-center gap-3 px-2.5 py-2 mt-1.5 rounded-[10px] bg-[#3b82f6]/10 border border-[rgba(70,120,255,0.2)] slide-in"
                        >
                          <span className="w-[26px] h-[26px] rounded-full grid place-items-center bg-[#3b82f6] text-white font-extrabold text-xs font-num">
                            {idx + 1}
                          </span>
                          <b className="text-lg font-num">{padToken(seq)}</b>
                          <small className="ml-auto text-[#8a98b5] font-num">
                            ~{formatWaitSeconds((idx + 1) * TURN_SECONDS)}
                          </small>
                        </div>
                      ))
                    ) : (
                      <p className="text-[#8a98b5] text-sm mt-1">Nobody waiting</p>
                    )}
                  </div>
                </section>
              ))}
            </div>

            <section className="qf-card">
              <h3 className="text-lg font-bold mb-2">✅ Recently served</h3>
              {recentlyServed.length > 0 ? (
                recentlyServed.map((item) => (
                  <div
                    key={item.key}
                    className="flex gap-2.5 items-center py-2 px-1 border-b border-[rgba(70,120,255,0.2)] last:border-b-0 slide-in"
                  >
                    <span>✅</span>
                    <b className="font-num">{padToken(item.seq)}</b>
                    <span>{item.name}</span>
                    <small className="ml-auto text-[#8a98b5] font-num">
                      {formatDuration(Date.now() - item.at)} ago
                    </small>
                  </div>
                ))
              ) : (
                <small className="text-[#8a98b5]">No one served yet.</small>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
