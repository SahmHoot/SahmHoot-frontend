import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ConfirmDialog } from '../../../shared/components/ConfirmDialog'
import { RoomEndedNotice } from '../../room/RoomEndedNotice'
import { ClassroomStatus } from '../../room/ClassroomStatus'
import { useServerCountdown } from '../../quiz/hooks/useServerCountdown'
import { remainingSeconds } from '../../quiz/serverClock'
import { QuizStartCountdown } from '../../quiz/components/QuizStartCountdown'
import type { ProfessorQuizState } from '../../quiz/professorQuizReducer'
import StudentHeader from '../components/StudentHeader'
import StudentChat from '../components/StudentChat'
import StudentQuizQuestion from '../components/StudentQuizQuestion'
import StudentQuizResults from '../components/StudentQuizResults'
import { writeSession } from '../data/studentStorage'
import { useStudentQuiz } from '../hooks/useStudentQuiz'
import './StudentRoom.css'

export default function LiveStudentRoom({ roomId }: { roomId: number }) {
  const navigate = useNavigate()
  const classroom = useStudentQuiz(roomId)
  const [leaving, setLeaving] = useState(false)
  const home = () => { writeSession(null); navigate('/student', { replace: true }) }
  const { snapshot, quiz, onlineCount, ended, error } = classroom
  const waiting = quiz.phase === 'waiting'

  return <div className="student-app">
    <StudentHeader title={snapshot?.room.title} nickname={snapshot?.me.nickname} participantId={snapshot?.me.participantId} onLeave={() => setLeaving(true)}
      layout={waiting ? 'waiting' : undefined} />
    {ended ? <RoomEndedNotice onHome={home} /> : !snapshot || error ? <ClassroomStatus error={error} onHome={home} /> :
      <main className={`student-room ${waiting ? 'student-room--waiting' : ''}`}>
        {!waiting &&
          <div className="student-room__quiz">
            {quiz.phase === 'results' ? <StudentQuizResults key={quiz.runId} result={quiz.result} answerOf={classroom.answerOf} /> :
              <LiveQuestion key={`${quiz.runId}:${quiz.runQuestionId}`} quiz={quiz} answer={classroom.answerOf(quiz.runQuestionId)}
                correctChoiceId={classroom.correctOf(quiz.runQuestionId)} notice={classroom.notice} onSelect={classroom.select} />}
          </div>}
        <StudentChat expanded={waiting} chat={classroom.chat} onlineCount={onlineCount} reactions={classroom.reactions}
          onReact={classroom.sendReaction} notices={classroom.pinned} realtimeNotice={classroom.realtimeNotice} />
      </main>}
    {leaving && !ended && <ConfirmDialog title="수업에서 나갈까요?" message="수업에서 나가 홈으로 이동합니다."
      cancelLabel="수업 계속하기" confirmLabel="수업 나가기" onCancel={() => setLeaving(false)} onConfirm={home} />}
  </div>
}

interface LiveQuestionProps {
  quiz: Extract<ProfessorQuizState, { phase: 'question' | 'between' }>
  answer: number | null
  correctChoiceId: number | null
  notice: string | null
  onSelect: (choiceId: number) => void
}

function LiveQuestion({ quiz, answer, correctChoiceId, notice, onSelect }: LiveQuestionProps) {
  const seconds = useServerCountdown(quiz.phase === 'between' ? quiz.nextOpensAt : quiz.closesAt, quiz.clockOffsetMs)
  const startSeconds = quiz.startCountdownEndsAt
    ? remainingSeconds(quiz.startCountdownEndsAt, quiz.clockOffsetMs, Date.now())
    : seconds - quiz.timeLimitSeconds
  // 서버가 첫 문항에 확보한 준비 시간만 사용한다. 재접속해도 로컬에서 3초를 다시 시작하지 않는다.
  if (quiz.phase === 'question' && quiz.questionNo === 1 && startSeconds > 0) {
    return <QuizStartCountdown seconds={startSeconds} />
  }
  // 화면 컴포넌트는 선택지 순서(index)로 그리고, 서버와는 선택지 ID로 주고받는다.
  const indexOf = (choiceId: number | null) => choiceId === null ? -1 : quiz.choices.findIndex((choice) => choice.id === choiceId)
  const selected = indexOf(answer)
  return <StudentQuizQuestion question={{ title: quiz.content, options: quiz.choices.map((choice) => choice.content), correctAnswer: indexOf(correctChoiceId) }}
    image={quiz.image}
    index={quiz.questionNo - 1} total={quiz.totalQuestions} phase={quiz.phase === 'between' ? 'feedback' : seconds === 0 ? 'closing' : 'question'}
    secondsLeft={quiz.phase === 'question' ? Math.min(seconds, quiz.timeLimitSeconds) : seconds} timeLimitSeconds={quiz.timeLimitSeconds} closesAt={quiz.closesAt} clockOffsetMs={quiz.clockOffsetMs} selected={selected < 0 ? null : selected} notice={notice} onSelect={(index) => onSelect(quiz.choices[index].id)} />
}
