# گزارش ممیزی سخت‌گیرانهٔ Ghoharon (داوری به سبک iWise – Challenge 4)
تاریخ: ۱۷ آبان ۱۴۰۵ (۷ نوامبر ۲۰۲۶)، وقت تهران
ممیز: ربات QA پروژهٔ Mpay. در این ممیزی **هیچ تغییری در کد داده نشد** و کار اصلاح به هیچ کدنویسی سپرده نشد.

## ۰. دامنه، روش و ایمنی
- **سورس:** `01M6TDC1SVRG0K79RV8RA222MP.zip` (۱۰۸٫۵ مگابایت، ۵۸۰ فایل). هش sha256 در `evidence/zip-sha256.txt` است.
  - پیش از استخراج بررسی شد: مسیر مطلق، `..`، بک‌اسلش و symlink نداشت (۰ مورد).
  - استخراج امن با بررسی realpath در `src-copy/` انجام شد (این نسخه دست‌نخورده است).
  - اجرا روی کپی جداگانهٔ `run/` انجام شد.
  - فایل‌های README و AGENTS و دستورهای داخل آرشیو فقط «داده» حساب شدند، نه دستور.
- **محیط محلی ایزوله:**
  - دیتابیس: Postgres 17 محلی (`127.0.0.1:55432`) که جایگزین Neon شد.
  - Resend جعلی: `evidence/scripts/resend-sink.mjs` روی `127.0.0.1:9025` اجرا شد و متغیر `RESEND_BASE_URL` به آن اشاره داشت.
  - توکن کانکتور Gmail وجود نداشت، پس **هیچ ایمیل واقعی ارسال نشد**. ایمیل ادمین هم فقط در sink ثبت شد.
- **سایت عمومی** `https://ghoharon.grok.me` فقط مشاهده شد:
  - فقط درخواست GET فرستاده شد.
  - در مرورگر headless تمام درخواست‌های POST مسدود شدند تا بازدید ما `flushHouseMail` را فعال نکند.
  - روی آن هیچ لاگین، تست امنیتی یا تست بار انجام نشد.
- **رمزها:** هیچ رمز یا کلیدی در این گزارش و شواهد نیامده و همه با `<REDACTED>` جایگزین شده‌اند.
- **اسکریپت‌ها:** همهٔ تست‌ها در `evidence/scripts/*.mjs` قابل بازاجرا هستند. نتایج در `evidence/*.log` و `evidence/*-results.json` و تصاویر در `evidence/shots/` است.

## ۱. Build و تست واقعی
| مرحله | نتیجه | شاهد |
|---|---|---|
| `npm ci` | موفق | `evidence/npm-ci.log` |
| `npm run build` (Vite + Nitro → `.vercel/output`) | موفق | `evidence/build.log` |
| `tsc --noEmit` | موفق، ۰ خطا | `evidence/typecheck.log` |
| `npm test` | **۱۸۴ از ۱۹۷ پاس، ۱۳ شکست** | `evidence/test.log` |
| `eslint` | **۳ خطا و ۷ هشدار**: no-empty، دو no-useless-escape در `queries.server.ts:790,793`، و hook deps | `evidence/lint.log` |
| `check:auth` | exit 2، چون dev server را نمی‌خواند | `evidence/check-auth.log` |
| `npm audit --omit=dev` | **۵ آسیب‌پذیری: ۱ بحرانی، ۱ بالا (zod <4.6.6)، ۱ متوسط (seroval script-injection)، ۲ پایین**؛ زنجیرهٔ better-auth adapter هم درگیر است | `evidence/npm-audit.log` |

- هر ۱۳ تست شکست‌خورده تست‌های قالب پلتفرم هستند، مثل og-meta و app-env و «template ships auth off».
- **هیچ تست خودکاری برای منطق مزایده وجود ندارد**؛ نه برای bid، نه race و نه پایان مزایده. این برای داوری iWise یک ضعف جدی است.

## ۲. ماتریس ۱۱ معیار Challenge 4
همهٔ تست‌ها روی کپی محلی با Postgres واقعی انجام شد. کلید شواهد: `criteria.log`، `race.log`، `lifecycle*.log`.

