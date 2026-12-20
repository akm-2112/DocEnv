import assert from 'node:assert/strict'
import test from 'node:test'
import { passageMatcher } from '../dist/passage-match.js'

const sentence = 'The developer checks the payment request and shares the result with the team.'
function review(original, ...texts) {
  return passageMatcher(texts.map((text, index) => ({ start: 500 * index, heading: '', text })))(original, '', '', '')
}

test('small edits preserve sentence boundaries and Unicode offsets', () => {
  const changed = sentence.replace('checks', 'validates')
  const prefix = '🧭 First step. '
  const paragraph = prefix + changed + ' Next step.'
  const match = passageMatcher([{ start: 1, text: paragraph, heading: '' }])(sentence, '', prefix, ' Next step.')
  assert.equal(match.confident, true)
  assert.equal(paragraph.slice(match.top[0].start - 1, match.top[0].end - 1), changed)
})

test('near ties, negation, numbers and short phrases need a human decision', () => {
  const changed = sentence.replace('team', 'group')
  for (const result of [
    review(sentence, changed, sentence.replace('team', 'staff')),
    review(sentence, sentence.replace('checks', 'never checks')),
    review(sentence + ' Allow 10 seconds.', sentence + ' Allow 20 seconds.'),
    review('Review this guide', 'Review this page'),
  ]) {
    assert.equal(result.confident, false)
    assert.ok(result.top.length)
  }
  assert.equal(review(sentence, 'Completely unrelated.').top.length, 0)
  assert.equal(review(sentence, ...Array(5).fill(changed)).top.length, 3)
})
