# Setup guide (about 30 minutes, once)

Everything here is free. You'll set up four things in this order:
**GitHub repo → GitHub token → Pipedream → Gmail filter.**

---

## 1. Create the GitHub repository and website

1. Go to <https://github.com/new>.
   - Repository name: `deneb-deadlines`
   - Visibility: **Public**
   - Leave "Add a README" **unticked**. Click **Create repository**.
2. On the empty repo page, click **uploading an existing file**. Drag in:
   `index.html`, `README.md`, `SETUP.md` and the folders `data`, `scripts`, `pipedream`.
   Click **Commit changes**.
3. Add the workflow file. It lives in a hidden folder, which drag-and-drop often skips:
   - Click **Add file → Create new file**.
   - In the name box, type exactly `.github/workflows/build.yml` (the slashes create the folders).
   - Paste the contents of `build.yml` and click **Commit changes**.
4. Go to **Settings → Pages**. Under *Build and deployment → Source*, choose **GitHub Actions**.
5. Go to the **Actions** tab, click **Build and deploy site**, then **Run workflow**.
   After about a minute the site is live at
   **https://niklasmurkenup.github.io/deneb-deadlines/**
   (If an earlier run failed because Pages wasn't switched on yet, just run it again.)

## 2. Create a GitHub token for Pipedream

This token lets Pipedream open pull requests on **this one repo only**.

1. GitHub → your profile picture → **Settings → Developer settings → Personal access tokens →
   Fine-grained tokens → Generate new token**.
2. Fill in:
   - Name: `deneb-pipedream`
   - Expiration: 1 year (put a reminder in your calendar to renew it)
   - Repository access: **Only select repositories** → `deneb-deadlines`
   - Permissions → Repository permissions:
     **Contents: Read and write** and **Pull requests: Read and write**
3. Click **Generate token** and copy it. You won't see it again. Never paste it into code or chats.

## 3. Set up Pipedream

1. Go to <https://pipedream.com> → **Sign up** → **Continue with GitHub**.
2. Add two environment variables (**Settings → Environment Variables → New variable**):
   - `GITHUB_TOKEN` = the token from step 2 (mark it **secret**)
   - `GITHUB_REPO` = `NiklasMurkenUP/deneb-deadlines`
3. Create a workflow: **Projects → New project → New workflow**.
4. Trigger: search for **Email** and pick **New Email Received**.
   Pipedream shows a unique address like `abc123xyz@upload.pipedream.net`. **Copy it.**
5. Click **+** below the trigger → **Node** → **Run Node code**.
   Delete the sample code and paste the whole of `pipedream/parse_newsletter.js`.
6. Click **Deploy**.

## 4. Gmail: forward only DENeB emails

**a) Add the Pipedream address as a forwarding address**

1. Gmail → ⚙ → **See all settings → Forwarding and POP/IMAP → Add a forwarding address**.
2. Paste the Pipedream address → **Next → Proceed → OK**.
   Gmail sends a confirmation email to Pipedream.
3. In Pipedream, open your workflow and click the newest event in the list on the left.
   In the Node step's output you'll see **`gmail_confirmation_code`**.
4. Back in Gmail, enter that code and click **Verify**.
5. ⚠️ At the top of the Forwarding section, **leave "Disable forwarding" selected**.
   That stops Gmail forwarding *all* your mail. The filter below forwards only DENeB.

**b) Create the filter**

1. In the Gmail search bar, click the **filter icon** (show search options).
2. From: `DENeB@diw.de` → **Create filter**.
3. Tick **Forward it to:** and choose the Pipedream address → **Create filter**.

Done. From now on, every DENeB newsletter is forwarded and turned into a pull request.

## Testing it

Gmail filters only act on *new* emails. To test straight away, open an old DENeB newsletter and
forward it by hand to the Pipedream address. The script recognises DENeB in the forwarded header.
Because the 27 Nov issue is already in the list, Pipedream will report "everything was already listed".
That means it worked.

## Each week (about 2 minutes)

1. GitHub emails you about a new pull request, "DENeB newsletter …: N new deadline(s)".
2. Open it and look at the table. To fix a typo, open **Files changed → ⋯ → Edit file**.
3. Click **Merge pull request**. The site and calendar update within about a minute.

## If something goes wrong

- **No pull request after a newsletter:** in Pipedream, open the workflow's latest event and read the
  error. "Could not find the email body" or anything parsing-related: send the error text to Claude
  and it can adjust the script.
- **GitHub 401/403 errors:** the token has expired or lacks a permission. Repeat step 2 and update
  `GITHUB_TOKEN` in Pipedream.
- **A pull request check fails (red ✗):** an entry in `data/deadlines.json` is malformed. The check's
  log names the entry.
- **Someone else's email shows up as a pull request:** the script only accepts emails from
  `DENeB@diw.de`, but sender addresses can be faked. Just close the pull request; nothing is published
  without your merge.
