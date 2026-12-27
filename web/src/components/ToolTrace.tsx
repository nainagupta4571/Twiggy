import { useState } from 'react';
import { ChevronDown, ChevronRight, ShieldAlert, ShieldCheck, Wrench, Clock } from 'lucide-react';
import type { ToolTraceEntry } from '../types';

interface ToolTraceProps {
  calls: ToolTraceEntry[];
}

export function ToolTrace({ calls }: ToolTraceProps) {
  const [open, setOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  if (!calls || calls.length === 0) return null;

  const blockedCount = calls.filter((c) => c.guardrail_blocked).length;
  const totalMs = calls.reduce((s, c) => s + (c.duration_ms || 0), 0);
  const injectionFlagged = calls.some((c) => {
    const r = c.result as { restaurant?: { injection_detected?: boolean }; results?: Array<{ injection_detected?: boolean }> };
    return Boolean(r.restaurant?.injection_detected || r.results?.some((x) => x.injection_detected));
  });

  return (
    <div className="mt-2.5 rounded-xl border border-stone-200 bg-stone-50/90 text-xs">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-stone-100/80 rounded-xl transition-colors"
      >
        <div className="flex items-center gap-2 flex-wrap">
          <Wrench className="h-3.5 w-3.5 text-genie-600 shrink-0" />
          <span className="font-semibold text-stone-700">
            {calls.length} MCP tool {calls.length === 1 ? 'call' : 'calls'}
          </span>
          <span className="inline-flex items-center gap-1 text-stone-500">
            <Clock className="h-3 w-3" /> {totalMs}ms
          </span>
          {blockedCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 font-semibold text-red-700">
              <ShieldAlert className="h-3 w-3" /> {blockedCount} blocked
            </span>
          )}
          {injectionFlagged && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
              <ShieldCheck className="h-3 w-3" /> Injection stripped
            </span>
          )}
        </div>
        {open ? <ChevronDown className="h-3.5 w-3.5 text-stone-500" /> : <ChevronRight className="h-3.5 w-3.5 text-stone-500" />}
      </button>

      {open && (
        <div className="divide-y divide-stone-200 border-t border-stone-200">
          {calls.map((c) => {
            const isExp = expandedId === c.id;
            return (
              <div key={c.id} className="px-3 py-2">
                <button
                  type="button"
                  onClick={() => setExpandedId(isExp ? null : c.id)}
                  className="flex w-full items-center justify-between gap-2 text-left"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`h-2 w-2 rounded-full shrink-0 ${
                        c.guardrail_blocked ? 'bg-red-500' : c.ok ? 'bg-emerald-500' : 'bg-amber-500'
                      }`}
                    />
                    <code className="font-mono font-semibold text-stone-800 truncate">{c.name}</code>
                    {c.guardrail_code && (
                      <span className="rounded bg-red-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-red-700">
                        {c.guardrail_code}
                      </span>
                    )}
                  </div>
                  <span className="text-stone-400 shrink-0 font-mono text-[10px]">{c.duration_ms}ms</span>
                </button>
                {isExp && (
                  <div className="mt-2 space-y-1.5">
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-stone-400 mb-0.5">Input</div>
                      <pre className="max-h-36 overflow-auto rounded-lg bg-stone-900 p-2 font-mono text-[10px] text-emerald-200 scrollbar-thin">
                        {JSON.stringify(c.args, null, 2)}
                      </pre>
                    </div>
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-stone-400 mb-0.5">Output</div>
                      <pre className="max-h-48 overflow-auto rounded-lg bg-stone-900 p-2 font-mono text-[10px] text-stone-200 scrollbar-thin">
                        {JSON.stringify(c.result, null, 2)}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
