# פריסה לענן — GitHub → VPS → PM2 → HTTPS

האתר רץ על פורט **8788** (כדי לא להתנגש ב־`nvidia-math-lab` שרץ על 8787).
הקוד עולה ל־GitHub, ובכל `push` ל־`main` ה־workflow מושך את השינוי, מתקין תלויות, מפעיל מחדש את PM2 ובודק `/api/health`.

## 1. ריפו ב־GitHub

```powershell
cd "C:\Users\user\Documents\פרויקט ברירת מחדל\mishna-lilui"
git init
git add .
git commit -m "v1.0 - mishna lilui PWA"
git branch -M main
git remote add origin https://github.com/<YOUR-USER>/mishna-lilui.git
git push -u origin main
```

`app/data/` ו־`.env` לא עולים ל־Git (ראו `.gitignore`).

## 2. הכנת ה־VPS (פעם אחת)

מתחברים ב־SSH ומריצים:

```bash
mkdir -p ~/apps
cd ~/apps
git clone https://github.com/<YOUR-USER>/mishna-lilui.git
cd mishna-lilui
npm ci --omit=dev
node --check app/server.js
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup     # מריצים בדיוק את השורה שהודפסה
curl http://127.0.0.1:8788/api/health
```

אם Node ו־PM2 עדיין לא מותקנים (כמו ב־`nvidia-math-lab`):

```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs nginx
sudo npm install -g pm2
```

## 3. סודות ב־GitHub Actions

ב־**Settings → Secrets and variables → Actions** מוסיפים:

| שם | ערך |
|---|---|
| `VPS_HOST` | כתובת ה־IP של ה־VPS |
| `VPS_USER` | שם משתמש ה־SSH |
| `VPS_SSH_KEY` | המפתח הפרטי המלא |

אם משתמשים באותו VPS כמו הפרויקט הקודם, אפשר להעתיק משם את הערכים.

## 4. דומיין ו־HTTPS (מומלץ מאוד לאפליקציה בטלפון)

**חשוב:** PWA דורש HTTPS (except localhost). בלי זה לא ניתן להתקין בטלפון.

```nginx
server {
    listen 80;
    server_name mishna.example.com;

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
sudo certbot --nginx -d mishna.example.com
```

אחרי ש־HTTPS עובד, מוסיפים למשתמשי הסביבה של PM2:

```bash
export COOKIE_SECURE=true
pm2 restart mishna-lilui --update-env
```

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
