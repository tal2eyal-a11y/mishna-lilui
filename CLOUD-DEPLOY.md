# פריסה לענן — GitHub → VPS → PM2 → HTTPS

האתר רץ על פורט **8788** (כדי לא להתנגש ב־`nvidia-math-lab` שרץ על 8787).
הקוד עולה ל־GitHub, ובכל `push` ל־`main` ה־workflow מושך את השינוי, מתקין תלויות, מפעיל מחדש את PM2 ובודק `/api/health`.

## 1. ריפו ב־GitHub — כבר מוכן ✅

הריפו **ציבורי** (אין בו סודות; `app/data/` ו־`.env` לא עולים ל־Git):

**https://github.com/tal2eyal-a11y/mishna-lilui**

הקוד כבר נדחף לענף `main`. בכל `push` חדש ה־workflow `.github/workflows/deploy.yml` רץ אוטומטית.

## 2. הכנת ה־VPS (פעם אחת)

ה־workflow עושה הכל בעצמו — שוכב את הריפו אם צריך, מריץ `npm ci`, מפעיל PM2 ובודק בריאות.
רק צריך שיהיו מותקנים Node 20+ ו־PM2 (כמו ב־`nvidia-math-lab`):

```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs nginx
sudo npm install -g pm2
pm2 startup     # מריצים בדיוק את השורה שהודפסה
```

בדיקה ידנית אחרי הפריסה: `curl http://127.0.0.1:8788/api/health`

## 3. סודות ב־GitHub Actions — נשאר לכם להוסיף

ב־**Settings → Secrets and variables → Actions → New repository secret** מוסיפים:

| שם | ערך |
|---|---|
| `VPS_HOST` | כתובת ה־IP של ה־VPS (העתיקו מ־`nvidia-math-lab`) |
| `VPS_USER` | שם משתמש ה־SSH |
| `VPS_SSH_KEY` | המפתח הפרטי המלא, כולל `-----BEGIN...` ו־`-----END...` |

אחרי שמירת הסודות: **Actions → Deploy Mishna Lilui to VPS → Run workflow**.
המפתח לעולם לא עובר דרך הקוד או הקבצים.

## 4. דומיין ו־HTTPS — 1.computal.co.il

**חשוב:** PWA דורש HTTPS (פרט ל־localhost). בלי זה לא ניתן להתקין בטלפון.

```nginx
server {
    listen 80;
    server_name 1.computal.co.il;

    location / {
        proxy_pass http://127.0.0.1:8788;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/mishna /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d 1.computal.co.il
```

אחרי ש־HTTPS עובד, מוסיפים ב־**Settings → Secrets and variables → Actions → Variables** משתנה:

| שם | ערך |
|---|---|
| `COOKIE_SECURE` | `true` |

ואז מריצים שוב את ה־workflow — הקובץ `Set-Cookie` יכלול `Secure`.

## 5. שגרת עבודה

```powershell
git add .
git commit -m "שינוי קטן"
git push
```

מחכים דקה ל־Actions, ורעננים את האתר.

## 6. גיבוי נתונים

הנתונים נשמרים ב־`~/apps/mishna-lilui/app/data/` (מחוץ ל־Git). מומלץ גיבוי יומי:

```bash
0 3 * * * tar -czf ~/backups/mishna-$(date +\%F).tgz -C ~/apps/mishna-lilui app/data
```

## חזרה לאחור

`git log --oneline` → `git revert <hash>` → `git push`.
