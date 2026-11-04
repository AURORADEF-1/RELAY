"use client";

import { useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";
import { sanitizeUserFacingError } from "@/lib/security";

export function ReadyLabelControl({ ticketId }: { ticketId: string }) {
  const [quantity, setQuantity] = useState("1");
  const [isPrinting, setIsPrinting] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);

  async function queueLabels() {
    const copies = Number.parseInt(quantity, 10);
    if (!Number.isInteger(copies) || copies < 1 || copies > 50) {
      setNotice({ type: "error", message: "Choose between 1 and 50 labels." });
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setNotice({ type: "error", message: "Printing is not configured." });
      return;
    }

    setIsPrinting(true);
    setNotice(null);
    try {
      const { data, error } = await supabase.rpc("queue_ticket_labels", {
        p_ticket_id: ticketId,
        p_quantity: copies,
      });
      if (error) throw error;
      const queued = typeof data === "number" ? data : copies;
      setNotice({
        type: "success",
        message: `${queued} label${queued === 1 ? "" : "s"} sent to the printer.`,
      });
    } catch (error) {
      setNotice({
        type: "error",
        message: sanitizeUserFacingError(error, "Unable to queue the label right now."),
      });
    } finally {
      setIsPrinting(false);
    }
  }

  return (
    <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3" onClick={(event) => event.stopPropagation()}>
      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-800">Print Labels</p>
      <div className="mt-2 flex items-end gap-2">
        <label className="min-w-0 flex-1 text-xs font-semibold text-emerald-950">
          Quantity
          <input
            type="number"
            min="1"
            max="50"
            step="1"
            inputMode="numeric"
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
            className="mt-1 h-10 w-full rounded-lg border border-emerald-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-emerald-600"
          />
        </label>
        <button
          type="button"
          onClick={() => void queueLabels()}
          disabled={isPrinting}
          className="inline-flex h-10 items-center justify-center rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white transition hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPrinting ? "Sending..." : "Print Label"}
        </button>
      </div>
      {notice ? (
        <p className={`mt-2 text-xs font-semibold ${notice.type === "success" ? "text-emerald-800" : "text-rose-700"}`} role="status">
          {notice.message}
        </p>
      ) : null}
    </div>
  );
}
