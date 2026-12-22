"use client";

import { useState } from "react";
import { X, Copy, Check, Plug } from "lucide-react";

export function McpModal({
  mcpToken,
  onClose,
}: {
  mcpToken: string;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState<string | null>(null);
  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : "http://localhost:3000";
  const mcpUrl = `${origin}/mcp`;

  const clientConfig = JSON.stringify(
    {
      mcpServers: {
        "twiggy-genie": {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${mcpToken}`,
          },
        },
      },
    },
    null,
    2
  );

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Plug className="w-5 h-5 text-orange-500" />
            Connect Any MCP Assistant
          </h2>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-slate-600 mb-4">
          Use this Streamable HTTP endpoint and your per-user Bearer token in{" "}
          <strong>Claude Desktop</strong>, <strong>Cursor</strong>, or{" "}
          <strong>MCP Inspector</strong>.
        </p>

        <div className="space-y-3">
          <div>
            <label className="text-xs font-semibold text-slate-700">
              MCP Endpoint URL
            </label>
            <div className="mt-1 flex items-center gap-2">
              <code className="flex-1 bg-slate-100 px-3 py-2 rounded-lg text-xs font-mono text-slate-800 truncate">
                {mcpUrl}
              </code>
              <button
                onClick={() => copyText("url", mcpUrl)}
                className="px-2.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs flex items-center gap-1 cursor-pointer"
              >
                {copied === "url" ? (
                  <Check className="w-3.5 h-3.5 text-green-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700">
              Your Bearer Token
            </label>
            <div className="mt-1 flex items-center gap-2">
              <code className="flex-1 bg-slate-100 px-3 py-2 rounded-lg text-xs font-mono text-slate-800 truncate">
                {mcpToken}
              </code>
              <button
                onClick={() => copyText("token", mcpToken)}
                className="px-2.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs flex items-center gap-1 cursor-pointer"
              >
                {copied === "token" ? (
                  <Check className="w-3.5 h-3.5 text-green-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700">
                Cursor / MCP Client JSON
              </label>
              <button
                onClick={() => copyText("json", clientConfig)}
                className="text-xs text-orange-600 hover:text-orange-700 font-medium cursor-pointer"
              >
                {copied === "json" ? "Copied!" : "Copy JSON"}
              </button>
            </div>
            <pre className="mt-1 bg-slate-900 text-slate-100 p-3 rounded-lg text-[11px] font-mono overflow-x-auto">
              {clientConfig}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
