import { NextRequest, NextResponse } from "next/server";
import { isSafeMutation } from "../../../auth/csrf";
import { requireRole } from "../../../auth/session";
import { listWeeklyRanksFromStore } from "../../../db/store";
import { weeklyHistory } from "../../../stats/rank-history";
import { analyzeRankHistory } from "../../../kin/ai";

export const maxDuration = 60;
export async function POST(req: NextRequest) {
  if (!isSafeMutation(req)) return NextResponse.json({ error: "요청을 확인할 수 없습니다." }, { status: 403 });
  if (!await requireRole(["admin", "assignee"])) return NextResponse.json({ error: "로그인 후 사용할 수 있습니다." }, { status: 401 });
  try {
    const weeks = weeklyHistory(await listWeeklyRanksFromStore()).slice(0, 3);
    if (weeks.length < 2) return NextResponse.json({ error: "분석하려면 서로 다른 주의 수집 기록이 2주 이상 필요합니다." }, { status: 400 });
    const data = weeks.map(w => ({ week: w.week, rows: w.rows.map(r => ({ keyword: r.phrase, site: r.engine, status: r.schoolStatus, rank: r.schoolRank, previousRank: r.previousRank, change: r.change })) }));
    return NextResponse.json({ analysis: await analyzeRankHistory(JSON.stringify(data).slice(0, 30000)) });
  } catch { return NextResponse.json({ error: "AI 분석을 실행하지 못했습니다. AI 설정과 사용 한도를 확인해 주세요." }, { status: 503 }); }
}
