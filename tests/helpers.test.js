import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseCsv, parseNames } from '../src/lib/csv.js'
import { toLoginEmail } from '../src/lib/login.js'

test('toLoginEmail keeps real emails and maps usernames to the school domain', () => {
  assert.equal(toLoginEmail('ada@example.com'), 'ada@example.com')
  assert.equal(toLoginEmail('Ada.Obi123', 'x.test'), 'ada.obi123@x.test')
  assert.equal(toLoginEmail('  ada.obi123  ', 'x.test'), 'ada.obi123@x.test')
})

test('parseNames reads the first column, skips headers and blanks', () => {
  const out = parseNames('Name,Class\n"Ada Obi",SS1\n\nTunde Bello,SS2\nfull_name\n')
  assert.deepEqual(out, [{ full_name: 'Ada Obi' }, { full_name: 'Tunde Bello' }])
})

test('parseCsv handles quotes, commas inside quotes, CRLF and escaped quotes', () => {
  const rows = parseCsv('subject,text,correct\r\nMathematics,"Solve 2x + 3 = 7, find x",A\r\nBiology,"He said ""hi""",B\r\n')
  assert.equal(rows.length, 2)
  assert.equal(rows[0].text, 'Solve 2x + 3 = 7, find x')
  assert.equal(rows[1].text, 'He said "hi"')
  assert.equal(rows[1].correct, 'B')
})

test('parseCsv lowercases headers and tolerates missing trailing newline and short rows', () => {
  const rows = parseCsv('Subject,TEXT\nPhysics,Force')
  assert.deepEqual(rows, [{ subject: 'Physics', text: 'Force' }])
  assert.equal(parseCsv('a,b\n1').at(0).b, '')
  assert.deepEqual(parseCsv(''), [])
})

test('parseCsv copes with a UTF-8 BOM-free header containing spaces', () => {
  const rows = parseCsv('Question Text,Option A\nWhat?,Yes')
  assert.equal(rows[0]['question text'], 'What?')
})
