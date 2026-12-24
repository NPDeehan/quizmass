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

## Live mode (no quiz file)

In the host panel choose **Make them up as I go**, write a question and press
**Send to players**. All five kinds are available: buzzer, multiple choice,
closest guess, buzz-in and round card. Any of them can carry a picture (pick a
file or paste one).

- Judging, the buzz queue, voting and scoring work exactly as with a file.
- A multiple-choice question with no option ticked is a **poll**: the split is
  shown and nobody scores.
- You don't have to type anything: a blank question goes out as "Next Question",
  a blank option as its letter, and a blank buzz-in part as "Part 1", "Part 2".
  Answers are optional, except the real figure for closest guess.
- After each question you're offered another of the same type, a different
  type, or **End quiz**.

The questions live in the host's browser, so refreshing the host page is safe.
**Start over** resets scores and begins a fresh live quiz.

## Keeping a real quiz private

**This repository is public.** A quiz file committed here would let anyone read
the answers before the quiz, so keep real quizzes out of git: `quizzes/` holds
only test quizzes, and anything built from a real deck goes in a folder listed
in `.gitignore`. The host loads the quiz from their own machine anyway — it
never needs to be in the repo to work.

## Quiz files

The host loads a JSON file in the control panel. It stays in the host's browser:
Firebase only ever sees the current question, and the answer once it's revealed.
See [`public/sample-quiz.json`](public/sample-quiz.json), and the test quizzes in
[`quizzes/`](quizzes/) — [`quizzes/everything-test/`](quizzes/everything-test/)
has one question of every kind.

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

Multiple choice:

```json
{ "type": "choice", "text": "Which planet is the Red Planet?",
  "options": ["Venus", "Mars", "Jupiter", "Saturn"], "answer": "Mars" }
```

- `type`: `buzzer` (default), `choice`, `double`, `closest` or `info`.
- `options` (choice only): 2 to 8 options, shown as A–H.
- `answer` (choice): the text of the right option, or its letter (`"B"`).
- `scoring.correct`: points for a correct answer (default 1).
- `scoring.wrong`: points added for a wrong answer, negative for a penalty (default 0).

Buzz-in with several parts:

```json
{ "type": "double", "text": "Two about Ireland — buzz in to take them both.",
  "parts": [
    { "text": "What is the capital of Ireland?", "answer": "Dublin" },
    { "text": "What is Ireland's longest river?", "answer": "The Shannon" }
  ],
  "scoring": { "correct": 3, "wrong": -1 } }
```

- `parts`: 2 to 4 questions. The player who buzzes has to get **all** of them.
- `text` is the lead-in, and the only thing shown before anyone buzzes.

### Buzz-in rules (`double`)

Unlike an ordinary buzzer question there is **no queue**: the first buzz to
reach the server takes it alone and everyone else's is refused. The parts stay
hidden until then, so the room is buzzing blind.

The host ticks off each part as it is answered. Get them all and the points are
theirs; get one wrong and the attempt ends there — they are locked out, any
penalty applies, and the question goes back to everyone else, who race to buzz
again and start from part one.

Closest guess — everybody types a number, the nearest take the points:

```json
{ "type": "closest", "text": "How many keys on a piano?", "answer": 88,
  "scoring": { "places": [3, 2, 1] } }
```

- `answer`: the real figure (a number, or a string like `"1,971"`).
- `scoring.places`: points for 1st, 2nd, 3rd… nearest. Defaults to `[1,1,1]`,
  a point each to the nearest three. Equally close guesses share a place and
  both get those points.

Round card — no question at all, just something on the big screen:

```json
{ "type": "info", "text": "Round 2\nBuzz in. Get it wrong and it opens up." }
```

### Reading time before buzzers open

A buzz-in question sits on screen for a few seconds before anyone can buzz, so
the room reads it first rather than hammering the button on reflex. The big
screen and every phone count down together, and the buzzer is dead until it
reaches zero.

The wait is **4 seconds** by default. Set `"buzzDelay"` (in seconds, 0–30) at
the top of the quiz file to change it for the whole quiz, or on a single
question to override it there:

```json
{ "title": "Fast round", "buzzDelay": 2, "questions": [
  { "type": "buzzer", "text": "Quickfire!", "answer": "…", "buzzDelay": 0 }
] }
```

Multiple-choice questions have no delay — everybody answers those, so there is
nothing to race for.

The countdown runs on **server time**, not the phone's clock, so a phone whose
clock is a few seconds out still opens at the same moment as everyone else.
The security rules refuse an early buzz outright, so it cannot be bypassed by
editing the page. When a buzz-in question is handed back after a wrong answer
there is no second countdown: the question has already been read.

### Who is still in it

When a wrong answer costs points, or when the question can come back round for
another buzz (any `double`), the big screen shows every player under the
question: struck through in red once they are out, outlined in gold for whoever
is answering, with a count of how many are still in. A `-1 if wrong` badge sits
next to the question number while such a question is open.

### Buzz sounds

Each player gets their own buzz sound, so the room can hear who got in first.
There are ten, handed out in join order, so the first ten people in a room all
sound different. They are generated in the browser (no audio files), and a
player can hear theirs on the waiting screen before the quiz starts.

Browsers stay silent until someone interacts with the page: phones unlock on
the first tap, and the big screen has a **Turn on buzz sounds** button.

### Starting over

**↻ Start over** (in the host panel header, and on the finished screen) puts the
session back in the lobby: every score goes to 0, no question is on screen, and
the join code and QR code return to the big screen so new people can join.
Players already in stay in, and the loaded quiz (and its pictures) is kept, so
you can press **Start quiz** again straight away.

- **Start over with a new group** also empties the room, so everyone rejoins.
- **Remove everyone** in the lobby does the same without touching the quiz.
- **Set all scores to 0** in the scores panel zeroes scores mid-quiz, without
  interrupting the current question.

### Pictures

Any question (buzzer or choice) can have a picture, and optionally a different
one shown once the answer is revealed:

```json
{ "type": "choice", "text": "Zoomed right in: whose flag is this?",
  "image": "flags/sweden-zoomed.svg", "revealImage": "flags/sweden.svg",
  "options": ["Norway", "Denmark", "Sweden", "Finland"], "answer": "Sweden" }
```

- `image` / `revealImage`: a path to a file next to the quiz, or an `https://` link.
- Load the quiz **folder** (drop it, or "Choose a quiz folder…"), or select the
  .json file together with its pictures. Loading the .json on its own means no
  pictures: the host panel says how many are missing and offers to add them
  (drop the pictures on the same box, or use the buttons it shows). Pictures
  already prepared are kept when the same quiz is loaded again.
- Pictures are shrunk and stored in the host's browser when the quiz loads; each
  one is sent through Firebase only when its question is shown, so players never
  see file names, links, or pictures from later questions. Links from sites that
  refuse copying are sent as links (the host panel warns about these).
- The big screen and every phone show the picture; phones can tap to enlarge.
- See [`quizzes/picture-test/`](quizzes/picture-test/).

### Multiple choice rules

Everyone picks one option on their phone and it locks in. The big screen shows how
many have answered (not what they picked). Once every connected player has voted,
the results are revealed automatically: the vote split per option, the right answer,
and who got it. The host can also close voting early. Players who didn't vote get no
points either way.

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
