export type QueueStatus = "open" | "paused" | "closed";
export type TokenStatus = "waiting" | "called" | "served" | "cancelled" | "no_show";
export type UserRole = "visitor" | "staff";
export type SourceKind = "api" | "mock";

export interface User {
  id: string;
  name: string;
  email: string;
  pw: string | null;
  role: UserRole;
  qs?: string[];
  google?: boolean;
}

export interface QueueInfo {
  id: string;
  name: string;
  status: QueueStatus;
}

export interface TokenRecord {
  id: string;
  q: string;
  seq: number;
  u: string;
  st: TokenStatus;
  iss: number;
  cal?: number;
  srv?: number;
}

export interface QueueSummary extends QueueInfo {
  waiting: number;
  serving: number | null;
}

export interface MyTokenView extends TokenRecord {
  queue: string;
  ahead: number;
}

export interface QueueStats {
  id: string;
  name: string;
  status: QueueStatus;
  served: number;
  noshow: number;
  waiting: number;
  now: number | null;
  avg: number;
  next: number[];
  recent: { seq: number; at: number }[];
}

export interface ConsoleData {
  queue: QueueInfo;
  waiting: TokenRecord[];
  current: TokenRecord | null;
}

export interface ApiError {
  status: number;
  code: string;
  message: string;
}

export const TURN_SECONDS = 15;
const MINUTE_MS = 60000;

export const GOOGLE_DEMO_ACCOUNTS: Array<{ name: string; email: string }> = [
  { name: "Aarav Sharma", email: "aarav.demo@gmail.com" },
  { name: "Diya Verma", email: "diya.demo@gmail.com" },
  { name: "Rohan Gupta", email: "rohan.demo@gmail.com" },
];

export const padToken = (n: number | null | undefined): string =>
  n ? "#" + String(n).padStart(3, "0") : "—";

export const formatTime = (t: number): string =>
  new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export const formatDuration = (ms: number): string =>
  ms < 60000 ? "<1 min" : `${Math.floor(ms / 60000)} min`;

export const formatWaitSeconds = (s: number): string =>
  s < 60 ? `${s} sec` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} sec` : ""}`;

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function throwApiError(status: number, code: string, message: string): never {
  const err: ApiError = { status, code, message };
  throw err;
}

class QueueEngine {
  private me: User | null = null;
  private gid = 0;
  private seqs: Record<string, number> = { q1: 0, q2: 0 };
  private users: User[] = [
    { id: "v1", name: "Aarav (visitor)", email: "visitor1@demo.edu", pw: "demo123", role: "visitor" },
    { id: "v2", name: "Diya (visitor)", email: "visitor2@demo.edu", pw: "demo123", role: "visitor" },
    { id: "s1", name: "Admissions Staff", email: "admissions@demo.edu", pw: "demo123", role: "staff", qs: ["q1"] },
    { id: "s2", name: "Accounts Staff", email: "accounts@demo.edu", pw: "demo123", role: "staff", qs: ["q2"] },
  ];
  private queuesData: QueueInfo[] = [
    { id: "q1", name: "Admissions Office", status: "open" },
    { id: "q2", name: "Accounts Office", status: "open" },
  ];
  private tokens: TokenRecord[] = [];
  private listeners = new Set<() => void>();

  constructor() {
    this.seed();
  }

  private seed() {
    const add = (q: string, u: string, st: TokenStatus, ago = 0, cal?: number, srv?: number) => {
      this.seqs[q] = (this.seqs[q] ?? 0) + 1;
      this.tokens.push({
        id: "t" + ++this.gid,
        q,
        seq: this.seqs[q],
        u,
        st,
        iss: Date.now() - ago * MINUTE_MS,
        cal: cal ? Date.now() - cal * MINUTE_MS : undefined,
        srv: srv ? Date.now() - srv * MINUTE_MS : undefined,
      });
    };

    add("q1", "g1", "served", 30, 26, 22);
    add("q1", "g2", "served", 24, 20, 16);
    add("q1", "g3", "called", 14, 1);
    [12, 9, 7, 4].forEach((a, i) => add("q1", `g${4 + i}`, "waiting", a));

    add("q2", "g8", "served", 20, 16, 11);
    add("q2", "g9", "called", 10, 1);
    [8, 5, 2].forEach((a, i) => add("q2", `g${10 + i}`, "waiting", a));
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    this.listeners.forEach((fn) => fn());
  }