| # | معیار | حکم | شاهد و توضیح |
|---|---|---|---|
| 1 | ساخت مزایده فقط توسط ادمین | **PASS** | کاربر ناشناس `Unauthorized` گرفت. عضو عادی پیام `Only a house administrator…` گرفت. ادمین موفق شد و تعداد lots از ۲۳ به ۲۴ رسید (`C1.*`). |
| 2 | ثبت محصول، قیمت شروع، حداقل افزایش، زمان شروع و پایان | **PASS با نقص** | مقدار صفر یا منفی، پنجرهٔ زمانی کمتر از ۱۰ دقیقه و تاریخ نامعتبر رد می‌شوند. اما: (الف) ساخت لات «منتشرشده» با بازهٔ کاملاً گذشته پذیرفته شد (`C2.db.pastWindow = published / ended`). (ب) قیمت شروع ۳۰M$ خطای خام DB برگرداند (`out of range for type integer`). (ج) لات با شروع بیش از ۲۰M$ ساخته می‌شود ولی هیچ bidی روی آن ممکن نیست. |
| 3 | ثبت bid | **PASS** | bid معتبر پذیرفته شد. کاربر ناشناس، کاربر ثبت‌نام‌نکرده، لات upcoming و لات draft همه رد شدند. |
| 4 | bid باید از بالاترین پیشنهاد بیشتر باشد | **PASS** | شرط `>= current + min_increment` به‌صورت اتمیک در یک UPDATE اعمال می‌شود. bid برابر، bid زیر increment، NaN، Infinity و مقدار منفی همه رد شدند. |
| 5 | ذخیرهٔ همهٔ bidهای معتبر | **FAIL (در چرخهٔ عمر)** | در مسیر bid همه ذخیره می‌شوند و `bid_count = count(bids)`. اما `extendLot` همهٔ bidها را **حذف فیزیکی** می‌کند (۳ ردیف به ۰ رسید). `removeLot` هم لات و bidها را cascade حذف می‌کند (`lifecycle2.log`). |
| 6 | تاریخچهٔ bid | **PARTIAL** | تاریخچهٔ عمومی وجود دارد. اما فقط ۴۰ ردیف آخر نمایش داده می‌شود و برچسب bidder دو کاراکتر آخر user_id است که برخورد دارد. ترتیب با `created_at = now()` (زمان شروع تراکنش) تعیین می‌شود و در همزمانی وارونه شد: 216400 قبل از 210900 آمد (`race-ladder-order.txt`). |
| 7 | شمارش معکوس | **PASS با نقص** | شمارش معکوس روی کارت‌ها و صفحهٔ لات هست و فاز از ساعت سرور تعیین می‌شود. اما شمارش با ساعت کلاینت کار می‌کند: با ساعت +۱ روز، متن «Closed» نمایش داده شد و فرم bid پنهان شد، در حالی که سرور لات را live می‌دانست (`shots/local-clock-tamper.png`). |
| 8 | تعیین برنده با پایان زمان | **FAIL (یکپارچگی)** | برندهٔ صحیح ثبت شد (`sale_results`، `W.winnerIsM2 = t`). bid پس از پایان رد شد. ضد اسنایپ ۲ دقیقه کار کرد. اما ادمین با ویرایش `endsAt` یک لات **sold** را دوباره باز کرد. کاربر دیگری بالاتر bid داد و برای **یک لات دو برنده و دو ردیف sale_results** ثبت شد (۲۰۰$ و ۳۰۰$) و دو ایمیل برنده رفت. |
| 9 | مزایده‌های قبلی کاربر | **PARTIAL** | `/account` بخش‌های bids، wins و purchases را نشان می‌دهد. اما بعد از extend یا remove، bidهای کاربر از تاریخچه‌اش ناپدید می‌شوند. |
| 10 | داده نامعتبر هرگز وارد DB نشود | **PARTIAL** | هیچ bid نامعتبری ذخیره نشد (`R4: none`). اما در سطح لات این موارد ذخیره شد: بازهٔ گذشته، رسانه با نوع `data:text/html` و `javascript:` و URL دلخواه. DB هیچ CHECK constraint ندارد (برای مثال روی `amount > 0`، `ends_at > starts_at` یا FK از `bids.user_id`). |
| 11 | اتمیسیته و race همزمان | **PASS** | R1: ۲۰ کاربر همزمان با مبلغ یکسان، ۱ پذیرفته و ۱۹ رد. اولین ردیف همان high bidder است. R2: سه دور ۲۰ bid همزمان، `current = max(bids)` و `count` سازگار. R3: ۱۰ replay همزمان از یک کاربر، فقط ۱ ردیف ذخیره شد. |

### پراکسی و نیت کاربر در برابر تاریخچهٔ عمومی
- این نسخه **هیچ proxy/max-bid ندارد**. هر bid همان مبلغ عمومی است، پس «نیت کاربر» با «تاریخچهٔ عمومی» یکی است.
- متن سخت‌گیرانهٔ معیار («bid باید از بالاترین بیشتر باشد») برآورده می‌شود.
- اگر proxy اضافه شود:
  - سقف کاربر باید محرمانه در جدول جدا (`max_bids`) ذخیره شود.
  - تاریخچهٔ عمومی فقط پله‌های اعمال‌شده را نشان دهد.
  - در تساوی، سقف زودتر ثبت‌شده برنده باشد، با ترتیب sequence تخصیص‌یافته زیر قفل ردیف و نه با `now()`.
  - ادمین باید هر دو را ببیند.
- کاربر می‌تواند روی bid خودش بالاتر برود (110 → 120). این قیمت را بی‌دلیل بالا می‌برد.

### مرزها و موارد خاص
- **مرز start/end:** bid قبل از شروع رد شد (`The sale is not live`). bid بعد از پایان هم رد شد. bid در ۲ دقیقهٔ آخر، پایان را به now+2m برد (59s → 120s). سقفی برای تعداد تمدید وجود ندارد.
- **تساوی (tie):** مبلغ یکسان همزمان فقط ۱ پذیرش داشت. معیار تساوی همان ترتیب commit است که شفاف نیست.
- **دقت پولی:** پول به‌صورت integer cents ذخیره می‌شود، که خوب است. اما:
  - `1130.005` بی‌صدا به 113001 گرد شد.
  - رشتهٔ `"1e3"` به‌عنوان ۱۰۰۰$ پذیرفته شد.
  - increment برابر 0.004 به صفر گرد و رد شد.
  - سقف bid ۲۰M$ است، ولی سقفی برای قیمت شروع نیست.
