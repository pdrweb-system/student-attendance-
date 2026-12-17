// Flex Message builders for the LINE webhook.
// Pure functions (no Deno APIs) so they can be rendered and checked with Node too.

// Texts the admin can change (admin page → ข้อความการ์ด LINE, stored in system_settings.card_texts).
// Anything left empty falls back to these defaults.
export const DEFAULT_TEXTS = {
  school: "โรงเรียนวัดปรีดาราม (มณีศิริวรรณ)",
  summary_title: "สรุปสถิติมาเรียน",
  summary_link: "ดูสรุปบนเว็บ ›",
  check_title: "เช็คสถิติ",
  check_open: "เปิดรับการลงสถิติ",
  check_late: "หมดเวลาลงสถิติแล้ว",
  check_done: "ลงครบทุกชั้นแล้ว",
  check_closed: "ปิดรับการลงสถิติ",
  btn_submit: "ลงสถิติ",
  btn_summary: "ดูสรุป",
};
export type TextKey = keyof typeof DEFAULT_TEXTS;
let custom: Partial<Record<TextKey, unknown>> = {};
// Call right before building a card (synchronously) with system_settings.card_texts.
export function setCardTexts(o: unknown) {
  custom = o && typeof o === "object" && !Array.isArray(o) ? (o as typeof custom) : {};
}
// Buttons and the bottom-right link have little room (LINE cuts them off with "…"), so they get shorter limits.
// Keep in sync with maxlength in admin.html (CARD_FIELDS).
const MAX_LEN: Partial<Record<TextKey, number>> = { btn_submit: 20, btn_summary: 20, summary_link: 30 };
// Icons: PNGs in web/assets/icons on the site (LINE only accepts PNG/JPEG for icons). Without a site URL
// the old emoji are used instead.
let iconBase: string | undefined;
export function setIconBase(siteUrl?: string) {
  iconBase = siteUrl ? siteUrl.replace(/\/?$/, "/") + "assets/icons/" : undefined;
}
type IconName = "calendar-white" | "clock-white" | "ok-green" | "alert-amber" | "ban-red";
const EMOJI: Record<IconName, string> = { "calendar-white": "📅", "clock-white": "🕒", "ok-green": "✅", "alert-amber": "⏰", "ban-red": "⛔" };
// icon + text on one line; px = icon size
function iconText(name: IconName, text: string, o: Row & { px?: number } = {}) {
  const { px = 14, ...t } = o;
  const label = { type: "text", text, wrap: true, flex: 1, ...t };
  if (!iconBase) return { ...label, text: `${EMOJI[name]} ${text}`, flex: undefined };
  return { type: "box", layout: "baseline", spacing: "sm", margin: t.margin, contents: [
    { type: "icon", url: `${iconBase}${name}.png`, size: `${px}px` }, { ...label, margin: undefined },
  ] };
}
const T = (k: TextKey): string => {
  const v = custom[k];
  return typeof v === "string" && v.trim() ? v.trim().slice(0, MAX_LEN[k] ?? 80) : DEFAULT_TEXTS[k];
};
export const LEAVE_URL = "https://pdrweb-system.github.io/leavesystem/";

// deno-lint-ignore no-explicit-any
export type Row = Record<string, any>;

export const thaiDate = (d: Date) =>
  new Intl.DateTimeFormat("th-TH-u-ca-buddhist", { timeZone: "Asia/Bangkok", dateStyle: "full" }).format(d);
export const thaiTime = (d: Date) =>
  new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit" }).format(d);

// Text colours are checked to keep at least 4.5:1 contrast on every background they sit on (white, the
// light panels and the coloured table rows).
const C = {
  brand: "#1a5e1a",     // school green (header bar, progress bar)
  brandSoft: "#EAF4EA", // light green KPI panel
  track: "#D5E6D5",
  text: "#1F2A1F",
  sub: "#505C54",
  muted: "#667066",
  good: "#17692B",
  warn: "#7F5300",
  bad: "#AE2A1F",
  badSoft: "#FDECEA",
  warnSoft: "#FFF4D6",
  noteText: "#5F4B00",  // text on warnSoft (ลาป่วย notice box)
  white: "#FFFFFF",
  headerSub: "#CFE8CF",
  // table
  headBg: "#D6E9FB",    // หัวตาราง: ฟ้า
  headText: "#1F4E79",
  headSub: "#3F566B",
  kgBg: "#EDE4F7",      // รวมอนุบาล: ม่วง
  kgRule: "#D6C8EA",
  priBg: "#FFF3BF",     // รวมประถม: เหลือง
  priRule: "#E8D98F",
  allBg: "#E2E5E9",     // รวมทั้งหมด: เทา
  allRule: "#C5CBD2",
  ruleGroup: "#B9C4CF", // table border and rules between เต็ม | มา | ขาด
  ruleCell: "#DDE3E9",  // rules between cells
};

