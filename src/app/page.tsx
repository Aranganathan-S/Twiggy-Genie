"use client";

import { useCallback, useEffect, useState } from "react";
import { useChat } from "@ai-sdk/react";
import {
  Utensils,
  Send,
  Plug,
  UserCog,
  LogOut,
  Wrench,
  ChevronDown,
  ChevronRight,
  Mic,
  MicOff,
  Sparkles,
  ShieldAlert,
} from "lucide-react";
import { AuthView, type AuthUser } from "@/components/AuthView";
import { McpModal } from "@/components/McpModal";
import { ProfileModal } from "@/components/ProfileModal";
import {
  CartAndOrdersPanel,
  type CartState,
  type OrderSummary,
} from "@/components/CartAndOrdersPanel";

const SAMPLE_PROMPTS = [
  "Order something spicy under ₹300 that arrives in 30 minutes",
  "Suggest my usual or top-rated safe options in my city",
  "Show me desserts under ₹150",
  "Track my latest order",
];

function ToolInvocationCard({
  toolName,
  state,
  args,
  result,
}: {
  toolName: string;
  state: string;
  args: unknown;
  result?: unknown;
}) {
  const [open, setOpen] = useState(false);
  const isError =
    typeof result === "object" &&
    result !== null &&
    "ok" in result &&
    (result as { ok?: boolean }).ok === false;

  return (
    <div
      className={`rounded-xl border text-xs my-1.5 overflow-hidden ${
        isError
          ? "border-red-200 bg-red-50/70"
          : "border-slate-200 bg-slate-50"
      }`}
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full px-3 py-1.5 flex items-center justify-between text-left cursor-pointer hover:bg-slate-100/60"
      >
        <span className="flex items-center gap-2 font-mono font-semibold text-slate-700">
          <Wrench className="w-3.5 h-3.5 text-orange-500" />
          {toolName}
          <span
            className={`text-[10px] px-1.5 py-0.5 rounded font-sans ${
              state === "result"
                ? isError
                  ? "bg-red-100 text-red-700"
                  : "bg-emerald-100 text-emerald-700"
                : "bg-amber-100 text-amber-700"
            }`}
          >
            {state === "result" ? (isError ? "blocked" : "done") : "running"}
          </span>
        </span>
        {open ? (
          <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
        )}
      </button>

      {open && (
        <div className="px-3 pb-2.5 pt-1 border-t border-slate-200/70 space-y-1.5 font-mono text-[11px]">
          <div>
            <span className="text-slate-500 font-sans font-semibold">
              Args:
            </span>
            <pre className="mt-0.5 bg-white p-2 rounded border border-slate-200 overflow-x-auto max-h-36">
              {JSON.stringify(args, null, 2)}
            </pre>
          </div>
          {result !== undefined && (
            <div>
              <span className="text-slate-500 font-sans font-semibold">
                Result:
              </span>
              <pre className="mt-0.5 bg-white p-2 rounded border border-slate-200 overflow-x-auto max-h-48">
                {JSON.stringify(result, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function HomePage() {
  const [authChecked, setAuthChecked] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [mcpToken, setMcpToken] = useState<string>("");
  const [cart, setCart] = useState<CartState | null>(null);
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [showMcpModal, setShowMcpModal] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [listening, setListening] = useState(false);

  const refreshCommerceState = useCallback(async () => {
    try {
      const [cartRes, ordersRes] = await Promise.all([
        fetch("/api/cart"),
        fetch("/api/orders"),
      ]);
      if (cartRes.ok) {
        setCart(await cartRes.json());
      }
      if (ordersRes.ok) {
        const data = await ordersRes.json();
        setOrders(data.orders ?? []);
      }
    } catch {
      // ignore transient polling errors
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/profile");
        if (res.ok) {
          const data = await res.json();
          setUser(data.user);
          setMcpToken(data.mcpToken);
        }
      } finally {
        setAuthChecked(true);
      }
    })();
  }, []);

  useEffect(() => {
    if (!user) return;
    refreshCommerceState();
  }, [user, refreshCommerceState]);

  // Poll active orders every 4s for live status transitions (G3)
  useEffect(() => {
    if (!user) return;
    const hasActiveOrder = orders.some(
      (o) => o.status !== "DELIVERED" && o.status !== "CANCELLED"
    );
    if (!hasActiveOrder) return;
    const timer = setInterval(refreshCommerceState, 4000);
    return () => clearInterval(timer);
  }, [user, orders, refreshCommerceState]);

  const {
    messages,
    input,
    setInput,
    handleInputChange,
    handleSubmit,
    isLoading,
    error: chatError,
    append,
  } = useChat({
    api: "/api/chat",
    onFinish: () => {
      refreshCommerceState();
    },
    onToolCall: () => {
      setTimeout(refreshCommerceState, 250);
    },
  });

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setMcpToken("");
    setCart(null);
    setOrders([]);
  }

  function startVoiceInput() {
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onend: () => void;
        onerror: () => void;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onend: () => void;
        onerror: () => void;
        start: () => void;
      };
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) return;

    const rec = new SpeechRec();
    rec.lang = "en-IN";
    rec.interimResults = false;
    setListening(true);
    rec.onresult = (e) => {
      const transcript = e.results?.[0]?.[0]?.transcript;
      if (transcript) {
        setInput(transcript);
      }
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    rec.start();
  }

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">
        Loading Twiggy Genie...
      </div>
    );
  }

  if (!user) {
    return (
      <AuthView
        onAuthenticated={(u, tok) => {
          setUser(u);
          setMcpToken(tok);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 px-4 lg:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-orange-500 text-white flex items-center justify-center shadow-sm">
            <Utensils className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-bold text-slate-900 leading-tight">
              Twiggy Genie
            </h1>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
              <span className="font-semibold text-orange-600">{user.city}</span>
              <span>·</span>
              <span className="uppercase bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded font-semibold">
                {user.diet}
              </span>
              <span>·</span>
              <span>Budget ₹{user.defaultBudget}</span>
              {user.allergens.length > 0 && (
                <>
                  <span>·</span>
                  <span className="bg-red-50 text-red-700 px-1.5 py-0.5 rounded font-medium">
                    No {user.allergens.join(", ")}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowMcpModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-orange-200 bg-orange-50 text-orange-700 hover:bg-orange-100 text-xs font-semibold cursor-pointer"
          >
            <Plug className="w-3.5 h-3.5" />
            MCP Connect
          </button>
          <button
            onClick={() => setShowProfileModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium cursor-pointer"
          >
            <UserCog className="w-3.5 h-3.5" />
            Profile
          </button>
          <button
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 lg:p-6 grid lg:grid-cols-12 gap-5 overflow-hidden">
        {/* Genie Chat */}
        <section className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col h-[calc(100vh-8.5rem)]">
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto py-8">
                <div className="w-12 h-12 rounded-2xl bg-orange-100 text-orange-600 flex items-center justify-center mb-3">
                  <Sparkles className="w-6 h-6" />
                </div>
                <h2 className="text-lg font-bold text-slate-900">
                  Hi {user.name.split(" ")[0]}, what are you craving?
                </h2>
                <p className="text-xs text-slate-500 mt-1 mb-5">
                  I use Twiggy&apos;s live MCP tools to search safe restaurants
                  in {user.city}, filter out your allergens, preview totals, and
                  wait for your confirmation before ordering.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full">
                  {SAMPLE_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => append({ role: "user", content: prompt })}
                      className="text-left text-xs p-3 rounded-xl border border-slate-200 hover:border-orange-300 hover:bg-orange-50/50 text-slate-700 transition cursor-pointer"
                    >
                      &ldquo;{prompt}&rdquo;
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${
                    m.role === "user" ? "justify-end" : "justify-start"
                  }`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm ${
                      m.role === "user"
                        ? "bg-orange-500 text-white"
                        : "bg-slate-100 text-slate-900"
                    }`}
                  >
                    {m.parts ? (
                      m.parts.map((part, idx) => {
                        if (part.type === "text") {
                          return (
                            <div
                              key={idx}
                              className="whitespace-pre-wrap leading-relaxed"
                            >
                              {part.text}
                            </div>
                          );
                        }
                        if (part.type === "tool-invocation") {
                          const inv = part.toolInvocation;
                          return (
                            <ToolInvocationCard
                              key={inv.toolCallId}
                              toolName={inv.toolName}
                              state={inv.state}
                              args={inv.args}
                              result={
                                inv.state === "result" ? inv.result : undefined
                              }
                            />
                          );
                        }
                        return null;
                      })
                    ) : (
                      <div className="whitespace-pre-wrap leading-relaxed">
                        {m.content}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}

            {chatError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Genie could not reach the LLM</p>
                  <p className="mt-0.5">{chatError.message}</p>
                </div>
              </div>
            )}
          </div>

          <form
            onSubmit={handleSubmit}
            className="p-3 border-t border-slate-200 flex items-center gap-2"
          >
            <button
              type="button"
              onClick={startVoiceInput}
              title="Voice input (Speech-to-Text)"
              className={`p-2.5 rounded-xl border transition cursor-pointer ${
                listening
                  ? "bg-red-50 border-red-300 text-red-600 animate-pulse"
                  : "border-slate-200 text-slate-500 hover:bg-slate-50"
              }`}
            >
              {listening ? (
                <MicOff className="w-4 h-4" />
              ) : (
                <Mic className="w-4 h-4" />
              )}
            </button>
            <input
              value={input}
              onChange={handleInputChange}
              placeholder={`Ask Genie in ${user.city} (e.g. "spicy veg under ₹300, make it two, confirm")...`}
              className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              className="bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white px-4 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              <Send className="w-4 h-4" />
              {isLoading ? "..." : "Send"}
            </button>
          </form>
        </section>

        {/* Right Panel: Live Cart + Live Order Tracker */}
        <aside className="lg:col-span-4 h-[calc(100vh-8.5rem)]">
          <CartAndOrdersPanel
            cart={cart}
            orders={orders}
            onRefresh={refreshCommerceState}
          />
        </aside>
      </main>

      {showMcpModal && (
        <McpModal mcpToken={mcpToken} onClose={() => setShowMcpModal(false)} />
      )}
      {showProfileModal && (
        <ProfileModal
          user={user}
          onUpdated={(u) => {
            setUser(u);
            refreshCommerceState();
          }}
          onClose={() => setShowProfileModal(false)}
        />
      )}
    </div>
  );
}
