"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import {
  Utensils,
  Send,
  UserCog,
  LogOut,
  ChevronDown,
  ChevronRight,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  MapPin,
  Loader2,
  Check,
  AlertCircle,
} from "lucide-react";
import { AuthView, type AuthUser } from "@/components/AuthView";
import { ProfileModal } from "@/components/ProfileModal";
import { DietMark } from "@/components/DietMark";
import {
  MarkdownText,
  stripMarkdownForSpeech,
} from "@/components/MarkdownText";
import {
  CartAndOrdersPanel,
  type CartState,
  type OrderSummary,
} from "@/components/CartAndOrdersPanel";

const SAMPLE_PROMPTS = [
  "Order something spicy under ₹300 that arrives in 30 minutes",
  "Suggest top-rated safe dishes in my city",
  "Show me desserts under ₹150",
  "Track my latest order",
];

const TOOL_LABELS: Record<string, string> = {
  search_restaurants: "Searched restaurants",
  get_menu: "Checked menu",
  add_to_cart: "Updated cart",
  view_cart: "Checked cart",
  preview_order: "Prepared order preview",
  place_order: "Placed order",
  track_order: "Checked order status",
  cancel_order: "Cancelled order",
};

interface SpeechRecInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: (e: {
    resultIndex: number;
    results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
  }) => void;
  onend: () => void;
  onerror: (e: { error: string }) => void;
  start: () => void;
  stop: () => void;
}

