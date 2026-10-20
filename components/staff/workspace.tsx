"use client";

import { useEffect, useMemo, useState } from "react";
import { assetRequest } from "@/components/assets/request";
import type { StaffData } from "@/lib/staff/model";
import "./style.css";

const REFRESH_INTERVAL_MS = 60_000;

function when(value: string | null | undefined) {
  return value
    ? new Date(value).toLocaleString("en-GB", { timeZone: "Europe/London" })
    : "Unavailable";
}

export function StaffWorkspace({ preview }: { preview?: StaffData }) {
  const [data, setData] = useState<StaffData | null>(preview ?? null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(!preview);

  useEffect(() => {
    if (preview) return;
    const controller = new AbortController();

    async function load() {
      try {
        const result = await assetRequest<StaffData>("/api/staff", controller.signal);
        if (!controller.signal.aborted) {
          setData(result);
          setError("");
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : "Staff locations are unavailable.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void load();
    const timer = window.setInterval(() => void load(), REFRESH_INTERVAL_MS);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [preview, refresh]);

  const staffInYard = useMemo(
    () => data?.rows.filter((row) => row.status === "in" && !row.lastKnown && row.position) ?? [],
    [data],
  );

  return (
    <section className="staff-page staff-presence-page">
      <header>
        <div>
          <h1>Staff In The Yard</h1>
          <p>Assigned staff vehicles currently reporting from within the yard boundary.</p>
        </div>
        <button
          disabled={loading || Boolean(preview)}
          onClick={() => {
            setLoading(true);
            setRefresh((value) => value + 1);
          }}
        >
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </header>

      <p className="staff-note">
        Vehicle location is an indication only and does not confirm that the named person is present.
      </p>
      {preview ? <p className="staff-note">Preview data only.</p> : null}
      {error ? <p role="alert" className="staff-warning">{error}</p> : null}
      {data?.warning ? <p role="status" className="staff-warning">{data.warning}</p> : null}

      {data ? (
        <>
          <div className="staff-presence-summary">
            <strong>{staffInYard.length}</strong>
            <span>{staffInYard.length === 1 ? "staff vehicle" : "staff vehicles"} currently in the yard</span>
            <small>Updated {when(data.checkedAt)} · automatically refreshes every minute</small>
          </div>

          {staffInYard.length ? (
            <ul className="staff-presence-list">
              {staffInYard.map((row) => {
                const position = row.position!;
                const mapUrl = `https://www.google.com/maps/search/?api=1&query=${position.latitude},${position.longitude}`;
                return (
                  <li key={row.id}>
                    <div>
                      <strong>{row.label}</strong>
                      <span>{row.department}</span>
                      <small>GPS reported {when(position.at)}</small>
                    </div>
                    <a href={mapUrl} target="_blank" rel="noreferrer">
                      View Position On Map
                    </a>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="staff-presence-empty">
              <h2>No Staff Vehicles Currently In The Yard</h2>
              <p>Only recent, confirmed positions inside the yard boundary appear here.</p>
            </div>
          )}
        </>
      ) : loading ? <p role="status">Checking current yard positions…</p> : null}
    </section>
  );
}
