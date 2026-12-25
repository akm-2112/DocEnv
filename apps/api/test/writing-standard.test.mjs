import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import { repositoryMarkdown } from '../dist/repository-markdown.js'

const assets = new URL('../../cli/internal/agents/assets/', import.meta.url)
const read = path => readFileSync(new URL(path, assets), 'utf8')
const templates = readdirSync(new URL('templates/', assets)).filter(name => name !== 'index.md')

test('sync accepts the writing standard and every template', () => {
  for (const path of ['standard.md', ...templates.map(name => 'templates/' + name)]) {
    const document = repositoryMarkdown(path, read(path))
    assert(document, path)
    assert.equal('# ' + document.title, read(path).split('\n')[0])
  }
})

test('the public guide shows the same rules and templates', () => {
  const guide = readFileSync(new URL('../../../documentation/workspace/writing-standard.md', import.meta.url), 'utf8')
  for (const name of templates) {
    assert(guide.includes('````markdown\n' + read('templates/' + name) + '````'), name)
    assert(read('templates/index.md').includes(`](${name})`), name)
  }
  assert(guide.includes(read('standard.md').split('\n').slice(4).join('\n')), 'standard.md')
})
