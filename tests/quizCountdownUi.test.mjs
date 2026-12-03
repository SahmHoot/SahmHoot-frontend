import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import * as jsxRuntime from 'react/jsx-runtime'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'

function load(path, dependencies = {}) {
  const source = readFileSync(new URL(`../src/features/${path}`, import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } })
  const exports = {}
  runInNewContext(outputText, { exports, document: { body: {} }, require: id => {
    if (id === 'react/jsx-runtime') return jsxRuntime
    if (id === 'react') return React
    if (id.endsWith('.css')) return {}
    if (!(id in dependencies)) throw new Error(`Unexpected import: ${id}`)
    return dependencies[id]
  } })
  return exports
}
const countdown = load('quiz/components/CountdownBar.tsx')
const transition = load('quiz/components/QuizTransitionCountdown.tsx')
const image = { QuestionImage: () => null }
const answerOptions = load('student/components/StudentAnswerOptions.tsx', {
  './AnswerReveal': { AnswerParticles: () => null },
})
let seconds = 0
const professor = load('professor/components/QuizQuestion.tsx', {
  '../../quiz/serverClock': load('quiz/serverClock.ts'),
  '../../quiz/hooks/useServerCountdown': { useServerCountdown: () => seconds },
  '../../quiz/components/CountdownBar': countdown, './Icon': { Icon: () => null },
  '../../../shared/components/QuestionImage': image,
})
const student = load('student/components/StudentQuizQuestion.tsx', {
  '../../../assets/student/timer.svg': { __esModule: true, default: 'timer.svg' },
  './AnswerRevealOverlay': { AnswerRevealOverlay: props => props.exiting ? null : jsxRuntime.jsx('div', { 'data-testid': 'answer-overlay', 'data-correct': props.correct, children: props.answer }) },
  './StudentAnswerOptions': answerOptions, '../../quiz/components/CountdownBar': countdown,
  './QuizCompletionNotice': load('student/components/QuizCompletionNotice.tsx'),
  '../../quiz/components/QuizTransitionCountdown': transition,
  '../../../shared/components/QuestionImage': image,
})
const question = { phase: 'question', runId: 1, runQuestionId: 10, questionNo: 3, totalQuestions: 4,
  content: '문제', choices: [], timeLimitSeconds: 60, closesAt: '', clockOffsetMs: 0, answeredCount: 0 }
const studentProps = { question: { title: '문제', options: [], correctAnswer: -1 }, index: 2, total: 4,
  phase: 'question', closesAt: '', clockOffsetMs: 0, timeLimitSeconds: 60, secondsLeft: 30, selected: null, onSelect() {} }
