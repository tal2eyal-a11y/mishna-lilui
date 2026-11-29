# משניות לע"נ

אתר + אפליקציה להתקנה בטלפון (PWA) ללימוד משניות ולמעקב אחריהן לעילוי נשמה.
הפרויקט נבנה לפי הדפוסים של `nvidia-math-lab`: שרת Node ללא מסגרת עבודה, שמירה בקבצי JSON,
אימות טלפון+סיסמה ב־PBKDF2, cookie מסוג HttpOnly, ממשק RTL, ופריסה ב־GitHub Actions ל־VPS.

## מה עושים איתו

- **לימוד אונליין:** 6 סדרים → 63 מסכתות → פרקים → 4,192 משניות, עם טקסט עברי מ־Sefaria (במטמון מקומי לקריאה בלי אינטרנט).
- **סימון ✓** לכל משנה שנלמדה, כולל תאריך ושעת הסימון.
- **דוח בכל רגע:** כמות משניות שנלמדו, אחוז התקדמות, פילוח לפי סדרים, גרף 30 ימים, ייצוא CSV והדפסה/PDF.
- **פרויקטים מרובים:** כל ע"נ הוא פרויקט נפרד עם יוצר, חברים, תאריך יעד ויארצייט עברי.
- **תזכורות:** יומית/שבועית/ביום היעד/ביארצייט/עם סיום השס — בשעה שבחרתם, בתוך האפליקציה ובקובץ `.ics` ללוח שנה.
- **התקנה בטלפון:** כפתור "התקן בטלפון" (Android) או שיתוף → הוסף למסך הבית (iPhone).
- **שאלת חזרה (אופציונלי):** חיבור למפתח NVIDIA Build, לפי תבנית Structured Output מ־`api-templates.md` בפרויקט השני.

## הפעלה מקומית

```powershell
cd "C:\Users\user\Documents\פרויקט ברירת מחדל\mishna-lilui"
npm install
npm run build:index
npm run build:icons
npm start
```

פותחים **http://localhost:8788/**. המשתמש הראשון שנרשם הופך למנהל.
כדי לגשת מהטלפון באותה רשת: `http://<IP-המחשב>:8788/`.

בדיקת תחביר: `npm run check`.

## מבנה קבצים

| קובץ | תפקיד |
|---|---|
| `app/server.js` | שרת HTTP + כל נתיבי ה־API |
| `app/lib/` | `store`, `auth`, `catalog`, `sefaria`, `hebrew`, `reminders` |
| `app/catalog/orders.json` | רשימת 63 המסכתות (מקור קבוע) |
| `app/catalog/mishna-index.json` | אינדקס פרקים/משניות שנבנה מ־Sefaria (`npm run build:index`) |
| `scripts/` | בניית אינדקס ואייקונים |
| `app/public/` | ממשק RTL, PWA, service worker |
| `app/data/` | נתוני משתמשים, פרויקטים, סימונים, תזכורות והתראות — **לא עולה ל־Git** |

## API

| נתיב | תפקיד |
|---|---|
| `GET /api/health`, `/api/config`, `/api/catalog` | מצב שרת, הגדרות, אינדקס המשניות |
| `GET /api/text?ref=מסכת:פרק:משנה` | טקסט מ־Sefaria (עם מטמון) |
| `GET/POST /api/register`, `/api/login`, `/api/logout`, `GET /api/me` | אימות ומצב משתמש |
| `GET/POST /api/projects`, `/api/projects/:id`, `/api/projects/:id/members` | פרויקטים וחברים |
| `GET/POST /api/progress`, `GET /api/report?format=csv` | סימונים ודוחות |
| `GET/POST /api/reminders`, `GET /api/calendar` | תזכורות וקובץ לוח שנה |
| `GET /api/notifications`, `/api/notifications/read` | התראות בתוך האפליקציה |
| `/api/key/status`, `/api/key`, `/api/models`, `/api/ask` | NVIDIA — אופציונלי בלבד |

## הערות

- **מקור הטקסט:** Sefaria. הנוסח העברי המשמש הוא מהמהדורות הציבוריות באתר; הקרדיט מוצג במסך הקריאה. אין להעתיק טקסטים בתשלום.
- **יארצייט:** ההמרה מהתאריך העברי נעשית עם `hebcal`, כולל טיפול באדר א' בשנות מעבר. ניתן גם להזין תאריך גרגוריאני כ־fallback.
- **מפתח NVIDIA:** לעולם לא נשמר בקובץ או ב־Git — רק במשתנה סביבה או בזיכרון השרת. אין להעלות מידע אישי לשירותים חיצוניים.
- **גיבוי:** כל הנתונים ב־`app/data/`. בענן מומלץ להעתיק את התיקייה הזו periodically מחוץ לריפו.

פריסה: ראו `CLOUD-DEPLOY.md`.
