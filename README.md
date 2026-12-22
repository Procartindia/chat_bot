# CarePath mobile voice-assistant robot

CarePath is a browser-only wellness chatbot based on the supplied desktop
voice-assistant robot synopsis. A mobile phone can display the interface inside a
robot enclosure, ask predefined questions aloud, accept microphone or touch/text
answers, evaluate local rules, and speak a suggestion.

There is no Python server, backend, API key, Firebase connection, or external model.
The application consists only of:

- `index.html` for structure;
- `styles.css` for the mobile and robot-themed interface;
- `app.js` for questions, response rules, emergency escalation, speech input, and
  speech output.

JavaScript is necessary because HTML and CSS alone cannot process answers, manage a
question sequence, or access the browser speech APIs.

## Open the application

Double-click `chatbot/index.html`, or open it from a modern mobile browser. No
installation or command is required.

For voice input, use a browser that supports `SpeechRecognition` or
`webkitSpeechRecognition` and allow microphone permission. Voice recognition may
use the browser provider's online speech service. If it is unavailable, every
question can still be answered with the on-screen buttons or keyboard.

The page starts listening automatically after it loads. When an answer is heard,
the microphone pauses while CarePath prepares and speaks its response, then starts
listening again. Browser security may require one tap on the microphone button the
first time so the user can grant permission.

## Implemented synopsis functions

- Mobile-friendly welcome and conversation screen.
- Five-question guided wellness interaction with progress.
- Yes, No, Not sure, Repeat, Restart, and End controls.
- Browser speech synthesis for spoken questions and suggestions.
- Automatic browser speech recognition where supported, with pause-during-answer
  and resume-after-answer behavior.
- Local JavaScript question data, state, and rule-based recommendations.
- Free-text guidance for common symptom, medicine, mental-wellbeing, and appointment
  topics.
- Emergency phrase detection before ordinary responses.
- No chat history or personal information is stored by the page.

## Safety

This is an educational and wellness-guidance prototype. It does not diagnose,
prescribe, or replace a qualified healthcare professional. The emergency number is
set to `112` in `app.js`; change it to the correct local number before using the
prototype in another country.

## Static validation

If Node.js is available, run the browser-independent checks without a web server:

```powershell
node chatbot/test-static.mjs
```