const fmtPct = (p: number | null) => (p == null ? "-" : p.toFixed(1));

type Agg = {
  tm: number; tf: number; // เต็ม ชาย / หญิง
  mp: number; fp: number; // มา ชาย / หญิง
  ma: number; fa: number; // ขาด ชาย / หญิง
  total: number; present: number; absent: number; pct: number | null;
  doneTotal: number; // เต็ม of the submitted classes only (the base for ขาด and %)
};

// `group` = submitted classes (มา / ขาด / % come from these only); `full` = every class in the group, submitted or
// not (เต็ม counts all of them). For a single class both are the same row.
function agg(group: Row[], full: Row[] = group): Agg {
  const sum = (rows: Row[], k: string) => rows.reduce((s, r) => s + (Number(r[k]) || 0), 0);
  const tm = sum(full, "total_male"), tf = sum(full, "total_female");
  const dm = sum(group, "total_male"), df = sum(group, "total_female");
  const mp = sum(group, "male_present"), fp = sum(group, "female_present");
  const present = mp + fp, doneTotal = dm + df;
  return { tm, tf, mp, fp, ma: dm - mp, fa: df - fp, total: tm + tf, present, absent: doneTotal - present,
    doneTotal, pct: doneTotal ? (100 * present) / doneTotal : null };
}

// LINE limits one bubble to 30 KB of JSON; with 8 classes this card is ~27 KB.
//
// Table: every number sits in its own cell, with a light rule between cells and a darker
// rule between the groups:  ชั้น | เต็ม: ชาย หญิง รวม | มา: ชาย หญิง รวม | ขาด: ชาย หญิง รวม
// The class-name column has a fixed width and every row draws the same 9px of rules
// (rows that draw fewer add invisible ones), so all rows split the remaining width the
// same way and the vertical rules line up from the header to the last row.
// Class rows have a fixed height so the rules run unbroken; total rows grow to fit their
// two-line label (Thai text is drawn with taller lines on phones).
const NAME_W = "42px", NUM = 3, GROUP = 3 * NUM;
const ROW_H = "22px"; // compact so the whole summary card fits on a phone screen

type CellOpt = { color?: string; bold?: boolean; size?: string; fit?: boolean };
// shrink-to-fit: if a phone's Thai font is wider than expected, LINE shrinks the text
// instead of cutting it off with "…" (best effort). Left off where the text can't
// overflow (1–2 digit class numbers) to keep the message small.
const cell = (text: string, flex: number, o: CellOpt = {}) => ({
  type: "text", text, flex, size: o.size ?? "xs", align: "center", gravity: "center", color: o.color ?? C.text,
  ...(o.fit === false ? {} : { adjustMode: "shrink-to-fit" }), ...(o.bold ? { weight: "bold" } : {}),
});
const rule = (color: string) => ({ type: "separator", color });

// Fixed-width first column. A label containing "\n" is shown on two lines.
const nameCell = (label: string, o: { color?: string; size?: string; bold?: boolean } = {}) => ({
  type: "box", layout: "vertical", width: NAME_W, flex: 0, justifyContent: "center", contents: [{
    type: "text", text: label, size: o.size ?? "xs", color: o.color ?? C.text, align: "center",
    ...(o.bold === false ? {} : { weight: "bold" }),
    ...(label.includes("\n") ? { wrap: true } : { adjustMode: "shrink-to-fit" }),
  }],
});

type GridOpt = { bg?: string; cellRule?: string; height?: string | null; boxed?: boolean; ghosts?: number };
// name | group | group | group with rules between them. `ghosts` adds invisible rules so a
// row that draws fewer rules (the "ยังไม่ลง" badge spans several cells) still lines up.
function gridRow(name: Row, groups: Row[][], o: GridOpt = {}) {
  const contents: Row[] = [name];
  for (const g of groups) {
    contents.push(rule(C.ruleGroup));
    g.forEach((c, i) => {
      if (i) contents.push(rule(o.cellRule ?? C.ruleCell));
      contents.push(c);
    });
  }
  for (let i = 0; i < (o.ghosts ?? 0); i++) contents.push(rule(o.bg ?? C.white));
  const height = o.height === undefined ? ROW_H : o.height;
  return {
    type: "box", layout: "horizontal", contents,
    ...(height ? { height } : { paddingTop: "3px", paddingBottom: "3px" }),
    ...(o.boxed ? { cornerRadius: "6px", borderWidth: "1px", borderColor: C.ruleGroup } : {}),
    ...(o.bg ? { backgroundColor: o.bg } : {}),
  };
}

