# One of Everything

A test quiz with one of each kind of question QuizMass supports. Load the whole
folder (drop it on the host panel, or use "Choose a quiz folder…") so the
pictures come with it.

| # | Type | Picture | Scoring | Exercises |
|---|---|---|---|---|
| 1 | Buzzer | — | +1 | The plain case |
| 2 | Buzzer | — | +2 / −1 | Losing a point for a wrong answer |
| 3 | Buzzer | file | +1 | A picture on a buzzer question |
| 4 | Buzzer | file + reveal | +3 / −1 | The picture swapping at the reveal |
| 5 | Choice (4) | — | +1 | The plain case |
| 6 | Choice (2) | — | +1 | True/false layout |
| 7 | Choice (3) | — | +2 | Three options, answer written as a letter (`"C"`) |
| 8 | Choice (4) | file | +1 | A picture with options underneath |
| 9 | Choice (4) | file + reveal | +3 / −1 | Reveal swap plus a penalty |
| 10 | Choice (4) | web link | +1 | A picture fetched from the web |
| 11 | Double (2 parts) | — | +3 / −1 | Buzz in with no queue, both parts, hand-over on a miss |

Expected on load: **11 questions · 7 pictures ready**, with no warnings (as long
as you have internet for question 10; without it, that one picture is sent as a
link instead and the panel says so).
