import './QuizTransitionCountdown.css'

interface Props {
  seconds: number
  label: string
  compact?: boolean
  totalSeconds?: number
}

/** 서버의 대기 시간을 그리기만 한다. 0초에도 다음 문항을 직접 열지 않는다. */
export function QuizTransitionCountdown({ seconds, label, compact = false, totalSeconds = 3 }: Props) {
  const count = Math.max(0, Math.min(totalSeconds, seconds))
  return <div className="quiz-transition" data-compact={compact} role="status" aria-live="polite" aria-atomic="true">
    <span className="quiz-transition__announcement">{label}{count > 0 ? `까지 ${count}초` : ' 준비 중'}</span>
    <div className="quiz-transition__dial" aria-hidden="true">
      {!compact && <span className="quiz-transition__orbit" />}
      <strong key={count} className="quiz-transition__number">{count > 0 ? count : '…'}</strong>
    </div>
    <div className="quiz-transition__copy" aria-hidden="true">
      <strong>{label}</strong>
      {(!compact || count === 0) && <span>{count > 0 ? '함께 준비해요!' : '곧 화면이 바뀌어요'}</span>}
      <div className="quiz-transition__beats">
        {Array.from({ length: totalSeconds }, (_, index) => totalSeconds - index).map((beat) =>
          <i key={beat} data-active={count > 0 && count <= beat} data-current={count === beat} />)}
      </div>
    </div>
  </div>
}