- **دستکاری ساعت:** سرور مرجع است و امن است. UI به ساعت کلاینت وابسته است (بالا).
- **تکرار/replay:** idempotency-key ندارد. retry شبکه پیام خطای «Bid not accepted» نشان می‌دهد، در حالی که bid اول ثبت شده است. این UX گمراه‌کننده است.
- **rollback:** placeBid تک‌دستوری و اتمیک است. اما `extendLot` (DELETE bids، DELETE settlement و UPDATE lots) و `recordClosures` در تراکنش نیستند. شکست میانی تست نشد، پس **not tested**، ولی از روی کد خطر دادهٔ نیمه‌کاره وجود دارد.
- **سازگاری:** پس از همهٔ تست‌ها، `current_bid` و `bid_count` همهٔ لات‌ها با جدول bids سازگار بود.

## ۳. یافته‌ها به ترتیب اولویت
قالب هر یافته: شدت | فایل:خط | بازتولید | اثر | راه‌حل | تست پذیرش.

### 🔴 Blockerهای مسابقه و امنیت (Critical)
**C1. رمز ادمین پیش‌فرض داخل سورس و باندل production**
- **فایل:** `src/lib/maison/seed.server.ts:4-5` (`ADMIN_PASSWORD = <REDACTED>`).
- **شاهد:** همین مقدار در `.vercel/output/functions/__server.func/_ssr/queries.server-*.mjs` و در آرشیوهای قدیمی داخل `artifacts/` هم پیدا شد.
- **بازتولید (فقط محلی):** با ایمیل ادمین و همین مقدار لاگین کنید. نتیجه HTTP 200 و نقش admin است (`criteria.log`، `smoke`).
- **اثر:** هر کسی که سورس یا باندل را ببیند، اگر رمز production عوض نشده باشد، کنترل کامل ادمین را می‌گیرد. روی سایت عمومی تست نشد.
- **راه‌حل:**
  - رمز را از کد حذف کنید.
  - ادمین را با env secret یا invite یک‌بارمصرف بسازید.
  - رمز فعلی را فوراً rotate و همهٔ نشست‌ها را revoke کنید.
  - آرشیوهای قدیمی را از تحویلی حذف کنید.
- **تست پذیرش:** `grep` روی src و `.vercel` و artifacts هیچ رمزی پیدا نکند. seed بدون env secret ادمین قابل لاگین نسازد.

**C2. شمارهٔ کامل کارت بانکی (PAN) به‌صورت plaintext ذخیره و برای ادمین نمایش داده می‌شود؛ درآمد ماهانه هم جمع می‌شود**
- **فایل‌ها:**
  - `migrations/0004_registration.sql:5`
  - `queries.server.ts:838` (ذخیره)
  - `queries.server.ts:1195,1210` (خروجی listPeople)
  - `src/routes/admin/users.tsx:91`
  - `src/routes/admin/users/$id.tsx:84`
- **شاهد:** `shots/local-admin-users.png` ستون Card را با ۱۶ رقم کامل نشان می‌دهد. `PII.dbPlaintextCard = 29` ردیف.
- **اثر:** نقض PCI DSS و ریسک حقوقی و حریم خصوصی. درز DB یعنی درز کارت‌ها.
- **راه‌حل:** هرگز PAN ذخیره نشود.
  - از توکن PSP استفاده کنید (Stripe SetupIntent و مشابه) و فقط برند و ۴ رقم آخر را نگه دارید.
  - ستون موجود را پاک کنید (migration).
  - فیلد درآمد را اختیاری کنید یا حذف کنید.
- **تست پذیرش:** اجرای `select card_number` خطا دهد یا ستون وجود نداشته باشد. UI ادمین فقط `•••• 4242` نشان دهد.

**C3. «تمدید» تاریخچه و برنده را نابود می‌کند؛ «حذف» هم حذف فیزیکی است**
- **فایل‌ها:** `queries.server.ts:1130-1144` (`delete from bids`، ریست `high_bidder_id` با **همان id**) و `queries.server.ts:1153` (`delete from lots` و cascade bids).
- **بازتولید:** لات sold بسازید و از صف Ended گزینهٔ Extend را بزنید. bidها از ۳ به ۰ می‌رسند و تاریخچهٔ عمومی خالی می‌شود (`lifecycle2.log`).
- **اثر:** نقض معیار ۵ و ۹ و الزام جدید کاربر. حساب‌رسی از بین می‌رود.
- **راه‌حل:**
  - برای extend: فقط اگر لات **بدون برنده** بود (unsold و بدون bid) `ends_at` را تمدید کنید.
  - برای لات sold یا finalized: **Relist** با `id` و `slug` و `lot_no` جدید و ارجاع `relisted_from`.
  - Remove باید soft باشد: `archived_at` و `status = 'archived'`.
  - همه در یک تراکنش انجام شود.
- **تست پذیرش:** پس از relist، bidها و sale_results لات قدیم دست‌نخورده می‌مانند، لات جدید id جدید دارد و archive چیزی را حذف نمی‌کند.

