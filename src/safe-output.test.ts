import assert from 'node:assert/strict'
import { test } from 'node:test'
import { csvCell, safeMapLink } from './safe-output.ts'
test('CSV escapes formula-like values and ordinary quotes', () => {
  for (const input of ['=1+1',' +text','\ttext','@test','-1']) assert.ok(csvCell(input).startsWith('"\''))
  assert.equal(csvCell('A "quote"'), '"A ""quote"""')
})
test('only approved Google map URLs become live links', () => {
  assert.ok(safeMapLink('https://www.google.com/maps?q=0,0'))
  assert.ok(safeMapLink('https://maps.app.goo.gl/abc'))
  for (const input of ['javascript:alert(1)','https://www.google.com/url?q=test','https://google.com.example.org/maps','https://user:pass@www.google.com/maps','https://www.google.com:123/maps']) assert.equal(safeMapLink(input), undefined)
})