  getUser(): User | null {
    return this.me;
  }

  logout() {
    this.me = null;
    this.emit();
  }

  private isActive(t: TokenRecord): boolean {
    return t.st === "waiting" || t.st === "called";
  }

  private aheadCount(t: TokenRecord): number {
    return this.tokens.filter((x) => x.q === t.q && x.st === "waiting" && x.seq < t.seq).length;
  }

  private assertStaffOf(q: string) {
    if (!this.me) throwApiError(401, "UNAUTHORIZED", "Please log in");
    if (this.me.role !== "staff" || !this.me.qs?.includes(q)) {
      throwApiError(403, "FORBIDDEN", "You are not assigned to this queue");
    }
  }

  private avgMinutes(q: string): number {
    const durations = this.tokens
      .filter((t) => t.q === q && t.srv && t.cal)
      .map((t) => (t.srv as number) - (t.cal as number));
    return durations.length
      ? Math.max(2, Math.round(durations.reduce((a, b) => a + b, 0) / durations.length / MINUTE_MS))
      : 4;
  }

  private createTokenCore(q: string, u: string): TokenRecord & { ahead: number } {
    const queue = this.queuesData.find((x) => x.id === q);
    if (!queue) throwApiError(404, "NOT_FOUND", "Queue not found");
    if (queue.status !== "open") {
      throwApiError(409, "QUEUE_NOT_OPEN", `This queue is ${queue.status} right now`);
    }
    if (this.tokens.some((t) => t.q === q && t.u === u && this.isActive(t))) {
      throwApiError(409, "DUPLICATE", "You already have an active token in this queue");
    }
    const maxSeq = Math.max(0, ...this.tokens.filter((x) => x.q === q).map((x) => x.seq));
    const token: TokenRecord = {
      id: "t" + ++this.gid,
      q,
      seq: maxSeq + 1,
      u,
      st: "waiting",
      iss: Date.now(),
    };
    this.seqs[q] = token.seq;
    this.tokens.push(token);
    this.emit();
    return { ...token, ahead: this.aheadCount(token) };
  }

  async login(email: string, pw: string): Promise<User> {
    await delay(250);
    const u = this.users.find((x) => x.email === email.toLowerCase() && x.pw === pw);
    if (!u) throwApiError(401, "BAD_CREDENTIALS", "Wrong email or password");
    this.me = u;
    this.emit();
    return u;
  }

  async register(name: string, email: string, pw: string): Promise<User> {
    await delay(250);
    const lower = email.toLowerCase();
    if (this.users.some((x) => x.email === lower)) {
      throwApiError(409, "EMAIL_TAKEN", "Email already registered");
    }
    const u: User = { id: "u" + ++this.gid, name, email: lower, pw, role: "visitor" };
    this.users.push(u);
    this.me = u;
    this.emit();
    return u;
  }

  async googleLogin(g: { name: string; email: string }): Promise<User> {
    await delay(300);
    const lower = g.email.toLowerCase();
    let u = this.users.find((x) => x.email === lower);
    if (!u) {
      u = { id: "u" + ++this.gid, name: g.name, email: lower, pw: null, role: "visitor", google: true };
      this.users.push(u);
    }
    this.me = u;
    this.emit();
    return u;
  }

  async queues(): Promise<QueueSummary[]> {
    await delay(80);
    return this.queuesData.map((q) => ({
      ...q,
      waiting: this.tokens.filter((t) => t.q === q.id && t.st === "waiting").length,
      serving: this.tokens.filter((t) => t.q === q.id && t.st === "called").pop()?.seq ?? null,
    }));
  }

