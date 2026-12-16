/* 내신 LAB · 계산 엔진 (calc.js)
 * ─────────────────────────────────────────────────────────────
 * 2027학년도 고입(중3) 기준 시·도교육청 고등학교 입학전형 기본계획의
 * 내신성적 산출 규정을 코드로 옮긴 것. 화면(index.html)과 분리해 두어
 * 같은 함수를 테스트(tests/)에서 그대로 돌린다.
 *
 * 원칙
 *  - 성적을 넣지 않은 학기는 계산에서 빼고, 남은 학기로 같은 배점을 나눈다
 *    (지역별 대체 규정은 화면의 안내 문구로 알린다).
 *  - 표에 있는 값은 표를 그대로 옮긴다. 확인하지 못한 항목은 manual 로 두어
 *    학생이 통지표의 점수를 직접 넣게 한다.
 */
var NLAB = (function () {
  "use strict";

  /* ── 공통 도구 ───────────────────────────────────────────── */
  function r3(x) { return Math.round(x * 1000) / 1000; }
  function r1(x) { return Math.round(x * 10) / 10; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function num(v, d) { v = Number(v); return isFinite(v) ? v : (d || 0); }

  var ACH5 = { A: 5, B: 4, C: 3, D: 2, E: 1 };
  var ACH3 = { A: 5, B: 4, C: 3 };

  /* 성취도 개수 {a,b,c,d,e} → 평균(1~5). 과목이 없으면 null */
  function meanOf(c) {
    c = c || {};
    var n = num(c.a) + num(c.b) + num(c.c) + num(c.d) + num(c.e);
    if (!n) return null;
    return (5 * num(c.a) + 4 * num(c.b) + 3 * num(c.c) + 2 * num(c.d) + 1 * num(c.e)) / n;
  }
  function meanOf3(c) {
    c = c || {};
    var n = num(c.a) + num(c.b) + num(c.c);
    if (!n) return null;
    return (5 * num(c.a) + 4 * num(c.b) + 3 * num(c.c)) / n;
  }
  function countOf(c) {
    c = c || {};
    return num(c.a) + num(c.b) + num(c.c) + num(c.d) + num(c.e);
  }
  function countOf3(c) {
    c = c || {};
    return num(c.a) + num(c.b) + num(c.c);
  }

  /* 결석일수: 미인정 결석 + (지각+조퇴+결과)/3 의 몫 */
  function absentDays(a) {
    a = a || {};
    var extra = num(a.late) + num(a.early) + num(a.miss);
    return num(a.absent) + Math.floor(extra / 3);
  }

  /* 표 조회: table = [[기준일수, 점수], ...] 오름차순 */
  function pick(table, v) {
    for (var i = 0; i < table.length; i++) {
      if (v <= table[i][0]) return table[i][1];
    }
    return table[table.length - 1][1];
  }
  /* 봉사 표: [[기준시간, 점수], ...] 내림차순 */
  function pickHours(table, h) {
    for (var i = 0; i < table.length; i++) {
      if (h >= table[i][0]) return table[i][1];
    }
    return table[table.length - 1][1];
  }

  var GRADES = [1, 2, 3];

  /* ── 시·도 설정 ──────────────────────────────────────────── */
  /* subject.sems: {g,s,a,r,aa}  a=성취도 평균 계수, r=원점수 평균 계수, aa=체육·예술 평균 계수
     subject.art  : 'mean'(교과 평균에 합산) | 'sep'(학기별 aa) | 'norm'(경기식) | 'all'(전학년 통합) | 'none'
     attend.mode  : linear | step | table | perGrade | manual
     vol.mode     : table(Grades) | total | baseAdd | none
     extras[]     : {key,label,max,mode:'base+grades'|'manual',base,perGrade,maxAdd}
  */
  var REGIONS = [
    {
      id: "seoul", name: "서울", total: 100, year: "2027",
      tag: "교과 80 + 출결 20",
      subject: {
        mode: "lowest", max: 80, base: 0, years: [2, 3],
        sems: [{ g: 2, s: 1, a: 0 }, { g: 2, s: 2, a: 0 }, { g: 3, s: 1, a: 0 }, { g: 3, s: 2, a: 0 }]
      },
      attend: { max: 20, mode: "linear", scope: "total", base: 20, slope: -0.2, min: 0, capDays: 100 },
      vol: { max: 0, mode: "none" },
      extras: [],
      formula: "교과 = (1 − 최하위 성취도 과목수 ÷ 총 이수 과목수) × 80, 출결 = 20 − 결석일수 × 0.2 (결석 100일 상한)",
      notes: [
        "최하위 성취도는 5단계 평가 교과의 E, 3단계 평가 교과의 C입니다. 그 밖의 성취도 사이에는 점수 차이가 없습니다.",
        "교과는 2·3학년에서 이수한 과목만 셉니다(1학년 미반영). 이수 여부 P 과목은 제외합니다.",
        "봉사활동·학교활동 배점은 없습니다."
      ],
      src: "서울특별시교육청 「2027학년도 고등학교 입학전형 기본계획 변경 공고」 붙임 3 고입전형을 위한 중학교 성적 산출 지침"
    },
    {
      id: "gyeonggi", name: "경기", total: 200, year: "2027",
      tag: "교과 150 + 출결 20 + 봉사 20 + 학교활동 10",
      subject: {
        mode: "achv", max: 120, base: 0, art: "norm", artMax: 30, artBase: 10,
        sems: [
          { g: 1, s: 2, a: 0.8, r: 0.04, base: 4 },
          { g: 2, s: 1, a: 1.6, r: 0.08, base: 8 },
          { g: 2, s: 2, a: 1.6, r: 0.08, base: 8 },
          { g: 3, s: 1, a: 2.0, r: 0.10, base: 10 },
          { g: 3, s: 2, a: 2.0, r: 0.10, base: 10 }
        ]
      },
      attend: {
        max: 20, mode: "perGrade", base: [6, 7, 7], pct: true,
        table: [[0, 100], [1, 90], [2, 80], [3, 70], [4, 60], [5, 50], [6, 40]]
      },
      vol: { max: 20, mode: "total", table: [[15, 20], [14, 19], [13, 18], [12, 17], [11, 16], [10, 15], [9, 14], [8, 13], [7, 12]] },
      extras: [{ key: "school", label: "학교활동", max: 10, mode: "base+grades", base: [0, 0, 0], fixedBase: 8, maxAdd: 2 }],
      formula: "일반교과 학기점수 = 기본점수 + 성취도평균 × 계수 + 원점수평균 × 계수 (1-2: 4·0.8·0.04 / 2학년: 8·1.6·0.08 / 3학년: 10·2·0.1), 체육·예술 = 10 + 20 × (3A+2B+C) ÷ (3 × 과목수)",
      notes: [
        "1학년 1학기 일반교과 성적은 반영하지 않습니다.",
        "체육·예술 교과를 어느 학기까지 넣는지는 문서마다 표현이 달라, 이 계산기는 1학년 2학기부터 3학년 2학기까지 넣습니다.",
        "봉사활동은 3년 15시간 기준(15시간 이상 20점, 7시간 이하 12점), 학교활동은 기본 8점에 수상·임원 가산을 2점까지 더해 10점 만점입니다."
      ],
      src: "경기도교육청 「2027학년도 경기도 고등학교 입학 내신성적 반영지침」(공고 제2026-137호)"
    },
    {
      id: "incheon", name: "인천", total: 300, year: "2027",
      tag: "교과 240(석차) + 출석 21 + 행동발달 9 + 자율·동아리·진로 15 + 봉사 15",
      subject: { mode: "rank", max: 240, base: 40, kind: "incheon" },
      attend: { max: 21, mode: "step", scope: "total", base: 21, per: 2, min: 10 },
      vol: { max: 15, mode: "table", perGradeMax: 5, table: [[20, 4], [11, 3], [0, 2]], add: 1, fixedGrade: { 1: 4 } },
      extras: [
        { key: "behavior", label: "행동발달", max: 9, mode: "base+grades", base: [2, 2, 2], maxAdd: 1 },
        { key: "club", label: "자율·동아리·진로", max: 15, mode: "base+grades", base: [2, 2, 2], maxAdd: 3 }
      ],
      formula: "교과 = Σ 만점 × (1 − (평균평점 석차 − 1) ÷ 대상자수) + 40 (1·2학년 80점, 3학년 120점)",
      notes: [
        "교과 성적은 성취도 자체가 아니라 학교 안 석차로 정해집니다. 1·2학년 평균평점 석차와 3학년 석차를 넣어 주세요.",
        "봉사활동은 학년별 연 20시간 이상 4점·11시간 이상 3점·11시간 미만 2점이고, 지금 중3은 1학년 점수를 시간과 관계없이 4점으로 줍니다.",
        "출석은 0일 21점에서 2일마다 1점씩 깎여 21일 이상 10점입니다."
      ],
      src: "인천광역시교육청 「2027학년도 고등학교 입학전형 기본계획」 중학교 성적처리 지침"
    },
    {
      id: "busan", name: "부산", total: 300, year: "2027",
      tag: "교과 240 + 출결 21 + 자율 12 + 동아리 12 + 봉사 15",
      subject: {
        mode: "achv", max: 240, base: 96, art: "mean",
        sems: [
          { g: 1, s: 1, a: 2.88 }, { g: 2, s: 1, a: 5.76 }, { g: 2, s: 2, a: 5.76 },
          { g: 3, s: 1, a: 7.2 }, { g: 3, s: 2, a: 7.2 }
        ],
        alt2: {
          sems: [{ g: 2, s: 1, a: 5.76 }, { g: 2, s: 2, a: 5.76 }, { g: 3, s: 1, a: 8.64 }, { g: 3, s: 2, a: 8.64 }]
        }
      },
      attend: { max: 21, mode: "table", scope: "total", per: 2, table: [[0, 21], [2, 20], [4, 19], [6, 18], [8, 17], [10, 16], [12, 15], [14, 14], [16, 13], [999, 12]] },
      vol: { max: 15, mode: "table", perGradeMax: 5, table: [[20, 4], [10, 3], [0, 2]], add: 1 },
      extras: [
        { key: "auto", label: "자율활동", max: 12, mode: "base+grades", base: [3, 3, 3], maxAdd: 1 },
        { key: "club", label: "동아리활동", max: 12, mode: "base+grades", base: [3, 3, 3], maxAdd: 1 }
      ],
      formula: "교과 = 96 + Σ 학기 (학기배점 ÷ 5) × 성취도평균 (1학년 14.4, 2학년 28.8씩, 3학년 36씩)",
      notes: [
        "1학년은 자유학기 1개 학기 운영교만 반영합니다(2개 학기 운영교는 2·3학년 100%). 위 옵션에서 바꿀 수 있어요.",
        "체육·예술 교과도 성취도 환산(A 5·B 4·C 3)해 같은 평균에 넣습니다.",
        "출결은 3개 학년 결석일수를 합산해 표로 매기고 17일 이상은 12점입니다."
      ],
      src: "부산광역시교육청 「2027학년도 고등학교 입학교육감 선발 전형 기본계획」"
    },
    {
      id: "daegu", name: "대구", total: 300, year: "2027",
      tag: "교과 240 + 출결 15 + 봉사 15 + 창체 15 + 행동특성 15",
      subject: {
        mode: "achv", max: 240, base: 96, art: "mean",
        sems: [
          { g: 1, s: 1, a: 2.88 }, { g: 1, s: 2, a: 2.88 },
          { g: 2, s: 1, a: 4.32 }, { g: 2, s: 2, a: 4.32 },
          { g: 3, s: 1, a: 7.2 }, { g: 3, s: 2, a: 7.2 }
        ]
      },
      attend: { max: 15, mode: "table", scope: "total", per: 2, table: [[0, 15], [2, 13], [4, 12], [6, 11], [8, 10], [10, 9], [12, 8], [14, 7], [16, 6], [18, 5], [20, 4], [999, 3]] },
      vol: { max: 15, mode: "table", perGradeMax: 5, table: [[10, 5], [7, 4], [0, 3]] },
      extras: [
        { key: "creative", label: "창의적체험활동", max: 15, mode: "base+grades", base: [4, 4, 4], maxAdd: 1 },
        { key: "behavior", label: "행동특성", max: 15, mode: "base+grades", base: [4, 4, 4], maxAdd: 1 }
      ],
      formula: "교과 = 96 + Σ 학기 (학기배점 ÷ 5) × 성취도평균 (1학년 학기당 14.4, 2학년 21.6, 3학년 36)",
      notes: [
        "체육·예술 교과는 3단계 평가(A 5·B 4·C 3)로 같은 식에 넣습니다.",
        "1학년 2학기가 자유학기인 학교는 성적이 있는 학기 비율의 합을 100%로 환산합니다.",
        "봉사활동은 학년별 연 10시간 이상 5점·7시간 이상 4점·7시간 미만 3점입니다."
      ],
      src: "대구광역시교육청 「2027학년도 고등학교 입학전형 기본계획」"
    },
    {
      id: "gwangju", name: "광주", total: 300, year: "2027",
      tag: "교과 240(일반 180 + 예체능 60) + 출석 15 + 행동발달 15 + 창체 15 + 봉사 15",
      subject: {
        mode: "achv", max: 180, base: 0, art: "all", artMax: 60, artCoef: 12,
        sems: [
          { g: 1, s: 2, a: 3.6 }, { g: 2, s: 1, a: 7.2 }, { g: 2, s: 2, a: 7.2 },
          { g: 3, s: 1, a: 9.0 }, { g: 3, s: 2, a: 9.0 }
        ]
      },
      attend: { max: 15, mode: "table", perGradeMax: 5, table: [[0, 5], [2, 4], [4, 3], [6, 2], [8, 1], [999, 0]] },
      vol: { max: 15, mode: "table", perGradeMax: 5, table: [[7, 5], [6, 4.5], [5, 4], [4, 3.5], [0, 3]] },
      extras: [
        { key: "behavior", label: "행동발달", max: 15, mode: "base+grades", base: [4.5, 4.5, 4.5], maxAdd: 0.5 },
        { key: "creative", label: "창의적체험활동", max: 15, mode: "base+grades", base: [4.5, 4.5, 4.5], maxAdd: 0.5 }
      ],
      formula: "일반교과 = Σ 학기배점 × (A~E 환산합 ÷ (과목수 × 5)) (1-2 18점, 2학년 학기당 36점, 3학년 학기당 45점), 예·체능 = 60 × (A~C 환산합 ÷ (과목수 × 5))",
      notes: [
        "1학년 1학기는 배점이 없어 반영하지 않습니다(자유학기).",
        "예·체능(체육·음악·미술)은 3년 성적을 학년 구분 없이 한꺼번에 계산합니다.",
        "출석은 학년별 5점(0일 5점 ~ 9일 이상 0점), 봉사는 학년별 5점(7시간 이상 5점 ~ 3시간 이하 3점)입니다."
      ],
      src: "광주광역시교육청 「2027학년도 고등학교 입학전형 기본계획」"
    },
    {
      id: "daejeon", name: "대전", total: 300, year: "2027",
      tag: "교과 240 + 출석 24 + 행동특성 12 + 창체 12 + 봉사 12",
      subject: {
        mode: "achv", max: 240, base: 6, art: "sep",
        sems: [
          { g: 1, s: 2, a: 3.6, aa: 3.6 },
          { g: 2, s: 1, a: 7.2, aa: 1.8 }, { g: 2, s: 2, a: 7.2, aa: 1.8 },
          { g: 3, s: 1, a: 9.0, aa: 1.8 }, { g: 3, s: 2, a: 9.0, aa: 1.8 }
        ]
      },
      attend: { max: 24, mode: "linear", scope: "total", base: 24, slope: -1, min: 9, capDays: 15 },
      vol: { max: 12, mode: "table", perGradeMax: 4, table: [[4, 4], [3, 3], [2, 2], [0, 1]] },
      extras: [
        { key: "behavior", label: "행동특성", max: 12, mode: "base+grades", base: [3, 3, 3], maxAdd: 1 },
        { key: "creative", label: "자율·동아리·진로", max: 12, mode: "base+grades", base: [3, 3, 3], maxAdd: 1 }
      ],
      formula: "일반교과 J = 6 + Σ 학년(학기 성취도평균 × 계수 + 원점수평균 × 계수) + 체육·예술 별도 배점",
      notes: [
        "일반교과 계수는 1학년 3.6, 2학년 7.2, 3학년 9.0이고 원점수는 1학년 3.6, 2·3학년 1.8을 곱합니다.",
        "체육·예술은 1학년 3.6, 2·3학년 1.8 계수로 따로 더합니다(합 54점).",
        "출석은 0일 24점에서 1일마다 1점씩 깎여 15일 이상 9점입니다."
      ],
      src: "대전광역시교육청 「2027학년도 고등학교 입학전형 기본계획」"
    },
    {
      id: "ulsan", name: "울산", total: 200, year: "2027",
      tag: "교과 160(석차) + 출석 16 + 봉사 8 + 행동발달 8 + 창체 8",
      subject: { mode: "rank", max: 160, base: 0, kind: "ulsan" },
      attend: { max: 16, mode: "perGrade", base: [4, 4, 4], fixedBase: 4, slope: -0.5, min: 0 },
      vol: { max: 8, mode: "table", perGradeMax: 2, fixedBase: 2, table: [[4, 2], [3, 1.7], [2, 1.4], [1, 1.0], [0, 0]] },
      extras: [
        { key: "behavior", label: "행동발달", max: 8, mode: "base+grades", base: [1, 1, 1], fixedBase: 5, maxAdd: 1 },
        { key: "creative", label: "창의적체험활동", max: 8, mode: "base+grades", base: [1, 1, 1], fixedBase: 5, maxAdd: 1 }
      ],
      formula: "교과 = 160 − 0.96 × 석차백분율 (석차백분율 = 개인석차 ÷ 학년 재적수 × 100)",
      notes: [
        "교과는 학교 안 석차백분율로 정해집니다. 석차와 재적수를 넣으면 계산됩니다.",
        "1·2학년 중 자유학기를 뺀 3개 학기(51%)와 3학년(49%)을 반영합니다.",
        "출석은 기본 4점에 학년마다 4점(결석 1일당 0.5점 감), 봉사는 기본 2점에 학년마다 2점입니다."
      ],
      src: "울산광역시교육청 「2027학년도 고등학교 입학전형 요강」"
    },
    {
      id: "sejong", name: "세종", total: 200, year: "2027",
      tag: "교과 160 + 출결 12 + 자율·동아리 8 + 봉사 12 + 행동특성 8",
      subject: {
        mode: "achv", max: 120, base: 0, art: "all", artMax: 40, artCoef: 8,
        sems: [
          { g: 1, s: 2, a: 2, r: 0.02 }, { g: 2, s: 1, a: 4, r: 0.04 }, { g: 2, s: 2, a: 4, r: 0.04 },
          { g: 3, s: 1, a: 5, r: 0.05 }, { g: 3, s: 2, a: 5, r: 0.05 }
        ]
      },
      attend: { max: 12, mode: "manual", perGradeMax: 4 },
      vol: { max: 12, mode: "total", table: [[30, 12], [24, 10.5], [18, 9], [12, 7.5], [0, 6]] },
      extras: [
        { key: "club", label: "자율·동아리", max: 8, mode: "manual" },
        { key: "behavior", label: "행동특성 수상경력", max: 8, mode: "manual" }
      ],
      formula: "일반교과 = Σ 학기 (성취도평균 + 원점수평균 × 0.01) × 계수 (1학년 2, 2학년 4, 3학년 5), 예체능 = 전학년 성취도평균 × 8",
      notes: [
        "1학년 1학기는 자유학기라 반영하지 않습니다(1학년은 1개 학기만).",
        "출결 12점·자율·동아리 8점·행동특성 8점은 세부 감점·가산표를 확인하지 못해 통지표 점수를 직접 넣도록 했습니다.",
        "봉사활동은 3년 합계 30시간 이상 12점, 12시간 미만 6점입니다."
      ],
      src: "세종특별자치시교육청 「중학교 내신성적 산출지침」·2027학년도 고입전형 기본계획"
    },
    {
      id: "gangwon", name: "강원", total: 300, year: "2027",
      tag: "교과 240 + 출결 30 + 봉사 15 + 창체 15",
      subject: {
        mode: "achv", max: 240, base: 40, art: "sep",
        sems: [
          { g: 1, s: 1, a: 2, r: 0.10, aa: 1.6 },
          { g: 2, s: 1, a: 3, r: 0.15, aa: 1.6 }, { g: 2, s: 2, a: 3, r: 0.15, aa: 1.6 },
          { g: 3, s: 1, a: 4, r: 0.20, aa: 1.6 }, { g: 3, s: 2, a: 4, r: 0.20, aa: 1.6 }
        ]
      },
      attend: { max: 30, mode: "perGrade", base: [10, 10, 10], slope: -0.5, min: 0 },
      vol: { max: 15, mode: "table", perGradeMax: 5, table: [[8, 5], [7, 4.5], [6, 4], [5, 3.5], [4, 3], [3, 2.5], [2, 2], [1, 1.5], [0, 1]] },
      extras: [{ key: "creative", label: "자율·동아리·스포츠", max: 15, mode: "base+grades", base: [4, 4, 4], maxAdd: 1 }],
      formula: "일반교과 학기 = (성취도평균 + 원점수평균 × 0.05) × 2·3·4, 예체능 학기 = 성취도평균 × 1.6, 교과 = 40 + Σ",
      notes: [
        "1학년은 1학기만 반영합니다(1학년 2학기 미반영).",
        "일반교과는 국어·사회·도덕·수학·과학·기술가정·정보·영어·한문·생활외국어이고, 교양 성격 선택과목은 뺍니다.",
        "출결은 학년별 10점에서 결석 1일당 0.5점 감점(20일 이상 0점)입니다."
      ],
      src: "강원특별자치도교육청 「2027학년도 고등학교 입학전형 기본계획」"
    },
    {
      id: "chungbuk", name: "충북", total: 300, year: "2027",
      tag: "교과 240(석차) + 출석 24 + 행동특성 12 + 창체 12 + 봉사 12",
      subject: { mode: "rank", max: 240, base: 150, kind: "chungbuk" },
      attend: { max: 24, mode: "table", scope: "total", per: 2, table: [[0, 24], [2, 23], [4, 22], [6, 21], [8, 20], [10, 19], [12, 18], [14, 17], [999, 16]] },
      vol: { max: 12, mode: "baseAdd", base: 3, grades: [1, 2, 3], table: { 1: [[5, 1], [4, 0.8], [3, 0.6], [2, 0.4], [1, 0.2], [0, 0]], 2: [[10, 1], [9, 0.8], [8, 0.6], [7, 0.4], [6, 0.2], [0, 0]] } },
      extras: [
        { key: "behavior", label: "행동특성", max: 12, mode: "base+grades", base: [0, 0, 0], fixedBase: 9, maxAdd: 1 },
        { key: "creative", label: "창의적체험활동", max: 12, mode: "base+grades", base: [0, 0, 0], fixedBase: 9, maxAdd: 1 }
      ],
      formula: "교과 = 240 − {18×M1 + 27×(M21+M22) + 45×(M31+M32)} ÷ 180 (M = 학기별 석차백분율)",
      notes: [
        "교과는 학기별 석차백분율로 정해집니다. 학기마다 석차백분율(%)을 넣어 주세요.",
        "1학년은 1학기 성적만 반영합니다.",
        "봉사는 학년별 기본 3점에 시간 기준 가산(1학년 5시간, 2·3학년 10시간이면 1점)입니다."
      ],
      src: "충청북도교육청 「2027학년도 고등학교 입학전형 기본계획」"
    },
    {
      id: "chungnam", name: "충남", total: 200, year: "2027",
      tag: "교과 160 + 출결 14 + 창체 7 + 봉사 12 + 행동특성 7 → 내신 150점 환산",
      subject: { mode: "achv", max: 160, base: 0, art: "all", artMax: 40, artCoef: 8, group: "chungnam" },
      attend: { max: 14, mode: "linear", scope: "total", base: 14, slope: -1, min: 0, capDays: 14 },
      vol: { max: 12, mode: "total", table: [[20, 12], [19, 11], [18, 10], [17, 9], [16, 8], [15, 7], [14, 6], [13, 5], [12, 4], [11, 3], [10, 2], [9, 1], [0, 0]] },
      extras: [
        { key: "creative", label: "창의적체험활동", max: 7, mode: "base+grades", base: [0, 0, 0], fixedBase: 4, maxAdd: 1 },
        { key: "behavior", label: "행동특성 및 종합의견", max: 7, mode: "base+grades", base: [0, 0, 0], fixedBase: 4, maxAdd: 1 }
      ],
      formula: "일반교과 1·2학년 = (성취도평균 + 원점수평균 × 0.01) × 8, 3학년 = 같은 식 × 12, 체육·예술 = 성취도평균 × 8. 내신성적 = 50 + 150 × (1 − 석차백분율 ÷ 100)",
      notes: [
        "학교생활기록부 성적 200점을 낸 뒤 석차백분율로 내신성적(50~200점)을 다시 냅니다. 아래에 석차백분율을 넣으면 함께 보여 줍니다.",
        "일반교과는 1·2학년을 학년·학기 구분 없이 통합하고 3학년도 학기 구분 없이 계산합니다.",
        "봉사는 3년 합계 20시간 이상 12점부터 1시간마다 1점씩 내려 8시간 이하 0점입니다."
      ],
      src: "충청남도교육청 「2027학년도 고등학교 입학전형 기본계획」"
    },
    {
      id: "jeonbuk", name: "전북", total: 300, year: "2027",
      tag: "교과 240(일반 180 + 예체능 60) + 출결 30 + 봉사 15 + 행동특성·창체 15",
      subject: { mode: "achv", max: 180, base: 0, art: "all", artMax: 60, artCoef: 12, group: "jeonbuk" },
      attend: { max: 30, mode: "table", perGradeMax: 10, table: [[0, 10], [3, 9], [7, 8], [11, 7], [15, 6], [19, 5], [999, 4]] },
      vol: { max: 15, mode: "total", table: [[30, 15], [28, 14], [26, 13], [24, 12], [22, 11], [20, 10], [18, 9], [16, 8], [14, 7], [12, 6], [10, 5], [8, 4], [6, 3], [0, 2]] },
      extras: [{ key: "behavior", label: "행동특성·창체", max: 15, mode: "base+grades", base: [3, 3, 3], maxAdd: 2 }],
      formula: "일반교과 = (성취도평균 + 원점수평균 × 0.01) × 15씩 (1·2학년 묶음 90점 + 3학년 90점), 예체능 = 성취도평균 × 12",
      notes: [
        "일반교과는 1·2학년을 한 묶음으로, 3학년을 따로 계산해 각 90점입니다.",
        "체육·예술은 전 학년을 통합해 성취도 평균 × 12로 60점 만점입니다.",
        "봉사는 3년 합계 30시간 이상 15점, 2시간마다 1점씩 내려 5시간 이하 2점입니다."
      ],
      src: "전북특별자치도교육청 「2027학년도 고등학교 입학전형 기본계획」"
    },
    {
      id: "jeonnam", name: "전남", total: 300, year: "2027",
      tag: "교과 210(석차) + 출석 36 + 창체 36 + 행동특성 18",
      subject: { mode: "rank", max: 210, base: 84, kind: "jeonnam" },
      attend: { max: 36, mode: "table", scope: "total", per: 2, table: [[0, 36], [2, 35], [4, 34], [6, 33], [8, 32], [10, 31], [12, 30], [14, 29], [16, 28], [18, 27], [20, 26], [22, 25], [24, 24], [26, 23], [28, 22], [30, 21], [999, 20]] },
      vol: { max: 0, mode: "none" },
      extras: [
        { key: "creative", label: "창의적 체험활동", max: 36, mode: "base+grades", base: [11, 11, 11], maxAdd: 1 },
        { key: "behavior", label: "행동 특성", max: 18, mode: "base+grades", base: [5, 5, 5], maxAdd: 1 }
      ],
      formula: "교과 = 210 − 126 × (평균평점 석차 − 1) ÷ 성적산출 대상자수",
      notes: [
        "전남 지역(목포·여수·순천 평준화 포함) 기준입니다. 평균평점 석차와 대상자 수를 넣어 주세요.",
        "봉사활동은 따로 배점하지 않고 창의적 체험활동(자율·동아리·봉사·진로) 36점 안에 들어 있습니다.",
        "출석은 0일 36점에서 2일마다 1점씩 깎여 31일 이상 20점입니다."
      ],
      src: "전라남도교육청 「2027학년도 고등학교 입학전형 기본계획」"
    },
    {
      id: "gyeongbuk", name: "경북", total: 300, year: "2027",
      tag: "교과 240(석차) + 출석 18 + 봉사 18 + 행동특성 12 + 창체 12",
      subject: { mode: "rank", max: 240, base: 96, kind: "gyeongbuk" },
      attend: { max: 18, mode: "table", scope: "total", per: 2, table: [[0, 18], [2, 17], [4, 16], [6, 15], [8, 14], [10, 13], [12, 12], [14, 11], [16, 10], [999, 9]] },
      vol: { max: 18, mode: "table", perGradeMax: 6, table: [[10, 6], [6, 5], [0, 4]] },
      extras: [
        { key: "behavior", label: "행동특성", max: 12, mode: "base+grades", base: [3, 3, 3], maxAdd: 1 },
        { key: "creative", label: "창의적 체험활동", max: 12, mode: "base+grades", base: [3, 3, 3], maxAdd: 1 }
      ],
      formula: "교과 = 96 + 144 × (1 − 개인석차 ÷ 성적산출일 3학년 재적수)",
      notes: [
        "6개 학기 성취도 평균 평점의 총합으로 학교 안 석차를 매기고, 그 석차로 교과 점수를 냅니다.",
        "석차가 없으면 아래 평균평점을 참고해 석차를 넣어 주세요. 재적수 10명 이하는 10명으로 봅니다.",
        "봉사는 학년별 연 10시간 이상 6점·6~9시간 5점·5시간 이하 4점입니다."
      ],
      src: "경상북도교육청 「2027학년도 고등학교 입학전형 기본계획」"
    },
    {
      id: "gyeongnam", name: "경남", total: 200, year: "2027",
      tag: "교과 160 + 출결 30 + 학교활동 10",
      subject: { mode: "achv", max: 160, base: 0, art: "mean", kCount: true, sems: [{ g: 1, s: 1, a: 4 }, { g: 1, s: 2, a: 4 }, { g: 2, s: 1, a: 4 }, { g: 2, s: 2, a: 4 }, { g: 3, s: 1, a: 4 }, { g: 3, s: 2, a: 4 }] },
      attend: { max: 30, mode: "perGrade", base: [10, 10, 10], table: [[0, 10], [2, 9.5], [4, 9], [6, 8.5], [8, 8], [10, 7.5], [12, 7], [14, 6.5], [999, 6]] },
      vol: { max: 0, mode: "none" },
      extras: [{ key: "school", label: "학교활동", max: 10, mode: "base+grades", base: [0, 0, 0], fixedBase: 4, maxAdd: 2 }],
      formula: "교과 = Σ 성적 있는 학기 20 ÷ K × (성취도평균 + 원점수평균 × 0.03) (K = 성적 있는 학기 수)",
      notes: [
        "성적이 있는 학기만 같은 비율로 나눠 반영합니다(자유학기 학기는 빠짐).",
        "성취도 평균에는 체육·예술이 들어가고, 원점수 평균에서는 체육·예술을 뺍니다.",
        "봉사활동 배점은 없고, 출결 30점 + 학교활동 10점(기본 4점 + 가산 2점)입니다."
      ],
      src: "경상남도교육청 「2027학년도 고입 내신성적 산출 지침」"
    },
    {
      id: "jeju", name: "제주", total: 300, year: "2027",
      tag: "교과 240 + 출결 18 + 봉사 18 + 자율·동아리·스포츠·독서 각 6",
      subject: {
        mode: "achv", max: 240, base: 0, art: "mean",
        sems: [{ g: 2, s: 1, a: 9.6 }, { g: 2, s: 2, a: 9.6 }, { g: 3, s: 1, a: 14.4 }, { g: 3, s: 2, a: 14.4 }]
      },
      attend: { max: 18, mode: "perGrade", base: [6, 6, 6], slope: -0.5, min: 1 },
      vol: { max: 18, mode: "table", perGradeMax: 6, table: [[12, 6], [11, 5.5], [10, 5], [9, 4.5], [8, 4], [7, 3.5], [6, 3], [5, 2.5], [4, 2], [3, 1.5], [0, 1]] },
      extras: [
        { key: "auto", label: "자율활동", max: 6, mode: "base+grades", base: [0, 0, 0], fixedBase: 5, maxAdd: 1 },
        { key: "club", label: "동아리활동", max: 6, mode: "base+grades", base: [0, 0, 0], fixedBase: 5, maxAdd: 1 },
        { key: "sports", label: "학교스포츠클럽", max: 6, mode: "base+grades", base: [0, 0, 0], fixedBase: 5, maxAdd: 1 },
        { key: "reading", label: "독서활동", max: 6, mode: "base+grades", base: [0, 0, 0], fixedBase: 5, maxAdd: 1 }
      ],
      formula: "교과 = Σ 학기배점 × 성취도평균 ÷ 5 (2학년 학기당 48점, 3학년 학기당 72점) — 1학년 미반영",
      notes: [
        "1학년은 반영하지 않습니다. 2학년 40%(96점)·3학년 60%(144점)만 씁니다.",
        "체육·예술은 A 5·B 4·C 3으로 바꿔 일반교과와 함께 학기 평균에 넣습니다.",
        "출결은 학년별 6점(결석 1일당 0.5점 감, 10일 이상 1점), 봉사는 학년별 6점(12시간 이상 6점, 1시간마다 0.5점 감)입니다.",
        "자율·동아리·스포츠·독서활동은 1~3학년 통합 각 6점으로 기본 5점에 가산 1점까지입니다."
      ],
      src: "제주특별자치도교육청 「2027학년도 고등학교 입학전형 기본계획(변경)」·세부계획"
    }
  ];

  function regionById(id) {
    for (var i = 0; i < REGIONS.length; i++) if (REGIONS[i].id === id) return REGIONS[i];
    return REGIONS[0];
  }

  /* ── 교과 점수 ───────────────────────────────────────────── */
  /* 교과 평균평점(체예 포함/별도)을 학기 목록으로부터 계산 */
  function semStats(sems, cfg, opt) {
    var out = [];
    var useAlt = opt && opt.busan2 ? cfg.subject.alt2 && cfg.subject.alt2.sems : false;
    var list = useAlt && cfg.subject.alt2 ? cfg.subject.alt2.sems : (cfg.subject.sems || []);
    for (var i = 0; i < list.length; i++) {
      var sc = list[i];
      var key = sc.g + "-" + sc.s;
      var d = sems[key] || {};
      var art = d.art || {};
      var mAll = null, mReg = null, mArt = null, cntReg = 0, cntArt = 0;
      if (cfg.subject.art === "mean") {
        /* 체육·예술을 같은 평균에 합산: A~C 환산 */
        var pool = {
          a: num(d.a) + num(art.a), b: num(d.b) + num(art.b), c: num(d.c) + num(art.c),
          d: num(d.d), e: num(d.e)
        };
        mAll = meanOf(pool); cntReg = countOf(pool);
      } else {
        mReg = meanOf(d); cntReg = countOf(d);
        mArt = meanOf3(art); cntArt = countOf3(art);
      }
      var raw = (d.raw === "" || d.raw === null || d.raw === undefined) ? null : num(d.raw, null);
      out.push({
        key: key, g: sc.g, s: sc.s, cfg: sc,
        mean: mAll !== null && mAll !== undefined ? mAll : mReg,
        meanArt: mArt, raw: raw, n: cntReg, nArt: cntArt,
        filled: (mAll !== null && mAll !== undefined) || (mReg !== null) || (mArt !== null)
      });
    }
    return out;
  }

  /* 학기 값·만점: 입력한 학기만으로 점수를 내고 만점도 그 학기 기준으로 센다 */
  function subjectAchv(cfg, input, stats, res) {
    var st = cfg.subject;
    var baseTotal = st.base || 0;
    var score = baseTotal, maxTotal = baseTotal, filled = 0;
    stats.forEach(function (s) {
      if (!s.filled) return;
      var c = s.cfg;
      filled++;
      var semBase = c.base || 0;
      var v = (c.a || 0) * (s.mean || 0) + (c.r || 0) * (s.raw === null ? 0 : s.raw);
      var m = (c.a || 0) * 5 + (c.r || 0) * 100;
      if (st.art === "sep" && c.aa) {
        v += c.aa * (s.meanArt || 0);
        m += c.aa * 5;
      }
      score += semBase + v;
      maxTotal += semBase + m;
    });

    /* 체육·예술 통합(all) 또는 경기식(norm) */
    var artScore = null, artMaxUsed = 0;
    if (st.art === "all") {
      var aa = { a: 0, b: 0, c: 0 };
      if (input.art) { aa = { a: num(input.art.a), b: num(input.art.b), c: num(input.art.c) }; }
      else Object.keys(input.sems || {}).forEach(function (k) {
        var d = (input.sems[k] || {}).art || {};
        aa.a += num(d.a); aa.b += num(d.b); aa.c += num(d.c);
      });
      var ma = meanOf3(aa);
      if (ma !== null) { artScore = ma * (st.artCoef || 0); artMaxUsed = st.artMax || 0; score += artScore; maxTotal += artMaxUsed; }
    } else if (st.art === "norm") {
      var A = 0, B = 0, C = 0;
      if (input.art) { A = num(input.art.a); B = num(input.art.b); C = num(input.art.c); }
      else Object.keys(input.sems || {}).forEach(function (k) {
        var d = (input.sems[k] || {}).art || {};
        A += num(d.a); B += num(d.b); C += num(d.c);
      });
      var nA = A + B + C;
      if (nA) {
        artScore = (st.artBase || 10) + 20 * (3 * A + 2 * B + 1 * C) / (3 * nA);
        artMaxUsed = st.artMax || 0;
        score += artScore; maxTotal += artMaxUsed;
      }
    }

    /* 경남: 20/K 균등 배분 */
    if (st.kCount) {
      var K = stats.filter(function (s) { return s.filled; }).length;
      score = 0;
      if (K) stats.forEach(function (s) {
        if (!s.filled) return;
        score += (20 / K) * ((s.mean || 0) + (s.raw === null ? 0 : s.raw) * 0.03);
      });
      maxTotal = K ? 160 * (K ? 1 : 0) : 0;
      if (K && K < 6) maxTotal = 160; /* 성적 있는 학기로 160점 재배분 */
    }

    res.score = score;
    res.max = maxTotal;
    res.artScore = artScore;
    res.artMax = artMaxUsed;
    res.filled = filled;
    res.total = stats.length;
    res.needRank = false;
    return res;
  }

  function subjectScore(cfg, input) {
    var st = cfg.subject;
    var stats = semStats(input.sems || {}, cfg, input.opts || {});
    var res = { score: 0, max: st.max, base: st.base || 0, parts: [], stats: stats, kind: st.mode };

    if (st.mode === "lowest") {
      var cnt = 0, low = 0;
      Object.keys(input.sems || {}).forEach(function (k) {
        var g = Number(k.split("-")[0]);
        if (st.years.indexOf(g) < 0) return;
        var d = input.sems[k] || {}, art = d.art || {};
        cnt += countOf(d) + countOf3(art);
        low += num(d.e) + num(art.c);
      });
      res.n = cnt; res.low = low;
      res.score = cnt ? (1 - low / cnt) * st.max : 0;
      res.max = st.max;
      res.needRank = false;
      return res;
    }
    if (st.mode === "rank") return rankSubject(cfg, input, res);
    if (st.group) return groupSubject(cfg, input, stats, res);
    return subjectAchv(cfg, input, stats, res);
  }

  /* 충남·전북: 학년 묶음 단위 평균 */
  function groupSubject(cfg, input, stats, res) {
    var st = cfg.subject;
    var groups = st.group === "chungnam"
      ? [{ years: [1, 2], coef: 8, rawK: 0.01, max: 48 }, { years: [3], coef: 12, rawK: 0.01, max: 72 }]
      : [{ years: [1, 2], coef: 15, rawK: 0.01, max: 90 }, { years: [3], coef: 15, rawK: 0.01, max: 90 }];
    var total = 0, maxSum = 0;
    groups.forEach(function (grp) {
      var a = 0, b = 0, c = 0, d = 0, e = 0, nRaw = 0, rawSum = 0;
      Object.keys(input.sems || {}).forEach(function (k) {
        var g = Number(k.split("-")[0]);
        if (grp.years.indexOf(g) < 0) return;
        var dd = input.sems[k] || {};
        a += num(dd.a); b += num(dd.b); c += num(dd.c); d += num(dd.d); e += num(dd.e);
        if (dd.raw !== "" && dd.raw !== null && dd.raw !== undefined) { rawSum += num(dd.raw); nRaw++; }
      });
      var n = a + b + c + d + e;
      maxSum += grp.max;
      if (!n) return;
      var mean = (5 * a + 4 * b + 3 * c + 2 * d + e) / n;
      var rawMean = nRaw ? rawSum / nRaw : 0;
      total += (mean + rawMean * grp.rawK) * grp.coef;
    });
    /* 예체능 통합 */
    var A = 0, B = 0, C = 0;
    Object.keys(input.sems || {}).forEach(function (k) {
      var dd = (input.sems[k] || {}).art || {};
      A += num(dd.a); B += num(dd.b); C += num(dd.c);
    });
    if (A + B + C) {
      var ma = (5 * A + 4 * B + 3 * C) / (A + B + C);
      total += ma * (st.artCoef || 0);
    }
    maxSum += st.artMax || 0;
    res.score = total;
    res.max = maxSum;
    res.needRank = false;
    return res;
  }

  /* 석차 기반 교과 */
  function rankSubject(cfg, input, res) {
    var st = cfg.subject, rk = input.rank || {};
    var d;
    res.needRank = true;
    var pct = (rk.pct === "" || rk.pct === null || rk.pct === undefined) ? null : num(rk.pct);
    var n = num(rk.n), rank = num(rk.rank);

    if (st.kind === "incheon") {
      var n1 = num(rk.n), r12 = num(rk.r12), r3 = num(rk.r3);
      if (n1 > 0 && r12 > 0 && r3 > 0) {
        d = 80 * (1 - (r12 - 1) / n1) + 120 * (1 - (r3 - 1) / n1);
        res.score = clamp(d + 40, 0, 240);
        res.needRank = false;
      } else res.score = 0;
    } else if (st.kind === "ulsan") {
      if (pct === null && n > 0 && rank > 0) pct = rank / n * 100;
      if (pct !== null) { res.score = clamp(160 - 0.96 * pct, 0, 160); res.needRank = false; }
      else res.score = 0;
      res.pct = pct;
    } else if (st.kind === "chungbuk") {
      var M = rk.m || {};
      var m1 = num(M["1"]), m21 = num(M["21"]), m22 = num(M["22"]), m31 = num(M["31"]), m32 = num(M["32"]);
      var has = (rk.m && (M["1"] !== undefined || M["21"] !== undefined || M["31"] !== undefined));
      if (has) {
        res.score = clamp(240 - (18 * m1 + 27 * (m21 + m22) + 45 * (m31 + m32)) / 180, 0, 240);
        res.needRank = false;
      } else res.score = 0;
    } else if (st.kind === "jeonnam") {
      if (n > 0 && rank > 0) {
        res.score = clamp(210 - 126 * (rank - 1) / n, 0, 210);
        res.needRank = false;
      } else res.score = 0;
    } else if (st.kind === "gyeongbuk") {
      if (n > 0 && rank > 0) {
        res.score = clamp(96 + 144 * (1 - rank / Math.max(n, 10)), 0, 240);
        res.needRank = false;
      } else res.score = 0;
    }
    res.max = st.max;
    return res;
  }

  /* ── 출결 ───────────────────────────────────────────────── */
  function attendScore(cfg, input) {
    var a = cfg.attend, src = input.attend || {};
    var out = { score: 0, max: a.max, detail: [], manual: a.mode === "manual" };
    if (a.mode === "manual") {
      var mv = src.total;
      out.score = (mv === "" || mv === null || mv === undefined) ? 0 : clamp(num(mv), 0, a.max);
      out.manualValue = mv;
      return out;
    }
    if (a.mode === "perGrade") {
      out.score = a.fixedBase || 0;
      GRADES.forEach(function (g) {
        var days = absentDays(src[g]);
        var base = a.base[g - 1];
        var s;
        if (a.table && a.pct) s = base * pick(a.table, days) / 100;
        else if (a.table) s = pick(a.table, days);
        else s = Math.max(a.min || 0, base + (a.slope || 0) * days);
        out.detail.push({ g: g, days: days, score: r3(s), max: base });
        out.score += s;
      });
      return out;
    }
    if (a.mode === "table") {
      if (a.perGradeMax) {
        GRADES.forEach(function (g) {
          var days = absentDays(src[g]);
          var s = pick(a.table, days);
          out.detail.push({ g: g, days: days, score: s, max: a.perGradeMax });
          out.score += s;
        });
      } else {
        var dsum = 0;
        GRADES.forEach(function (g) { dsum += absentDays(src[g]); });
        out.score = pick(a.table, dsum);
        out.detail.push({ g: 0, days: dsum, score: out.score, max: a.max });
      }
      return out;
    }
    if (a.mode === "step") {
      var dd = 0;
      GRADES.forEach(function (g) { dd += absentDays(src[g]); });
      out.score = Math.max(a.min, a.base - Math.floor(dd / a.per));
      out.detail.push({ g: 0, days: dd, score: out.score, max: a.max });
      return out;
    }
    /* linear */
    var sum = 0;
    GRADES.forEach(function (g) { sum += absentDays(src[g]); });
    var capped = a.capDays ? Math.min(sum, a.capDays) : sum;
    out.score = Math.max(a.min, a.base + a.slope * capped);
    out.detail.push({ g: 0, days: sum, score: r3(out.score), max: a.max });
    return out;
  }

  /* ── 봉사 ───────────────────────────────────────────────── */
  function volScore(cfg, input) {
    var v = cfg.vol, src = input.vol || {};
    var out = { score: 0, max: v.max, detail: [] };
    if (!v || v.mode === "none" || !v.max) return out;
    if (v.mode === "total") {
      var h = num(src.total);
      out.score = pickHours(v.table, h);
      out.detail.push({ g: 0, hours: h, score: out.score, max: v.max });
      return out;
    }
    if (v.mode === "baseAdd") {
      var base = v.base || 0;
      GRADES.forEach(function (g) {
        var h = num(src[g]);
        var tb = (v.table[g === 1 ? 1 : 2]) || v.table[2];
        var add = pickHours(tb, h);
        out.detail.push({ g: g, hours: h, score: r3(base + add), max: v.perGradeMax || (base + 1) });
        out.score += base + add;
      });
      return out;
    }
    /* table (학년별) */
    var addIn = input.volAdd || {};
    out.score = v.fixedBase || 0;
    GRADES.forEach(function (g) {
      var h = num(src[g]);
      var s;
      if (v.fixedGrade && v.fixedGrade[g] !== undefined) s = v.fixedGrade[g];
      else s = pickHours(v.table, h);
      if (v.add) s += clamp(num(addIn[g]), 0, v.add);
      out.detail.push({ g: g, hours: h, score: r3(s), max: v.perGradeMax });
      out.score += s;
    });
    return out;
  }

  /* ── 비교과(가산 영역) ──────────────────────────────────── */
  function extraScore(cfg, input) {
    var out = [];
    (cfg.extras || []).forEach(function (ex) {
      var src = (input.extras || {})[ex.key] || {};
      var score = 0;
      if (ex.mode === "manual") {
        score = clamp(num(src.total), 0, ex.max);
        out.push({ key: ex.key, label: ex.label, score: r3(score), max: ex.max, manual: true });
        return;
      }
      if (ex.fixedBase !== undefined) {
        score = ex.fixedBase;
        GRADES.forEach(function (g) { score += clamp(num(src[g]), 0, ex.maxAdd); });
      } else {
        GRADES.forEach(function (g) {
          score += (ex.base[g - 1] || 0) + clamp(num(src[g]), 0, ex.maxAdd);
        });
      }
      out.push({ key: ex.key, label: ex.label, score: r3(clamp(score, 0, ex.max)), max: ex.max });
    });
    return out;
  }

  /* ── 전체 계산 ──────────────────────────────────────────── */
  function computeGoip(regionId, input) {
    input = input || {};
    var cfg = regionById(regionId);
    var sub = subjectScore(cfg, input);
    var att = attendScore(cfg, input);
    var vol = volScore(cfg, input);
    var ex = extraScore(cfg, input);

    var areas = [];
    areas.push({ key: "subject", label: "교과", score: clamp(sub.score, 0, sub.max), max: sub.max });
    areas.push({ key: "attend", label: "출결", score: clamp(att.score, 0, att.max), max: att.max,
                 manual: !!att.manual, entered: att.manual ? (att.manualValue !== "" && att.manualValue !== undefined && att.manualValue !== null) : true });
    if (vol.max) areas.push({ key: "vol", label: "봉사", score: clamp(vol.score, 0, vol.max), max: vol.max });
    ex.forEach(function (e) { areas.push(e); });

    var total = 0, maxSum = 0;
    areas.forEach(function (a) { total += a.score; maxSum += a.max; });

    var result = {
      region: cfg.id, name: cfg.name, total: r3(total), max: maxSum,
      totalMax: cfg.total, areas: areas, subject: sub, attend: att, volunteer: vol, extras: ex,
      needRank: sub.needRank, pct: sub.pct,
      year: cfg.year, src: cfg.src, formula: cfg.formula, notes: cfg.notes, tag: cfg.tag
    };
    if (cfg.id === "chungnam" && (input.rank && input.rank.pct !== "" && input.rank.pct !== null && input.rank.pct !== undefined)) {
      var p = num(input.rank.pct);
      result.naesin = r3(50 + 150 * (1 - p / 100));
    }
    return result;
  }

  /* ── 고등학교 내신(수시) ────────────────────────────────── */
  var CUTS9 = [4, 11, 23, 40, 60, 77, 89, 96, 100];
  var CUTS5 = [10, 34, 66, 90, 100];

  function gradeFromPct(p, scheme) {
    var cuts = scheme === "5" ? CUTS5 : CUTS9;
    for (var i = 0; i < cuts.length; i++) if (p <= cuts[i]) return i + 1;
    return cuts.length;
  }
  function pctFromGrade(g, scheme) {
    var cuts = scheme === "5" ? CUTS5 : CUTS9;
    var prev = 0;
    for (var i = 0; i < cuts.length; i++) {
      if (i + 1 === g) return { lo: prev, hi: cuts[i] };
      prev = cuts[i];
    }
    return { lo: prev, hi: 100 };
  }
  /* 표준정규 누적분포 */
  function normCdf(x) {
    var t = 1 / (1 + 0.2316419 * Math.abs(x));
    var d = 0.3989423 * Math.exp(-x * x / 2);
    var p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
    return x > 0 ? 1 - p : p;
  }
  function zOf(raw, mean, sd) { return sd > 0 ? (raw - mean) / sd : 0; }

  var JH = { A: 1, B: 3, C: 5 }; /* 진로선택 기본 환산(대학별로 다름) */

  function convertCareer(achv, mode) {
    if (mode === "skip") return null;
    if (mode === "135") return JH[achv] || null;
    if (mode === "123") return { A: 1, B: 2, C: 3 }[achv] || null;
    if (mode === "246") return { A: 2, B: 4, C: 6 }[achv] || null;
    return null;
  }

  /* rows: [{name, credit, grade(1~9), achv('A'|'B'|'C'), group, raw, mean, sd, career:bool}] */
  function hsSummary(rows, opt) {
    opt = opt || {};
    var scheme = opt.scheme || "9";
    var careerMode = opt.careerMode || "135";
    var groups = { all: { c: 0, s: 0, n: 0 }, 국: { c: 0, s: 0, n: 0 }, 수: { c: 0, s: 0, n: 0 }, 영: { c: 0, s: 0, n: 0 }, 사: { c: 0, s: 0, n: 0 }, 과: { c: 0, s: 0, n: 0 }, 기타: { c: 0, s: 0, n: 0 } };
    var majors = { c: 0, s: 0, n: 0 };
    var zList = [];
    var detail = [];
    (rows || []).forEach(function (r) {
      var credit = num(r.credit, 1);
      var g = null;
      if (r.career) g = convertCareer(r.achv, careerMode);
      else g = num(r.grade, null);
      if (g === null || !isFinite(g) || g <= 0) { detail.push({ name: r.name, skipped: true }); return; }
      groups.all.c += credit; groups.all.s += g * credit; groups.all.n++;
      var gk = groups[r.group] ? r.group : "기타";
      groups[gk].c += credit; groups[gk].s += g * credit; groups[gk].n++;
      if (["국", "수", "영", "사", "과"].indexOf(r.group) >= 0) {
        majors.c += credit; majors.s += g * credit; majors.n++;
      }
      var item = { name: r.name, credit: credit, grade: g, group: r.group };
      if (r.raw !== "" && r.raw !== null && r.raw !== undefined && num(r.sd) > 0) {
        var z = zOf(num(r.raw), num(r.mean), num(r.sd));
        var pct = (1 - normCdf(z)) * 100;
        item.z = r3(z); item.pct = r3(pct); item.pred = gradeFromPct(pct, scheme);
        zList.push({ z: z, credit: credit });
      }
      detail.push(item);
    });
    function avg(o) { return o.c > 0 ? o.s / o.c : null; }
    var zAvg = null;
    if (zList.length) {
      var zc = 0, zs = 0;
      zList.forEach(function (x) { zc += x.credit; zs += x.z * x.credit; });
      zAvg = zs / zc;
    }
    return {
      all: avg(groups.all), major: avg(majors), groups: {
        국: avg(groups.국), 수: avg(groups.수), 영: avg(groups.영),
        사: avg(groups.사), 과: avg(groups.과), 기타: avg(groups.기타)
      },
      credits: groups.all.c, count: groups.all.n, detail: detail,
      zAvg: zAvg === null ? null : r3(zAvg),
      pctAvg: zAvg === null ? null : r3((1 - normCdf(zAvg)) * 100),
      gradeAvg: zAvg === null ? null : gradeFromPct((1 - normCdf(zAvg)) * 100, scheme)
    };
  }

  /* 목표 등급 역산: 남은 이수단위에서 필요한 평균 등급 */
  function neededGrade(curRows, target, remainCredit, opt) {
    var s = hsSummary(curRows, opt);
    var curC = s.credits, curAvg = s.all;
    if (curAvg === null) return null;
    var need = (num(target) * (curC + num(remainCredit)) - curAvg * curC) / Math.max(1, num(remainCredit));
    return { need: r3(need), curAvg: r3(curAvg), curCredit: curC };
  }

  return {
    REGIONS: REGIONS,
    regionById: regionById,
    computeGoip: computeGoip,
    hsSummary: hsSummary,
    neededGrade: neededGrade,
    gradeFromPct: gradeFromPct,
    pctFromGrade: pctFromGrade,
    normCdf: normCdf,
    zOf: zOf,
    absentDays: absentDays,
    meanOf: meanOf,
    /* 테스트용 */
    _subjectScore: subjectScore,
    _attendScore: attendScore,
    _volScore: volScore
  };
})();

if (typeof module !== "undefined" && module.exports) module.exports = NLAB;