// Small rounded badge centred inside a cell spanning `flex` units.
const badge = (text: string, flex: number) => ({
  type: "box", layout: "horizontal", flex, justifyContent: "center", alignItems: "center",
  contents: [{
    type: "box", layout: "vertical", flex: 0, backgroundColor: C.badSoft, cornerRadius: "12px",
    paddingStart: "10px", paddingEnd: "10px", paddingTop: "1px", paddingBottom: "1px",
    contents: [{ type: "text", text, size: "xxs", color: C.bad, weight: "bold" }],
  }],
});

function tableHead() {
  const h = (t: string, flex: number, color: string, size = "xs") => cell(t, flex, { bold: true, size, color });
  const ghost = rule(C.headBg); // invisible: group labels draw no cell rules
  const group = (t: string, color: string) => [ghost, h(t, GROUP, color), ghost];
  const subs = (totalColor: string) => [
    h("ชาย", NUM, C.headSub, "xxs"), rule(C.ruleCell), h("หญิง", NUM, C.headSub, "xxs"), rule(C.ruleCell),
    h("รวม", NUM, totalColor, "xxs"),
  ];
  return {
    type: "box", layout: "horizontal", backgroundColor: C.headBg,
    contents: [
      nameCell("ชั้น", { color: C.headText }),
      rule(C.ruleGroup),
      { type: "box", layout: "vertical", flex: 1, contents: [
        { type: "box", layout: "horizontal", height: "22px", contents: [
          ...group("เต็ม", C.headText), rule(C.ruleGroup), ...group("มา", C.good), rule(C.ruleGroup),
          ...group("ขาด", C.bad),
        ] },
        rule(C.ruleCell),
        { type: "box", layout: "horizontal", height: "20px", contents: [
          ...subs(C.headSub), rule(C.ruleGroup), ...subs(C.good), rule(C.ruleGroup), ...subs(C.bad),
        ] },
      ] },
    ],
  };
}

// เต็ม / มา / ขาด cells; the รวม cell of each group is bold.
function numberGroups(a: Agg, bold: boolean, fit: boolean) {
  const n = (v: number, color: string, b = bold) => cell(String(v), NUM, { color, bold: b, fit });
  const absent = (v: number) => (v > 0 ? C.bad : C.text);
  return [
    [n(a.tm, C.sub), n(a.tf, C.sub), n(a.total, C.sub, true)],
    [n(a.mp, C.text), n(a.fp, C.text), n(a.present, C.good, true)],
    [n(a.ma, absent(a.ma)), n(a.fa, absent(a.fa)), n(a.absent, absent(a.absent), true)],
  ];
}

const classRow = (r: Row) => gridRow(nameCell(r.name), numberGroups(agg([r]), false, false));

function pendingRow(r: Row) {
  const tm = Number(r.total_male) || 0, tf = Number(r.total_female) || 0;
  const n = (v: number, b = false) => cell(String(v), NUM, { color: C.muted, bold: b, fit: false });
  // The badge covers มา + ขาด: 5 invisible rules stand in for the 4 cell rules + 1 group rule it hides.
  return gridRow(nameCell(r.name, { color: C.muted, bold: false }),
    [[n(tm), n(tf), n(tm + tf, true)], [badge("ยังไม่ลง", 2 * GROUP)]], { ghosts: 5 });
}

// Coloured total row; its cell rules are a darker shade of the row colour so they stay visible.
const totalRow = (label: string, a: Agg, bg: string, cellRule: string) =>
  gridRow(nameCell(label, { size: "xxs" }), numberGroups(a, true, true), { bg, cellRule, height: null, boxed: true });

function progressBar(pct: number, color: string = C.brand, h = "8px", margin = "md") {
  const w = Math.min(100, Math.max(1, Math.round(pct)));
  return {
    type: "box", layout: "vertical", margin, height: h, cornerRadius: "4px",
    backgroundColor: C.track,
    contents: [{
      type: "box", layout: "vertical", width: `${w}%`, height: h, cornerRadius: "4px",
      backgroundColor: color, contents: [{ type: "filler" }],
    }],
  };
}

