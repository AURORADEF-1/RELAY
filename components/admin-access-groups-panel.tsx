import {
  accessGroupDescriptions,
  accessGroupIds,
  accessGroupLabels,
} from "@/lib/access-groups";

export function AdminAccessGroupsPanel() {
  return (
    <section className="relay-card admin-access-brand">
      <div className="relay-section-heading">
        <div>
          <p className="relay-eyebrow">Access Reference</p>
          <h2>Access Group Guide</h2>
          <p>User assignments are managed from Users &amp; Access.</p>
        </div>
      </div>
      <details>
        <summary>What Each Group Can See</summary>
        <ul>{accessGroupIds.map((id) => <li key={id}><strong>{accessGroupLabels[id]}:</strong> {accessGroupDescriptions[id]}</li>)}</ul>
      </details>
    </section>
  );
}
