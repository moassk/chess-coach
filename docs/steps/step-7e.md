# الخطوة 7هـ: القاعدة المشتركة للألغاز والمدرب

**طلبها المستخدم في 31 ديسمبر 2026.** الأمر الأول من أربعة، على الفرع `claude/next` من `main` عند `3baa78f`. لا تُدمج ولا تُنشر قبل موافقته.

بعدها تعمل جلستان في الوقت نفسه من هذا الفرع: `claude/puzzles` للألغاز، و`claude/coach` للمدرب والافتتاحيات. هذه الخطوة تجهّز كل ما هو مشترك، حتى لا تلمسا ملفًا واحدًا معًا. **لا تُبنى هنا الألغاز ولا الخطة ولا الافتتاحيات ولا «كمّل الفوز».**

بلا مكتبات جديدة، ولا ذكاء اصطناعي، ولا خدمات خارجية، ولا ميزة لم تُطلب. لا يُضعَف اختبار. القيود السابقة باقية: لا تمرير على 390×664، والأزرار 44 أو أكبر، والرقعة لا تتحرك.

**استثناء القاعدة 4 في CLAUDE.md (ممنوع زر «قريبًا»):** بطلب المستخدم، التبويبات والأقسام غير الجاهزة تعرض مكوّنًا فارغًا يقول «قريب» (`src/ui/components/Soon.tsx`) إلى أن تستبدله الجلسة الثانية أو الثالثة. الأزرار التي توصل إليها تعمل. لا تُنشر هذه الخطوة وحدها.

كل جزء commit.

## الجزء 1: البيانات المشتركة

- IndexedDB إصدار 5: مخزن جديد واحد `practice`، مفتاحه `key`. الترقية لا تمس المخازن الموجودة.
- `PracticeRecord` في `records.ts`:

  ```ts
  PracticeRecord { key: string; kind: 'puzzle' | 'win' | 'opening'; streak: number; due: Day | null;
                   last: Day; at: string; clean: boolean; level: number | null; stage: number }
  ```

  المفاتيح: `puzzle:<رقم اللغز>` و`win:<رقم المباراة>` و`opening:<رقم الخط>`. `at` وقت آخر جواب بصيغة ISO. `level` مستوى الألغاز بعد هذا الجواب. `stage` مرحلة تعلم الافتتاحية.
- `LocalData`: `snapshot.practice`، و`savePractice(records)`، و`forgetPractice(keys)`، بحماية فشل الحفظ نفسها التي للتمارين.
- `GameRecord.opening?: string`: رقم الخط الذي بدأت منه المباراة. إكمال المباراة لا يضيّعه.
- `TrainingLog.alerts?`: `{ kind: 'missed-mate' | 'stalemate' | 'mate-threat'; n }`. و`TrainingLog.plans?`: `{ kind: string; from: number; to: number | null }`، و`to: null` خطة ما زالت مفتوحة وقت الحفظ.
- `GameMistake.chanceBefore` و`chanceAfter`، و`MISTAKES_VERSION` صار 2. يُعاد الحساب من التحليل المحفوظ بلا محرك.
- النسخة الاحتياطية إصدار 5. الإصدارات 1 إلى 4 تُسترجع عادي. الأحدث جوابًا (`at`) يغلب.
- `schedule.ts` عامة: `scheduleAfter` و`stateAt` و`withSaneClock` لأي سجل فيه `streak` و`due` و`last`.

## الجزء 2: المباراة الملغاة

- انتهت بالاستسلام ونقلاتي أنا فيها أقل من 4: «ملغاة»، في كل الأوضاع. كش المات والتعادل يُحسبان مهما قصرت.
- دالة واحدة `isVoided` في `records.ts` تحسبها من السجل، بلا حقل محفوظ. و`isCounted`: انتهت وليست ملغاة.
- لا تدخل في النقاط، ولا «باقي 10 مباريات»، ولا المهارات، ولا التحليل، ولا التمارين، ولا «أكثر أخطائك». تبقى في «مبارياتي» باسم «ملغاة»، وفي النسخة الاحتياطية.
- الاستسلام قبل النقلة الرابعة: الزر نفسه يقول «تُلغى ولا تُحسب».

## الجزء 3: «لعب حر» و«المدرب ساكت»

- «لعب حر» يختفي من الواجهة كلها. في الكود يبقى `mode: 'free'` ومساره `/play/free`.
- «المدرب ساكت» يشغّل الوضع نفسه: لا توقفات ولا أسئلة ولا خطة ولا تعليقات ولا تنبيهات، ولا يغيّر النقاط. والمراجعة بعد المباراة تبقى. اسمه في كل الشاشات، وللمباريات القديمة: «تدريب هادي».
- المفتاح يُحفظ في الاختيارات (`coachQuiet`). التدريب الذي يتكلم فيه المدرب مع أبو صالح وحده، والشاشة تقول ذلك إذا كنت مختار نورة. والهادي مع المدرب المختار.
- ناقصة من كل نوع: تظهر الاثنتان في `/train`.

## الجزء 4: المسارات والشاشات الثلاث

