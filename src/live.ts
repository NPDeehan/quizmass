import { showQuestion, startQuiz } from "./game";
import { imageKey, saveImages, type QuizImages } from "./images";
import { DEFAULT_BUZZ_DELAY, saveQuiz, type Question, type Quiz } from "./quiz";

/**
 * Live mode: there is no file, the quiz just grows by one each time the host
 * sends a question. Everything else (judging, queues, voting, scoring) treats
 * it like any other quiz.
 */
export async function sendLiveQuestion(args: {
  code: string;
  /** The live quiz so far, or null to start a fresh one. */
  quiz: Quiz | null;
  images: QuizImages;
  question: Question;
  picture: string | null;
}): Promise<{ quiz: Quiz; images: QuizImages }> {
  const { code, question, picture } = args;
  const starting = !args.quiz;
  const quiz: Quiz = {
    title: "Live quiz",
    buzzDelay: DEFAULT_BUZZ_DELAY,
    live: true,
    questions: [...(args.quiz?.questions ?? []), question],
  };
  const index = quiz.questions.length - 1;
  const images: QuizImages = starting ? {} : { ...args.images };
  if (picture) images[imageKey(index, "image")] = { src: picture, kind: "data" };

  // Saved before sending, so a refresh of the host page can't lose the question
  // that is on everyone's screen.
  saveQuiz(code, quiz);
  await saveImages(code, images);
  if (starting) await startQuiz(code, quiz, images);
  else await showQuestion(code, quiz, index, images);
  return { quiz, images };
}