  async join(q: string) {
    await delay(220);
    if (!this.me) throwApiError(401, "UNAUTHORIZED", "Please log in");
    return this.createTokenCore(q, this.me.id);
  }

  async simJoin(q: string) {
    await delay(150);
    return Promise.all([
      this.createTokenCore(q, "sim" + ++this.gid),
      this.createTokenCore(q, "sim" + ++this.gid),
    ]);
  }

  async mine(): Promise<MyTokenView | null> {
    await delay(60);
    if (!this.me) return null;
    const list = this.tokens.filter((t) => t.u === this.me!.id);
    const t = list.filter((x) => this.isActive(x)).pop() || list[list.length - 1];
    if (!t) return null;
    const queue = this.queuesData.find((x) => x.id === t.q);
    return {
      ...t,
      queue: queue?.name ?? "Office",
      ahead: this.aheadCount(t),
    };
  }

  async cancel(id: string) {
    await delay(200);
    const t = this.tokens.find((x) => x.id === id);
    if (!t || !this.me || t.u !== this.me.id) throwApiError(403, "FORBIDDEN", "Not your token");
    if (t.st !== "waiting") throwApiError(409, "CONFLICT", "Only waiting tokens can be cancelled");
    t.st = "cancelled";
    this.emit();
  }

  async stats(): Promise<QueueStats[]> {
    await delay(50);
    return this.queuesData.map((q) => {
      const list = this.tokens.filter((t) => t.q === q.id);
      const waitingList = list.filter((t) => t.st === "waiting").sort((a, b) => a.seq - b.seq);
      const called = list.filter((t) => t.st === "called").pop();
      return {
        id: q.id,
        name: q.name,
        status: q.status,
        served: list.filter((t) => t.st === "served").length,
        noshow: list.filter((t) => t.st === "no_show").length,
        waiting: waitingList.length,
        now: called ? called.seq : null,
        avg: this.avgMinutes(q.id),
        next: waitingList.slice(0, 5).map((t) => t.seq),
        recent: list
          .filter((t) => t.st === "served" && t.srv)
          .sort((a, b) => (b.srv ?? 0) - (a.srv ?? 0))
          .slice(0, 5)
          .map((t) => ({ seq: t.seq, at: t.srv as number })),
      };
    });
  }

  async line(q: string): Promise<{ called: number | null; waiting: number[] }> {
    await delay(50);
    const called = this.tokens.filter((t) => t.q === q && t.st === "called").pop();
    return {
      called: called ? called.seq : null,
      waiting: this.tokens
        .filter((t) => t.q === q && t.st === "waiting")
        .sort((a, b) => a.seq - b.seq)
        .map((t) => t.seq),
    };
  }

  async myQueues(): Promise<QueueInfo[]> {
    if (!this.me || this.me.role !== "staff") return [];
    return this.queuesData.filter((q) => this.me!.qs?.includes(q.id));
  }

  async console(q: string): Promise<ConsoleData> {
    await delay(70);
    this.assertStaffOf(q);
    const waiting = this.tokens
      .filter((t) => t.q === q && t.st === "waiting")
      .sort((a, b) => a.seq - b.seq);
    const queue = this.queuesData.find((x) => x.id === q);
    if (!queue) throwApiError(404, "NOT_FOUND", "Queue not found");
    return {
      queue,
      waiting,
      current: this.tokens.find((t) => t.q === q && t.st === "called") ?? null,
    };
  }

  async callNext(q: string): Promise<TokenRecord> {
    await delay(220);
    this.assertStaffOf(q);
    const next = this.tokens
      .filter((t) => t.q === q && t.st === "waiting")
      .sort((a, b) => a.seq - b.seq)[0];
    if (!next) throwApiError(404, "NOT_FOUND", "No one waiting");
    next.st = "called";
    next.cal = Date.now();
    this.emit();
    return next;
  }