- مسارات جديدة، كلها بالرابط المباشر وبالتحديث: `/train` و`/puzzles` و`/puzzles/play` و`/puzzles/win` و`/openings` و`/openings/learn` و`/rated`.
- الرئيسية: «تدريب» (الأساسي) و«ألغاز» و«مصنّف». فوقها النقاط و«مبارياتي» والإعدادات، والمهارات، وتنبيه فشل الحفظ. المباراة الناقصة على زر خانتها «كمّل…» وتفتح مباشرة.
- `/train`: «مباراة تدريب» و«تعلّم الافتتاحيات»، والمدرب وقوته، ومفتاح «المدرب ساكت».
- `/puzzles`: «متدرجة» و«غلطاتي» و«كمّل الفوز». «غلطاتي» الموجودة كما هي، ومعها العدد و«حلّلها». و`/drills` يبقى يعمل.
- `/rated`: بدء المصنفة، والخصم وقوته، و«اعرف مستواي».
- لكل شاشة جديدة ملف CSS.

## الجزء 5: ملفات الاختبار المشتركة

- `fixtures.ts` و`database.ts` و`screens.ts` و`inspect.ts` تعرف المخزن والمسارات الجديدة.
- كل جلسة تضيف بلا تعديل ملف مشترك:
  - اختبارات الشاشات: `tests/e2e/puzzles/*.spec.ts` و`tests/e2e/coach/*.spec.ts`، تعمل على المقاسات كلها وحدها.
  - حالات الصور والفحص: `tests/e2e/puzzles/cases.ts` و`tests/e2e/coach/cases.ts`، يجمعها `screens.ts`.
  - اختبارات الوحدة: `tests/unit/puzzles/` و`tests/unit/coach/`. والطويلة بالمحرك الحقيقي: `tests/maia/puzzles/` و`tests/maia/coach/`.
  - أدوات القياس: `npm run tool -- puzzles/اسم` يشغّل `tools/puzzles/اسم.ts`، ومثله `coach/`.

## الجزء 6: جدول الملكية

- **`claude/puzzles` تملك:** `src/coach/puzzles/**` و`src/coach/wins/**` و`src/coach/drills/**` عدا `mistakes.ts` و`tally.ts`، و`src/ui/screens/puzzles/**` و`src/ui/screens/drills/**` و`src/ui/drills.tsx` و`src/data/puzzleBank.ts` و`src/data/drillBook.ts` و`tools/puzzles/**` و`tools/drills/**` و`NOTICE.md`، واختباراتها.
- **`claude/coach` تملك:** `src/coach/**` الباقي كله، ومعه `drills/mistakes.ts` و`drills/tally.ts`، و`src/ui/play/**` و`src/ui/screens/TrainingScreen.tsx` و`training.css`، و`src/ui/screens/openings/**` و`src/ui/screens/talk/**` وملفات Review (`ReviewFrame.tsx` و`ReviewScreen.tsx` و`ReviewTable.tsx` و`ReviewView.tsx` و`useReview.ts` و`review.css` و`review-stages.css`)، و`tools/coach/**`، واختباراتها.
- **مجمّدة على الاثنتين:** `package.json`، و`src/data/{database,localData,backup,records,modes,playerRating}.ts`، و`src/ui/App.tsx` و`src/ui/routes.ts`، و`HomeScreen.tsx` و`home.css` و`src/ui/screens/train/**` و`src/ui/screens/rated/**`، وملفات الاختبار المشتركة، و`STATUS.md` و`DESIGN.md` و`CLAUDE.md`.

تصحيح الأسماء: `NOTICE` هو `NOTICE.md`. و`src/coach/puzzles/` و`src/coach/wins/` و`src/data/puzzleBank.ts` و`tools/puzzles/` و`tools/coach/` لا توجد بعد، وتنشئها صاحبتها.

**ملفات الاختبار المشتركة:** `tests/e2e/{fixtures,database,screens,inspect,urls}.ts`، و`tests/{games,training,placement,trial,userGames}.ts`، و`tests/fixtures/**`، وملفات الإعداد (`playwright*.ts` و`vitest*.ts` و`vite.config.ts` و`tsconfig.json` و`tools/strength/vite.config.ts` و`tools/run.ts`).

**ما لم يذكره الجدول مجمّد أيضًا:** `src/engine/**` و`src/ui/components/**` و`src/ui/board/**` و`src/ui/styles/**`، وباقي `src/data` و`src/ui`. من تحتاج تغييره توقف وتسأل.

**ثلاثة ملفات تستوردها الاثنتان ولها مالك واحد،** فلا يتغير ما تصدّره:
- `src/coach/drills/schedule.ts` (puzzles): الافتتاحيات تستعمل دواله.
- `src/coach/drills/mistakes.ts` (coach): التمارين تُبنى من `GameMistake`.
- `src/ui/screens/training.css` (coach): شاشة التمرين تستعمل ترتيبه.

## الفحص

- اختبارات لكل بند، باللونين. وقاعدة إصدار 4 فيها مباريات وتمارين وتحليلات تصير 5 بلا أي ضياع.
- `check` و`check:maia` كاملين على آخر commit. إذا نجحا: commit فارغ عنوانه «القاعدة جاهزة»، ومنه تبدأ الجلستان.
- صور 390×844 و390×664 و1366×650 و2560×1310 للرئيسية و`/train` و`/puzzles` و`/rated`.