function bar(markup) {
  const tag = markup.match(/<div[^>]*role="progressbar"[^>]*>/)?.[0]
  assert.ok(tag)
  assert.match(tag, /aria-label="남은 시간"/)
  return { value: Number(tag.match(/aria-valuenow="([^"]*)"/)[1]), max: Number(tag.match(/aria-valuemax="([^"]*)"/)[1]) }
}
const renderProfessor = quiz => renderToStaticMarkup(jsxRuntime.jsx(professor.QuizQuestion, { quiz, participants: 5, onStop() {} }))
const renderStudent = props => renderToStaticMarkup(jsxRuntime.jsx(student.default, props))
function assertInlineCountdown(markup, count, label = '다음 문제') {
  assert.match(markup, /student-question__footer(?: [^"]*)?">[\s\S]*?<div class="quiz-transition" data-compact="true"/)
  assert.match(markup, new RegExp(`quiz-transition__number">${count > 0 ? count : '…'}<`))
  assert.match(markup, new RegExp(`${label}${count > 0 ? `까지 ${count}초` : ' 준비 중'}`))
  assert.equal((markup.match(/<i /g) ?? []).length, 5)
  assert.doesNotMatch(markup, /quiz-transition__orbit/)
  assert.doesNotMatch(markup, /quiz-start-stage|data-floating="true"|초 뒤 .*이동합니다/)
}
function assertChoiceAnswer(markup, answer) {
  const correctOption = markup.match(/class="[^"]*student-answers__option--correct[^"]*"[^>]*>([\s\S]*?)<\/div>/)?.[1]
  assert.ok(correctOption?.includes(`<span class="student-answers__text">${answer}</span>`))
  assert.doesNotMatch(markup, /student-question__last-answer/)
}
function assertCompletionNotice(markup, count) {
  assert.match(markup, /student-question__footer--transition/)
  assert.match(markup, /class="quiz-completion"/)
  assert.match(markup, /모든 문제가 끝났어요!/)
  assert.match(markup, /quiz-completion__progress/)
  assert.match(markup, new RegExp(count > 0 ? `전체 결과 보기까지 ${count}초` : '결과 화면을 기다리는 중'))
  assert.doesNotMatch(markup, /quiz-transition__number|다음 문제까지/)
}

test('교수·학생 남은 시간 바는 문항 번호와 무관하게 제한시간에서 0까지 줄어든다', () => {
  for (const remaining of [60, 30, 5, 0]) {
    seconds = remaining
    assert.deepEqual(bar(renderProfessor(question)), { value: remaining, max: 60 })
    assert.deepEqual(bar(renderStudent({ ...studentProps, secondsLeft: remaining })), { value: remaining, max: 60 })
  }
})

test('마감 후 다음 화면까지 3초가 남아도 답안 제출 시간 바는 0으로 유지한다', () => {
  seconds = 3
  const markup = renderProfessor({ ...question, phase: 'between', nextOpensAt: '', isLast: false })
  assert.deepEqual(bar(markup), { value: 0, max: 60 })
  assert.match(markup, /다음 문제까지 3초/)
  assert.deepEqual(bar(renderStudent({ ...studentProps, phase: 'feedback', secondsLeft: 3 })), { value: 0, max: 60 })
  assert.deepEqual(bar(renderStudent({ ...studentProps, phase: 'closing', secondsLeft: 0 })), { value: 0, max: 60 })
})

test('재연결한 긴 문항은 원래 제한시간을 분모로 쓰고 시각 보정 시 100%를 넘지 않는다', () => {
  seconds = 150
  assert.deepEqual(bar(renderProfessor({ ...question, timeLimitSeconds: 300 })), { value: 150, max: 300 })
  assert.deepEqual(bar(renderStudent({ ...studentProps, timeLimitSeconds: 300, secondsLeft: 150 })), { value: 150, max: 300 })
  seconds = 61
  assert.deepEqual(bar(renderProfessor(question)), { value: 60, max: 60 })
  assert.deepEqual(bar(renderStudent({ ...studentProps, secondsLeft: 61 })), { value: 60, max: 60 })
})

test('5초 이하 경고는 진행 중에만 표시하고 0초에는 서버 마감을 기다린다', () => {
  seconds = 5
  assert.match(renderProfessor(question), /data-urgent="true"/)
  assert.match(renderStudent({ ...studentProps, secondsLeft: 5 }), /data-urgent="true"/)
  assert.doesNotMatch(renderStudent({ ...studentProps, phase: 'feedback', secondsLeft: 3 }), /data-urgent="true"/)
  seconds = 0
  assert.match(renderProfessor(question), /마감 중/)
  assert.match(renderStudent({ ...studentProps, phase: 'closing', secondsLeft: 0 }), /마감 중/)
})

test('전체 화면 정답 연출은 서버 마감과 유효한 정답을 받은 뒤에만 표시한다', () => {
  const props = { ...studentProps, question: { title: 'OX', options: ['O', 'X'], correctAnswer: 0 }, selected: 0 }
  assert.doesNotMatch(renderStudent(props), /data-testid="answer-overlay"/)
  assert.doesNotMatch(renderStudent({ ...props, phase: 'closing' }), /data-testid="answer-overlay"/)
  assert.doesNotMatch(renderStudent({ ...props, phase: 'feedback', question: { ...props.question, correctAnswer: -1 } }), /data-testid="answer-overlay"/)
  const matched = renderStudent({ ...props, phase: 'feedback', secondsLeft: 6 })
  assert.match(matched, /data-testid="answer-overlay" data-correct="true">O</)
  assert.match(renderStudent({ ...props, phase: 'feedback', secondsLeft: 6, selected: 1 }), /data-correct="false"/)
})

test('서버 마감 뒤에는 문제 아래에 숫자 애니메이션을 표시하고 열린 문제는 즉시 표시한다', () => {
  assert.doesNotMatch(renderProfessor(question), /class="quiz-transition"/)
  assert.doesNotMatch(renderStudent(studentProps), /class="quiz-transition"/)
  for (const count of [5, 4, 3, 2, 1, 0]) {
    seconds = count
    const professorMarkup = renderProfessor({ ...question, phase: 'between', nextOpensAt: '', isLast: false })
    const studentMarkup = renderStudent({ ...studentProps, phase: 'feedback', secondsLeft: count })
    assert.doesNotMatch(professorMarkup, /class="quiz-transition"/)
    assertInlineCountdown(studentMarkup, count)
    assert.deepEqual(bar(professorMarkup), { value: 0, max: 60 })
    assert.deepEqual(bar(studentMarkup), { value: 0, max: 60 })
  }
  seconds = 60
  const next = renderProfessor({ ...question, runQuestionId: 11, questionNo: 4, content: '다음 문항' })
  assert.match(next, /다음 문항/)
  assert.doesNotMatch(next, /class="quiz-transition"/)
  assert.deepEqual(bar(next), { value: 60, max: 60 })
})

test('마지막 문항은 기존 정답 아래에 완료 문구와 결과 진행 표시를 보여 주고 다음 문제 카운트다운과 구분한다', () => {
  seconds = 2
  assert.match(renderProfessor({ ...question, phase: 'between', nextOpensAt: '', isLast: true }), /결과까지 2초/)
  const markup = renderStudent({ ...studentProps, index: 3, phase: 'feedback', secondsLeft: 2,
    question: { title: 'OX', options: ['O', 'X'], correctAnswer: 0 }, selected: 0 })
  assertCompletionNotice(markup, 2)
  assertChoiceAnswer(markup, 'O')
  assert.doesNotMatch(markup, /data-testid="answer-overlay"/)
  assert.match(markup, /정답 · 내 선택/)
  assert.doesNotMatch(markup, /class="quiz-start-stage"/)
  assert.doesNotMatch(markup, /다음 문제까지/)
})

test('마지막 정답을 아직 받지 못했으면 전체 결과 카운트다운부터 표시하지 않는다', () => {
  const markup = renderStudent({ ...studentProps, index: 3, phase: 'feedback', secondsLeft: 5,
    question: { title: '마지막 문제', options: ['O', 'X'], correctAnswer: -1 } })
  assert.match(markup, /마지막 문제의 정답을 확인하고 있어요/)
  assert.doesNotMatch(markup, /전체 결과 보기|class="quiz-transition"|student-question__last-answer/)
})

test('정답 공개 연출 3초 뒤 기존 문제·선택지·정답과 그 아래 5·4·3·2·1 애니메이션을 함께 표시한다', () => {
  const props = { ...studentProps, question: { title: 'OX', options: ['O', 'X'], correctAnswer: 0 },
    phase: 'feedback', selected: 0 }
  for (const count of [8, 7, 6]) {
    const markup = renderStudent({ ...props, secondsLeft: count })
    assert.match(markup, /data-testid="answer-overlay"/)
    assert.doesNotMatch(markup, /class="quiz-start-stage"/)
    assert.doesNotMatch(markup, /class="quiz-transition"/)
    assert.doesNotMatch(markup, /초 뒤 다음 문제로 이동합니다/)
  }
  for (const count of [5, 4, 3, 2, 1]) {
    const markup = renderStudent({ ...props, secondsLeft: count })
    assert.doesNotMatch(markup, /data-testid="answer-overlay"/)
    assert.doesNotMatch(markup, /class="quiz-start-stage"/)
    assert.match(markup, /<h2[^>]*>OX<\/h2>/)
    assert.match(markup, /정답 · 내 선택/)
    assert.match(markup, /student-answers__text">O<\/span>/)
    assert.match(markup, /student-answers__text">X<\/span>/)
    assertInlineCountdown(markup, count)
    assert.ok(markup.indexOf('student-answers__text">X') < markup.indexOf('quiz-transition__dial'))
  }
  const late = renderStudent({ ...props, secondsLeft: 0 })
  assert.doesNotMatch(late, /data-testid="answer-overlay"/)
  assert.match(late, /정답 · 내 선택/)
  assertInlineCountdown(late, 0)
  assert.doesNotMatch(late, /class="quiz-start-stage"/)
  assert.deepEqual(bar(late), { value: 0, max: 60 })
})

test('오답과 미응답도 원래 문제에서 정답을 5초 동안 확인한다', () => {
  for (const selected of [1, null]) {
    const markup = renderStudent({ ...studentProps, question: { title: '원래 문제', options: ['정답 선택지', '오답 선택지'], correctAnswer: 0 },
      phase: 'feedback', selected, secondsLeft: 5 })
    assert.doesNotMatch(markup, /data-testid="answer-overlay"/)
    assert.match(markup, /<h2[^>]*>원래 문제<\/h2>/)
    assert.match(markup, /student-answers__option--correct/)
    assert.match(markup, /정답 선택지/)
    assertInlineCountdown(markup, 5)
    if (selected === 1) assert.match(markup, /내가 고른 답/)
    else assert.doesNotMatch(markup, /내가 고른 답|정답 · 내 선택/)
  }
})

const serverClock = load('quiz/serverClock.ts')
const quizState = load('quiz/professorQuizReducer.ts', { './serverClock': serverClock })
const answerState = load('student/studentAnswers.ts')
const resultView = load('student/components/StudentQuizResults.tsx', {
  './StudentAnswerOptions': answerOptions, '../../../shared/components/QuestionImage': image,
  '../../professor/dashboard-quiz': load('professor/dashboard-quiz.ts'),
})

function lastQuestionRoom() {
  let quiz = quizState.initialProfessorQuiz
  let answers = answerState.initialStudentAnswers
  let now = 0
  const none = { __esModule: true, default: () => null }
  const room = load('student/screens/LiveStudentRoom.tsx', {
    'react-router-dom': { useNavigate: () => () => {} },
    '../../../shared/components/ConfirmDialog': { ConfirmDialog: () => null },
    '../../room/RoomEndedNotice': { RoomEndedNotice: () => null },
    '../../room/ClassroomStatus': { ClassroomStatus: () => null },
    '../../quiz/hooks/useServerCountdown': { useServerCountdown: (at, offset) => serverClock.remainingSeconds(at, offset, now) },
    '../../quiz/serverClock': serverClock,
    '../../quiz/components/QuizStartCountdown': { QuizStartCountdown: () => null },
    '../components/StudentHeader': none, '../components/StudentChat': none,
    '../components/StudentQuizQuestion': student, '../components/StudentQuizResults': resultView,
    '../data/studentStorage': { writeSession() {} },
    '../hooks/useStudentQuiz': { useStudentQuiz: () => ({ quiz, snapshot: { room: {}, me: {} }, onlineCount: 1,
      error: '', ended: false, notice: null, answerOf: id => answerState.myAnswer(answers, id),
      correctOf: id => answers.correct[id] ?? null, select() {} }) },
  })
  return {
    apply(action) {
      answers = answerState.studentAnswersReducer(answers, action)
      if (action.kind !== 'select') quiz = quizState.professorQuizReducer(quiz, action)
    },
    render(at) { now = at; return renderToStaticMarkup(jsxRuntime.jsx(room.default, { roomId: 40 })) },
  }
}

test('마지막 문항 마감 메시지의 정답을 5초 동안 유지하고 종료 메시지 이후에만 전체 결과를 연다', () => {
  const room = lastQuestionRoom()
  const base = Date.parse('2026-11-29T00:00:00Z')
  const at = seconds => new Date(base + seconds * 1000).toISOString()
  const choices = [{ id: 101, orderNo: 1, content: '스택' }, { id: 205, orderNo: 2, content: '큐' }]
  const send = (message, seconds) => room.apply({ kind: 'message', message: { sentAt: at(seconds), ...message }, receivedAt: base + seconds * 1000 })
  send({ type: 'QUESTION_OPENED', runId: 7, runQuestionId: 12, questionNo: 2, totalQuestions: 2,
    content: '마지막 문제: FIFO 자료구조는?', choices, timeLimitSeconds: 60, closesAt: at(60) }, 0)
  room.apply({ kind: 'select', runQuestionId: 12, choiceId: 101 })
  assert.doesNotMatch(room.render(base), /student-question__last-answer|student-results/)
  send({ type: 'QUESTION_CLOSED', runId: 7, runQuestionId: 12, correctChoiceId: 205, isLast: true, nextOpensAt: at(9) }, 1)
  const reveal = room.render(base + 1000)
  assert.match(reveal, /data-testid="answer-overlay" data-correct="false">큐/)
  assert.doesNotMatch(reveal, /전체 결과 보기|student-results/)
  for (const count of [5, 4, 3, 2, 1, 0]) {
    const markup = room.render(base + (9 - count) * 1000)
    assert.match(markup, /마지막 문제: FIFO 자료구조는/)
    assertChoiceAnswer(markup, '큐')
    assert.match(markup, /내가 고른 답/)
    assertCompletionNotice(markup, count)
    assert.doesNotMatch(markup, /student-results/)
  }
  send({ type: 'QUIZ_FINISHED', runId: 7, result: { questions: [
    { runQuestionId: 11, questionNo: 1, content: '첫 문제 결과', correctChoiceId: 205,
      answeredCount: 1, correctCount: 1, incorrectCount: 0, choices: choices.map(choice => ({ ...choice, count: choice.id === 205 ? 1 : 0 })) },
    { runQuestionId: 12, questionNo: 2, content: '마지막 문제: FIFO 자료구조는?', correctChoiceId: 205,
      answeredCount: 1, correctCount: 0, incorrectCount: 1, choices: choices.map(choice => ({ ...choice, count: choice.id === 101 ? 1 : 0 })) },
  ] } }, 9)
  const result = room.render(base + 9000)
  assert.match(result, /student-results__counter/)
  assert.doesNotMatch(result, /student-question__last-answer|class="quiz-transition"|class="quiz-completion"/)
})

test('마지막 정답 확인 중 재접속해도 서버 정답과 남은 결과 대기 시간을 복원한다', () => {
  const room = lastQuestionRoom()
  const base = Date.parse('2026-11-29T00:00:00Z')
  room.apply({ kind: 'snapshot', receivedAt: base, snapshot: { serverTime: new Date(base).toISOString(),
    quiz: { runId: 7, totalQuestions: 2, phase: 'FEEDBACK', nextOpensAt: new Date(base + 4000).toISOString(),
      currentQuestion: { runQuestionId: 12, questionNo: 2, content: '마지막 문제',
        choices: [{ id: 101, orderNo: 1, content: '스택' }, { id: 205, orderNo: 2, content: '큐' }],
        timeLimitSeconds: 60, closesAt: new Date(base - 1000).toISOString(), correctChoiceId: 205 },
      myAnswers: [{ runQuestionId: 12, choiceId: 101 }] } } })
  const markup = room.render(base)
  assertChoiceAnswer(markup, '큐')
  assertCompletionNotice(markup, 4)
  assert.doesNotMatch(markup, /data-testid="answer-overlay"|student-results/)
})
