import { useState } from 'react'
import { createPortal } from 'react-dom'
import { AnswerParticles } from './AnswerReveal'
import './AnswerRevealOverlay.css'

interface Props {
  answer: string
  correct: boolean
  answered: boolean
  exiting?: boolean
}

/** 5초 확인 시간이 시작되면 기존 문제 위에서 사라지고, 퇴장 애니메이션이 끝나면 포털을 정리한다. */
export function AnswerRevealOverlay({ answer, correct, answered, exiting = false }: Props) {
  // 확인 시간에 재접속한 경우에는 정답 연출을 다시 띄우지 않는다.
  const [visible, setVisible] = useState(!exiting)
  if (!visible || typeof document === 'undefined') return null
  const verdict = correct ? '맞았어요!' : answered ? '정답을 확인해요' : '정답 공개'
  const symbol = answer.trim().toUpperCase()
  const isSymbol = symbol === 'O' || symbol === 'X'
  return createPortal(
    <div className="answer-stage" data-outcome={correct ? 'correct' : 'neutral'} data-exiting={exiting}
      role="status" aria-live={exiting ? 'off' : 'polite'} aria-atomic="true" aria-hidden={exiting || undefined}
      onAnimationEnd={(event) => {
        if (exiting && event.target === event.currentTarget && event.animationName === 'answer-stage-exit') setVisible(false)
      }}>
      <span className="answer-stage__announcement">정답은 {answer}. {verdict}</span>
      <div className="answer-stage__scene" aria-hidden="true">
        <div className="answer-stage__registration answer-stage__registration--first" />
        <div className="answer-stage__registration answer-stage__registration--second" />
        <div className="answer-stage__drum"><span>두구</span><span>두구</span><span>두구…</span></div>
        <div className="answer-stage__reveal">
          <span className="answer-stage__eyebrow">정답은</span>
          <div className="answer-stage__token" data-symbol={isSymbol}>
            <div className="answer-stage__face answer-stage__face--back" />
            <div className="answer-stage__side answer-stage__side--left" />
            <div className="answer-stage__side answer-stage__side--right" />
            <div className="answer-stage__edge answer-stage__edge--top" />
            <div className="answer-stage__edge answer-stage__edge--bottom" />
            <div className="answer-stage__face answer-stage__face--front">
              <strong className="answer-stage__answer" data-short={isSymbol} data-long={answer.length > 90}>{answer}</strong>
            </div>
          </div>
          <strong className="answer-stage__verdict">{verdict}</strong>
          <div className="answer-stage__burst"><AnswerParticles /></div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
