import { describe, expect, it } from "vitest";
import { createStudyTemplate, summarizeStudy } from "../scripts/user-study.js";

/** 按「参与者人数」配额：同一 block 内人工参与者数与产品参与者数（8人时各4人）。 */
const quota = (records: ReturnType<typeof createStudyTemplate>["records"], block: 1 | 2) => {
  const rows = records.filter(record => record.block === block);
  const people = (condition: "manual" | "product") => new Set(rows.filter(record => record.condition === condition).map(record => record.participant)).size;
  return { manual: people("manual"), product: people("product"), total: rows.length,
    recordsPerCondition: rows.filter(record => record.condition === "manual").length };
};

describe("匿名用户任务记录与统计", () => {
  it("空模板保留64条计划、零实测、时间未知且没有收益结论", () => {
    const template = createStudyTemplate();
    expect(template.participants.map(participant => participant.id)).toEqual(["P01", "P02", "P03", "P04", "P05", "P06", "P07", "P08"]);
    expect(template.records).toHaveLength(64);
    const report = summarizeStudy(template);
    expect(report.total).toMatchObject({ planned: 64, pending: 64, attempted: 0, medianSeconds: null });
    expect(report.conditions.manual.planned).toBe(32); expect(report.conditions.product.planned).toBe(32);
    expect(report.participantsObserved).toBe(0); expect(report.pairs).toHaveLength(32); expect(report.pairs.every(p => !p.measured)).toBe(true);
    expect(report.conclusion).toContain("尚无真实用户");
  });
  it("12人模板生成96条、校验通过且按人数扩展统计分母", () => {
    const template = createStudyTemplate(12);
    expect(template.participants).toHaveLength(12);
    expect(template.participants.map(participant => participant.id)).toEqual(
      ["P01", "P02", "P03", "P04", "P05", "P06", "P07", "P08", "P09", "P10", "P11", "P12"]);
    expect(template.records).toHaveLength(96);
    const report = summarizeStudy(template);
    expect(report.total).toMatchObject({ planned: 96, pending: 96, attempted: 0, medianSeconds: null });
    expect(report.pairs).toHaveLength(48);
    expect(report.executionGroups["live-product"].attempted).toBe(0);
  });
  it("15人模板形成120条，且两位补零编号不会越界到P16", () => {
    const template = createStudyTemplate(15);
    expect(template.participants.at(-1)!.id).toBe("P15");
    expect(template.records).toHaveLength(120);
    expect(summarizeStudy(template).total.planned).toBe(120);
  });
  it("每块人工/产品配额：偶数人数各半，奇数人数最多差1且不出现整块同一条件", () => {
    for (const participantCount of [8, 9, 12, 15]) {
      const records = createStudyTemplate(participantCount).records;
      expect(records).toHaveLength(participantCount * 8);
      for (const block of [1, 2] as const) {
        const counts = quota(records, block);
        expect(counts.total).toBe(participantCount * 4);
        expect(counts.manual).toBeGreaterThan(0); expect(counts.product).toBeGreaterThan(0);
        if (participantCount % 2 === 0) expect(counts).toMatchObject({ manual: participantCount / 2, product: participantCount / 2 });
        else expect(Math.abs(counts.manual - counts.product)).toBe(1);
      }
    }
  });
  it("拒绝7人、16人和非整数人数，并给出中文错误", () => {
    expect(() => createStudyTemplate(7)).toThrow("参与者人数须为 8—15");
    expect(() => createStudyTemplate(16)).toThrow("参与者人数须为 8—15");
    expect(() => createStudyTemplate(8.5)).toThrow("参与者人数须为 8—15");
    expect(createStudyTemplate().records).toHaveLength(64);
  });
  it("拒绝P00、P16等越界编号和名单外的参与者", () => {
    const zero = createStudyTemplate(); zero.participants[0].id = "P00"; zero.records[0].participant = "P00";
    expect(() => summarizeStudy(zero)).toThrow();
    const beyond = createStudyTemplate(); beyond.participants[0].id = "P16"; beyond.records[0].participant = "P16";
    expect(() => summarizeStudy(beyond)).toThrow();
    const outside = createStudyTemplate(); outside.records[0].participant = "P09";
    expect(() => summarizeStudy(outside)).toThrow("不在 participants 名单内");
    const threeDigit = createStudyTemplate(); threeDigit.records[0].participant = "P010";
    expect(() => summarizeStudy(threeDigit)).toThrow();
  });
  it("真实逐人失败保留在分母、配对时间包括失败、证据卡分组不冒充产品", () => {
    const study = createStudyTemplate(); study.participants[0].consent = true; study.participants[0].eligible = true;
    const manual = study.records.find(r => r.participant === "P01" && r.task === "T1" && r.condition === "manual")!;
    const card = study.records.find(r => r.participant === "P01" && r.task === "T1" && r.condition === "product")!;
    Object.assign(manual, { state: "failed", execution: "manual", success: false, seconds: 90, hints: 1, response: "测试替身错答", evidence: "只用于测试", failureReason: "误判" });
    Object.assign(card, { state: "completed", execution: "evidence-card", success: true, seconds: 60, hints: 0, response: "测试替身回答", evidence: "只用于测试" });
    const report = summarizeStudy(study);
    expect(report.total).toMatchObject({ attempted: 2, failed: 1, success: 1, medianSeconds: 75 });
    expect(report.executionGroups["live-product"].attempted).toBe(0);
    expect(report.pairs[0]).toMatchObject({ measured: true, productMinusManualSeconds: -30, execution: "evidence-card" });
  });
  it("拒绝删行、重复行、未同意参与者、缺计时和把待测写成实测", () => {
    const study = createStudyTemplate();
    expect(() => summarizeStudy({ ...study, records: study.records.slice(1) })).toThrow();
    study.records[0] = study.records[1]; expect(() => summarizeStudy(study)).toThrow("重复");
    const invalid = createStudyTemplate(); invalid.records[0].seconds = 0;
    expect(() => summarizeStudy(invalid)).toThrow("待测");
    Object.assign(invalid.records[0], { state: "completed", execution: "manual", success: true, seconds: 10, hints: 0, response: "回答", evidence: "观察" });
    expect(() => summarizeStudy(invalid)).toThrow("同意");
    invalid.participants[0].consent = true; invalid.participants[0].eligible = true; invalid.records[0].seconds = null;
    expect(() => summarizeStudy(invalid)).toThrow("计时");
  });
  it("拒绝某参与者缺一条记录，以及人数与记录数不匹配", () => {
    const short = createStudyTemplate(12);
    const moved = short.records.findIndex(record => record.participant === "P03");
    short.records[moved] = { ...short.records[moved], participant: "P04" };
    expect(() => summarizeStudy(short)).toThrow("应有 8 条记录");
    const missing = createStudyTemplate(12);
    expect(() => summarizeStudy({ ...missing, records: missing.records.filter((_, index) => index !== 0) })).toThrow("96");
    const nine = createStudyTemplate(9);
    expect(() => summarizeStudy({ ...nine, participants: nine.participants.slice(0, 8) })).toThrow();
  });
});