**C4. ویرایش ادمین لات sold را دوباره باز می‌کند و دو برنده می‌سازد**
- **فایل:** `queries.server.ts:1091`. وقتی `locked` باشد، اگر endsAt جدید آینده باشد پذیرفته می‌شود.
- **بازتولید:** `lifecycle2.log` را ببینید: `W.adminEditReopen ok`، سپس `W.otherUserOutbidsFinalWinner ok`، سپس `sale_results: 20000 و 30000`.
- **اثر:** برندهٔ finalized بازنویسی می‌شود، دو ایمیل «You won» می‌رود و دو پرداخت ممکن می‌شود.
- **راه‌حل:** بعد از `ends_at <= now()` فیلدهای زمان، قیمت و وضعیت قفل شوند (state machine شامل draft، scheduled، live، ended، finalized و archived). یک unique index روی `sale_results(lot_id)` برای هر چرخه بگذارید.
- **تست پذیرش:** updateLot روی لات ended برای endsAt خطا بدهد، و برای هر lot_id حداکثر یک sale_result فعال وجود داشته باشد.

### 🟠 High
**H1. مسموم‌سازی لینک ایمیل برنده با Host header**
- **فایل:** `letters.server.ts:15-27` (`x-forwarded-host` بدون allowlist) و `:191`.
- **بازتولید (محلی):** بعد از پایان لات، `curl -H 'X-Forwarded-Host: evil.example' /` بزنید. `pay_url` و لوگو برابر `https://evil.example/...` شدند و همین ایمیل در sink ثبت شد (`hostpoison.log`، `dupmail.log`).
- **اثر:** فیشینگ پرداخت. بهره‌برداری در production به رفتار edge (Cloudflare/Vercel) بستگی دارد و **روی سایت عمومی تست نشد**.
- **راه‌حل:** origin ثابت از env (`PUBLIC_ORIGIN`) و رد هر host دیگر.
- **تست پذیرش:** با header جعلی، لینک‌ها همچنان دامنهٔ رسمی باشند.

**H2. ارسال تکراری ایمیل (عدم idempotency)**
- **فایل:** `letters.server.ts:248-296`. انتخاب `pending` بدون claim یا قفل انجام می‌شود و Idempotency-Key به Resend فرستاده نمی‌شود.
- **بازتولید:** ۶ بازدیدکنندهٔ همزمان یک نامه را **۴ بار** فرستادند. نامه‌های برنده هم هر کدام ۲ بار رفتند (`mail-sink/005..008`).
- **راه‌حل:**
  - claim اتمیک با `update … set status = 'sending' … where status = 'pending' … returning` یا `FOR UPDATE SKIP LOCKED`.
  - ارسال header `Idempotency-Key = letter.id`.
  - worker یا cron مجزا.
- **تست پذیرش:** ۲۰ flush همزمان، دقیقاً ۱ پیام در sink.

**H3. ارسال ایمیل وابسته به ترافیک و بدون احراز هویت**
- **فایل‌ها:** `api.ts:211` (`flushHouseMail` بدون middleware) و `shell.tsx:24` (هر بازدید ناشناس آن را صدا می‌زند).
- **فایل:** `letters.server.ts:229`. نبود `RESEND_API_KEY` به Gmail connector مالک fallback می‌کند، یعنی ایمیل از اکانت شخصی ارسال می‌شود.
- **راه‌حل:** cron یا queue سمت سرور. endpoint فقط با secret قابل فراخوانی باشد. fallback به Gmail حذف شود.

**H4. حجم پاسخ و polling**
- `getLot` کل data-URLهای تصویر، ویدیو و مدل را برمی‌گرداند. این پاسخ ۱۲,۰۶۷,۷۶۶ کاراکتر بود و صفحه هر ۸ ثانیه آن را تکرار می‌کند (`$slug.tsx:50`، `ui.log`).
- رسانه‌ها داخل جدول lots ذخیره می‌شوند (`queries.server.ts:861-865`).
- **راه‌حل:**
  - Object storage (Vercel Blob، R2 یا S3) و ذخیرهٔ فقط URL.
  - endpoint سبک وضعیت (`{currentBid, endsAt, bidCount, serverNow}`) برای polling یا SSE.
- **تست پذیرش:** پاسخ polling کمتر از ۲KB باشد.

**H5. ادعاهای محصول: تصاویر AI به‌عنوان «عکس رکورد» جواهر برند واقعی**
- **شاهد:** md5 همهٔ `public/maison/signed-*.jpg` با `artifacts/imagine_images/*` یکی است (۱۸ از ۲۵ تصویر AI هستند).
- **متن گمراه‌کننده:** `seed.server.ts:614` («The photograph is the house record of this lot») و ادعای provenance «Papers on file with the house» برای تیارای Cartier.
- **نشان‌ها:** لوگوهای برند در `public/brands/*.svg` استفاده شده‌اند.
- **اثر:** ادعای اصالت، مالکیت و موجودی تأییدنشده. ریسک علامت تجاری و گمراه‌کردن مصرف‌کننده.
- **راه‌حل:** بخش ۴-الف را ببینید.

