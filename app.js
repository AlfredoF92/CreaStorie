const DB_NAME = "creaStorieDB";
const DB_VERSION = 1;
const STORY_STORE = "stories";
const SENTENCE_STORE = "sentences";

const LANGUAGES = ["ITALIANO", "POLACCO", "SPAGNOLO", "INGLESE"];

const storyForm = document.getElementById("story-form");
const sentenceForm = document.getElementById("sentence-form");
const storiesList = document.getElementById("stories-list");
const storyDetailPanel = document.getElementById("story-detail-panel");
const storyDetail = document.getElementById("story-detail");
const sentencesList = document.getElementById("sentences-list");
const originalLanguageSelect = document.getElementById("original-language");
const targetLanguageSelect = document.getElementById("target-language");
const titleInput = document.getElementById("title");
const plotInput = document.getElementById("plot");
const originalSentenceInput = document.getElementById("original-sentence");
const translatedSentenceInput = document.getElementById("translated-sentence");

const storyCardTemplate = document.getElementById("story-card-template");
const sentenceCardTemplate = document.getElementById("sentence-card-template");

let db;
let selectedStory = null;

boot();

async function boot() {
  db = await openDatabase();
  fillLanguageOptions();
  bindEvents();
  await refreshStories();
}

function fillLanguageOptions() {
  for (const language of LANGUAGES) {
    const optionOriginal = new Option(language, language);
    const optionTarget = new Option(language, language);
    originalLanguageSelect.add(optionOriginal);
    targetLanguageSelect.add(optionTarget);
  }
  originalLanguageSelect.value = "ITALIANO";
  targetLanguageSelect.value = "INGLESE";
}

function bindEvents() {
  storyForm.addEventListener("submit", onCreateStory);
  sentenceForm.addEventListener("submit", onCreateSentence);
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const database = request.result;

      if (!database.objectStoreNames.contains(STORY_STORE)) {
        database.createObjectStore(STORY_STORE, { keyPath: "id", autoIncrement: true });
      }

      if (!database.objectStoreNames.contains(SENTENCE_STORE)) {
        const sentenceStore = database.createObjectStore(SENTENCE_STORE, { keyPath: "id", autoIncrement: true });
        sentenceStore.createIndex("storyId", "storyId", { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function tx(storeName, mode = "readonly") {
  return db.transaction(storeName, mode).objectStore(storeName);
}

function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function onCreateStory(event) {
  event.preventDefault();

  const title = titleInput.value.trim();
  const plot = plotInput.value.trim();
  const originalLanguage = originalLanguageSelect.value;
  const targetLanguage = targetLanguageSelect.value;

  if (!title || !plot) {
    return;
  }

  if (originalLanguage === targetLanguage) {
    alert("Seleziona due lingue diverse.");
    return;
  }

  const story = {
    title,
    plot,
    originalLanguage,
    targetLanguage,
    createdAt: new Date().toISOString(),
  };

  await requestToPromise(tx(STORY_STORE, "readwrite").add(story));

  storyForm.reset();
  originalLanguageSelect.value = "ITALIANO";
  targetLanguageSelect.value = "INGLESE";
  await refreshStories();
}

async function onCreateSentence(event) {
  event.preventDefault();

  if (!selectedStory) {
    return;
  }

  const originalText = originalSentenceInput.value.trim();
  const translatedText = translatedSentenceInput.value.trim();

  if (!originalText || !translatedText) {
    return;
  }

  const sentence = {
    storyId: selectedStory.id,
    originalText,
    translatedText,
    createdAt: new Date().toISOString(),
  };

  await requestToPromise(tx(SENTENCE_STORE, "readwrite").add(sentence));

  sentenceForm.reset();
  await refreshSentences(selectedStory.id);
}

async function refreshStories() {
  storiesList.innerHTML = "";

  const stories = await requestToPromise(tx(STORY_STORE).getAll());

  if (stories.length === 0) {
    storiesList.textContent = "Nessuna storia presente.";
    resetStoryDetail();
    return;
  }

  for (const story of stories) {
    const fragment = storyCardTemplate.content.cloneNode(true);
    fragment.querySelector(".story-title").textContent = story.title;
    fragment.querySelector(".story-plot").textContent = story.plot;
    fragment.querySelector(".story-lang").textContent = `${story.originalLanguage} → ${story.targetLanguage}`;

    fragment.querySelector(".open-story").addEventListener("click", async () => {
      selectedStory = story;
      renderStoryDetail(story);
      await refreshSentences(story.id);
    });

    fragment.querySelector(".delete-story").addEventListener("click", async () => {
      const confirmDelete = confirm(`Eliminare la storia "${story.title}"?`);
      if (!confirmDelete) {
        return;
      }

      await requestToPromise(tx(STORY_STORE, "readwrite").delete(story.id));
      await deleteSentencesByStory(story.id);

      if (selectedStory?.id === story.id) {
        resetStoryDetail();
      }

      await refreshStories();
    });

    storiesList.append(fragment);
  }
}

function renderStoryDetail(story) {
  storyDetailPanel.classList.remove("hidden");
  storyDetail.innerHTML = `
    <h3>${story.title}</h3>
    <p><strong>Trama:</strong> ${story.plot}</p>
    <p><strong>Lingue:</strong> ${story.originalLanguage} → ${story.targetLanguage}</p>
  `;
}

async function refreshSentences(storyId) {
  sentencesList.innerHTML = "";

  const allSentences = await requestToPromise(tx(SENTENCE_STORE).getAll());
  const storySentences = allSentences
    .filter((sentence) => sentence.storyId === storyId)
    .sort((a, b) => a.id - b.id);

  if (storySentences.length === 0) {
    sentencesList.textContent = "Nessuna frase per questa storia.";
    return;
  }

  for (const sentence of storySentences) {
    const fragment = sentenceCardTemplate.content.cloneNode(true);
    fragment.querySelector(".sentence-original").textContent = `${selectedStory.originalLanguage}: ${sentence.originalText}`;
    fragment.querySelector(".sentence-translation").textContent = `${selectedStory.targetLanguage}: ${sentence.translatedText}`;

    fragment.querySelector(".delete-sentence").addEventListener("click", async () => {
      await requestToPromise(tx(SENTENCE_STORE, "readwrite").delete(sentence.id));
      await refreshSentences(storyId);
    });

    sentencesList.append(fragment);
  }
}

async function deleteSentencesByStory(storyId) {
  const allSentences = await requestToPromise(tx(SENTENCE_STORE).getAll());
  const toDelete = allSentences.filter((sentence) => sentence.storyId === storyId);

  for (const sentence of toDelete) {
    await requestToPromise(tx(SENTENCE_STORE, "readwrite").delete(sentence.id));
  }
}

function resetStoryDetail() {
  selectedStory = null;
  storyDetailPanel.classList.add("hidden");
  storyDetail.innerHTML = "";
  sentencesList.innerHTML = "";
  sentenceForm.reset();
}
