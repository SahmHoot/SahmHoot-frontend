import type { CSSProperties } from 'react'
import './QuizCompletionNotice.css'

/** 마지막 정답을 확인하는 동안 표시한다. 결과 화면 전환은 서버 메시지가 결정한다. */
export function QuizCompletionNotice({ seconds }: { seconds: number }) {
  const count = Math.max(0, Math.min(5, seconds))
  const progress = {
    '--completion-from': (5 - count) / 5,
    '--completion-to': Math.min(1, (6 - count) / 5),
  } as CSSProperties

  return <div className="quiz-completion" role="status" aria-live="polite" aria-atomic="true">
    <span className="quiz-completion__mark" aria-hidden="true">
      <svg viewBox="0 0 32 32" fill="none"><path d="m9 16 5 5 10-10" /></svg>
    </span>
    <strong>모든 문제가 끝났어요!</strong>
    <p>{count > 0 ? '잠시 후 전체 결과를 확인해요' : '전체 결과를 불러오고 있어요'}</p>
    <span className="quiz-completion__progress" aria-hidden="true">
      <i key={count} style={progress} />
    </span>
    <span className="quiz-completion__announcement">{count > 0 ? `전체 결과 보기까지 ${count}초` : '결과 화면을 기다리는 중'}</span>
  </div>
}
