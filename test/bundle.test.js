import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { name, Config } from '../index.js'

const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8')

test('Discover pin, loader, package and tab share the report identity', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.equal(name, 'dsh-session-report')
  assert.equal(pkg.name, name)
  assert.equal(pkg.repository.url, `git+https://github.com/masszhou/${name}.git`)
  assert.equal(pkg.scripts, undefined)
  assert.match(pkg.engines.dsh, /0\.2\.3-alpha\.2/)
  assert.ok(pkg.engines.dsh.split(' || ').includes('=0.3.0-rc.4'))
  const patch = read(pkg.dsh.bundle.patch)
  assert.ok(patch.includes(`id: ${name}\n`) && patch.includes(`name: ${name}\n`))
  const client = read(pkg.exports['./client'])
  assert.ok(client.includes(`id: '${name}'`))
  assert.ok(client.includes(`'/api/${name}'`))
  assert.match(client, /title: \['SessionReport', 'SessionReport'\]/)
  assert.match(client, /tab: \['Report', 'Report'\]/)
  assert.match(client, /label: \(\) => t\('tab'\)/)
  assert.match(client, /--blue:var\(--dsw-alias-link/)
  assert.doesNotMatch(client, /\.setLocale\(|localStorage|switchLanguage/)
  assert.match(client, /plugins\.bundle\.config/)
  assert.match(client, /form\.set\(key, next\)/)
  assert.match(client, /summaryModel/)
  assert.match(client, /onMouseEnter: show/)
  assert.equal(Config({}).summaryModel.get(), 'follow')
  for (const language of ['zh', 'en']) {
    const { meta } = JSON.parse(read(`locale/${language}.json`))
    assert.ok(meta.title && meta.description.includes('Report'))
  }
})

test('native profile config only accepts supported live language settings', () => {
  assert.equal(Config({}).uiLanguage.get(), 'auto')
  for (const uiLanguage of ['auto', 'en', 'zh'])
    assert.equal(Config({ uiLanguage }).uiLanguage.get(), uiLanguage)
  assert.throws(() => Config({ uiLanguage: 'other' }))
  const { uid, refs } = Config.toJSON()
  assert.equal(refs[refs[uid].dict.uiLanguage].meta.volatile, true)
})

test('briefing ships with the approved tab labels and a single model setting', () => {
  const pkg = JSON.parse(read('package.json'))
  const client = read(pkg.exports['./client'])
  assert.match(client, /reviews: \['briefing', '简报'\]/)
  assert.match(client, /Briefing model', '简报模型/)
  assert.match(client, /function TopicChart/)
  assert.ok(pkg.files.includes('*.js'))
  assert.ok(read('briefing.js').includes('parseBriefing'))
})