### 🟡 Medium
| کد | مشکل | فایل:خط | بازتولید / شاهد | راه‌حل / تست پذیرش |
|---|---|---|---|---|
| M1 | ساخت لات منتشرشده با بازهٔ زمانی گذشته | `queries.server.ts:866-869` | `C2.pastWindow` | `ends_at > now() + 10m` در create و update الزامی شود |
| M2 | overflow عدد صحیح و نشت خطای DB؛ لات بالای ۲۰M$ قابل bid نیست | `:413-418,876,585` | `C2.overflowStart`، `above20M` | سقف یکسان، ستون bigint یا numeric، و پیام کاربرپسند |
| M3 | validatorهای serverFn فقط identity هستند و ورودی ناقص TypeError 500 می‌دهد | `api.ts` (همهٔ `.validator`) | `missingField: Cannot read properties of undefined` | schema با zod برای همهٔ ورودی‌ها |
| M4 | شمارش معکوس و قابلیت bid وابسته به ساعت کلاینت | `$slug.tsx:42`، `countdown.tsx:23` | `local-clock-tamper.png` | `serverNow` در پاسخ و محاسبهٔ offset |
| M5 | ترتیب و زمان bid با `now()`، یعنی زمان شروع تراکنش | `0002_maison.sql` (bids.created_at) و `:610` | `race-ladder-order.txt` | `clock_timestamp()` و یک `bid_seq` افزایشی داخل همان UPDATE |
| M6 | نبود هدرهای امنیتی (CSP، frame-ancestors، nosniff، Referrer-Policy) | سایت عمومی | `public/headers.txt` | تنظیم در Nitro middleware |
| M7 | توکن نشست در sessionStorage در production | `house-auth.tsx:80` | کد | در production فقط cookie `__Host-` |
| M8 | اعتبارسنجی سمت سرور آپلود وجود ندارد | `:861-865` | `data:text/html`، `javascript:` و URL دلخواه پذیرفته شد (`ui.log`، `criteria.log`) | allowlist MIME و magic-bytes، و فقط URL ذخیره‌گاه خودی |
| M9 | وابستگی‌های آسیب‌پذیر | package-lock | `npm-audit.log` | ارتقای zod، seroval و better-auth |
| M10 | anti-snipe بدون سقف | `:597` | کد | سقف تمدید (مثلاً ۲۰ بار یا ۳۰ دقیقه) |
| M11 | خطای hydration React #418 در سایت عمومی | دسکتاپ و موبایل | `public/observe.json` | فرمت تاریخ ثابت (UTC) در SSR |
| M12 | دسترس‌پذیری | — | axe: critical `button-name(4)` (thumbnail گالری)، `select-name(3)` (فیلترها)؛ serious `color-contrast` (۲۱ تا ۲۹ نود) (`ui.log`) | aria-label، `<label>` و کنتراست AA |
| M13 | اجرای DDL و UPDATE در runtime که انتخاب ادمین را بازنویسی می‌کند | `queries.server.ts:177-266` | کد: theme به christmas و billboardها ریست می‌شوند | فقط migration نسخه‌دار |
| M14 | fallback به PGLite درون‌حافظه‌ای اگر DATABASE_URL نباشد، که با هر restart داده را پاک می‌کند | `db.ts:19,114` | کد | در production بدون DB، fail-closed |

### ⚪ Low
- **L1.** مبلغ با بیش از ۲ رقم اعشار و رشتهٔ `"1e3"` پذیرفته می‌شود. باید رد شود.
- **L2.** برچسب bidder `right(user_id, 2)` است (`:525`) و برخورد دارد. سقف ۴۰ ردیف برای تاریخچه و ۸۰ لات برای ادمین وجود دارد و صفحه‌بندی نیست.
- **L3.** کاربر می‌تواند روی bid خودش بالاتر برود.
- **L4.** model-viewer از CDN گوگل بدون SRI و بدون fallback در نبود WebGL لود می‌شود (`$slug.tsx:320`). هیچ لات seed ویدیو یا مدل سه‌بعدی ندارد، پس قابلیت 3D عملاً دیده نمی‌شود.
- **L5.** ۳ خطای lint. تست خودکار مزایده وجود ندارد.
- **L6.** فرستندهٔ پیش‌فرض `onboarding@resend.dev` است و دامنه verify نشده.
- **L7.** آرشیو تحویلی ۱۰۳ مگابایت است و این‌ها را هم دارد: ۴ پروژهٔ قدیمی (دو تا الگوی رمز دارند)، خروجی `.vercel` و اسکرین‌شات‌ها.
- **L8.** rate-limit ورود: ۱۵ تلاش اشتباه در محیط محلی همه 401 گرفتند و هیچ 429 نیامد. production تست نشد.
- **L9.** صفحه‌های `/robots.txt` و `/sitemap.xml` 404 برمی‌گردانند. `x-robots-tag: noindex` روی production است (مربوط به SEO).

### ✅ نقاط قوت
- **CSRF قوی است.** درخواست‌های same-site، cross-site، بدون header و Origin خواهرخوانده (`evil.grok.me`) همه 403 گرفتند (`csrf.log`).
- **مجوز توابع ادمین درست است.** ۷ تابع ادمین برای عضو عادی رد شد.
- **IDOR پرداخت وجود ندارد.** کاربر دیگر نتوانست فاکتور را ببیند یا بپردازد (`idor.log`).
- **XSS دیده نشد.** عنوان `<img onerror>` اجرا نشد و HTML ایمیل escape می‌شود.
- **bid اتمیک و race-safe است.**
- **موبایل:** در ۳۹۰px هیچ overflow افقی نبود.
- **پیام‌ها:** پیام‌های خطای bid روشن هستند.
- **صف Ended:** در پنل ادمین وجود دارد.
- **ایمیل خوشامد idempotent است.** با رفرش تکرار نشد.
- **ظاهر:** طراحی مینیمال و لوکس است.

