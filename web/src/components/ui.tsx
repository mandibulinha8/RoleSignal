import type { JSX, ReactNode } from "react";
import { scoreClass } from "../api";

export function StatCard({ label, value, green }: { label: string; value: string; green?: boolean }): JSX.Element {
  return (
    <div className="stat-card">
      <div className="label">{label}</div>
      <div className={green ? "value green" : "value"}>{value}</div>
    </div>
  );
}

export function ScoreBar({ score }: { score: number | null }): JSX.Element {
  const cls = scoreClass(score);
  return (
    <div className={cls ? `score-bar ${cls}` : "score-bar"}>
      <span style={{ width: `${score ?? 0}%` }} />
    </div>
  );
}

export function TagRow({ tags, greenFirst }: { tags: string[]; greenFirst?: boolean }): JSX.Element | null {
  if (!tags.length) return null;
  return (
    <div className="tag-row">
      {tags.slice(0, 6).map((t, i) => (
        <span key={t} className={greenFirst && i === 0 ? "tag green" : "tag"}>
          {t}
        </span>
      ))}
    </div>
  );
}

export function Panel({ title, children }: { title: string; children: ReactNode }): JSX.Element {
  return (
    <section className="panel">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export function ErrorBanner({ message }: { message: string }): JSX.Element {
  return <div className="error-banner">{message}</div>;
}

export function EmptyState({ children }: { children: ReactNode }): JSX.Element {
  return <div className="empty-state">{children}</div>;
}

export function BarList({ items }: { items: Array<{ name: string; count: number }> }): JSX.Element {
  const max = Math.max(1, ...items.map((i) => i.count));
  return (
    <div className="bar-list">
      {items.map((item) => (
        <div className="bar-row" key={item.name}>
          <span className="name" title={item.name}>
            {item.name}
          </span>
          <span className="track">
            <span style={{ width: `${(item.count / max) * 100}%` }} />
          </span>
          <span className="count">{item.count}</span>
        </div>
      ))}
    </div>
  );
}