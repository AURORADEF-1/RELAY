import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  "supabase/migrations/20261104113000_ready_labels_on_demand.sql",
  "utf8",
);

describe("READY labels on demand", () => {
  it("removes automatic READY printing and exposes an admin-only quantity RPC", () => {
    expect(migration).toContain("drop trigger if exists queue_ready_ticket_label");
    expect(migration).toContain("queue_ticket_labels(");
    expect(migration).toContain("p_quantity integer default 1");
    expect(migration).toContain("p_quantity < 1 or p_quantity > 50");
    expect(migration).toContain("profile.role = 'admin'");
    expect(migration).toContain("ticket.status = 'READY'");
  });
});
