/**
 * تسجيل مزوّد توكين الإجابات — نقطة واحدة بتربط `authService` بـ`questionAnswers`.
 *
 * ليشين ملف لوحده؟ عشان `src/data/questions/index.ts` (واللي بيستورده في
 * اختبارات Node) ما يسحبش `firebase/auth` معاه. التطبيق بيستورد الملف ده
 * مرة واحدة، فمزوّد التوكين يبقى جاهز قبل أي طلب بنك.
 */
import { getCurrentIdToken } from './authService.ts';
import { setAnswersTokenProvider } from './questionAnswers.ts';

setAnswersTokenProvider(getCurrentIdToken);