// Green title bar shared by the summary and check cards.
function cardHeader(title: string, date?: string, time?: string) {
  return {
    type: "box", layout: "vertical", backgroundColor: C.brand, paddingAll: "14px", contents: [
      { type: "text", text: title, color: C.white, weight: "bold", size: "xl", wrap: true },
      { type: "text", text: T("school"), color: C.headerSub, size: "xs", wrap: true },
      ...(date ? [iconText("calendar-white", date, { color: C.white, size: "xs", margin: "sm" })] : []),
      ...(time ? [iconText("clock-white", time, { color: C.white, size: "xs", margin: "xs" })] : []),
    ],
  };
}

const span = (text: string, color: string, bold = false) =>
  ({ type: "span", text, color, ...(bold ? { weight: "bold" } : {}) });

export function summaryFlex(rows: Row[], now: Date, summaryUrl?: string) {
  const done = rows.filter((r) => r.submitted);
  const pending = rows.length - done.length;
  const isKg = (r: Row) => String(r.name).startsWith("อ."), isPri = (r: Row) => String(r.name).startsWith("ป.");
  const all = agg(done, rows);
  const kg = agg(done.filter(isKg), rows.filter(isKg));
  const pri = agg(done.filter(isPri), rows.filter(isPri));

  // one-line KPI strip: overall % | มา · ขาด · ลงแล้ว, with a thin progress bar
  const stats = [
    span("มา ", C.sub), span(String(all.present), C.good, true),
    span(" · ขาด ", C.sub), span(String(all.absent), all.absent ? C.bad : C.text, true),
    span(" · ลงแล้ว ", C.sub), span(`${done.length}/${rows.length}`, pending ? C.warn : C.good, true),
  ];
  const kpi = {
    type: "box", layout: "horizontal", backgroundColor: C.brandSoft, cornerRadius: "10px", alignItems: "center",
    spacing: "md", paddingTop: "8px", paddingBottom: "8px", paddingStart: "12px", paddingEnd: "12px", contents: [
      { type: "text", text: all.pct == null ? "-" : `${fmtPct(all.pct)}%`, size: "xl", weight: "bold", flex: 0,
        color: all.pct == null ? C.muted : C.brand },
      { type: "box", layout: "vertical", flex: 1, contents: all.pct == null
        ? [{ type: "text", text: "ยังไม่มีชั้นใดลงสถิติวันนี้", size: "xs", color: C.sub, wrap: true }]
        : [
          { type: "text", size: "xs", wrap: true, text: stats.map((x) => x.text).join(""), contents: stats },
          progressBar(all.pct, C.brand, "6px", "sm"),
        ] },
    ],
  };

  const classRows = rows.map((r) => (r.submitted ? classRow(r) : pendingRow(r)));
  // header + class rows in one bordered table; a line under every row
  const table = {
    type: "box", layout: "vertical", margin: "md", borderWidth: "1px", borderColor: C.ruleGroup, cornerRadius: "6px",
    contents: [tableHead(), rule(C.ruleGroup), ...classRows.flatMap((row, i) => (i ? [rule(C.ruleCell), row] : [row]))],
  };
  const totals = {
    type: "box", layout: "vertical", margin: "sm", spacing: "xs", contents: [
      totalRow("รวม\nอนุบาล", kg, C.kgBg, C.kgRule),
      totalRow("รวม\nประถม", pri, C.priBg, C.priRule),
      totalRow("รวม\nทั้งหมด", all, C.allBg, C.allRule),
    ],
  };

  // note while some classes are pending, then one row: data time (left) + link to the web summary (right)
  const note = pending
    ? [{ type: "box", layout: "vertical", margin: "sm", paddingStart: "4px", paddingEnd: "4px", contents: [
      { type: "text", text: "* เต็มรวมทุกชั้น · มา/ขาดนับเฉพาะชั้นที่ลงแล้ว", size: "xs", color: C.sub, wrap: true },
    ] }]
    : [];
  const bottom = {
    type: "box", layout: "horizontal", margin: "sm", paddingStart: "4px", paddingEnd: "4px", alignItems: "center",
    contents: [
      { type: "text", text: `ข้อมูล ณ ${thaiTime(now)} น.`, size: "xs", color: C.sub, flex: 1 },
      ...(summaryUrl
        ? [{ type: "text", text: T("summary_link"), size: "xs", weight: "bold", color: C.brand, flex: 0,
          action: { type: "uri", label: T("summary_link").replace(/\s*›\s*$/, "") || "ดูสรุปบนเว็บ", uri: summaryUrl } }]
        : []),
    ],
  };

  return {
    type: "flex",
    altText: all.pct == null
      ? "สรุปสถิติมาเรียน: ยังไม่มีชั้นใดลงสถิติวันนี้"
      : `สรุปสถิติมาเรียน: มา ${all.present}/${all.doneTotal} คน (${fmtPct(all.pct)}%) ขาด ${all.absent} คน ลงแล้ว ${done.length}/${rows.length} ชั้น`,
    contents: {
      // mega = LINE's standard width that fits phone screens (giga overflows).
      type: "bubble", size: "mega",
      header: cardHeader(T("summary_title"), thaiDate(now)),
      body: {
        type: "box", layout: "vertical", paddingTop: "8px", paddingBottom: "8px", paddingStart: "4px",
        paddingEnd: "4px", contents: [
          { type: "box", layout: "vertical", paddingStart: "4px", paddingEnd: "4px", contents: [kpi] },
          table,
          totals,
          ...note,
          bottom,
        ],
      },
    },
  };
}

