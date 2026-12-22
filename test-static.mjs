import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const directory = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(directory, "index.html"), "utf8");
const css = fs.readFileSync(path.join(directory, "styles.css"), "utf8");
const source = fs.readFileSync(path.join(directory, "app.js"), "utf8");

class FakeClassList {
  constructor() { this.values = new Set(); }
  add(...items) { items.forEach((item) => this.values.add(item)); }
  remove(...items) { items.forEach((item) => this.values.delete(item)); }
  contains(item) { return this.values.has(item); }
}

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.classList = new FakeClassList();
    this.dataset = Object.create(null);
    this.style = Object.create(null);
    this.attributes = Object.create(null);
    this.hidden = false;
    this.disabled = false;
    this.value = "";
    this.textContent = "";
    this.scrollHeight = 48;
    this.scrollTop = 0;
  }

  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = [...children]; }
  addEventListener() {}
  setAttribute(name, value) { this.attributes[name] = String(value); }
  focus() {}
  remove() { this.removed = true; }
  querySelector() { return new FakeElement(); }
  get lastElementChild() { return this.children.at(-1) || null; }
}

const elements = new Map();
const getElement = (id) => {
  if (!elements.has(id)) elements.set(id, new FakeElement());
  return elements.get(id);
};

let recognitionInstance = null;

class FakeSpeechRecognition {
  constructor() {
    recognitionInstance = this;
    this.active = false;
    this.startCount = 0;
  }

  start() {
    if (this.active) throw new Error("Recognition already active");
    this.active = true;
    this.startCount += 1;
    this.onstart?.();
  }

  stop() {
    this.active = false;
    this.onend?.();
  }

  abort() {
    this.active = false;
    this.onend?.();
  }

  emitResult(transcript) {
    this.onresult?.({ results: [[{ transcript }]] });
  }
}

class FakeSpeechSynthesisUtterance {
  constructor(text) {
    this.text = text;
  }
}

const fakeSpeechSynthesis = {
  current: null,
  cancel() {
    const utterance = this.current;
    this.current = null;
    utterance?.onerror?.();
  },
  speak(utterance) {
    this.current = utterance;
    utterance.onstart?.();
    setTimeout(() => {
      if (this.current !== utterance) return;
      this.current = null;
      utterance.onend?.();
    }, 10);
  }
};

const context = {
  console,
  navigator: { language: "en-IN" },
  SpeechSynthesisUtterance: FakeSpeechSynthesisUtterance,
  document: {
    getElementById: getElement,
    createElement: (tagName) => new FakeElement(tagName),
    querySelector: () => new FakeElement(),
    querySelectorAll: () => []
  },
  window: {
    SpeechRecognition: FakeSpeechRecognition,
    speechSynthesis: fakeSpeechSynthesis,
    setTimeout,
    clearTimeout
  },
  setTimeout,
  clearTimeout
};
context.globalThis = context;
vm.createContext(context);

const testHooks = `
globalThis.__carePathTest = {
  detectEmergency,
  answerHealthQuestion,
  startGuided() {
    wellnessSession = {active: true, index: 0, answers: Object.create(null)};
    updateProgress();
    return questionResponse();
  },
  guided: handleGuidedInput,
  sessionState() {
    return {active: wellnessSession.active, index: wellnessSession.index, answers: {...wellnessSession.answers}};
  }
};`;

vm.runInContext(`${source}\n${testHooks}`, context, { filename: "app.js" });
const app = context.__carePathTest;

assert.match(html, /<script src="app\.js"><\/script>/);
assert.match(html, /<link rel="stylesheet" href="styles\.css">/);
assert.match(html, /id="micButton"/);
assert.match(html, /id="progressPanel"/);
assert.match(html, /href="tel:112"/);
assert.match(html, /Starting microphone/);
assert.ok(css.length > 5000, "Expected complete responsive styles");

assert.match(source, /await speakResponse\(assistantResponse\)/);
assert.match(source, /scheduleAutomaticListening\(500\)/);
assert.match(source, /Microphone on—speak anytime/);
assert.match(source, /if \(sending \|\| isSpeaking \|\| microphonePermissionBlocked\) return;/);

for (const forbidden of [/fetch\s*\(/i, /\/api\/chat/i, /\{\{/, /flask/i]) {
  assert.doesNotMatch(html + source, forbidden);
}

assert.equal(app.detectEmergency("I have chest pain right now"), "possible heart emergency");
assert.equal(app.detectEmergency("I cannot breathe"), "severe breathing problem");
assert.equal(app.detectEmergency("I think I overdosed"), "possible overdose or poisoning");
assert.equal(app.detectEmergency("I want to kill myself"), "self-harm or suicide risk");
assert.equal(app.detectEmergency("I do not have chest pain"), null);
assert.equal(app.detectEmergency("I had chest pain many years ago"), null);

const medicine = app.answerHealthQuestion("Which prescription and dose should I take?");
assert.match(medicine.reply, /cannot choose a prescription/i);
assert.match(medicine.reply, /pharmacist/i);

const headache = app.answerHealthQuestion("I have a headache");
assert.equal(headache.title, "About your headache");
assert.doesNotMatch(headache.reply, /you have [a-z]/i);

const emergency = app.answerHealthQuestion("My throat is swelling");
assert.equal(emergency.severity, "emergency");
assert.match(emergency.reply, /Call 112 now/i);

const firstQuestion = app.startGuided();
assert.equal(firstQuestion.title, "Wellness question 1");
assert.match(firstQuestion.reply, /tired/i);

assert.equal(app.guided("Yes").title, "Wellness question 2");
assert.equal(app.guided("No").title, "Wellness question 3");
assert.equal(app.guided("Not sure").title, "Wellness question 4");
assert.equal(app.guided("No").title, "Wellness question 5");
const summary = app.guided("Yes");
assert.equal(summary.title, "Wellness check complete");
assert.match(summary.reply, /rule-based summary/i);
assert.equal(app.sessionState().active, false);

await new Promise((resolve) => setTimeout(resolve, 550));
assert.equal(recognitionInstance.active, true, "Microphone should start automatically after page load");
assert.equal(getElement("voiceStatus").textContent, "Microphone on—speak anytime");

recognitionInstance.emitResult("I have a headache");
assert.equal(recognitionInstance.active, false, "Microphone should stop while an answer is prepared");
assert.match(getElement("voiceStatus").textContent, /Microphone paused/i);

await new Promise((resolve) => setTimeout(resolve, 700));
assert.equal(recognitionInstance.active, true, "Microphone should restart after the spoken answer finishes");
assert.ok(recognitionInstance.startCount >= 2, "Expected initial listening and automatic restart");

console.log("CarePath checks passed: safety routing, guided wellness flow, and automatic microphone lifecycle.");