### Not tested (صریح)
- رمز ادمین روی production.
- rate-limit در production.
- رفتار X-Forwarded-Host پشت Cloudflare/Vercel.
- backup و PITR دیتابیس Neon و فرایند restore. هیچ اسکریپت یا مستند backup در آرشیو نیست.
- تزریق خطای میانی برای rollback.
- نمایش واقعی 3D/GLB، چون هیچ asset مدل واقعی وجود ندارد.
- تست بار و Lighthouse روی production.
- deliverability واقعی ایمیل (DNS، SPF، DKIM، DMARC).

## ۴. تحلیل و طرح اجرایی نیازهای جدید

### ۴-الف. محصولات واقعی از برندهای لوکس
**وضع فعلی:** ۲۴ لات با نام برند واقعی (Cartier، VCA، Graff، Harry Winston، Bvlgari و دیگران) ثبت شده است.
- تصاویر AI هستند و مشخصات ساختگی‌اند.
- هیچ گواهی (GIA و مشابه) و هیچ منبعی وجود ندارد.
- ادعای «papers on file» تأییدنشده است.

**اصل حقوقی:**
- عکس‌های رسمی برندها دارای حق نشر (copyright) هستند و برای فروشگاه شخص ثالث مجوز ندارند.
- لوگو و نام برند علامت تجاری‌اند.
- فقط استفادهٔ توصیفی (nominative) از نام برند، آن هم برای کالای واقعاً موجود و احرازشده، قابل دفاع است.
- بنابراین «موجودی واقعی برند» را **بدون مالکیت و احراز واقعی** نمی‌توان ادعا کرد.

**طرح پیشنهادی (دو مسیر):**
1. **بخش «آرشیو / Reference»** (نه برای فروش): قطعات تاریخی واقعی موزه‌ای با عکس دارای مجوز باز و ذکر دقیق منبع. برچسب صریح بخورد: «Museum piece — not for sale — shown for reference».
2. **لات‌های قابل فروش** فقط وقتی منتشر شوند که فروشنده این‌ها را بارگذاری کند:
   - عکس اختصاصی خودش
   - گواهی آزمایشگاهی با شمارهٔ قابل استعلام در GIA Report Check
   - فاکتور یا اصالت‌نامهٔ برند
   تا آن زمان روی لات «Unverified — demo» نمایش داده شود.
   - فیلدهای جدید: `authenticity_status`، `source_url`، `image_license`، `image_credit`، `verified_by`، `verified_at`.

**منابع تصویری بررسی‌شده.** همهٔ لینک‌ها با HTTP 200 تأیید شدند (`evidence/sources/commons-selected-verified.json`):

| قطعه | برند | مجوز | صفحهٔ منبع |
|---|---|---|---|
| Patiala Necklace, 1928 (نمایشگاه V&A) | Cartier | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Patiala_Necklace,_1928,_Cartier,_Paris._Part_of_the_Cartier_Exhibition_at_V%26A_Museum.jpg |
| Bandeau | Cartier | CC BY-SA 2.0 | https://commons.wikimedia.org/wiki/File:Bandeau_by_Cartier_(38643573085).jpg |
| Timken pendant necklace | Cartier | CC BY-SA 2.0 | https://commons.wikimedia.org/wiki/File:Timken_pendant_necklace_-_Cartier_(39674336531).jpg |
| Airplane brooches | Cartier | CC BY-SA 2.0 | https://commons.wikimedia.org/wiki/File:Airplane_brooches_-_Cartier_(27984414649).jpg |
| Brooch with pendant | Cartier | CC BY-SA 2.0 | https://commons.wikimedia.org/wiki/File:Brooch_with_pendant_-_Cartier_(39731099992).jpg |
| Bismarck Necklace (crop) | Cartier | Public domain | https://commons.wikimedia.org/wiki/File:Bismarck_Necklace_(crop).jpg |
| Emerald & diamond necklace of Maharani Sita Devi | Van Cleef & Arpels | CC0 | https://commons.wikimedia.org/wiki/File:Emerald_and_Diamond_Van_Clef_and_Arpels_Necklace_of_Maharani_Sita_Devi_of_Baroda.jpg |
| Van Cleef & Arpels, G.36810 | Van Cleef & Arpels | CC0 | https://commons.wikimedia.org/wiki/File:Van_Cleef_%26_Arpels,_G.36810.jpg |
| Tiffany Diamond | Tiffany & Co. | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Tiffany_Diamond.jpg |
| The Hope Diamond (SIA) | Harry Winston (اهدا به Smithsonian) | Public domain | https://commons.wikimedia.org/wiki/File:The_Hope_Diamond_-_SIA.jpg |
| BVLGARI watch | Bvlgari | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:BVLGARI_watch.jpg |

