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
  const [search, setSearch] = useState("");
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

  const staffInYard = useMemo(() => {
    return data?.rows.filter((row) => row.status === "in" && row.position) ?? [];
  }, [data]);

  const matchingStaff = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("en-GB");
    if (!query) return staffInYard;
    return staffInYard.filter((row) => `${row.label} ${row.department}`.toLocaleLowerCase("en-GB").includes(query));
  }, [search, staffInYard]);

  const costCentreGroups = useMemo(() => {
    const groups = new Map<string, typeof matchingStaff>();
    for (const row of matchingStaff) {
      const name = row.department.trim() || "Ungrouped";
      groups.set(name, [...(groups.get(name) ?? []), row]);
    }
    return [...groups.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([name, rows]) => [name, rows.sort((left, right) => left.label.localeCompare(right.label))] as const);
  }, [matchingStaff]);

  return (
    <section className="staff-page staff-presence-page">
      <header>
        <div>
          <h1>Staff In The Yard</h1>
          <p>Assigned staff vehicles last reported within the yard boundary.</p>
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

      {preview ? <p className="staff-note">Preview data only.</p> : null}
      {error ? <p role="alert" className="staff-warning">{error}</p> : null}
      {data?.warning ? <p role="status" className="staff-warning">{data.warning}</p> : null}

      {data ? (
        <>
          <div className="staff-presence-summary">
            <strong>{search.trim() ? matchingStaff.length : staffInYard.length}</strong>
            <span>{search.trim() ? "Matching Staff Vehicles" : `${staffInYard.length === 1 ? "Staff Vehicle" : "Staff Vehicles"} Reported In The Yard`}</span>
            <small>Updated {when(data.checkedAt)} · automatically refreshes every minute</small>
          </div>

          <label className="staff-search">
            <span>Search Staff Vehicles</span>
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search registration, name or cost centre…"
            />
          </label>

          {matchingStaff.length ? (
            <div className="staff-cost-centres">
              {costCentreGroups.map(([costCentre, rows]) => (
                <section key={costCentre} className="staff-cost-centre">
                  <h2>{costCentre} <span>{rows.length}</span></h2>
                  <ul className="staff-presence-list">
                    {rows.map((row) => {
                      const position = row.position!;
                      const mapUrl = `https://www.google.com/maps/search/?api=1&query=${position.latitude},${position.longitude}`;
                      return (
                        <li key={row.id}>
                          <div>
                            <strong>{row.label}</strong>
                            <small>GPS reported {when(row.reportedAt)}</small>
                          </div>
                          <a href={mapUrl} target="_blank" rel="noreferrer">
                            View Position On Map
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
          ) : (
            <div className="staff-presence-empty">
              <h2>{search.trim() ? "No Matching Staff Vehicles" : "No Staff Vehicles Reported In The Yard"}</h2>
              <p>{search.trim() ? "Try a different registration, name or cost centre." : "No eligible staff vehicles have a last reported position inside the yard boundary."}</p>
            </div>
          )}
        </>
      ) : loading ? <StaffPresenceLoading /> : null}
    </section>
  );
}

function StaffPresenceLoading() {
  return (
    <section className="staff-loading-panel" role="status" aria-live="polite" aria-label="Checking current yard positions">
      <div className="staff-loading-pin" aria-hidden="true">
        <svg viewBox="0 0 24 24"><path d="M12 21s6-5.2 6-11a6 6 0 1 0-12 0c0 5.8 6 11 6 11Z"/><circle cx="12" cy="10" r="2.2"/></svg>
        <span />
      </div>
      <div className="staff-loading-content">
        <small>ASSETCARE+ LIVE YARD PRESENCE</small>
        <strong>Checking Current Yard Positions</strong>
        <p>Comparing assigned staff vehicles with the latest reported GPS locations.</p>
        <div className="staff-loading-bar" aria-hidden="true"><span /></div>
        <div className="staff-loading-status" aria-hidden="true">
          <span>Connecting</span><span>Checking boundary</span><span>Confirming presence</span>
        </div>
      </div>
    </section>
  );
}