  async finish(id: string, st: "served" | "no_show") {
    await delay(200);
    const t = this.tokens.find((x) => x.id === id);
    if (!t) throwApiError(404, "NOT_FOUND", "Token not found");
    this.assertStaffOf(t.q);
    if (t.st !== "called") throwApiError(409, "CONFLICT", "Token is not currently called");
    t.st = st;
    if (st === "served") t.srv = Date.now();
    this.emit();
  }

  async setStatus(q: string, s: QueueStatus) {
    await delay(150);
    this.assertStaffOf(q);
    const queue = this.queuesData.find((x) => x.id === q);
    if (queue) {
      queue.status = s;
      this.emit();
    }
  }

  async estimate(tokenId: string): Promise<{ source: SourceKind; seconds: number; text: string; message: string }> {
    await delay(90);
    const t = this.tokens.find((x) => x.id === tokenId);
    const n = t ? this.aheadCount(t) : 0;
    const sec = (n + 1) * TURN_SECONDS;
    return {
      source: "mock",
      seconds: sec,
      text: formatWaitSeconds(sec),
      message: n
        ? `${n} ${n === 1 ? "person is" : "people are"} ahead, each takes about ${TURN_SECONDS} sec. Grab a chai, we’re holding your spot.`
        : "You’re next. Stay close to the counter!",
    };
  }

  async prepareChecklist(
    officeName: string,
    purpose: string
  ): Promise<{ source: SourceKind; items: string[]; message: string }> {
    try {
      const res = await fetch("/api/checklist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ officeName, purpose }),
      });
      if (res.ok) {
        const data = (await res.json()) as { items?: string[]; message?: string };
        if (Array.isArray(data.items) && data.items.length > 0) {
          return {
            source: "api",
            items: data.items,
            message: data.message ?? "Here’s a quick checklist for your visit.",
          };
        }
      }
    } catch {
      // Fallback to built-in demo checklist
    }

    await delay(350);
    const k = `${officeName} ${purpose}`.toLowerCase();
    let items = ["Student ID card", "One passport-size photo", "Copies of your documents"];
    if (/admission|enrol|course|branch/.test(k)) {
      items = [
        "Admit card or offer letter",
        "Class 10 and 12 marksheets (originals + copies)",
        "Fee payment receipt",
        "4 passport-size photos",
        "Transfer or migration certificate",
      ];
    } else if (/fee|account|refund|receipt|scholar/.test(k)) {
      items = [
        "Student ID card",
        "Previous fee receipt",
        "Bank passbook copy (for refunds)",
        "Application form, signed",
      ];
    }
    return {
      source: "mock",
      items,
      message: "Here’s a quick checklist for your visit.",
    };
  }

  tickAutoCounter() {
    let changed = false;
    this.queuesData.forEach((q) => {
      if (this.me && this.me.role === "staff" && this.me.qs?.includes(q.id)) return;
      const called = this.tokens.find((t) => t.q === q.id && t.st === "called");
      if (called) {
        if (this.me && called.u === this.me.id && Date.now() - (called.cal ?? 0) < (TURN_SECONDS - 1) * 1000) {
          return;
        }
        called.st = "served";
        called.srv = Date.now();
        changed = true;
      }
      const next = this.tokens
        .filter((t) => t.q === q.id && t.st === "waiting")
        .sort((a, b) => a.seq - b.seq)[0];
      if (next) {
        next.st = "called";
        next.cal = Date.now();
        changed = true;
      }
    });
    if (changed) this.emit();
  }

  tickCrowd() {
    const open = this.queuesData.filter(
      (q) =>
        q.status === "open" &&
        this.tokens.filter((t) => t.q === q.id && t.st === "waiting").length < 12
    );
    if (open.length > 0) {
      const target = open[Math.floor(Math.random() * open.length)];
      this.createTokenCore(target.id, `g${++this.gid}x`);
    }
  }
}

export const queueEngine = new QueueEngine();
