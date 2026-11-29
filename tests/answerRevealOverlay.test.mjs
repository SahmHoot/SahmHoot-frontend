import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import * as jsx from 'react/jsx-runtime'
import ts from 'typescript'

function harness({ correct = true, answered = true, documentAvailable = true, exiting = false } = {}) {
  let portalCount = 0
  let visible
  const body = {}
  const source = readFileSync(new URL('../src/features/student/components/AnswerRevealOverlay.tsx', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } })
  const exports = {}
  const dependencies = {
    react: { useState(initial) { visible ??= initial; return [visible, next => { visible = next }] } },
    'react-dom': { createPortal(tree, target) { assert.equal(target, body); portalCount++; return tree } },
    'react/jsx-runtime': jsx, './AnswerReveal': { AnswerParticles: () => null }, './AnswerRevealOverlay.css': {},
  }
  runInNewContext(outputText, { exports, ...(documentAvailable ? { document: { body } } : {}),
    require(id) { if (!(id in dependencies)) throw new Error(`Unexpected dependency: ${id}`); return dependencies[id] },
  })
  return { render: () => exports.AnswerRevealOverlay({ answer: 'O', correct, answered, exiting }),
    setExiting: next => { exiting = next },
    get portalCount() { return portalCount } }
}
function text(value) {
  if (Array.isArray(value)) return value.map(text).join('')
  if (value === null || value === undefined || typeof value === 'boolean') return ''
  return typeof value === 'object' ? text(value.props?.children) : String(value)
}

test('정답 오버레이는 전체 화면 포털로 두구두구·정답·판정을 표시한다', () => {
  const overlay = harness()
  const tree = overlay.render()
  assert.equal(overlay.portalCount, 1)
  assert.equal(tree.props.role, 'status')
  assert.match(text(tree), /정답은 O.*맞았어요!/)
  assert.match(text(tree), /두구두구두구…/)
})

test('오답·미응답에는 맞혔다고 표시하지 않는다', () => {
  for (const answered of [true, false]) {
    const tree = harness({ correct: false, answered }).render()
    assert.doesNotMatch(text(tree), /맞았어요/)
    assert.match(text(tree), /정답은 O/)
  }
})

test('서버 렌더링에서는 정답 포털을 만들지 않는다', () => {
  const server = harness({ documentAvailable: false })
  assert.equal(server.render(), null)
  assert.equal(server.portalCount, 0)
})

test('정답 공개가 끝나도 포털을 유지하고 페이드아웃이 끝난 뒤에만 정리한다', () => {
  const overlay = harness()
  overlay.render()
  overlay.setExiting(true)
  const fading = overlay.render()
  assert.equal(fading.props['data-exiting'], true)
  assert.equal(fading.props['aria-hidden'], true)
  assert.equal(fading.props['aria-live'], 'off')
  const target = {}
  fading.props.onAnimationEnd({ target: {}, currentTarget: target, animationName: 'answer-stage-exit' })
  assert.notEqual(overlay.render(), null)
  fading.props.onAnimationEnd({ target, currentTarget: target, animationName: 'answer-stage-life' })
  assert.notEqual(overlay.render(), null)
  fading.props.onAnimationEnd({ target, currentTarget: target, animationName: 'answer-stage-exit' })
  assert.equal(overlay.render(), null)
})

test('확인 시간 중 재접속하면 사라지는 정답 화면을 새로 띄우지 않는다', () => {
  const overlay = harness({ exiting: true })
  assert.equal(overlay.render(), null)
  assert.equal(overlay.portalCount, 0)
})
