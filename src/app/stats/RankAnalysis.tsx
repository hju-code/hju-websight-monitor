"use client";
import { useState } from "react";
import { withBase } from "../../config/base-path";

export function RankAnalysis() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function analyze() {
    setBusy(true); setMessage("");
    try {
      const response = await fetch(withBase("/api/rank-analysis"), { method: "POST" });
      const result = await response.json();
      setMessage(response.ok ? result.analysis : result.error);
    } catch { setMessage("분석 요청에 실패했습니다. 다시 시도해 주세요."); }
    finally { setBusy(false); }
  }
  return <div><button type="button" className="btn btn-ghost" onClick={analyze} disabled={busy}>{busy ? "분석 중…" : "AI로 최근 변화 분석"}</button>{message && <p role="status" style={{ whiteSpace: "pre-wrap" }}>{message}</p>}</div>;
}