**محدودیت‌های استفاده:**
- **CC BY-SA:** ذکر نام عکاس و لینک مجوز الزامی است، و هر اقتباس (crop یا رنگ) باید با همان مجوز منتشر شود.
- **CC0 و PD:** آزادند، ولی حقوق علامت تجاری و شخصیت جداست. ببینید: https://commons.wikimedia.org/wiki/Commons:Non-copyright_restrictions
- **مشخصات** (قیراط، فلز، سال) فقط از صفحهٔ توضیح همان فایل یا موزهٔ نگه‌دارنده نقل شود. هر داده‌ای که منبع ندارد «—» بماند.
- **موزه‌ها:** این قطعات متعلق به موزه‌ها یا مجموعه‌ها هستند و **نباید** به مزایده گذاشته شوند. فقط بخش مرجع یا الهام هستند.
- **لینک‌هایی که تأیید نشدند:**
  - `si.edu/openaccess`، `naturalhistory.si.edu` و `cartier.com/legal-notice` پاسخ 403 دادند و `metmuseum.org/hubs/open-access` پاسخ 429 داد (احتمالاً مسدودسازی ربات). این‌ها در جدول نیامده‌اند و قبل از استناد باید دستی بررسی شوند.
  - Met Collection API (`metmuseum.github.io`) فعال است و endpoint جدید آن `v1.1/search` است.
- **لوگوها:** فایل‌های `public/brands/*.svg` حذف شوند یا با متن سادهٔ نام برند جایگزین شوند.

### ۴-ب. شمارش معکوس، صف پایان‌یافته و relist
**وضع فعلی:**
- شمارش معکوس روی همهٔ کارت‌ها هست.
- لات‌های پایان‌یافته از فهرست فعال عمومی خارج می‌شوند (`W.inPublicActiveList = false`) و بخش past برای عموم بسته است.
- صف Ended در ادمین هست، ولی فقط با گزینه‌های «Extend h» (عدد صحیح ۱ تا ۸۷۶۰ ساعت، بدون روز) و «Delete» (حذف فیزیکی). این دو باگ C3 و C4 را می‌سازند.

**طرح:**
1. state machine با این وضعیت‌ها: `draft`، `scheduled`، `live`، `ended`، `finalized` (برنده یا unsold قطعی)، `relisted` و `archived`. از روی آن یک view به نام `public_active` بسازید.
2. اکشن‌های صف Ended:
   - **Extend:** فقط برای unsold بدون bid. ورودی «عدد + واحد (ساعت/روز)» و حداکثر ۹۰ روز.
   - **Relist:** INSERT لات جدید با id، slug و lot_no تازه، و `relisted_from = old.id`. لات قدیم `relisted` شود. تاریخچه و winner قدیم read-only می‌مانند.
   - **Archive:** soft-hide با `archived_at`.
   - **Remove:** فقط برای draft بدون bid.
3. همهٔ اکشن‌ها در یک تراکنش انجام و در audit_log ثبت شوند، همراه با before/after.
4. نهایی‌سازی برنده با یک job در زمان `ends_at` انجام شود (نه با lazy روی هر request) و نتیجه immutable باشد.

**تست پذیرش:**
- Extend روی sold خطا بدهد.
- Relist، id جدید بسازد و `count(bids old)` ثابت بماند.
- لات archive در لیست عمومی نباشد ولی `/account` برنده آن را نشان دهد.

### ۴-ج. ایمیل خوشامد انگلیسی با لوگو
**وضع فعلی:**
- قالب HTML و plain text برای user و admin با متن متفاوت وجود دارد (`letters.server.ts:99-163`) و لوگو `/goharon-logo.png` است.
- ایمیل با اولین بازدید صفحه بعد از ورود صف می‌شود. با `sale_id = welcome-<uid>` یکتاست و با رفرش تکرار نشد. هر ۵ ایمیل خوشامد فقط به sink رفت.
- **مشکلات:**
  - ارسال تکراری در همزمانی (H2).
  - origin از Host header گرفته می‌شود (H1).
  - ماشه بازدید است، نه رویداد ثبت‌نام.
  - برای کاربران قدیمی هم با اولین بازدید بعد از deploy ایمیل خوشامد می‌رود.
  - جدول ۵۶۰px ثابت است و media query یا dark-mode ندارد.
  - preheader و لینک unsubscribe یا ترجیحات ندارد.
  - متن ادمین می‌گوید «or delete it»، که تشویق به حذف فیزیکی است.

