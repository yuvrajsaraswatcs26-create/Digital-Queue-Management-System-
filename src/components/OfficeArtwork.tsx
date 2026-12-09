import React from "react";
import { padToken, type QueueStatus, type SourceKind, type TokenStatus } from "../lib/queueStore";

export function SourceTag({ source }: { source: SourceKind }) {
  return source === "api" ? (
    <span className="inline-block text-[0.72rem] px-2.5 py-0.5 rounded-full border border-[#22e08a] text-[#22e08a]">
      AI (live API)
    </span>
  ) : (
    <span className="inline-block text-[0.72rem] px-2.5 py-0.5 rounded-full border border-[#3b82f6] text-[#9dbfff]">
      Demo mode (mock)
    </span>
  );
}

export function StatusBadge({ status }: { status: QueueStatus }) {
  const styles =
    status === "open"
      ? "text-[#22e08a] border-[#22e08a]/50 bg-[#22e08a]/10"
      : status === "paused"
        ? "text-[#ffbf47] border-[#ffbf47]/50 bg-[#ffbf47]/10"
        : "text-[#ff5d6c] border-[#ff5d6c]/50 bg-[#ff5d6c]/10";

  return (
    <span
      className={`px-3 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider border ${styles}`}
    >
      {status}
    </span>
  );
}

export function TokenChip({ status }: { status: TokenStatus }) {
  const styles =
    status === "served" || status === "called"
      ? "text-[#22e08a] border-[#22e08a]/50 bg-[#22e08a]/10"
      : status === "waiting"
        ? "text-[#ffbf47] border-[#ffbf47]/50 bg-[#ffbf47]/10"
        : "text-[#ff5d6c] border-[#ff5d6c]/50 bg-[#ff5d6c]/10";

  return (
    <span
      className={`inline-block px-3.5 py-1 rounded-full font-bold border uppercase text-xs tracking-wider ${styles}`}
    >
      {status.replace("_", " ")}
    </span>
  );
}

export function OfficeBuildingSvg({
  kind,
  isOpen,
}: {
  kind: "acc" | "adm";
  isOpen?: boolean;
}) {
  const label = kind === "acc" ? "Accounts" : "Admissions";
  return (
    <span className={isOpen ? "open inline-block" : "inline-block"}>
      <svg
        className="ofc"
        viewBox="0 0 80 100"
        width="80"
        height="100"
        role="img"
        aria-label={`${label} Office`}
      >
        {kind === "acc" ? (
          <circle className="fall" cx="68" cy="6" r="3.5" fill="#ffd166" />
        ) : (
          <>
            <line x1="68" y1="6" x2="68" y2="32" stroke="#9dbfff" strokeWidth="1.5" />
            <path className="wave" d="M68 6h11l-3 4 3 4H68z" fill="#22e08a" />
          </>
        )}
        <polygon points="6,34 40,16 74,34" fill="#173a73" stroke="#3b82f6" />
        <rect x="10" y="34" width="60" height="58" fill="#0c1c3a" stroke="#3b82f6" />
        <rect
          x="14"
          y="39"
          width="52"
          height="11"
          rx="2"
          fill="#0b2a5a"
          stroke="#22e08a"
          strokeOpacity=".5"
        />
        <text
          x="40"
          y="47.5"
          textAnchor="middle"
          fontSize="6.2"
          fontWeight="800"
          fill="#22e08a"
          fontFamily="sans-serif"
        >
          {label.toUpperCase()}
        </text>
        <rect className="win" x="15" y="56" width="13" height="12" rx="1" fill="#ffd166" />
        <rect className="win w2" x="52" y="56" width="13" height="12" rx="1" fill="#ffd166" />
        <rect x="33" y="64" width="14" height="28" fill="#04101f" />
        <g className="door">
          <rect x="33" y="64" width="14" height="28" fill="#22e08a" />
          <circle cx="44" cy="79" r="1.3" fill="#03140c" />
        </g>
        <rect x="0" y="92" width="80" height="3" rx="1.5" fill="#16233f" />
        {kind === "acc" ? (
          <g className="coin">
            <circle cx="40" cy="8" r="8" fill="#ffd166" stroke="#e0a82e" />
            <text
              x="40"
              y="11.5"
              textAnchor="middle"
              fontSize="10"
              fontWeight="900"
              fill="#7a5200"
              fontFamily="sans-serif"
            >
              ₹
            </text>
          </g>
        ) : (
          <g className="cap">
            <rect x="33" y="11" width="14" height="5" rx="1" fill="#16a864" />
            <polygon points="40,3 56,9 40,15 24,9" fill="#22e08a" />
            <line x1="56" y1="9" x2="56" y2="18" stroke="#22e08a" strokeWidth="1.5" />
          </g>
        )}
      </svg>
    </span>
  );
}

export function HumanFigureSvg({ seq, isMe }: { seq: number; isMe: boolean }) {
  return (
    <>
      <div className="tag font-num">
        {isMe ? "YOU · " : ""}
        {padToken(seq)}
      </div>
      <svg viewBox="0 0 40 84" width="40" height="84" aria-hidden="true">
        <line
          className="l1"
          x1="16"
          y1="50"
          x2="16"
          y2="79"
          stroke="#16233f"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <line
          className="l2"
          x1="24"
          y1="50"
          x2="24"
          y2="79"
          stroke="#16233f"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <path d="M9 26q11-8 22 0v25H9z" fill="currentColor" />
        <line
          x1="9"
          y1="28"
          x2="5"
          y2="47"
          stroke="currentColor"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <line
          x1="31"
          y1="28"
          x2="35"
          y2="47"
          stroke="currentColor"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <circle cx="20" cy="12" r="8.5" fill="#f1c9a5" />
        <path d="M11.5 11a8.5 8.5 0 0117 0z" fill="#141414" />
      </svg>
    </>
  );
}