// ---------------------------------------------------------------- เช็คสถิติ

// submit_status() result: can_submit, reason, accepting, closed_message, cutoff_time, deadline, extended
// deno-lint-ignore no-explicit-any
export type Status = Record<string, any>;

const timeLeft = (ms: number) => {
  const m = Math.max(1, Math.ceil(ms / 60000));
  if (m < 60) return `อีก ${m} นาที`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `อีก ${h} ชม. ${r} นาที` : `อีก ${h} ชม.`;
};

// Who has submitted today, whether teachers can still submit, and buttons to the web pages.
// teacherUrl: the LIFF link to the teacher page when a LIFF app is set up (lets the page close
// itself after saving); otherwise the button opens the site directly.
export function checkFlex(st: Status, rows: Row[], now: Date, siteUrl?: string, teacherUrl?: string) {
  const base = siteUrl ? siteUrl.replace(/\/?$/, "/") : undefined;
  const done = rows.filter((r) => r.submitted);
  const waiting = rows.filter((r) => !r.submitted);
  const open = !!st.accepting;
  const canSubmit = open && !!st.can_submit;
  const deadline = st.deadline ? new Date(st.deadline) : null;

  type Line = { text: string; size?: string; color?: string };
  let banner: { bg: string; color: string; icon: IconName; title: string; lines: Line[] };
  if (!open) {
    banner = { bg: C.badSoft, color: C.bad, icon: "ban-red", title: T("check_closed"),
      lines: [{ text: st.closed_message || "ระบบปิดอยู่" }] };
  } else if (!waiting.length) {
    banner = { bg: C.brandSoft, color: C.good, icon: "ok-green", title: T("check_done"),
      lines: canSubmit && deadline ? [{ text: `แก้ไขได้ถึง ${thaiTime(deadline)} น.` }] : [] };
  } else if (canSubmit && deadline) {
    banner = { bg: C.brandSoft, color: C.good, icon: "ok-green", title: T("check_open"), lines: [
      { text: `ลงได้ถึง ${thaiTime(deadline)} น. · ${timeLeft(deadline.getTime() - now.getTime())}` },
      ...(st.extended ? [{ text: "แอดมินเปิดช่วงลงเพิ่ม", size: "xs", color: C.sub }] : []),
    ] };
  } else {
    banner = { bg: C.warnSoft, color: C.warn, icon: "alert-amber", title: T("check_late"),
      lines: [{ text: `ปิดรับเมื่อ ${st.cutoff_time} น.` }] };
  }
  const bannerBox = {
    type: "box", layout: "vertical", backgroundColor: banner.bg, cornerRadius: "10px", paddingAll: "12px",
    spacing: "xs", contents: [
      iconText(banner.icon, banner.title, { size: "md", weight: "bold", color: banner.color, px: 18 }),
      ...banner.lines.map((l) => ({ type: "text", text: l.text, size: l.size ?? "sm", color: l.color ?? C.text, wrap: true })),
    ],
  };

  const buttons = base
    ? [
      ...(canSubmit
        ? [{ type: "button", style: "primary", color: C.brand, height: "sm", flex: 1,
          action: { type: "uri", label: T("btn_submit"), uri: teacherUrl ?? base } }]
        : []),
      { type: "button", style: canSubmit ? "secondary" : "primary", color: canSubmit ? C.brandSoft : C.brand,
        height: "sm", flex: 1, action: { type: "uri", label: T("btn_summary"), uri: `${base}summary.html` } },
    ]
    : [];

  return {
    type: "flex",
    altText: !open
      ? `${T("check_title")}: ${T("check_closed")}`
      : waiting.length
      ? `${T("check_title")}: ลงแล้ว ${done.length}/${rows.length} ชั้น · ยังไม่ลง ${waiting.map((r) => r.name).join(" ")}`
      : `${T("check_title")}: ${T("check_done")}`,
    contents: {
      type: "bubble", size: "mega",
      header: cardHeader(T("check_title"), thaiDate(now), `เวลา ${thaiTime(now)} น.`),
      body: { type: "box", layout: "vertical", paddingAll: "12px", contents: [bannerBox] },
      ...(buttons.length
        ? {
          footer: { type: "box", layout: "horizontal", spacing: "sm", paddingAll: "10px", contents: buttons },
          styles: { footer: { separator: true } },
        }
        : {}),
    },
  };
}

