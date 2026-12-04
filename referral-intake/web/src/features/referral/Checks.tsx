import type { ReferralRecord, TraceEvent } from "@/contracts";
import { StatusDot } from "@/components/StatusPill";
import type { StatusTone } from "@/lib/status";
import { cn } from "@/lib/utils";
import { ELIGIBILITY, listOf, words } from "./format";
import type { PanelId, ReasonTarget } from "./reasons";
import { runningNode } from "./statusView";
import type { FlowView } from "./useApproveFlow";

type Check = { panel: PanelId; label: string; text: string; tone?: StatusTone; running?: boolean };

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function eligibility(r: ReferralRecord, node: string | null): Check {
  const base = { panel: "eligibility" as const, label: "Eligibility (270/271)" };
  const e = r.eligibility;
  if (e) return { ...base, text: ELIGIBILITY[e.status].label, tone: ELIGIBILITY[e.status].tone };
  if (r.status !== "processing") return { ...base, text: "Not checked" };
  return node === "eligibility" ? { ...base, text: "Checking coverage…", tone: "idle", running: true } : { ...base, text: "Waiting for the fields" };
}

function priorAuth(r: ReferralRecord, node: string | null): Check {
  const base = { panel: "policy" as const, label: "Prior auth" };
  const a = r.auth;
  if (a) {
    if (!a.required) return { ...base, text: "Not required" };
    if (a.missing_elements.length) return { ...base, text: `${sentence(words(listOf(a.missing_elements)))} missing`, tone: "warn" };
    return { ...base, text: r.packet_available ? "Required · packet ready" : "Required" };
  }
  if (r.status !== "processing") return { ...base, text: "Not checked" };
  return node && ["auth", "retrieve", "packet"].includes(node)
    ? { ...base, text: "Checking prior auth…", tone: "idle", running: true }
    : { ...base, text: "Waiting for the fields" };
}

function risOrder(r: ReferralRecord, node: string | null, flow: FlowView | null): Check {
  const base = { panel: "order" as const, label: "RIS order (HL7)" };
  const o = r.order;
  // After Approve the cell steps with the header, never ahead of it.
  if (flow?.running) {
    const waiting = flow.path.some((p) => p.id === "ack" && p.state === "running");
    return { ...base, text: waiting ? "ORM sent · waiting for ACK" : "Sending the ORM…", tone: "ok", running: true };
  }
  if (o.ack_code) return o.ack_code === "AA" ? { ...base, text: "ORM sent · ACK AA", tone: "ok" } : { ...base, text: `ORM rejected · ACK ${o.ack_code}`, tone: "bad" };
  if (o.attempts > 0) return { ...base, text: "ORM sent · no ACK", tone: "bad" };
  if (r.status === "approved" || r.status === "auto_approved" || (r.status === "processing" && node === "order"))
    return { ...base, text: "Sending the ORM…", tone: "ok", running: true };
  return { ...base, text: r.status === "rejected" || r.status === "failed" ? "Not sent" : "Not sent yet" };
}

/**
 * The pipeline's results in one row at the top of the details, so the eligibility
 * answer and where the order stands read at a glance beside the fields (they used to
 * sit in collapsed panels below them). Each opens its panel for the detail.
 */
export function Checks({ record, trace, flow, onGo }: { record: ReferralRecord; trace: TraceEvent[] | undefined; flow: FlowView | null; onGo: (t: ReasonTarget) => void }) {
  const node = record.status === "processing" ? runningNode(trace) : null;
  const checks = [eligibility(record, node), priorAuth(record, node), risOrder(record, node, flow)];
  return (
    <section aria-label="Pipeline checks" aria-live="polite" data-testid="checks" className="grid grid-cols-3 border-b border-border">
      {checks.map((c, i) => (
        <button
          key={c.panel}
          type="button"
          data-testid={`check-${c.panel}`}
          title={`${c.label}: ${c.text}`}
          onClick={() => onGo({ kind: "panel", panel: c.panel })}
          className={cn(
            "flex min-w-0 cursor-pointer flex-col items-start gap-1 px-6 py-4 text-left transition-colors duration-fast hover:bg-surface focus-visible:-outline-offset-2",
            i > 0 && "border-l border-border",
          )}
        >
          <span className="text-meta text-fg-muted">{c.label}</span>
          <span className="inline-flex max-w-full items-center gap-2 text-title text-fg">
            {c.tone && <StatusDot tone={c.tone} running={c.running} />}
            <span className="min-w-0 truncate">{c.text}</span>
          </span>
        </button>
      ))}
    </section>
  );
}
