# הקמת VPS חינמי ב־Oracle Cloud עבור משניות לע"נ

מטרה: מכונה אמיתית (Always Free, בלי תשלום) שתריץ את האפליקציה על פורט 8788,
ואליה נצביע את `1.computal.co.il`.

## 1. הרשמה

1. פתחו https://www.oracle.com/cloud/free/ → **Start for free**.
2. מלאו אימייל, סיסמה, שם, כתובת וטלפון.
3. **בחרו Home Region** — מומלץ `Europe (Frankfurt)` או `UK (London)` (קרוב לישראל).
   אי אפשר לשנות afterwards, וה־VM חייב להיות באזור הזה.
4. אימות בכרטיס אשראי/דביט: Oracle עושה החזקה זמנית קטנה לאימות זהות — **אין חיוב**
   כל עוד נשארים במסגרת Always Free.
5. אשרו את האימייל והתחברו ל־https://cloud.oracle.com.

## 2. יצירת המכונה

1. Console → ☰ → **Compute** → **Instances** → **Create instance**.
2. **Name:** `mishna-lilui`.
3. **Image:** Ubuntu 24.04 (Always Free Eligible).
4. **Shape:** `VM.Standard.A1.Flex` → **1 OCPU / 6 GB RAM** (מספיק; אפשר 2/12).
5. **Networking:** השתמשו ב־VCN/default שנוצר אוטומטית, **סמנו ✓ Assign a public IPv4 address**.
6. **SSH keys:** בחרו **Paste public key** והדביקו:

```
ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIL9lCnElqVxesbSeB7BFvamO8AU5k1M5EphdoNDSW6gM mishna-lilui-deploy
```

7. השאירו boot volume ברירת מחדל (47GB — בתוך מכסת 200GB החינמית).
8. **Create** וחכו שהמצב יהיה **Running**.
9. העתיקו את **Public IP** ואת שם המשתמש (`ubuntu` עבור Ubuntu).

אם מופיע `Out of capacity`: נסו Availability Domain אחר, או נסו שוב בעוד דקות —
זה נפוץ במופע החינמי.

## 3. פתיחת פורטים (חשוב!)

ב־Oracle: ☰ → **Networking** → **Virtual Cloud Networks** → ה־VCN → **Security Lists** →
**Default Security List** → **Add Ingress Rules**, והוסיפו:

| Source | Protocol | Port | Purpose |
|---|---|---|---|
| 0.0.0.0/0 | TCP | 22 | SSH |
| 0.0.0.0/0 | TCP | 80 | HTTP + Let's Encrypt |
| 0.0.0.0/0 | TCP | 8788 | בדיקת האפליקציה |
| 0.0.0.0/0 | TCP | 443 | HTTPS (אחרי שעוברים ל־Nginx) |

## 4. מה לשלוח לי

כשה־VM פעיל, שלחו לי רק:
- **Public IP** (למשל `129.159.x.x`)
- אישור שה־SSH key שהדבקתם הוא המפתח למעלה

לא צריך לשלוח סיסמאות או מפתח פרטי בצ'אט.

## 5. GitHub Secrets / Variables

ב־https://github.com/tal2eyal-a11y/mishna-lilui → Settings → Secrets and variables → Actions:

**Secrets:**
- `VPS_HOST` = ה־Public IP
- `VPS_USER` = `ubuntu`
- `VPS_SSH_KEY` = התוכן המלא של קובץ המפתח הפרטי שנוצר אצלך במחשב:
  `C:\Users\user\AppData\Local\Temp\opencode\mishna_oracle_key`
  (פתחו ב־Notepad והעתיקו הכל, כולל שורות ה־BEGIN/END; **לא** להדביק כאן בצ'אט)

**Variables** (אחרי שתעודה מותקנת):
- `COOKIE_SECURE` = `true`

## 6. מה אני אעשה אחרי זה

1. אריץ את ה־deploy workflow: git clone → `npm ci` → PM2 על פורט 8788 → בדיקת `/api/health`.
2. אשנה בפאנל של DreamHost את רשומת ה־A של `1.computal.co.il` לכתובת ה־IP החדשה
   (אני כבר מחובר לפאנל בדפדפן).
3. אגדיר Nginx + Certbot ל־HTTPS, אוסיף `COOKIE_SECURE=true` ואוודא התקנה כ־PWA בטלפון.

## אבטחה

מפתח ה־API של DreamHost שהופיע בצ'אט מומלץ לסחור (למחוק וליצור חדש) ב־
Panel → API Keys. המפתח עדיין לא נשמר בשום קובץ בפרויקט.
