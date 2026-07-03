# Reachout Command Center — Complete Setup Guide

## ONE-TIME SETUP (15 minutes)

---

### STEP 1 — Create GitHub Account (2 min)

1. Open browser → go to **https://github.com**
2. Click **Sign up**
3. Enter your email, create password, choose username
4. Verify your email
5. Done — GitHub account ready

---

### STEP 2 — Create Repository (2 min)

1. After logging in, click the **+** button (top-right)
2. Click **New repository**
3. Fill in:
   - **Repository name:** `reachout-command-center`
   - **Visibility:** Private ✓
   - Leave everything else as default
4. Click **Create repository**

---

### STEP 3 — Upload the Code (5 min)

1. On your new repository page, click **uploading an existing file**
2. Drag and drop ALL files from this zip (extracted) into the browser
   - Make sure the folder structure is maintained:
     - `src/` folder
     - `build/` folder
     - `.github/` folder ← **Important — must include this**
     - `package.json`
3. Scroll down, click **Commit changes**
4. Done — your code is on GitHub

---

### STEP 4 — Set Workflow Permission (1 min)

1. In your repository, click **Settings** (top tab)
2. Left sidebar → **Actions** → **General**
3. Scroll down to **Workflow permissions**
4. Select **Read and write permissions**
5. Click **Save**

---

## EVERY BUILD AFTER THAT (2 minutes)

### How to Build Your Setup.exe

1. Go to your repository on GitHub
2. Click **Actions** tab (top)
3. Left sidebar → click **Build Windows Installer**
4. Click the **Run workflow** button (right side)
5. Enter version number (e.g. `2.0.0`) or leave default
6. Click green **Run workflow** button
7. Wait 8-12 minutes — GitHub builds it for free
8. When done → click **Releases** (right sidebar on main page)
9. Download **Reachout-Command-Center-Setup.exe**
10. That's your installer — share it with anyone

---

## HOW TO UPDATE THE APP IN FUTURE

1. Edit `src/dashboard.js` or `src/index.html` on GitHub
   (click the file → click pencil icon → edit → commit)
2. Go to Actions → Run workflow → enter new version `2.1.0`
3. Download new Setup.exe from Releases
4. Distribute to users — they run the new installer, done

---

## WHAT THE INSTALLER DOES FOR END USERS

```
Double-click Setup.exe
    → Welcome screen
    → Accept license
    → Click Install
    → Installing... (30 seconds)
    → Finish
    → App launches automatically
```

Installed at: `C:\Program Files\Reachout Command Center\`
Desktop shortcut: ✅
Start Menu: ✅
Add/Remove Programs: ✅
Uninstaller: ✅
Node.js required by user: ❌ (bundled inside)
Any other setup: ❌

