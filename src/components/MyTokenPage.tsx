import React, { useEffect, useRef, useState } from "react";
import {
  formatTime,
  padToken,
  queueEngine,
  type ApiError,
  type MyTokenView,
  type SourceKind,
} from "../lib/queueStore";
import { HumanFigureSvg, OfficeBuildingSvg, SourceTag, TokenChip } from "./OfficeArtwork";

interface MyTokenPageProps {
  onNavigate: (route: string) => void;
  onToast: (msg: string, type?: "ok" | "err" | "warn" | "") => void;
  onConfirm: (title: string, msg: string) => Promise<boolean>;
  onStopRing: () => void;
  onSpeakPosition: () => void;
}

const FIG_COLORS = ["#3b82f6", "#2f6bd8", "#5b9bff", "#4a7fe0"];

export function MyTokenPage({
  onNavigate,
  onToast,
  onConfirm,
  onStopRing,
  onSpeakPosition,
}: MyTokenPageProps) {
  const [token, setToken] = useState<MyTokenView | null | undefined>(undefined);
  const [estimate, setEstimate] = useState<{
    source: SourceKind;
    text: string;
    message: string;
  } | null>(null);
  const [lineOrder, setLineOrder] = useState<number[]>([]);
  const [hasCalled, setHasCalled] = useState(false);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const sceneRef = useRef<HTMLDivElement | null>(null);
  const [sceneWidth, setSceneWidth] = useState(640);

  const loadToken = async () => {
    try {
      const t = await queueEngine.mine();
      setToken(t);
      setLoadErr(null);

      if (t && (t.st === "waiting" || t.st === "called")) {
        const [line, est] = await Promise.all([
          queueEngine.line(t.q),
          t.st === "waiting" ? queueEngine.estimate(t.id) : Promise.resolve(null),
        ]);
        const order = (line.called ? [line.called] : []).concat(line.waiting);
        const myIndex = order.indexOf(t.seq);
        setLineOrder(order.slice(0, Math.max(myIndex, 0) + 3));
        setHasCalled(Boolean(line.called));
        setEstimate(est);
      } else {
        setLineOrder([]);
        setEstimate(null);
      }
    } catch {
      setLoadErr("Couldn’t load your token.");
    }
  };

  useEffect(() => {
    void loadToken();
    const unsub = queueEngine.subscribe(() => {
      void loadToken();
    });
    const timer = window.setInterval(() => {
      void loadToken();
    }, 3000);
    return () => {
      unsub();
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const updateWidth = () => {
      if (sceneRef.current) {
        setSceneWidth(sceneRef.current.clientWidth || 640);
      }
    };
    updateWidth();
    window.addEventListener("resize", updateWidth);
    return () => window.removeEventListener("resize", updateWidth);
  }, [token]);

  const handleCancel = async () => {
    if (!token) return;
    const confirmed = await onConfirm(
      "Cancel your token?",
      "You’ll lose your place in line."
    );
    if (!confirmed) return;
    try {
      await queueEngine.cancel(token.id);
      onToast("Token cancelled", "ok");
      void loadToken();
    } catch (e) {
      const err = e as ApiError;
      onToast(err.message || "Could not cancel token", "err");
    }
  };

  const gap = Math.max(
    24,
    Math.min(58, (sceneWidth - 92 - 50) / Math.max(1, lineOrder.length - 1))
  );

  const showScene = Boolean(token && (token.st === "waiting" || token.st === "called"));

  return (
    <div>
      <h1 className="text-[2rem] font-extrabold mb-3">
        My <span className="grad">Token</span>
      </h1>

      {showScene && token && (
        <div
          ref={sceneRef}
          className="qf-card qf-scene"
          role="img"
          aria-label="Live view of the people in line"
        >
          <div className="qf-office">
            <OfficeBuildingSvg
              kind={/account/i.test(token.queue) ? "acc" : "adm"}
              isOpen={hasCalled}
            />
          </div>
          <div className="floor" />
          <div className="absolute inset-0">
            {lineOrder.map((seq, idx) => {
              const isMe = seq === token.seq;
              return (
                <div
                  key={seq}
                  className={`qf-fig ${isMe ? "me" : ""}`}
                  style={
                    {
                      color: isMe ? "#22e08a" : FIG_COLORS[seq % 4],
                      transform: `translateX(${92 + idx * gap}px)`,
                      zIndex: 50 - idx,
                      "--d": `${(seq % 5) * 0.3}s`,
                    } as React.CSSProperties
                  }
                >
                  <HumanFigureSvg seq={seq} isMe={isMe} />
                </div>
              );
            })}
          </div>
          <p
            className="absolute left-0 right-0 bottom-2 m-0 text-center text-sm font-bold"
            aria-live="polite"
          >
            {token.st === "called"
              ? "It’s your turn. Please head to the counter!"
              : `${token.ahead} ${
                  token.ahead === 1 ? "person" : "people"
                } ahead of you · you’re number ${token.ahead + 1} in line`}
          </p>
        </div>
      )}

      <div className="mt-4">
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
              onClick={() => void loadToken()}
            >
              Try again
            </button>
          </div>
        ) : token === undefined ? (
          <div className="qf-card sk-shimmer max-w-[480px] mx-auto" />
        ) : token === null ? (
          <div className="text-center p-7 border border-dashed border-[rgba(70,120,255,0.2)] rounded-2xl text-[#8a98b5]">
            You don’t have a token yet.
            <br />
            <button
              type="button"
              className="qf-btn sm mt-3"
              onClick={() => onNavigate("join")}
            >
              Join a queue
            </button>
          </div>
        ) : (
          <div className="max-w-[480px] mx-auto my-4">
            {token.st === "called" && (
              <div
                className="bg-gradient-to-r from-[#3b82f6] to-[#22e08a] text-[#03140c] font-extrabold p-3 rounded-xl mb-3 flex items-center justify-between gap-2 flex-wrap pop"
                role="alert"
              >
                <span>🔔 Please go to the counter</span>
                <button
                  type="button"
                  className="qf-btn ghost sm !text-[#03140c] !border-[#03140c]/40"
                  onClick={onStopRing}
                >
                  Stop ringing
                </button>
              </div>
            )}

            <div
              className={`qf-card text-center relative ${
                token.st === "called" ? "ticket-glow" : ""
              }`}
            >
              <small className="text-[#8a98b5]">{token.queue}</small>
              <div
                className={`qf-big font-num ${token.st === "called" ? "pop" : ""}`}
              >
                {padToken(token.seq)}
              </div>
              <TokenChip status={token.st} />

              <hr className="border-0 border-t-2 border-dashed border-[rgba(70,120,255,0.2)] my-4 -mx-[18px]" />

              <div className="flex justify-around gap-2">
                <div>
                  <b className="block text-[1.3rem] font-num">
                    {token.st === "waiting" ? token.ahead + 1 : "—"}
                  </b>
                  <small className="text-[#8a98b5]">position</small>
                </div>
                <div>
                  <b className="block text-[1.3rem] font-num">
                    {token.st === "waiting" ? token.ahead : "—"}
                  </b>
                  <small className="text-[#8a98b5]">ahead</small>
                </div>
                <div>
                  <b className="block text-[1.3rem] font-num">
                    {formatTime(token.iss)}
                  </b>
                  <small className="text-[#8a98b5]">issued</small>
                </div>
              </div>

              {token.st === "waiting" && estimate && (
                <>
                  <hr className="border-0 border-t-2 border-dashed border-[rgba(70,120,255,0.2)] my-4 -mx-[18px]" />
                  <small className="text-[#8a98b5]">Estimated wait</small>
                  <div className="text-[1.6rem] font-extrabold grad font-num">
                    ~{estimate.text}
                  </div>
                  <p className="my-1 text-sm">{estimate.message}</p>
                  <SourceTag source={estimate.source} />
                </>
              )}

              {token.st === "waiting" && (
                <>
                  <hr className="border-0 border-t-2 border-dashed border-[rgba(70,120,255,0.2)] my-4 -mx-[18px]" />
                  <div className="flex gap-2 justify-center flex-wrap">
                    <button
                      type="button"
                      className="qf-btn ghost"
                      onClick={onSpeakPosition}
                    >
                      🔊 Tell me my position
                    </button>
                    <button
                      type="button"
                      className="qf-btn danger"
                      onClick={() => void handleCancel()}
                    >
                      Cancel token
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
