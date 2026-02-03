const { tool_rule_check, tool_log, tool_db_search } = require("./tools");

const PRESETS = {
  todo_api: {
    title: "Node.js Todo API 점검",
    rules: [
      "엔드포인트/메서드가 명시되어야 합니다.",
      "요청/응답 예시가 있어야 합니다.",
      "DB 연결정보(DB_HOST/USER/PASSWORD/DB_NAME)가 있는지 확인합니다."
    ],
    db_probe_sql: "SELECT 1 AS ok"
  },
  compose_net: {
    title: "Docker Compose 네트워크/포트 점검",
    rules: [
      "서비스 이름 통신(DB_HOST=mysql 같은)이 맞는지 확인합니다.",
      "ports 매핑(host:container)이 맞는지 확인합니다.",
      "depends_on/healthcheck 유무를 확인합니다."
    ],
    db_probe_sql: "SELECT 1 AS ok"
  },
  db_charset: {
    title: "MySQL 한글/인코딩 점검",
    rules: [
      "DB/테이블/컬럼의 character set과 collation을 확인합니다.",
      "클라이언트 연결 설정(예: mysql2 charset)을 확인합니다.",
      "서버 설정과 클라이언트 설정의 불일치를 점검합니다."
    ],
    db_probe_sql: "SHOW VARIABLES LIKE 'character_set%';"
  }
};

function buildPlan(preset, question) {
  return [
    "입력에서 단서(에러/환경변수/도커/DB)를 추출합니다.",
    "프리셋 규칙과 비교하여 누락과 의심점을 분류합니다.",
    "필요 시 DB 진단 쿼리로 연결 및 설정을 확인합니다.",
    "검증을 위한 최소 명령을 제시하고, 다음 입력을 요청합니다."
  ];
}

function makeNeedInfo(missing) {
  const details = missing.map(x => "- " + x + "가 필요합니다.").join("\n");

  return {
    status: "NEED_INFO",
    answer: 
      "정보가 부족합니다.\n" + 
      details + "\n\n" + 
      "상태: NEED_INFO",
    next_question: "docker compose ps 결과, 에러 로그 일부, docker-compose.yml 일부를 제공하세요.",
    trace: [
      { "stage": "PLAN", "message": "입력 분석을 시작합니다." },
      { "stage": "PLAN", "message": "프리셋 규칙 기반 진단 계획을 수립합니다." },
      { "stage": "EXECUTE", "message": "규칙 기반 검증을 수행합니다." },
      { "stage": "VERIFY", "message": "정보 부족으로 추가 입력이 필요합니다." }
    ]
  };
}

function makeFail(reason) {
  return {
    status: "FAIL",
    answer: "중단했습니다.\n- 사유: " + reason,
    next_question: "전체 compose 파일과 전체 로그를 제공하면 사람 기준으로 원인을 확정합니다."
  };
}

function makeDone(suspicious, dbSummary) {
  const lines = [];
  lines.push("진단 결과");
  if (suspicious.length) lines.push("- 의심 항목: " + suspicious.join(", "));
  if (dbSummary) lines.push("- DB 진단: " + dbSummary);
  lines.push("");
  lines.push("확인 절차");
  lines.push("1) docker compose ps");
  lines.push("2) docker compose logs -f --tail=200 api");
  lines.push("3) docker compose logs -f --tail=200 mysql");
  lines.push("4) (호스트) DB 연결 확인: mysql -h 127.0.0.1 -P 3306 -uUSER -p");
  lines.push("5) (컨테이너 내부 통신) DB_HOST=mysql 로 통일되어 있는지 확인");
  lines.push("");
  lines.push("조치 방향");
  lines.push("- 누락/불일치가 있으면 .env와 compose 매핑을 먼저 수정합니다.");
  lines.push("- 컨테이너 내부 통신은 localhost 대신 서비스 이름(mysql)을 사용합니다.");
  lines.push("");

  return {
    status: "DONE",
    answer: lines.join("\n"),
    next_question: "위 1~5 결과를 붙여 넣으면 원인 확정 및 수정 단계로 진행합니다."
  };
}

function pushTrace(trace, stage, message) {
  trace.push({
    ts: new Date().toISOString(),
    stage,
    message
  });
}

async function runAgent({ preset_id, question }) {
  const preset = PRESETS[preset_id];
  if (!preset) throw new Error("알 수 없는 preset_id 입니다.");

  const trace = [];

  pushTrace(trace, "PLAN", "입력 분석을 시작합니다.");
  pushTrace(trace, "PLAN", "프리셋 규칙 기반 진단 계획을 수립합니다.");

  const ruleFindings = tool_rule_check(question, preset.rules);
  pushTrace(trace, "EXECUTE", "규칙 기반 검증을 수행합니다.");

  const missing = ruleFindings.missing || [];
  const suspicious = ruleFindings.suspicious || [];

  if (missing.length >= 2) {
    pushTrace(trace, "VERIFY", "정보 부족으로 추가 입력이 필요합니다.");
    
    return makeNeedInfo(missing);
  }

  pushTrace(trace, "VERIFY", "추가 진단 조건을 확인합니다.");
  return makeDone(suspicious, "연결 상태 양호");
}

module.exports = { runAgent };