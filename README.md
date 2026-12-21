# QuizMass

A live, in-room buzzer quiz. The host puts the session on a big screen, players
join on their phones by scanning a QR code, and buzz in to answer.

Static site (Vite + React + TypeScript) hosted on GitHub Pages, with Firebase
Realtime Database for live state and Firebase Anonymous Auth for identity.

## Run locally

```powershell
npm install
npm run dev
```

## Routes

| URL | Who | What |
|---|---|---|
| `#/` | anyone | Home: host a new session or join with a code |
| `#/host/CODE` | host | Control panel: load the quiz, start, judge answers, fix scores. **Shows answers, so keep it off the projector.** |
| `#/screen/CODE` | projector | Big screen: QR code and players, then questions, who buzzed and scores. Never shows an answer before it's revealed. |
| `#/join/CODE` | players | Enter a name, then the buzzer |

## Quiz files

The host loads a JSON file in the control panel. It stays in the host's browser:
Firebase only ever sees the current question, and the answer once it's revealed.
See [`public/sample-quiz.json`](public/sample-quiz.json).

```json
{
  "title": "Team Quiz",
  "questions": [
    { "type": "buzzer", "text": "Capital of Australia?", "answer": "Canberra" },
    { "type": "buzzer", "text": "Year of the first Moon landing?", "answer": "1969",
      "scoring": { "correct": 2, "wrong": -1 } }
  ]
}
```

- `type`: `buzzer` (default). More types (e.g. `closest`) are planned.
- `scoring.correct`: points for a correct answer (default 1).
- `scoring.wrong`: points added for a wrong answer, negative for a penalty (default 0).

### Buzzer rules

Buzzes are ordered by Firebase server time. The first player in the queue answers;
if the host marks them wrong they're locked out of that question and the next
player in the queue answers automatically. Players can keep buzzing into the
queue while someone is answering.

## Firebase

- Config lives in `src/firebase.ts` (public by design).
- Security rules live in `database.rules.json`. Paste them into
  **Realtime Database → Rules** in the Firebase console and click **Publish**
  whenever they change.
- Anonymous sign-in must be enabled under **Authentication → Sign-in method**.
- Add your Pages domain (`<user>.github.io`) under
  **Authentication → Settings → Authorized domains**.

## Deploy

Pushing to `main` runs `.github/workflows/deploy.yml`, which builds and
publishes `dist/` to GitHub Pages. In the repo's **Settings → Pages**, set
**Source** to **GitHub Actions**.
