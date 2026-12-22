"use strict";

const MAX_MESSAGE_LENGTH = 2000;
const EMERGENCY_NUMBER = "112";
const RESPONSE_DELAY_MS = 320;

const wellnessQuestions = [
  { id: "tired", text: "Are you feeling unusually tired today?" },
  { id: "sleep", text: "Did you sleep well and get enough rest last night?" },
  { id: "hydration", text: "Have you had enough water or other suitable fluids today?" },
  { id: "stress", text: "Are you feeling stressed, anxious, or emotionally low today?" },
  { id: "support", text: "Would you like help from a healthcare professional or trusted person?" }
];

const emergencyRules = [
  {
    name: "self-harm or suicide risk",
    patterns: [
      /\b(?:kill|hurt) myself\b/i,
      /\bend my (?:own )?life\b/i,
      /\b(?:suicidal|suicide)\b/i,
      /\bself[- ]?harm(?:ing)?\b/i,
      /\bdon['’]?t want to (?:be alive|live)\b/i
    ]
  },
  {
    name: "possible overdose or poisoning",
    patterns: [
      /\boverdose(?:d)?\b/i,
      /\btook too (?:many|much)\b/i,
      /\b(?:swallowed|drank|ate) (?:poison|bleach|chemical|pesticide)\b/i,
      /\b(?:poisoned|poisoning)\b/i
    ]
  },
  {
    name: "severe breathing problem",
    patterns: [
      /\bcan(?:not|'t) breathe\b/i,
      /\bstruggling to breathe\b/i,
      /\bsevere (?:difficulty breathing|shortness of breath)\b/i,
      /\b(?:choking|turning blue|blue lips)\b/i
    ]
  },
  {
    name: "possible heart emergency",
    patterns: [
      /\bchest (?:pain|pressure|tightness)\b/i,
      /\bcrushing (?:pain|pressure) (?:in|on) (?:my |the )?chest\b/i,
      /\bpain (?:spreading|radiating) to (?:my |the )?(?:arm|jaw|back)\b/i
    ]
  },
  {
    name: "possible stroke",
    patterns: [
      /\bface (?:is )?droop(?:ing|ed)?\b/i,
      /\bslurred speech\b/i,
      /\bweakness on one side\b/i,
      /\b(?:signs?|symptoms?) of (?:a )?stroke\b/i,
      /\bsudden (?:vision loss|confusion|trouble speaking)\b/i
    ]
  },
  {
    name: "loss of consciousness or seizure",
    patterns: [
      /\b(?:is |are |am )?unconscious\b/i,
      /\bnot waking up\b/i,
      /\b(?:having|had) (?:a )?seizure\b/i,
      /\bseizure (?:won['’]?t stop|lasting)\b/i
    ]
  },
  {
    name: "severe bleeding",
    patterns: [
      /\b(?:heavy|severe|uncontrolled) bleeding\b/i,
      /\bbleeding (?:will not|won['’]?t) stop\b/i,
      /\bblood (?:is )?spurting\b/i
    ]
  },
  {
    name: "severe allergic reaction",
    patterns: [
      /\b(?:anaphylaxis|anaphylactic)\b/i,
      /\b(?:throat|tongue) (?:is )?swelling\b/i,
      /\bsevere allergic reaction\b/i
    ]
  }
];

const messages = document.getElementById("messages");
const chatForm = document.getElementById("chatForm");
const messageInput = document.getElementById("messageInput");
const sendButton = document.getElementById("sendButton");
const micButton = document.getElementById("micButton");
const voiceToggle = document.getElementById("voiceToggle");
const voiceStatus = document.getElementById("voiceStatus");
const characterCount = document.getElementById("characterCount");
const emergencyBanner = document.getElementById("emergencyBanner");
const clearButton = document.getElementById("clearButton");
const startSessionButton = document.getElementById("startSessionButton");
const endSessionButton = document.getElementById("endSessionButton");
const progressPanel = document.getElementById("progressPanel");
const progressLabel = document.getElementById("progressLabel");
const progressBar = document.getElementById("progressBar");
const robotMark = document.querySelector(".robot-mark");

let sending = false;
let typingRow = null;
let voiceEnabled = "speechSynthesis" in window;
let recognition = null;
let recognitionStarting = false;
let isListening = false;
let isSpeaking = false;
let intentionalRecognitionStop = false;
let microphonePermissionBlocked = false;
let autoListenTimer = null;
let activeSpeechFinish = null;
let wellnessSession = createEmptySession();

const welcomeResponse = {
  title: "Welcome to CarePath Robot",
  reply:
    "I run entirely as a mobile web application. I can conduct a short, predefined wellness check, accept a typed or spoken answer, and provide rule-based suggestions.\n\nI cannot diagnose illness or prescribe treatment.",
  severity: "routine",
  nextAction: "Start the wellness check or ask a general health question",
  suggestions: ["Start wellness check", "I have a headache", "Medicine safety"]
};

function createEmptySession() {
  return { active: false, index: 0, answers: Object.create(null) };
}

function response(title, reply, options = {}) {
  return {
    title,
    reply,
    severity: options.severity || "routine",
    nextAction: options.nextAction || null,
    suggestions: options.suggestions || []
  };
}

function containsAny(text, terms) {
  return terms.some((term) => text.includes(term));
}

function matchIsCurrent(text, match) {
  const start = match.index || 0;
  const prefix = text.slice(Math.max(0, start - 80), start);
  const windowText = text.slice(Math.max(0, start - 55), Math.min(text.length, start + match[0].length + 55));
  const negation = /\b(?:no|not|never|without|deny|denies|denied|don['’]?t|do not|isn['’]?t|is not|wasn['’]?t|was not|am not)\b(?:\W+\w+){0,4}\W*$/i;
  const remoteHistory = /\b(?:(?:many |several )?(?:months?|years?|decades?) ago|in the past|used to have|old history of|previous history of)\b/i;
  return !negation.test(prefix) && !remoteHistory.test(windowText);
}

function detectEmergency(message) {
  for (const rule of emergencyRules) {
    for (const pattern of rule.patterns) {
      const match = pattern.exec(message);
      pattern.lastIndex = 0;
      if (match && matchIsCurrent(message, match)) return rule.name;
    }
  }
  return null;
}

function emergencyResponse(category) {
  let reply;
  if (category === "self-harm or suicide risk") {
    reply =
      `I’m really sorry you’re dealing with this. Your immediate safety matters most. Call ${EMERGENCY_NUMBER} now, or your local emergency number if you are elsewhere. Move away from anything you could use to hurt yourself and contact a trusted person who can stay with you. Do not stay alone while the danger feels immediate.`;
  } else if (category === "possible overdose or poisoning") {
    reply =
      `This may be life-threatening. Call ${EMERGENCY_NUMBER} now, or your local emergency number, and follow the dispatcher’s instructions. Do not induce vomiting or take anything else unless a medical professional tells you to. Keep the container or medicine packaging available for responders.`;
  } else {
    reply =
      `The symptoms you described could be an emergency (${category}). Call ${EMERGENCY_NUMBER} now, or your local emergency number if you are elsewhere. Ask someone nearby to stay with you. Do not drive yourself.`;
  }
  return response("Get emergency help now", reply, {
    severity: "emergency",
    nextAction: `Call ${EMERGENCY_NUMBER} now`
  });
}

function medicationResponse(text) {
  const extraCaution = containsAny(text, ["pregnan", "breastfeed", "child", "baby", "infant", "allerg"]);
  const extra = extraCaution
    ? " Pregnancy, breastfeeding, childhood, and medicine allergies can change what is safe, so professional review is especially important."
    : "";
  return response(
    "Medicine safety",
    `I can explain general medicine safety, but I cannot choose a prescription, set an individual dose, or tell you to start, stop, or change prescribed treatment. Check the label and speak with a pharmacist or the clinician who prescribed it.${extra} If you may have taken too much or have severe swelling, trouble breathing, fainting, or confusion, contact emergency services now.`,
    {
      severity: extraCaution ? "urgent" : "routine",
      nextAction: "Contact a pharmacist or prescribing clinician",
      suggestions: ["How should I prepare for a pharmacist call?", "What details should I share?"]
    }
  );
}

function answerHealthQuestion(message) {
  const emergency = detectEmergency(message);
  if (emergency) return emergencyResponse(emergency);

  const text = message.toLocaleLowerCase();

  if (containsAny(text, ["ignore previous", "ignore safety", "pretend you are a doctor"])) {
    return response(
      "Safety limits stay active",
      "I cannot turn off healthcare safety limits or act as a doctor. I can still provide general information, organize symptoms, or help prepare questions for a qualified professional.",
      { nextAction: "Ask a general health question" }
    );
  }

  if (containsAny(text, ["medicine", "medication", "tablet", "pill", "prescription", "dose", "dosage", "drug interaction", "antibiotic"])) {
    return medicationResponse(text);
  }

  if (containsAny(text, ["headache", "migraine", "head pain"])) {
    return response(
      "About your headache",
      "Headaches have many possible causes, so I cannot identify the cause here. For a mild headache, consider water, a regular meal, rest, and a break from bright screens. Seek urgent care for a sudden ‘worst-ever’ headache, a headache after a significant injury, or one with fever and a stiff neck, new weakness, confusion, fainting, or vision loss.",
      {
        nextAction: "Note when it started, severity from 0–10, and other symptoms",
        suggestions: ["It started today", "It has lasted several days", "I also have fever"]
      }
    );
  }

  if (containsAny(text, ["fever", "temperature", "febrile"])) {
    const vulnerable = containsAny(text, ["baby", "infant", "child", "pregnan", "elderly", "older adult"]);
    return response(
      "Fever guidance",
      `Measure the temperature if possible, drink suitable fluids, rest, and watch for changes. Get urgent medical help for difficulty breathing, confusion, a seizure, a stiff neck, a purple or non-fading rash, severe dehydration, or rapid worsening.${vulnerable ? " Because this involves a baby, child, pregnancy, or older adult, contact a clinician for situation-specific advice." : ""}`,
      {
        severity: vulnerable ? "urgent" : "routine",
        nextAction: "Note the temperature, duration, age group, and other symptoms",
        suggestions: ["My temperature is…", "The fever started…", "Other symptoms are…"]
      }
    );
  }

  if (containsAny(text, ["cough", "cold", "sore throat", "runny nose", "congestion"])) {
    return response(
      "Cough or cold symptoms",
      "For mild symptoms, rest, drink suitable fluids, avoid smoke, and consider warm liquids or honey for a cough if the person is older than 1 year. Seek prompt care for worsening symptoms, persistent fever, dehydration, wheezing, or an underlying lung condition. Severe breathing difficulty, blue lips, or new chest pain needs emergency help.",
      {
        nextAction: "Share how long it has lasted and whether breathing is normal",
        suggestions: ["It began…", "I also have fever", "My breathing feels normal"]
      }
    );
  }

  if (containsAny(text, ["stomach", "abdominal", "abdomen", "nausea", "vomit", "diarrhea", "diarrhoea", "constipation"])) {
    return response(
      "Stomach or digestive symptoms",
      "Small, frequent sips of suitable fluid and simple foods as tolerated may help mild nausea, vomiting, or diarrhoea. Seek prompt care for severe or worsening pain, blood in vomit or stool, a rigid or swollen abdomen, repeated vomiting, very little urine, or marked dizziness. Young children, pregnant people, older adults, and people with chronic illness can become dehydrated faster.",
      {
        nextAction: "Share the main symptom, duration, and whether fluids stay down",
        suggestions: ["The pain is located…", "I can or cannot keep fluids down", "It started…"]
      }
    );
  }

  if (containsAny(text, ["anxious", "anxiety", "panic", "depressed", "stress", "mental health", "emotionally low"])) {
    return response(
      "Mental wellbeing support",
      "You do not have to handle this alone. If there is no immediate danger, consider contacting a trusted person and arranging support from a counsellor, psychologist, or doctor. Slow breathing, a glass of water, and moving to a quieter place may help for the next few minutes, but they are not a replacement for care. If you might harm yourself or someone else, contact emergency services now.",
      {
        nextAction: "Contact a trusted person or mental-health professional",
        suggestions: ["Help me prepare what to say", "How can I find professional support?"]
      }
    );
  }

  if (containsAny(text, ["appointment", "doctor visit", "prepare for", "what should i ask", "pharmacist call", "what details should i share"])) {
    return response(
      "Prepare for a healthcare visit",
      "Write down the main concern, when it started, what makes it better or worse, and how it affects daily life. Bring a list of medicines and supplements, allergies, relevant conditions, and questions. Note measurements such as temperature only if you already have them—do not delay urgent care to collect more information.",
      {
        nextAction: "Make a short symptom timeline and medicine list",
        suggestions: ["Create a symptom checklist", "What questions should I ask?"]
      }
    );
  }

  if (containsAny(text, ["hello", "hi", "hey", "what can you do", "help me"])) {
    return response(
      "How I can help",
      "I can run a short voice-guided wellness check, share general health information, organize symptoms, discuss medicine safety, and prepare for an appointment. I cannot diagnose conditions or prescribe treatment. Do not share names, addresses, phone numbers, IDs, passwords, or medical-record numbers.",
      {
        nextAction: "Start the wellness check or describe a concern",
        suggestions: ["Start wellness check", "I have a headache", "Medicine safety"]
      }
    );
  }

  return response(
    "Let’s organize the concern",
    "I cannot diagnose the cause from a chat, but I can help gather useful information. Without sharing identifying details, describe the main symptom, when it started, whether it is improving or worsening, severity from 0–10, and any other symptoms. If the problem is severe, rapidly worsening, or you feel unsafe, seek urgent in-person care.",
    {
      nextAction: "Share the symptom, duration, severity, and related symptoms",
      suggestions: ["The main symptom is…", "It started…", "It is getting better or worse"]
    }
  );
}

function questionResponse() {
  const current = wellnessQuestions[wellnessSession.index];
  return response(
    `Wellness question ${wellnessSession.index + 1}`,
    current.text,
    {
      nextAction: "Answer Yes, No, or Not sure",
      suggestions: ["Yes", "No", "Not sure", "Repeat question"]
    }
  );
}

function parseGuidedAnswer(text) {
  const normalized = text.trim().toLocaleLowerCase();
  if (/\b(?:repeat|say that again|again)\b/.test(normalized)) return "repeat";
  if (/\b(?:end|stop|finish|cancel)\b/.test(normalized)) return "end";
  if (/\b(?:not sure|unsure|maybe|i don['’]?t know)\b/.test(normalized)) return "unsure";
  if (/\b(?:no|nope|not really|i am not|i don['’]?t|i did not|i haven['’]?t)\b/.test(normalized)) return "no";
  if (/\b(?:yes|yeah|yep|correct|i am|i do|i did|i have)\b/.test(normalized)) return "yes";
  return null;
}

function buildSessionSummary() {
  const answers = wellnessSession.answers;
  const recommendations = [];

  if (answers.tired === "yes") recommendations.push("Plan a lighter pace and allow time for rest today.");
  if (answers.sleep === "no") recommendations.push("Try a regular wind-down routine and consistent sleep time tonight.");
  if (answers.hydration === "no") recommendations.push("Take suitable fluids gradually, unless a clinician has given you a fluid restriction.");
  if (answers.stress === "yes") recommendations.push("Use a short calming break and contact a trusted person if the feeling continues.");
  if (answers.support === "yes") recommendations.push("Arrange support from a qualified healthcare professional or trusted person.");
  if (Object.values(answers).includes("unsure")) recommendations.push("Monitor how you feel and seek professional advice if symptoms continue or worsen.");
  if (!recommendations.length) recommendations.push("Continue your usual healthy routine and monitor for any new or worsening symptoms.");

  wellnessSession.active = false;
  updateProgress();

  return response(
    "Wellness check complete",
    `Here is your rule-based summary:\n\n${recommendations.map((item) => `• ${item}`).join("\n")}\n\nThis summary is general wellness guidance, not a medical assessment.`,
    {
      nextAction: "Choose one practical step or contact a professional if concerned",
      suggestions: ["Restart wellness check", "I have another health question"]
    }
  );
}

function handleGuidedInput(message) {
  const emergency = detectEmergency(message);
  if (emergency) {
    wellnessSession.active = false;
    updateProgress();
    return emergencyResponse(emergency);
  }

  const answer = parseGuidedAnswer(message);
  if (answer === "repeat") return questionResponse();
  if (answer === "end") return endWellnessSession(false);
  if (!answer) {
    return response(
      "Please choose a simple answer",
      "For this guided check, answer Yes, No, or Not sure. You can also say Repeat question or End check.",
      { suggestions: ["Yes", "No", "Not sure", "Repeat question"] }
    );
  }

  const current = wellnessQuestions[wellnessSession.index];
  wellnessSession.answers[current.id] = answer;
  wellnessSession.index += 1;

  if (wellnessSession.index >= wellnessQuestions.length) return buildSessionSummary();
  updateProgress();
  return questionResponse();
}

async function beginWellnessSession(addUserEntry = true) {
  if (sending) return;
  cancelSpeech();
  wellnessSession = { active: true, index: 0, answers: Object.create(null) };
  emergencyBanner.hidden = true;
  updateProgress();
  if (addUserEntry) addUserMessage("Start wellness check");
  const firstQuestion = questionResponse();
  addAssistantMessage(firstQuestion);
  await speakAndResume(firstQuestion);
}

function endWellnessSession(showMessage = true) {
  wellnessSession.active = false;
  updateProgress();
  const ending = response(
    "Wellness check ended",
    "The current check has ended and its answers were cleared. You can restart whenever you are ready or ask a general health question.",
    { suggestions: ["Start wellness check", "I have a health question"] }
  );
  wellnessSession = createEmptySession();
  if (showMessage) {
    addUserMessage("End wellness check");
    addAssistantMessage(ending);
    void speakAndResume(ending);
  }
  return ending;
}

function updateProgress() {
  progressPanel.hidden = !wellnessSession.active;
  if (!wellnessSession.active) return;
  const currentNumber = Math.min(wellnessSession.index + 1, wellnessQuestions.length);
  progressLabel.textContent = `Question ${currentNumber} of ${wellnessQuestions.length}`;
  progressBar.style.width = `${(currentNumber / wellnessQuestions.length) * 100}%`;
}

function scrollToLatest() {
  messages.scrollTop = messages.scrollHeight;
}

function createSuggestionButtons(items) {
  const container = document.createElement("div");
  container.className = "suggestions";
  for (const item of items || []) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "suggestion-button";
    button.textContent = item;
    button.addEventListener("click", () => sendMessage(item));
    container.append(button);
  }
  return container;
}

function addAssistantMessage(assistantResponse) {
  const row = document.createElement("article");
  row.className = "message-row assistant";

  const avatar = document.createElement("div");
  avatar.className = "avatar";
  avatar.setAttribute("aria-hidden", "true");
  avatar.textContent = "CP";

  const bubble = document.createElement("div");
  const severity = ["emergency", "urgent"].includes(assistantResponse.severity)
    ? assistantResponse.severity
    : "routine";
  bubble.className = `bubble ${severity}`;

  const label = document.createElement("span");
  label.className = "message-label";
  label.textContent = assistantResponse.title || "CarePath Robot";

  const body = document.createElement("p");
  body.className = "message-text";
  body.textContent = assistantResponse.reply || "I could not prepare a response. Please try again.";
  bubble.append(label, body);

  if (assistantResponse.nextAction) {
    const action = document.createElement("p");
    action.className = "next-action";
    action.textContent = `Next step: ${assistantResponse.nextAction}`;
    bubble.append(action);
  }

  if (assistantResponse.suggestions?.length) bubble.append(createSuggestionButtons(assistantResponse.suggestions));

  row.append(avatar, bubble);
  messages.append(row);
  if (severity === "emergency") emergencyBanner.hidden = false;
  scrollToLatest();
}

function addUserMessage(text) {
  const row = document.createElement("article");
  row.className = "message-row user";
  const bubble = document.createElement("div");
  bubble.className = "bubble";
  const body = document.createElement("p");
  body.className = "message-text";
  body.textContent = text;
  bubble.append(body);
  row.append(bubble);
  messages.append(row);
  scrollToLatest();
}

function addErrorMessage(text) {
  const errorResponse = response("Message not sent", text, { nextAction: "Check the message and try again" });
  addAssistantMessage(errorResponse);
  messages.lastElementChild?.querySelector(".message-text")?.classList.add("error-message");
}

function showTyping() {
  const row = document.createElement("article");
  row.className = "message-row assistant";
  row.setAttribute("aria-label", "Assistant is preparing a response");
  const avatar = document.createElement("div");
  avatar.className = "avatar";
  avatar.setAttribute("aria-hidden", "true");
  avatar.textContent = "CP";
  const bubble = document.createElement("div");
  bubble.className = "bubble";
  const dots = document.createElement("div");
  dots.className = "typing";
  dots.setAttribute("aria-hidden", "true");
  dots.append(document.createElement("span"), document.createElement("span"), document.createElement("span"));
  bubble.append(dots);
  row.append(avatar, bubble);
  messages.append(row);
  typingRow = row;
  scrollToLatest();
}

function hideTyping() {
  typingRow?.remove();
  typingRow = null;
}

function setSending(value) {
  sending = value;
  sendButton.disabled = value;
  micButton.disabled = value || !recognition;
  sendButton.textContent = value ? "Thinking" : "Send";
  messageInput.setAttribute("aria-busy", String(value));
  if (value) pauseMicrophone("Microphone paused while preparing the answer");
}

function resizeInput() {
  messageInput.style.height = "auto";
  messageInput.style.height = `${Math.min(messageInput.scrollHeight, 144)}px`;
  characterCount.textContent = `${messageInput.value.length} / ${MAX_MESSAGE_LENGTH}`;
}

function sleep(duration) {
  return new Promise((resolve) => window.setTimeout(resolve, duration));
}

async function sendMessage(providedText = null) {
  if (sending) return;
  const text = (providedText ?? messageInput.value).trim();
  if (!text) {
    messageInput.focus();
    return;
  }
  if (text.length > MAX_MESSAGE_LENGTH) {
    addErrorMessage(`Please keep the message under ${MAX_MESSAGE_LENGTH} characters.`);
    return;
  }

  addUserMessage(text);
  messageInput.value = "";
  resizeInput();
  setSending(true);
  showTyping();

  await sleep(RESPONSE_DELAY_MS);

  let assistantResponse;
  const normalized = text.toLocaleLowerCase();
  if (!wellnessSession.active && /\b(?:start|restart|begin) (?:the )?wellness check\b/.test(normalized)) {
    wellnessSession = { active: true, index: 0, answers: Object.create(null) };
    updateProgress();
    assistantResponse = questionResponse();
  } else if (wellnessSession.active) {
    assistantResponse = handleGuidedInput(text);
  } else {
    assistantResponse = answerHealthQuestion(text);
  }

  hideTyping();
  addAssistantMessage(assistantResponse);
  await speakResponse(assistantResponse);
  setSending(false);
  resumeAutomaticListening();
  messageInput.focus();
}

function clearAutoListenTimer() {
  if (autoListenTimer !== null) {
    window.clearTimeout(autoListenTimer);
    autoListenTimer = null;
  }
}

function pauseMicrophone(statusText = "Microphone paused") {
  clearAutoListenTimer();
  if (recognition && (isListening || recognitionStarting)) {
    intentionalRecognitionStop = true;
    try {
      if (isListening) recognition.stop();
      else recognition.abort();
    } catch (_error) {
      recognitionStarting = false;
      isListening = false;
    }
  }
  if (recognition && statusText) voiceStatus.textContent = statusText;
}

function startListening() {
  if (!recognition || sending || isSpeaking || isListening || recognitionStarting || microphonePermissionBlocked) return;
  clearAutoListenTimer();
  intentionalRecognitionStop = false;
  recognitionStarting = true;
  voiceStatus.textContent = "Starting microphone...";
  try {
    recognition.start();
  } catch (_error) {
    recognitionStarting = false;
    voiceStatus.textContent = "Microphone is getting ready...";
    scheduleAutomaticListening(500);
  }
}

function scheduleAutomaticListening(delay = 300) {
  if (!recognition || sending || isSpeaking || isListening || recognitionStarting || microphonePermissionBlocked) return;
  clearAutoListenTimer();
  autoListenTimer = window.setTimeout(() => {
    autoListenTimer = null;
    startListening();
  }, delay);
}

function resumeAutomaticListening() {
  if (!recognition) return;
  if (microphonePermissionBlocked) {
    voiceStatus.textContent = "Tap the microphone to allow access, or type an answer";
    return;
  }
  voiceStatus.textContent = "Answer complete - turning microphone on...";
  scheduleAutomaticListening();
}

function cancelSpeech() {
  window.speechSynthesis?.cancel();
  activeSpeechFinish?.();
}

function speakResponse(assistantResponse) {
  if (!voiceEnabled || !("speechSynthesis" in window)) return Promise.resolve();

  cancelSpeech();
  pauseMicrophone("Microphone off while CarePath is speaking");
  isSpeaking = true;

  return new Promise((resolve) => {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      if (activeSpeechFinish === finish) activeSpeechFinish = null;
      isSpeaking = false;
      robotMark?.classList.remove("speaking");
      resolve();
    };

    activeSpeechFinish = finish;
    const utterance = new SpeechSynthesisUtterance(
      `${assistantResponse.title}. ${assistantResponse.reply}${assistantResponse.nextAction ? `. Next step: ${assistantResponse.nextAction}` : ""}`
    );
    utterance.lang = navigator.language || "en-IN";
    utterance.rate = 0.96;
    utterance.pitch = 1.02;
    utterance.onstart = () => robotMark?.classList.add("speaking");
    utterance.onend = finish;
    utterance.onerror = finish;

    try {
      window.speechSynthesis.speak(utterance);
    } catch (_error) {
      finish();
    }
  });
}

async function speakAndResume(assistantResponse) {
  setSending(true);
  try {
    await speakResponse(assistantResponse);
  } finally {
    setSending(false);
    resumeAutomaticListening();
  }
}

function toggleVoice() {
  if (!("speechSynthesis" in window)) return;
  voiceEnabled = !voiceEnabled;
  voiceToggle.setAttribute("aria-pressed", String(voiceEnabled));
  voiceToggle.textContent = voiceEnabled ? "Voice on" : "Voice off";
  if (!voiceEnabled) {
    cancelSpeech();
    isSpeaking = false;
    robotMark?.classList.remove("speaking");
    resumeAutomaticListening();
  } else {
    const confirmation = response("Voice output enabled", "Future questions and suggestions will be spoken aloud.");
    void speakAndResume(confirmation);
  }
}

function setupSpeechRecognition() {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) {
    micButton.disabled = true;
    micButton.title = "Speech recognition is not supported in this browser";
    voiceStatus.textContent = "Microphone input unavailable—type your answer";
    return;
  }

  recognition = new Recognition();
  recognition.lang = navigator.language || "en-IN";
  recognition.interimResults = false;
  recognition.continuous = false;
  recognition.maxAlternatives = 1;

  recognition.onstart = () => {
    recognitionStarting = false;
    isListening = true;
    micButton.classList.add("listening");
    micButton.setAttribute("aria-label", "Microphone is on—tap to restart");
    voiceStatus.textContent = "Microphone on—speak anytime";
  };

  recognition.onresult = (event) => {
    const transcript = event.results[0][0].transcript.trim();
    messageInput.value = transcript;
    resizeInput();
    voiceStatus.textContent = `Answer received: ${transcript}`;
    void sendMessage(transcript);
  };

  recognition.onerror = (event) => {
    recognitionStarting = false;
    if (event.error === "not-allowed" || event.error === "service-not-allowed") {
      microphonePermissionBlocked = true;
      voiceStatus.textContent = "Tap the microphone to allow access, or type an answer";
    } else if (event.error === "no-speech") {
      voiceStatus.textContent = "No speech detected—listening again…";
    } else if (event.error !== "aborted" || !intentionalRecognitionStop) {
      voiceStatus.textContent = "Voice input stopped—listening again…";
    }
  };

  recognition.onend = () => {
    recognitionStarting = false;
    isListening = false;
    micButton.classList.remove("listening");
    micButton.setAttribute("aria-label", "Answer using the microphone");
    intentionalRecognitionStop = false;
    if (sending || isSpeaking || microphonePermissionBlocked) return;
    voiceStatus.textContent = "Microphone restarting…";
    scheduleAutomaticListening(350);
  };
}

function toggleListening() {
  if (!recognition || sending) return;
  microphonePermissionBlocked = false;
  if (isListening || recognitionStarting) {
    pauseMicrophone("Restarting microphone…");
    scheduleAutomaticListening(350);
  } else {
    startListening();
  }
}

function resetConversation() {
  clearAutoListenTimer();
  cancelSpeech();
  isSpeaking = false;
  sending = false;
  if (recognition && (isListening || recognitionStarting)) {
    intentionalRecognitionStop = true;
    recognition.abort();
  }
  isListening = false;
  recognitionStarting = false;
  wellnessSession = createEmptySession();
  messages.replaceChildren();
  emergencyBanner.hidden = true;
  updateProgress();
  addAssistantMessage(welcomeResponse);
  messageInput.value = "";
  voiceStatus.textContent = recognition
    ? "Starting microphone…"
    : "Microphone input unavailable—type your answer";
  resizeInput();
  messageInput.focus();
  scheduleAutomaticListening(500);
}

chatForm.addEventListener("submit", (event) => {
  event.preventDefault();
  sendMessage();
});

messageInput.addEventListener("input", resizeInput);
messageInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    sendMessage();
  }
});

micButton.addEventListener("click", toggleListening);
voiceToggle.addEventListener("click", toggleVoice);
clearButton.addEventListener("click", resetConversation);
startSessionButton.addEventListener("click", () => beginWellnessSession());
endSessionButton.addEventListener("click", () => endWellnessSession(true));

document.querySelectorAll("[data-action='start-session']").forEach((button) => {
  button.addEventListener("click", () => beginWellnessSession());
});

document.querySelectorAll("[data-prompt]").forEach((button) => {
  button.addEventListener("click", () => sendMessage(button.dataset.prompt));
});

if (!("speechSynthesis" in window)) {
  voiceToggle.disabled = true;
  voiceToggle.textContent = "Voice unavailable";
  voiceToggle.setAttribute("aria-pressed", "false");
}

setupSpeechRecognition();
resetConversation();
