import React, { useEffect, useState } from "react";
import {
  formatDuration,
  formatTime,
  padToken,
  queueEngine,
  type ApiError,
  type ConsoleData,
  type QueueInfo,
  type QueueStatus,
} from "../lib/queueStore";
import { StatusBadge } from "./OfficeArtwork";

interface CounterConsolePageProps {
  onToast: (msg: string, type?: "ok" | "err" | "warn" | "") => void;
  onConfirm: (title: string, msg: string) => Promise<boolean>;
}

export function CounterConsolePage({ onToast, onConfirm }: CounterConsolePageProps) {
  const [myQueues, setMyQueues] = useState<QueueInfo[] | null>(null);
  const [conQ, setConQ] = useState<string>("");
  const [consoleData, setConsoleData] = useState<ConsoleData | null>(null);
  const [busy, setBusy] = useState(false);
  const [cnMsg, setCnMsg] = useState("");
  const [errorCode, setErrorCode] = useState<number | null>(null);

  useEffect(() => {
    void queueEngine.myQueues().then((list) => {
      setMyQueues(list);
      if (list.length > 0) {
        setConQ((prev) => (list.some((q) => q.id === prev) ? prev : list[0].id));
      }
    });
  }, []);

  const loadConsole = async (qId: string) => {
    if (!qId) return;
    try {
      const data = await queueEngine.console(qId);
      setConsoleData(data);
      setErrorCode(null);
    } catch (e) {
      const err = e as ApiError;
      setErrorCode(err.status || 500);
    }
  };

  useEffect(() => {
    if (!conQ) return;
    void loadConsole(conQ);
    const unsub = queueEngine.subscribe(() => {
      void loadConsole(conQ);
    });
    const timer = window.setInterval(() => {
      void loadConsole(conQ);
    }, 3000);
    return () => {
      unsub();
      window.clearInterval(timer);
    };
  }, [conQ]);

  const runAction = async (fn: () => Promise<unknown>, okMsg?: string) => {
    if (busy || !conQ) return;
    setBusy(true);
    setCnMsg("");
    try {
      await fn();
      if (okMsg) onToast(okMsg, "ok");
    } catch (e) {
      const err = e as ApiError;
      const msg = err.message || "Action failed";
      setCnMsg(msg);
      onToast(msg, err.status === 404 ? "warn" : "err");
    } finally {
      setBusy(false);
      await loadConsole(conQ);
    }
  };

  if (myQueues === null) {
    return <div className="qf-card sk-shimmer" />;
  }

  if (myQueues.length === 0) {
    return (
      <div className="text-center p-7 border border-dashed border-[rgba(70,120,255,0.2)] rounded-2xl text-[#8a98b5]">
        No queues are assigned to you.
      </div>
    );
  }

  return (
    <div>
      <div className="flex justify-between items-center gap-3 flex-wrap">
        <h1 className="text-[2rem] font-extrabold m-0">
          Counter <span className="grad">Console</span>
        </h1>
        <select
          aria-label="Assigned queue"
          value={conQ}
          onChange={(e) => {
            setConQ(e.target.value);
            setCnMsg("");
          }}
          className="text-[#e8eefc] bg-black/45 border border-[rgba(70,120,255,0.2)] rounded-[10px] px-3 py-2 m-0"
        >
          {myQueues.map((q) => (
            <option key={q.id} value={q.id}>
              {q.name}
            </option>
          ))}
        </select>
      </div>

      <div className="mt-4">
        {errorCode === 403 ? (
          <div
            className="text-center p-7 border border-dashed border-[#ff5d6c] rounded-2xl text-[#ff5d6c]"
            role="alert"
          >
            403: you are not assigned to this queue.
          </div>
        ) : errorCode ? (
          <div
            className="text-center p-7 border border-dashed border-[#ff5d6c] rounded-2xl text-[#ff5d6c]"
            role="alert"
          >
            Couldn’t load the console.
            <br />
            <button
              type="button"
              className="qf-btn ghost sm mt-3"
              onClick={() => void loadConsole(conQ)}
            >
              Try again
            </button>
          </div>
        ) : !consoleData ? (
          <div className="qf-card sk-shimmer" />
        ) : (
          <div className="grid gap-4 grid-cols-1 min-[860px]:grid-cols-[1fr_1.2fr]">
            <div className="qf-card">
              <div className="flex justify-between items-center gap-2 flex-wrap">
                <h3 className="text-xl font-bold m-0">{consoleData.queue.name}</h3>
                <StatusBadge status={consoleData.queue.status} />
              </div>

              <div className="text-center p-3.5 my-3 rounded-[14px] bg-[#22e08a]/[0.07] border border-[#22e08a]/25">
                <small className="text-[#8a98b5] tracking-wider uppercase text-xs">
                  CURRENTLY CALLED
                </small>
                <div
                  key={consoleData.current?.seq ?? "none"}
                  className={`qf-big !text-[5rem] font-num ${
                    consoleData.current ? "pop" : ""
                  }`}
                >
                  {padToken(consoleData.current?.seq)}
                </div>
              </div>

              <button
                type="button"
                className="qf-btn xl"
                disabled={busy || Boolean(consoleData.current)}
                onClick={() => void runAction(() => queueEngine.callNext(conQ))}
              >
                {busy ? "Calling…" : "Call Next"}
              </button>

              <p
                className={`min-h-[1.4em] my-1.5 text-sm ${
                  cnMsg ? "text-[#ff5d6c]" : "text-[#8a98b5]"
                }`}
              >
                {cnMsg ||
                  (consoleData.current ? "Serve or skip the current token first." : "")}
              </p>

              <div className="flex gap-2.5 mb-3 flex-wrap">
                <button
                  type="button"
                  className="qf-btn ok flex-1"
                  disabled={busy || !consoleData.current}
                  onClick={() =>
                    consoleData.current &&
                    void runAction(
                      () => queueEngine.finish(consoleData.current!.id, "served"),
                      "Marked as served"
                    )
                  }
                >
                  Serve
                </button>
                <button
                  type="button"
                  className="qf-btn danger flex-1"
                  disabled={busy || !consoleData.current}
                  onClick={async () => {
                    if (!consoleData.current) return;
                    const ok = await onConfirm(
                      "Skip this token?",
                      "It will be marked as no-show."
                    );
                    if (ok) {
                      void runAction(
                        () => queueEngine.finish(consoleData.current!.id, "no_show"),
                        "Marked as no-show"
                      );
                    }
                  }}
                >
                  Skip (no-show)
                </button>
              </div>

              <small className="text-[#8a98b5] block mb-1.5">Queue status</small>
              <div className="flex gap-1.5 flex-wrap">
                {(["open", "paused", "closed"] as QueueStatus[]).map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={`qf-btn ghost sm flex-1 ${
                      consoleData.queue.status === s ? "act" : ""
                    }`}
                    disabled={busy}
                    onClick={() =>
                      void runAction(
                        () => queueEngine.setStatus(conQ, s),
                        `Queue ${s}`
                      )
                    }
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <div className="qf-card">
              <h3 className="text-xl font-bold mb-2">
                Waiting list ({consoleData.waiting.length})
              </h3>
              {consoleData.waiting.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr>
                        <th className="text-left py-2 px-1.5 border-b border-[rgba(70,120,255,0.2)] text-[#8a98b5] text-xs uppercase tracking-wider">
                          Seq
                        </th>
                        <th className="text-left py-2 px-1.5 border-b border-[rgba(70,120,255,0.2)] text-[#8a98b5] text-xs uppercase tracking-wider">
                          Issued
                        </th>
                        <th className="text-left py-2 px-1.5 border-b border-[rgba(70,120,255,0.2)] text-[#8a98b5] text-xs uppercase tracking-wider">
                          Waiting
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {consoleData.waiting.map((t) => (
                        <tr key={t.id} className="slide-in">
                          <td className="py-2.5 px-1.5 border-b border-[rgba(70,120,255,0.2)] font-num">
                            <b>{padToken(t.seq)}</b>
                          </td>
                          <td className="py-2.5 px-1.5 border-b border-[rgba(70,120,255,0.2)] font-num">
                            {formatTime(t.iss)}
                          </td>
                          <td className="py-2.5 px-1.5 border-b border-[rgba(70,120,255,0.2)] font-num">
                            {formatDuration(Date.now() - t.iss)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="text-center p-7 border border-dashed border-[rgba(70,120,255,0.2)] rounded-2xl text-[#8a98b5]">
                  No one waiting.
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
