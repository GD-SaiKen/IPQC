/**
 * 从原型 HTML 抽取 defaultDB() 种子（与浏览器 localStorage 恢复原始数据口径一致）。
 *
 * 用法：node scripts/extract-prototype-seed.mjs [原型.html 路径]
 * 默认：docs/原型/IPQC智能工作台1-2026-11-5.html
 * 输出：fixtures/raw/*.json、fixtures/ipqc-db.json
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const defaultHtml = resolve(root, 'docs/原型/IPQC智能工作台1-2026-11-5.html')
const htmlPath = process.argv[2] ? resolve(process.cwd(), process.argv[2]) : defaultHtml

const html = readFileSync(htmlPath, 'utf8')
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1])
const ledgerScript = scripts.find((s) => s.includes('const REAL ='))
const configScript = scripts.find((s) => s.includes('function buildFA()'))
const appScript = scripts.find((s) => s.includes('function defaultDB()'))
if (!ledgerScript || !configScript || !appScript) {
  console.error('未在原型中找到 REAL / buildFA / defaultDB 脚本块')
  process.exit(1)
}

const allFqcFn = appScript.match(/function allFqcRows\(\)[\s\S]*?\n\}/)?.[0] ?? ''
const defaultDbFn = appScript.match(/function defaultDB\(\)[\s\S]*?\n\}/)?.[0] ?? ''
if (!allFqcFn || !defaultDbFn) {
  console.error('未解析到 allFqcRows / defaultDB')
  process.exit(1)
}

const runVm = (code) => vm.runInNewContext(code, {}, { filename: 'prototype-seed.vm.js', timeout: 120_000 })
const bundle = `${ledgerScript}\n${configScript}\n${allFqcFn}\n${defaultDbFn}\n;({ db: defaultDB(), checkScores: REAL.checkScores || {}, fqcKeys: FQC_KEYS, fqcs: FQCS });`
const out = runVm(bundle)

const fixturesDir = resolve(root, 'fixtures/raw')
const fixturesParent = resolve(root, 'fixtures')
mkdirSync(fixturesDir, { recursive: true })

writeFileSync(resolve(fixturesDir, 'real.json'), JSON.stringify({
  complaints: out.db.cmp,
  finalInsp: out.db.fqc,
  perfRecords: out.db.perf,
  firstReal: runVm(`${ledgerScript}\n;REAL.firstReal`) ?? [],
  checkScores: out.checkScores,
}, null, 0))
writeFileSync(resolve(fixturesDir, 'fqcs.json'), JSON.stringify(out.fqcs, null, 0))
writeFileSync(resolve(fixturesDir, 'fqc-keys.json'), JSON.stringify(out.fqcKeys, null, 0))

const training = runVm(
  `${ledgerScript}\n${configScript}\n;({
    mat: TRAINING_MATERIALS,
    trn: TRAINING_RECORDS,
    exam: TRAINING_EXAMS,
    skill: SKILL_MATRIX,
    skills: SKILLS,
    perfRules: PERF_RULES,
    stdIndex: STD_INDEX,
    checkItems: typeof CHECK_ITEMS !== 'undefined' ? CHECK_ITEMS : {},
  });`,
)
for (const [name, value] of Object.entries(training)) {
  writeFileSync(resolve(fixturesDir, `${name === 'perfRules' ? 'perf-rules' : name === 'stdIndex' ? 'std-index' : name === 'checkItems' ? 'check-items' : name}.json`), JSON.stringify(value, null, 0))
}

writeFileSync(resolve(fixturesParent, 'ipqc-db.json'), JSON.stringify({ db: out.db, checkScores: out.checkScores }, null, 0))

const counts = Object.fromEntries(Object.entries(out.db).map(([k, v]) => [k, Array.isArray(v) ? v.length : 0]))
console.log('已写入 fixtures/ipqc-db.json')
console.log('表行数：', counts)
console.log('点检车间数：', Object.keys(out.checkScores || {}).length)