// Fiscal-year period from system_settings (admin page); defaults match the original card.
export type LeavePeriod = {
  leave_year_label?: string; leave_start?: string; leave_end?: string; leave_note?: string | null; leave_url?: string | null;
};
// LINE rejects the whole reply if a button URI is invalid, so only accept http(s) links and fall back otherwise.
const leaveUri = (u?: string | null) => {
  try {
    const x = new URL(String(u ?? "").trim());
    return /^https?:$/.test(x.protocol) && x.href.length <= 1000 ? x.href : LEAVE_URL;
  } catch {
    return LEAVE_URL;
  }
};
const shortThai = (d: string) => new Date(`${d}T00:00:00+07:00`).toLocaleDateString("th-TH-u-ca-buddhist",
  { timeZone: "Asia/Bangkok", day: "numeric", month: "short", year: "numeric" });

export function leaveFlex(p: LeavePeriod = {}) {
  const label = p.leave_year_label || "ปีงบประมาณ 2569";
  const start = p.leave_start ? shortThai(p.leave_start) : "1 เม.ย. 2569";
  const end = p.leave_end ? shortThai(p.leave_end) : "30 ก.ย. 2569";
  const note = p.leave_note?.trim();

  // white date tile inside the green panel: small caption + date
  const tile = (caption: string, date: string) => ({
    type: "box", layout: "vertical", flex: 1, backgroundColor: C.white, cornerRadius: "10px",
    paddingTop: "8px", paddingBottom: "8px", paddingStart: "4px", paddingEnd: "4px", contents: [
      { type: "text", text: caption, size: "xs", color: C.sub, align: "center" },
      { type: "text", text: date, size: "sm", weight: "bold", color: C.text, align: "center", adjustMode: "shrink-to-fit" },
    ],
  });
  const period = {
    type: "box", layout: "vertical", backgroundColor: C.brandSoft, cornerRadius: "12px", paddingAll: "12px",
    spacing: "md", contents: [
      { type: "text", text: label, size: "lg", weight: "bold", color: C.brand, align: "center", wrap: true },
      { type: "box", layout: "horizontal", spacing: "sm", alignItems: "center", contents: [
        tile("เริ่ม", start),
        { type: "text", text: "ถึง", size: "xs", color: C.sub, flex: 0 },
        tile("สิ้นสุด", end),
      ] },
    ],
  };
  // optional 3rd line set by the admin (may contain line breaks), shown as a notice
  const notice = note
    ? [{ type: "box", layout: "vertical", margin: "md", backgroundColor: C.warnSoft, cornerRadius: "10px",
      paddingAll: "10px", contents: [
        { type: "text", text: note, size: "sm", color: C.noteText, wrap: true, align: "center" },
      ] }]
    : [];

  return {
    type: "flex",
    altText: `ระบบการลาออนไลน์ · ${label} (${start} – ${end})`,
    contents: {
      type: "bubble", size: "mega",
      header: cardHeader("ระบบการลาออนไลน์"),
      body: { type: "box", layout: "vertical", paddingAll: "12px", contents: [period, ...notice] },
      footer: { type: "box", layout: "vertical", paddingTop: "0px", paddingBottom: "12px", paddingStart: "12px",
        paddingEnd: "12px", contents: [
          { type: "button", style: "primary", color: C.brand,
            action: { type: "uri", label: "ไปที่ระบบการลา", uri: leaveUri(p.leave_url) } },
        ] },
    },
  };
}