function ToolTracePill({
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
  const label = TOOL_LABELS[toolName] ?? toolName;

  return (
    <div className="my-1">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border transition cursor-pointer ${
          isError
            ? "bg-[#fef3f2] border-[#fecdca] text-[#b42318]"
            : "bg-[#faf8f5] border-[#e6e1d8] text-[#57534e] hover:border-[#d4cdc0]"
        }`}
      >
        {state !== "result" ? (
          <Loader2 className="w-3 h-3 animate-spin text-[#0f5132]" />
        ) : isError ? (
          <AlertCircle className="w-3 h-3 text-[#b42318]" />
        ) : (
          <Check className="w-3 h-3 text-[#0f5132]" />
        )}
        <span>{label}</span>
        {open ? (
          <ChevronDown className="w-3 h-3 opacity-60" />
        ) : (
          <ChevronRight className="w-3 h-3 opacity-60" />
        )}
      </button>

      {open && (
        <div className="mt-1.5 p-2.5 rounded-lg bg-[#faf8f5] border border-[#e6e1d8] text-[11px] font-mono space-y-2 max-w-full overflow-hidden">
          <div>
            <p className="text-[10px] uppercase tracking-wider font-sans font-semibold text-[#78716c] mb-0.5">
              Input
            </p>
            <pre className="bg-white p-2 rounded border border-[#e6e1d8] overflow-x-auto max-h-32 text-[#44403c]">
              {JSON.stringify(args, null, 2)}
            </pre>
          </div>
          {result !== undefined && (
            <div>
              <p className="text-[10px] uppercase tracking-wider font-sans font-semibold text-[#78716c] mb-0.5">
                Output
              </p>
              <pre className="bg-white p-2 rounded border border-[#e6e1d8] overflow-x-auto max-h-44 text-[#44403c]">
                {JSON.stringify(result, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function GenieWorkspace({
  user,
  onUserUpdated,
  onLogout,
}: {
  user: AuthUser;
  onUserUpdated: (user: AuthUser) => void;
  onLogout: () => Promise<void>;
}) {
  const [cart, setCart] = useState<CartState | null>(null);
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [showProfileModal, setShowProfileModal] = useState(false);

  // Voice state
  const [voiceMode, setVoiceMode] = useState<
    "idle" | "listening" | "recording" | "transcribing"
  >("idle");
  const [voiceMessage, setVoiceMessage] = useState<{
    type: "info" | "error";
    text: string;
  } | null>(null);
  const [speakReplies, setSpeakReplies] = useState(false);

  const recognitionRef = useRef<SpeechRecInstance | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const baseInputRef = useRef<string>("");
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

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
    refreshCommerceState();
  }, [refreshCommerceState]);

  // Poll active orders every 15s to stay in sync with real-ETA lifecycle stages
  useEffect(() => {
    const hasActiveOrder = orders.some(
      (o) => o.status !== "DELIVERED" && o.status !== "CANCELLED"
    );
    if (!hasActiveOrder) return;
    const timer = setInterval(refreshCommerceState, 15_000);
    return () => clearInterval(timer);
  }, [orders, refreshCommerceState]);

  // Stop any active mic / speech synthesis on unmount (e.g. logout/account switch)
  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== "inactive"
      ) {
        mediaRecorderRef.current.stop();
      }
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const speakText = useCallback(
    (raw: string) => {
      if (!speakReplies || typeof window === "undefined") return;
      if (!("speechSynthesis" in window)) return;
      const cleaned = stripMarkdownForSpeech(raw);
      if (!cleaned) return;
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(cleaned);
      utter.lang = "en-IN";
      utter.rate = 1.02;
      window.speechSynthesis.speak(utter);
    },
    [speakReplies]
  );

  const {
    messages,
    input,
    setInput,
    setMessages,
    handleInputChange,
    handleSubmit,
    isLoading,
    error: chatError,
    append,
  } = useChat({
    api: "/api/chat",
    id: `genie-chat-${user.id}`,
    onFinish: (message) => {
      refreshCommerceState();
      if (message.role === "assistant" && message.content) {
        speakText(message.content);
      }
    },
    onToolCall: () => {
      setTimeout(refreshCommerceState, 250);
    },
  });

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  const stopMediaRecording = useCallback(() => {
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      mediaRecorderRef.current.stop();
    }
  }, []);

  const startMediaFallback = useCallback(async () => {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setVoiceMessage({
        type: "error",
        text: "Microphone recording isn't supported in this browser. Try Chrome, Edge, or Safari.",
      });
      setVoiceMode("idle");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];

      const preferredMime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : MediaRecorder.isTypeSupported("audio/mp4")
            ? "audio/mp4"
            : "";

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        const mimeType = recorder.mimeType || "audio/webm";
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        audioChunksRef.current = [];

        if (blob.size === 0) {
          setVoiceMode("idle");
          setVoiceMessage({
            type: "error",
            text: "No audio captured. Please try speaking again.",
          });
          return;
        }

        setVoiceMode("transcribing");
        setVoiceMessage({ type: "info", text: "Transcribing your voice..." });
        try {
          const form = new FormData();
          form.append("audio", blob, "voice.webm");
          const res = await fetch("/api/transcribe", {
            method: "POST",
            body: form,
          });
          const data = await res.json();
          if (!res.ok) {
            throw new Error(data.error || "Transcription failed.");
          }
          const transcript = (data.transcript ?? "").trim();
          if (!transcript) {
            setVoiceMessage({
              type: "error",
              text: "No speech detected. Try speaking closer to the mic.",
            });
          } else {
            setInput((prev) =>
              prev.trim() ? `${prev.trim()} ${transcript}` : transcript
            );
            setVoiceMessage(null);
          }
        } catch (err) {
          setVoiceMessage({
            type: "error",
            text:
              err instanceof Error
                ? err.message
                : "Could not transcribe audio.",
          });
        } finally {
          setVoiceMode("idle");
        }
      };

      recorder.start();
      setVoiceMode("recording");
      setVoiceMessage({
        type: "info",
        text: "Recording... tap the mic again when finished.",
      });
    } catch (err) {
      setVoiceMode("idle");
      const name = err instanceof Error ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setVoiceMessage({
          type: "error",
          text: "Microphone permission blocked. Allow mic access in your browser settings.",
        });
      } else {
        setVoiceMessage({
          type: "error",
          text: "Could not access microphone. Check that a mic is connected.",
        });
      }
    }
  }, [setInput]);

  const toggleVoiceInput = useCallback(() => {
    setVoiceMessage(null);

    // Stop if already listening/recording
    if (voiceMode === "listening" && recognitionRef.current) {
      recognitionRef.current.stop();
      return;
    }
    if (voiceMode === "recording") {
      stopMediaRecording();
      return;
    }
    if (voiceMode === "transcribing") {
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecInstance;
      webkitSpeechRecognition?: new () => SpeechRecInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    // Fallback to MediaRecorder + /api/transcribe when Web Speech API isn't supported
    if (!SpeechRec) {
      void startMediaFallback();
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = "en-IN";
      rec.interimResults = true;
      rec.continuous = false;
      baseInputRef.current = input.trim();
      recognitionRef.current = rec;

      rec.onresult = (e) => {
        let finalText = "";
        let interimText = "";
        for (let i = 0; i < e.results.length; i++) {
          const piece = e.results[i][0]?.transcript ?? "";
          if (e.results[i].isFinal) {
            finalText += piece;
          } else {
            interimText += piece;
          }
        }
        const combined = [baseInputRef.current, (finalText + interimText).trim()]
          .filter(Boolean)
          .join(" ");
        setInput(combined);
      };

      rec.onerror = (ev) => {
        recognitionRef.current = null;
        if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
          setVoiceMode("idle");
          setVoiceMessage({
            type: "error",
            text: "Microphone permission blocked. Allow mic access in your browser settings.",
          });
          return;
        }
        if (ev.error === "no-speech") {
          setVoiceMode("idle");
          setVoiceMessage({
            type: "error",
            text: "No speech detected. Tap the mic and speak clearly.",
          });
          return;
        }
        // On network/browser speech errors (common in Brave/arc), transparently fall back to server transcription
        if (ev.error === "network" || ev.error === "audio-capture") {
          void startMediaFallback();
          return;
        }
        setVoiceMode("idle");
        setVoiceMessage({
          type: "error",
          text: `Voice input error (${ev.error}). Try again or type your message.`,
        });
      };

      rec.onend = () => {
        recognitionRef.current = null;
        setVoiceMode((cur) => (cur === "listening" ? "idle" : cur));
        setVoiceMessage((cur) => (cur?.type === "info" ? null : cur));
      };

      rec.start();
      setVoiceMode("listening");
      setVoiceMessage({
        type: "info",
        text: "Listening (en-IN)... tap the mic to stop.",
      });
    } catch {
      void startMediaFallback();
    }
  }, [voiceMode, input, setInput, startMediaFallback, stopMediaRecording]);

  async function handleSignOut() {
    setMessages([]);
    setInput("");
    setCart(null);
    setOrders([]);
    await onLogout();
  }

  const dietLabel =
    user.diet === "veg"
      ? "Veg"
      : user.diet === "jain"
        ? "Jain"
        : user.diet === "eggetarian"
          ? "Egg"
          : "Non-Veg";

  const shortAddress =
    user.address.length > 26 ? `${user.address.slice(0, 26)}…` : user.address;

  return (
    <div className="min-h-screen flex flex-col bg-[#faf8f5]">
      {/* Compact consumer header */}
      <header className="sticky top-0 z-20 bg-white border-b border-[#e6e1d8] px-4 lg:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <div className="w-8 h-8 rounded-lg bg-[#0f5132] text-white flex items-center justify-center">
              <Utensils className="w-4 h-4" />
            </div>
            <span
              className="font-bold text-lg tracking-tight text-[#1c1917]"
              style={{ fontFamily: "var(--font-display), Georgia, serif" }}
            >
              Twiggy
            </span>
          </div>

          <div className="hidden sm:block h-5 w-px bg-[#e6e1d8]" />

          <button
            type="button"
            onClick={() => setShowProfileModal(true)}
            className="hidden sm:flex items-center gap-1.5 text-left min-w-0 hover:bg-[#faf8f5] px-2 py-1 rounded-lg transition cursor-pointer"
          >
            <MapPin className="w-3.5 h-3.5 text-[#0f5132] shrink-0" />
            <span className="text-xs font-semibold text-[#1c1917] shrink-0">
              {user.city}
            </span>
            <span className="text-xs text-[#78716c] truncate">
              · {shortAddress}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden md:flex items-center gap-2 px-2.5 py-1 rounded-md bg-[#faf8f5] border border-[#e6e1d8] text-xs text-[#44403c]">
            <DietMark type={user.diet} size="xs" />
            <span className="font-medium">{dietLabel}</span>
            <span className="text-[#d4cdc0]">|</span>
            <span className="tabular-nums">₹{user.defaultBudget}</span>
            {user.allergens.length > 0 && (
              <>
                <span className="text-[#d4cdc0]">|</span>
                <span className="text-[#b42318] font-medium">
                  No {user.allergens.join(", ")}
                </span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowProfileModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#e6e1d8] bg-white hover:bg-[#faf8f5] text-[#1c1917] text-xs font-medium cursor-pointer transition"
          >
            <UserCog className="w-3.5 h-3.5 text-[#665e54]" />
            Profile
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#e6e1d8] bg-white hover:bg-[#fef3f2] hover:border-[#fecdca] hover:text-[#b42318] text-[#665e54] text-xs font-medium cursor-pointer transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 lg:p-6 grid lg:grid-cols-12 gap-5">
        {/* Chat Column */}
        <section className="lg:col-span-8 bg-white rounded-xl border border-[#e6e1d8] flex flex-col h-[calc(100vh-7rem)] min-h-[520px] overflow-hidden">
          <div className="flex-1 overflow-y-auto clean-scroll px-4 sm:px-6 py-5 space-y-4">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center max-w-lg mx-auto py-8">
                <h2
                  className="text-2xl font-bold text-[#1c1917] tracking-tight"
                  style={{ fontFamily: "var(--font-display), Georgia, serif" }}
                >
                  What are you craving, {user.name.split(" ")[0]}?
                </h2>
                <p className="text-sm text-[#665e54] mt-1.5 mb-6 max-w-md">
                  Tell Genie what you feel like eating in {user.city}. Your{" "}
                  {dietLabel.toLowerCase()} diet
                  {user.allergens.length > 0
                    ? ` and ${user.allergens.join(", ")} allergy rules`
                    : ""}{" "}
                  are always applied automatically.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full">
                  {SAMPLE_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => append({ role: "user", content: prompt })}
                      className="text-left text-xs px-3.5 py-3 rounded-lg border border-[#e6e1d8] bg-[#faf8f5] hover:bg-[#eaf3ee] hover:border-[#bfd8ca] text-[#44403c] font-medium transition cursor-pointer"
                    >
                      {prompt}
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
                    className={`max-w-[85%] rounded-xl px-4 py-3 text-sm ${
                      m.role === "user"
                        ? "bg-[#0f5132] text-white"
                        : "bg-[#f7f5f0] border border-[#e6e1d8] text-[#1c1917]"
                    }`}
                  >
                    {m.parts ? (
                      m.parts.map((part, idx) => {
                        if (part.type === "text") {
                          return (
                            <MarkdownText
                              key={idx}
                              content={part.text}
                              invert={m.role === "user"}
                            />
                          );
                        }
                        if (part.type === "tool-invocation") {
                          const inv = part.toolInvocation;
                          return (
                            <ToolTracePill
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
                      <MarkdownText
                        content={m.content}
                        invert={m.role === "user"}
                      />
                    )}
                  </div>
                </div>
              ))
            )}

            {isLoading && (
              <div className="flex justify-start">
                <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#f7f5f0] border border-[#e6e1d8] text-xs text-[#665e54]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0f5132]" />
                  Checking menus and availability...
                </div>
              </div>
            )}

            {chatError && (
              <div className="px-3.5 py-2.5 rounded-lg bg-[#fef3f2] border border-[#fecdca] text-[#b42318] text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Couldn&apos;t get a response</p>
                  <p className="mt-0.5">{chatError.message}</p>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Voice status / error feedback strip */}
          {voiceMessage && (
            <div
              className={`mx-4 mb-2 px-3 py-1.5 rounded-lg text-xs flex items-center gap-2 ${
                voiceMessage.type === "error"
                  ? "bg-[#fef3f2] border border-[#fecdca] text-[#b42318]"
                  : "bg-[#eaf3ee] border border-[#bfd8ca] text-[#0f5132]"
              }`}
            >
              {voiceMessage.type === "error" ? (
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              ) : voiceMode === "transcribing" ? (
                <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" />
              ) : (
                <Mic className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{voiceMessage.text}</span>
            </div>
          )}

          {/* Composer */}
          <form
            onSubmit={(e) => {
              if (voiceMode === "listening" && recognitionRef.current) {
                recognitionRef.current.stop();
              }
              handleSubmit(e);
            }}
            className="p-3 border-t border-[#e6e1d8] bg-white flex items-center gap-2"
          >
            <button
              type="button"
              onClick={toggleVoiceInput}
              disabled={voiceMode === "transcribing"}
              title={
                voiceMode === "listening" || voiceMode === "recording"
                  ? "Stop voice input"
                  : "Speak your order"
              }
              aria-label={
                voiceMode === "listening" || voiceMode === "recording"
                  ? "Stop voice input"
                  : "Start voice input"
              }
              className={`p-2.5 rounded-lg border transition cursor-pointer disabled:opacity-50 ${
                voiceMode === "listening" || voiceMode === "recording"
                  ? "bg-[#fef3f2] border-[#fecdca] text-[#b42318] animate-pulse"
                  : "border-[#e6e1d8] bg-[#faf8f5] text-[#57534e] hover:border-[#0f5132] hover:text-[#0f5132]"
              }`}
            >
              {voiceMode === "transcribing" ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : voiceMode === "listening" || voiceMode === "recording" ? (
                <MicOff className="w-4 h-4" />
              ) : (
                <Mic className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setSpeakReplies((s) => {
                  if (s && typeof window !== "undefined" && "speechSynthesis" in window) {
                    window.speechSynthesis.cancel();
                  }
                  return !s;
                });
              }}
              title={
                speakReplies
                  ? "Mute spoken replies"
                  : "Read Genie replies aloud"
              }
              aria-label={
                speakReplies
                  ? "Mute spoken replies"
                  : "Read Genie replies aloud"
              }
              className={`p-2.5 rounded-lg border transition cursor-pointer ${
                speakReplies
                  ? "bg-[#eaf3ee] border-[#bfd8ca] text-[#0f5132]"
                  : "border-[#e6e1d8] bg-[#faf8f5] text-[#78716c] hover:text-[#1c1917]"
              }`}
            >
              {speakReplies ? (
                <Volume2 className="w-4 h-4" />
              ) : (
                <VolumeX className="w-4 h-4" />
              )}
            </button>

            <input
              value={input}
              onChange={handleInputChange}
              placeholder={`Message Genie (${user.city})...`}
              className="flex-1 rounded-lg border border-[#d4cdc0] bg-[#faf8f5] focus:bg-white px-3.5 py-2.5 text-sm text-[#1c1917] placeholder:text-[#8c8479] focus:outline-none focus:border-[#0f5132] focus:ring-2 focus:ring-[#0f5132]/15"
            />

            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              className="bg-[#0f5132] hover:bg-[#0b3d26] disabled:opacity-45 text-white px-4 py-2.5 rounded-lg text-sm font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </section>

        {/* Right Panel: Cart & Orders */}
        <aside className="lg:col-span-4 h-[calc(100vh-7rem)] min-h-[520px]">
          <CartAndOrdersPanel
            cart={cart}
            orders={orders}
            onRefresh={refreshCommerceState}
          />
        </aside>
      </main>

      {showProfileModal && (
        <ProfileModal
          user={user}
          onUpdated={(u) => {
            onUserUpdated(u);
            refreshCommerceState();
          }}
          onClose={() => setShowProfileModal(false)}
        />
      )}
    </div>
  );
}

export default function HomePage() {
  const [authChecked, setAuthChecked] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/profile");
        if (res.ok) {
          const data = await res.json();
          setUser(data.user);
        }
      } finally {
        setAuthChecked(true);
      }
    })();
  }, []);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
  }

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#faf8f5] flex items-center justify-center text-sm text-[#665e54]">
        Loading Twiggy Genie...
      </div>
    );
  }

  if (!user) {
    return (
      <AuthView
        onAuthenticated={(u) => {
          setUser(u);
        }}
      />
    );
  }

  // key={user.id} guarantees complete isolation of chat, cart, and order UI state when switching accounts
  return (
    <GenieWorkspace
      key={user.id}
      user={user}
      onUserUpdated={setUser}
      onLogout={handleLogout}
    />
  );
}
