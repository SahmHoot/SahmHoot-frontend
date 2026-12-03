import { createPortal } from 'react-dom'
import { QuizTransitionCountdown } from './QuizTransitionCountdown'

/** 학생 전용 시작 연출. 남은 시간은 부모가 서버 시각 기준 준비 종료 시각으로 계산한다. */
export function QuizStartCountdown({ seconds, label = '퀴즈 시작' }: { seconds: number; label?: string }) {
  if (seconds <= 0 || typeof document === 'undefined') return null
  return createPortal(<div className="quiz-start-stage">
    <p className="quiz-start-stage__heading">{label === '결과 확인' ? '잠시 후 결과를 확인해요' : label === '다음 문제' ? '다음 문제도 준비됐나요?' : '잠시 후 퀴즈가 시작돼요'}</p>
    <QuizTransitionCountdown seconds={seconds} label={label} />
  </div>, document.body)
}