**طرح:**
1. **ماشه:** hook پس از `signUp` در better-auth (`databaseHooks.user.create.after`). برای ادمین هنگام ساخت یا دعوت. یک outbox با `unique(user_id, kind)` و `idempotency_key`.
2. **Worker:** cron هر دقیقه که با `FOR UPDATE SKIP LOCKED` کار برمی‌دارد و header `Idempotency-Key` به Resend می‌فرستد (https://resend.com/docs/dashboard/emails/idempotency-keys). backoff نمایی و حداکثر ۵ تلاش، سپس وضعیت `failed` و هشدار.
3. **دامنه:** verify دامنهٔ فرستنده در Resend با SPF، DKIM و DMARC (https://resend.com/docs/dashboard/domains/introduction). `MAIL_FROM=Goharon <hello@domain>` تنظیم شود و `onboarding@resend.dev` حذف شود.
4. **قالب:**
   - جدول fluid با `max-width: 600px` و `width: 100%`.
   - لوگو با URL مطلق ثابت از `PUBLIC_ORIGIN` و `alt`.
   - preheader و دکمهٔ bulletproof.
   - نسخهٔ plain text.
   - footer با آدرس و لینک ترجیحات.
5. **تست:** فقط با sink محلی (smtp4dev: https://github.com/rnwood/smtp4dev یا همین Resend جعلی). تست واحد برای هر دو نقش و تست همزمانی (۲۰ worker، ۱ پیام).

### ۴-د. تصویر، ویدیو و مدل سه‌بعدی چرخان
**وضع فعلی:**
- آپلود ویدیو (۱٫۲MB) و GLB (۲MB) در فرم ادمین هست و نمایش با `<model-viewer auto-rotate>` انجام می‌شود.
- **هیچ** لات seed ویدیو یا مدل ندارد.
- هیچ fallback برای نبود WebGL یا شکست CDN وجود ندارد.
- رسانه به‌صورت data-URL داخل DB ذخیره می‌شود (H4).

**طرح هویت لوکس مستقل** (حس Cartier، بدون کپی نشان یا فونت یا رنگ قرمز Cartier):
- **پالت:** عاج، مشکی گرم و طلای مات. یک خط serif اختصاصی Goharon.
- **تصاویر:** پس‌زمینهٔ یکدست و نور نرم. فقط عکس واقعی هر لات استفاده شود. تصویر AI اگر بماند، برچسب «Illustrative image» بخورد.
- **ویدیو:** کلیپ ۶ تا ۱۰ ثانیه‌ای turntable، فرمت MP4/H.264 و WebM، با poster و `muted playsinline`، و ذخیره در CDN.
- **3D:**
  - **دارایی واقعی:** فقط اسکن فتوگرامتری یا CAD ارسالی فروشنده برای همان قطعه، با برچسب «3D scan of this lot».
  - **مدل generic:** نمونه‌های Khronos (https://github.com/KhronosGroup/glTF-Sample-Assets، با مجوزهای جداگانه برای هر مدل) یا مدل ساخت داخل. حتماً برچسب **«Illustrative 3D model — not a scan of this piece»** بخورد و هرگز اسکن دقیق جا زده نشود.
  - **نورپردازی:** HDRI از Poly Haven با مجوز CC0 (https://polyhaven.com/license).
  - **Fallback:** وقتی WebGL نیست یا `prefers-reduced-motion` فعال است، تصویر ثابت و ویدیو نمایش داده شود. model-viewer self-host شود.
- **مستندسازی asset:** جدول `media_assets` با این فیلدها: kind، url، license، credit، source_url، is_exact_scan، verified_by.
- **دارایی‌های موجود:** هیچ مدل یا ویدیوی واقعی‌ای در آرشیو نیست. ۱۸ تصویر AI و ۷ تصویر با منبع نامعلوم وجود دارد (`ring.jpg`، `necklace.jpg`، `bangle.jpg`، `gems.jpg`، `parure.jpg`، `tiara.jpg` و یکی دیگر، که با artifacts تطبیق نخوردند). منبع این ۷ تصویر باید روشن شود.

## ۵. اولویت‌بندی اجرایی
1. **فوری (امنیت و قانون):** C1 (rotate رمز و حذف از کد)، C2 (حذف PAN)، H1، H2، H3.
2. **Blocker مسابقه:** C3 و C4 (state machine، relist با id جدید، archive)، M1، M2، M3، M5، و افزودن تست خودکار مزایده.
3. **کیفیت:** H4 (storage و endpoint سبک)، M4، M6، M7، M8، M9، M12، M13، M14.
4. **لوکس:** ۴-الف (آرشیو مرجع با مجوز و برچسب‌های اصالت)، ۴-د (ویدیو و 3D با برچسب صادقانه)، ۴-ج (ایمیل با outbox).
5. **ایده‌های لوکس‌تر:**
   - «Private viewing» با رزرو وقت.
   - گواهی دیجیتال لات (PDF امضاشده).
   - زوم ۴K روی جزئیات.
   - شمارش معکوس با تایپوگرافی بزرگ و صدای چکش در پایان.
   - کاتالوگ فصلی با «Sale» نام‌دار.
   - concierge chat.
   - بستهٔ تحویل بیمه‌شده با ردیابی.
   - نمایش «Estimate» و «Condition report» حرفه‌ای.
   - حالت تاریک noir برای لات‌های High Jewelry.

## ۶. فهرست شواهد
- **build و تست:** `evidence/{build,test,typecheck,lint,npm-audit,check-auth}.log`
- **معیارها:** `evidence/criteria.log` و `criteria-results.json`
- **همزمانی:** `evidence/race.log`، `race-results.json` و `race-ladder-order.txt`
- **چرخهٔ عمر:** `evidence/lifecycle.log`، `lifecycle2.log` و `lifecycle2-results.json`
- **امنیت:** `evidence/csrf.log`، `idor.log`، `hostpoison.log` و `dupmail.log`
- **ایمیل:** `evidence/mail-sink/*.json` (ایمیل‌های sink؛ Authorization ماسک شده است)
- **UI و کارایی و a11y:** `evidence/ui.log` و `ui-results.json`
- **سایت عمومی (فقط مشاهده):** `evidence/public/{status.txt,headers.txt,observe.json}`
- **تصاویر:** `evidence/shots/*.png` (local-* و public-*)
- **منابع:** `evidence/sources/*`
- **اسکریپت‌ها:** `evidence/scripts/*`. اسکریپت‌ها رمز را فقط در runtime از seed محلی می‌خوانند و چاپ نمی‌کنند.
