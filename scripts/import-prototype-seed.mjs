/**
 * 将 extract-prototype-seed 生成的 fixtures/ipqc-db.json 导入 PostgreSQL。
 *
 * 用法：
 *   node scripts/import-prototype-seed.mjs              # 表为空时导入
 *   node scripts/import-prototype-seed.mjs --force      # 清空台账相关表后导入
 *   node scripts/import-prototype-seed.mjs --dry-run    # 仅统计
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { Prisma } from '@prisma/client'
import { PrismaClient } from '@prisma/client'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
for (const envPath of [resolve(root, 'apps/api/.env'), resolve(root, '.env')]) {
  if (existsSync(envPath)) {
    process.loadEnvFile(envPath)
    break
  }
}

const force = process.argv.includes('--force')
const dryRun = process.argv.includes('--dry-run')
const batchSize = 500

const prisma = new PrismaClient()

function toDec(value) {
  if (value === '' || value === null || value === undefined) return null
  const n = Number(value)
  if (!Number.isFinite(n)) return null
  return new Prisma.Decimal(n)
}

function str(value) {
  if (value === null || value === undefined) return ''
  return String(value)
}

function mapFa(row) {
  return {
    date: str(row.date),
    stage: str(row.stage),
    dept: str(row.dept),
    pn: str(row.pn),
    part: str(row.part),
    item: str(row.item),
    spec: str(row.spec),
    meas: str(row.meas),
    result: str(row.result),
    who: str(row.who),
    status: str(row.status),
    action: str(row.action),
    eng: str(row.eng),
    src: str(row.src),
    fb: toDec(row.fb),
    iv: toDec(row.iv),
    sourceKey: null,
    sourceFile: null,
    sourceSheet: null,
    sourceRow: null,
  }
}

function mapFqcNg(row) {
  return {
    ws: str(row.ws),
    d: str(row.d),
    pn: str(row.pn),
    lot: str(row.lot),
    cat: str(row.cat),
    defs: str(row.defs),
    who: str(row.who),
    act: str(row.act),
    re: str(row.re),
    rd: str(row.rd),
    samp: toDec(row.samp),
    bad: toDec(row.bad),
    sourceKey: null,
    sourceFile: null,
    sourceSheet: null,
    sourceRow: null,
  }
}

function mapFqc(row) {
  return {
    date: str(row.date),
    pn: str(row.pn),
    part: str(row.part),
    issue: str(row.issue),
    checker: str(row.checker),
    depts: str(row.depts),
    note: str(row.note),
    action: str(row.action),
    stock: toDec(row.stock),
    ng: toDec(row.ng),
    sourceKey: null,
    sourceFile: null,
    sourceSheet: null,
    sourceRow: null,
  }
}

function mapCmp(row) {
  return {
    date: str(row.date),
    from: str(row.from),
    dept: str(row.dept),
    model: str(row.model),
    part: str(row.part),
    pn: str(row.pn),
    issue: str(row.issue),
    cause: str(row.cause),
    temp: str(row.temp),
    perm: str(row.perm),
    owner: str(row.owner),
    planReply: str(row.planReply),
    actReply: str(row.actReply),
    ontimeReply: str(row.ontimeReply),
    planDisp: str(row.planDisp),
    actDisp: str(row.actDisp),
    ontimeDisp: str(row.ontimeDisp),
    planClose: str(row.planClose),
    actClose: str(row.actClose),
    ontimeClose: str(row.ontimeClose),
    repeat: str(row.repeat),
    sourceKey: null,
    sourceFile: null,
    sourceSheet: null,
    sourceRow: null,
  }
}

function mapPerf(row) {
  return {
    date: str(row.date),
    dept: str(row.dept),
    who: str(row.who),
    attr: str(row.attr),
    item: str(row.item),
    score: toDec(row.score),
    sourceKey: null,
    sourceFile: null,
    sourceSheet: null,
    sourceRow: null,
  }
}

function mapMat(row) {
  return {
    t: str(row.t),
    dept: str(row.dept),
    type: str(row.type),
    ver: str(row.ver),
    date: str(row.date),
    pages: toDec(row.pages),
  }
}

function mapTrn(row) {
  return {
    date: str(row.date),
    dept: str(row.dept),
    topic: str(row.topic),
    trainer: str(row.trainer),
    way: str(row.way),
    num: toDec(row.num),
    hours: toDec(row.hours),
    pass: toDec(row.pass),
  }
}

function mapExam(row) {
  return {
    date: str(row.date),
    who: str(row.who),
    dept: str(row.dept),
    subject: str(row.subject),
    level: str(row.level),
    score: toDec(row.score),
  }
}

function mapSkill(row) {
  return {
    who: str(row.who),
    dept: str(row.dept),
    lv: Array.isArray(row.lv) ? row.lv : [],
  }
}

function mapCheckScores(checkScores) {
  const items = []
  for (const [workshop, months] of Object.entries(checkScores || {})) {
    if (!months || typeof months !== 'object') continue
    for (const [month, score] of Object.entries(months)) {
      const n = Number(score)
      if (!Number.isFinite(n)) continue
      items.push({ workshop, month: String(month), score: new Prisma.Decimal(n) })
    }
  }
  return items
}

const TABLE_PLAN = [
  { key: 'fa', model: 'ledgerFa', map: mapFa },
  { key: 'fqcNg', model: 'ledgerFqcNg', map: mapFqcNg },
  { key: 'fqc', model: 'ledgerFqc', map: mapFqc },
  { key: 'cmp', model: 'ledgerCmp', map: mapCmp },
  { key: 'perf', model: 'ledgerPerf', map: mapPerf },
  { key: 'mat', model: 'ledgerMat', map: mapMat },
  { key: 'trn', model: 'ledgerTrn', map: mapTrn },
  { key: 'exam', model: 'ledgerExam', map: mapExam },
  { key: 'skill', model: 'ledgerSkill', map: mapSkill },
]

async function tableCounts() {
  const out = {}
  for (const { model } of TABLE_PLAN) {
    out[model] = await prisma[model].count()
  }
  out.checkScore = await prisma.checkScore.count()
  return out
}

try {
  const seedPath = resolve(root, 'fixtures/ipqc-db.json')
  if (!existsSync(seedPath)) {
    console.error('缺少 fixtures/ipqc-db.json，请先运行：node scripts/extract-prototype-seed.mjs')
    process.exit(1)
  }
  const { db, checkScores } = JSON.parse(readFileSync(seedPath, 'utf8'))

  const before = await tableCounts()
  const totalBefore = Object.values(before).reduce((a, b) => a + b, 0)
  console.log('导入前行数：', before)

  if (totalBefore > 0 && !force) {
    console.error('库中已有台账数据。追加导入可能造成重复，请使用 --force 清空相关表后重导。')
    process.exit(2)
  }

  const plan = TABLE_PLAN.map(({ key, model, map }) => ({
    model,
    rows: (db[key] || []).map((row) => map(row)),
  }))
  const scoreRows = mapCheckScores(checkScores)

  if (dryRun) {
    console.log(
      '（dry-run）将写入：',
      Object.fromEntries(plan.map((p) => [p.model, p.rows.length])),
      { checkScore: scoreRows.length },
    )
    process.exit(0)
  }

  await prisma.$transaction(async (tx) => {
    if (force || totalBefore > 0) {
      await tx.ledgerTombstone.deleteMany({})
      for (const { model } of TABLE_PLAN) {
        await tx[model].deleteMany({})
      }
      await tx.checkScore.deleteMany({})
    }

    for (const { model, rows } of plan) {
      if (!rows.length) continue
      for (let i = 0; i < rows.length; i += batchSize) {
        await tx[model].createMany({ data: rows.slice(i, i + batchSize) })
      }
    }
    if (scoreRows.length) {
      for (let i = 0; i < scoreRows.length; i += batchSize) {
        await tx.checkScore.createMany({ data: scoreRows.slice(i, i + batchSize) })
      }
    }
  })

  console.log('导入后行数：', await tableCounts())
  console.log('原型种子导入完成。')
} finally {
  await prisma.$disconnect()
}