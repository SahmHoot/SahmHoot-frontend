import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import * as React from 'react'
import * as jsx from 'react/jsx-runtime'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'

function load(file, dependencies = {}) {
  const source = readFileSync(new URL(`../src/features/${file}`, import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } })
  const exports = {}
  runInNewContext(outputText, { exports, Date: class extends Date { static now() { return now } }, document: { body: {} }, require(id) {
    if (id === 'react') return React
    if (id === 'react/jsx-runtime') return jsx
    if (id.endsWith('.css')) return {}
    if (!(id in dependencies)) throw new Error(`Unexpected import: ${id}`)
    return dependencies[id]
  } })
  return exports
}
const clock = load('quiz/serverClock.ts')
const reducer = load('quiz/professorQuizReducer.ts', { './serverClock': clock })
const transition = load('quiz/components/QuizTransitionCountdown.tsx')
const start = load('quiz/components/QuizStartCountdown.tsx', {
  'react-dom': { createPortal: tree => tree }, './QuizTransitionCountdown': transition,
})
const none = { __esModule: true, default: () => null }
let now = 0
let quiz
const room = load('student/screens/LiveStudentRoom.tsx', {
  'react-router-dom': { useNavigate: () => () => {} },
  '../../../shared/components/ConfirmDialog': { ConfirmDialog: () => null },
  '../../room/RoomEndedNotice': { RoomEndedNotice: () => null },
  '../../room/ClassroomStatus': { ClassroomStatus: () => null },
  '../../quiz/hooks/useServerCountdown': { useServerCountdown: (at, offset) => clock.remainingSeconds(at, offset, now) },
  '../../quiz/serverClock': clock,
  '../../quiz/components/QuizStartCountdown': start,
  '../components/StudentHeader': none, '../components/StudentChat': none, '../components/StudentQuizResults': none,
  '../components/StudentQuizQuestion': { __esModule: true, default: props => jsx.jsx('div', {
    'data-live-question': true, 'data-seconds': props.secondsLeft, children: props.question.title,
  }) },
  '../data/studentStorage': { writeSession() {} },
  '../hooks/useStudentQuiz': { useStudentQuiz: () => ({ quiz, snapshot: { room: {}, me: {} }, onlineCount: 1,
    error: '', ended: false, answerOf: () => null, correctOf: () => null }) },
})
const professor = load('professor/components/QuizQuestion.tsx', {
  '../../quiz/hooks/useServerCountdown': { useServerCountdown: (at, offset) => clock.remainingSeconds(at, offset, now) },
  '../../quiz/serverClock': clock,
  '../../quiz/components/CountdownBar': { CountdownBar: () => null },
  './Icon': { Icon: () => null }, '../../../shared/components/QuestionImage': { QuestionImage: () => null },
})
const first = (offset = 0) => ({ phase: 'question', runId: 1, runQuestionId: 10, questionNo: 1, totalQuestions: 2,
  content: '첫 문항', choices: [], closesAt: new Date(63000 + offset).toISOString(), clockOffsetMs: offset, timeLimitSeconds: 60 })
const render = (state, at = 0) => { quiz = state; now = at; return renderToStaticMarkup(jsx.jsx(room.default, { roomId: 40 })) }

test('교수 요청으로 받은 첫 문항은 학생에게 3·2·1을 보여 준 뒤 제한시간을 온전히 제공한다', () => {
  for (const [at, count] of [[0, 3], [1000, 2], [2000, 1]]) {
    const markup = render(first(), at)
    assert.match(markup, new RegExp(`퀴즈 시작까지 ${count}초`))
    assert.doesNotMatch(markup, /data-live-question/)
  }
  const started = render(first(), 3000)
  assert.doesNotMatch(started, /quiz-start-stage/)
  assert.match(started, /data-live-question="true" data-seconds="60"/)
})

test('새로고침·늦은 입장은 서버의 남은 준비 시간만 표시하고 이미 시작한 문항은 가리지 않는다', () => {
  assert.match(render(first(), 2300), /퀴즈 시작까지 1초/)
  assert.doesNotMatch(render(first(), 4000), /quiz-start-stage/)
  assert.match(render(first(), 4000), /data-seconds="59"/)
  for (const offset of [-300000, 300000]) assert.match(render(first(offset)), /퀴즈 시작까지 3초/)
})

test('다음 문항·정답 확인·중단·결과에는 첫 시작 연출을 다시 만들지 않는다', () => {
  assert.doesNotMatch(render({ ...first(), questionNo: 2 }), /quiz-start-stage/)
  assert.doesNotMatch(render({ ...first(), phase: 'between', nextOpensAt: new Date(3000).toISOString() }), /quiz-start-stage/)
  assert.doesNotMatch(render({ phase: 'waiting' }), /quiz-start-stage/)
  assert.doesNotMatch(render({ phase: 'results', runId: 1, result: { questions: [] } }), /quiz-start-stage/)
})

test('마감 시각이 초 단위로 올림돼도 시작 숫자 3·2·1은 각각 1초씩 표시한다', () => {
  for (const fraction of [1, 200, 500, 999]) {
    for (const offset of [-300000, 0, 300000]) {
      const receivedAt = fraction - offset
      const state = reducer.professorQuizReducer(reducer.initialProfessorQuiz, { kind: 'message', receivedAt,
        message: { type: 'QUESTION_OPENED', sentAt: new Date(fraction).toISOString(),
          ...first(), closesAt: new Date(64000).toISOString() } })
      for (const [elapsed, count] of [[0, 3], [999, 3], [1000, 2], [1999, 2], [2000, 1], [2999, 1]]) {
        assert.match(render(state, receivedAt + elapsed), new RegExp(`퀴즈 시작까지 ${count}초`),
          `시작 밀리초=${fraction}, 시계 보정=${offset}, 경과=${elapsed}`)
      }
      assert.doesNotMatch(render(state, receivedAt + 3000), /quiz-start-stage/)
      assert.match(render(state, receivedAt + 3000), /data-seconds="60"/)
      now = receivedAt + 1000
      assert.match(renderToStaticMarkup(jsx.jsx(professor.QuizQuestion, { quiz: state, participants: 2, onStop() {} })), /학생 준비 중/)
      now = receivedAt + 3000
      const teacher = renderToStaticMarkup(jsx.jsx(professor.QuizQuestion, { quiz: state, participants: 2, onStop() {} }))
      assert.doesNotMatch(teacher, /학생 준비 중|quiz-start-stage/)
      assert.match(teacher, /남은 시간 1:00/)
    }
  }
})

test('준비 중 재접속은 스냅샷의 실제 openedAt을 사용하며 3초를 다시 시작하지 않는다', () => {
  const openedAt = 3200
  for (const serverNow of [200, 1200, 2200, 3200]) {
    const state = reducer.professorQuizReducer(reducer.initialProfessorQuiz, {
      kind: 'snapshot', receivedAt: serverNow, snapshot: { serverTime: new Date(serverNow).toISOString(),
        quiz: { runId: 1, totalQuestions: 2, phase: 'QUESTION', currentQuestion: {
          ...first(), openedAt: new Date(openedAt).toISOString(), closesAt: new Date(64000).toISOString(),
        } } },
    })
    const markup = render(state, serverNow)
    if (serverNow < openedAt) assert.match(markup, new RegExp(`퀴즈 시작까지 ${(openedAt - serverNow) / 1000}초`))
    else assert.doesNotMatch(markup, /quiz-start-stage/)
  }
})
