import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { name } from '../index.js'

const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8')

test('Discover pin, loader, package and tab share the report identity', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.equal(name, 'dsh-session-report')
  assert.equal(pkg.name, name)
  assert.equal(pkg.repository.url, `git+https://github.com/masszhou/${name}.git`)
  assert.equal(pkg.scripts, undefined)
  assert.match(pkg.engines.dsh, /0\.2\.3-alpha\.2/)
  const patch = read(pkg.dsh.bundle.patch)
  assert.ok(patch.includes(`id: ${name}\n`) && patch.includes(`name: ${name}\n`))
  const client = read(pkg.exports['./client'])
  assert.ok(client.includes(`id: '${name}'`))
  assert.ok(client.includes(`'/api/${name}'`))
  assert.match(client, /title: \['SessionReport', 'SessionReport'\]/)
  assert.doesNotMatch(client, /\.setLocale\(/)
  for (const language of ['zh', 'en']) {
    const { meta } = JSON.parse(read(`locale/${language}.json`))
    assert.ok(meta.title && meta.description.includes('SessionReport'))
  }
})
