import "./QuizQuestion.css";
import { useServerCountdown } from "../../quiz/hooks/useServerCountdown";
import { remainingSeconds } from "../../quiz/serverClock";
import type { ProfessorQuizState } from "../../quiz/professorQuizReducer";
import { CountdownBar } from "../../quiz/components/CountdownBar";
import { Icon } from "./Icon";
import { QuestionImage } from "../../../shared/components/QuestionImage";

/** 남은 시간 문구. 0초가 돼도 자기 시계로 넘어가지 않고 서버의 마감 메시지를 기다린다(06 4절). */
function timerText(
  quiz: Extract<ProfessorQuizState, { phase: "question" | "between" }>,
  seconds: number,
) {
  if (quiz.phase === "between") {
    return `${quiz.isLast ? "결과까지" : "다음 문제까지"} ${seconds}초`;
  }
  const startSeconds = quiz.startCountdownEndsAt
    ? remainingSeconds(quiz.startCountdownEndsAt, quiz.clockOffsetMs, Date.now())
    : seconds - quiz.timeLimitSeconds;
  if (quiz.questionNo === 1 && startSeconds > 0) return "학생 준비 중";
  if (seconds === 0) return "마감 중";
  const remaining = Math.min(seconds, quiz.timeLimitSeconds);
  return `남은 시간 ${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`;
}

export function QuizQuestion({
  quiz,
  participants,
  onStop,
}: {
  quiz: Extract<ProfessorQuizState, { phase: "question" | "between" }>;
  participants: number;
  onStop: () => void;
}) {
  const seconds = useServerCountdown(
    quiz.phase === "between" ? quiz.nextOpensAt : quiz.closesAt,
    quiz.clockOffsetMs,
  );
  const remaining = quiz.phase === "question" ? Math.min(seconds, quiz.timeLimitSeconds) : 0;
  const urgent = quiz.phase === "question" && seconds <= 5;
  const responseCount = quiz.answeredCount;
  return (
    <>
      <section key={`${quiz.runId}:${quiz.runQuestionId}`} className="quiz-question">
        <CountdownBar
          closesAt={quiz.closesAt} clockOffsetMs={quiz.clockOffsetMs}
          timeLimitSeconds={quiz.timeLimitSeconds} secondsLeft={seconds}
          active={quiz.phase === "question"} urgent={urgent}
          valueText={quiz.phase === "between" ? "문항 마감" : seconds === 0 ? "마감 중" : `${remaining}초 남음`}
        />
        <div className="quiz-question__content">
          <div className="quiz-question__toolbar">
            <p role="timer" className={`quiz-question__timer ${urgent ? "quiz-question__timer--urgent" : ""}`}>
              <Icon screen="quiz" name="imgFrame3" />
              {quiz.questionNo} / {quiz.totalQuestions} 문항 ·{" "}
              {timerText(quiz, seconds)}
            </p>
            <button
              type="button"
              onClick={onStop}
              className="quiz-question__stop-button"
            >
              퀴즈 중단
            </button>
          </div>
          <h2 className="quiz-question__title">{quiz.content}</h2>
          <QuestionImage key={`${quiz.runId}:${quiz.runQuestionId}`} image={quiz.image} />
          <ul className={`quiz-question__options ${quiz.choices.length === 2 ? "quiz-question__options--true-false" : ""}`}>
            {quiz.choices.map((choice) => (
              <li key={choice.id} className="quiz-question__option">
                <span className="quiz-question__option-text">
                  {choice.content}
                </span>
              </li>
            ))}
          </ul>
          <p className="quiz-question__answer-help">(정답 표시 없음)</p>
        </div>
      </section>
      <section className="quiz-question__responses">
        <p className="quiz-question__response-count">
          응답 <span className="quiz-question__count">{responseCount}명</span>{" "}
          <span className="quiz-question__participants">
            / 접속 {participants}명
          </span>
        </p>
        <div className="quiz-question__response-track">
          <div
            className="quiz-question__response-fill"
            style={{
              width: `${participants ? Math.min((responseCount / participants) * 100, 100) : 0}%`,
            }}
          />
        </div>
        <p className="quiz-question__response-help">
          정답·분포는 퀴즈가 끝난 뒤 결과 화면에서 · 학생은 정답 공개 연출 뒤
          기존 문제에서 정답을 5초간 확인하고 다음 문항으로 이동합니다.
        </p>
      </section>
    </>
  );
}
