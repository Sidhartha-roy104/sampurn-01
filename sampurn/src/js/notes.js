const Notes = (() => {

  let _userId = null;
  let _searchMode = false;

  function init(userId){

    _userId = userId;

    _bind();

    _loadToday();

  }

  function _bind(){

    const notesOpen =
      document.getElementById("notes-open");

    const notesOverlay =
      document.getElementById("notes-overlay");

    const notesClose =
      document.getElementById("notes-close");

    const notesSearchBtn =
      document.getElementById("notes-search-btn");

    const notesSearchInput =
      document.getElementById("notes-search-input");

    notesOpen.addEventListener("click", () => {

      notesOverlay.classList.add("show");

      _exitSearchMode();

    });

    notesClose.addEventListener("click", () => {

      notesOverlay.classList.remove("show");
      void _saveNow();

    });

    notesOverlay.addEventListener("click", (e) => {

      if(e.target === notesOverlay){

        notesOverlay.classList.remove("show");
        void _saveNow();

      }

    });

    notesSearchBtn.addEventListener("click", () => {

      _toggleSearchMode();

    });

    notesSearchInput.addEventListener("input", (e) => {

      _search(e.target.value);

    });

    const notesInput = document.getElementById("notes-input");
    notesInput.addEventListener("input", _autoSave);
    notesInput.addEventListener("blur", () => { void _saveNow(); });

  }

  let saveTimeout = null;
  let saveVersion = 0;
  let persistedVersion = -1;
  let saveInFlight = null;

  function _autoSave() {

    saveVersion += 1;
    clearTimeout(saveTimeout);
    saveTimeout = setTimeout(() => { void _saveNow(); }, 800);

  }

  async function _saveNow() {

    clearTimeout(saveTimeout);
    saveTimeout = null;

    if (!_userId) return;
    if (saveInFlight) {
      await saveInFlight;
      if (persistedVersion >= saveVersion) return;
      return _saveNow();
    }

    const version = saveVersion;
    const text = document.getElementById("notes-input").value;
    const today = Utils.todayStr();

    saveInFlight = (async () => {
      const { error } = await supabaseClient
        .from("notes")
        .upsert({
          userId: _userId,
          note_date: today,
          text,
          updated_at: new Date().toISOString()
        }, {
          onConflict: "userId,note_date"
        });

      if (error) {
        console.error(`[Notes Save] Could not save today's note: ${error.message}`, error);
        return false;
      }

      persistedVersion = version;
      return true;
    })();

    let saved = false;
    try {
      saved = await saveInFlight;
    } finally {
      saveInFlight = null;
    }

    if (saved && persistedVersion < saveVersion) void _saveNow();

  }

  /* LOAD TODAY */

async function _loadToday() {

  const today = Utils.todayStr();

  const { data, error } = await supabaseClient
    .from("notes")
    .select("*")
    .eq("userId", _userId)
    .eq("note_date", today)
    .maybeSingle();

  if(error && error.code !== "PGRST116"){
    console.error(`[Notes Load] Could not load today's note: ${error.message}`, error);
    return;
  }

  document.getElementById("notes-input").value =
    data?.text || "";
  saveVersion = 0;
  persistedVersion = 0;
  clearTimeout(saveTimeout);
  saveTimeout = null;

}

  /* SEARCH TOGGLE */

  function _toggleSearchMode(){

    _searchMode = !_searchMode;

    const searchWrap =
      document.getElementById("notes-search-input-wrap");

    const editorWrap =
      document.getElementById("notes-editor-wrap");

    const resultsWrap =
      document.getElementById("notes-results-wrap");

    if(_searchMode){

      searchWrap.classList.remove("hidden");

      editorWrap.classList.add("hidden");

      resultsWrap.classList.add("hidden");

      document
        .getElementById("notes-search-input")
        .focus();

    } else {

      _exitSearchMode();

    }

  }

  function _exitSearchMode(){

    _searchMode = false;

    const searchWrap =
      document.getElementById("notes-search-input-wrap");

    const editorWrap =
      document.getElementById("notes-editor-wrap");

    const resultsWrap =
      document.getElementById("notes-results-wrap");

    searchWrap.classList.add("hidden");

    editorWrap.classList.remove("hidden");

    resultsWrap.classList.add("hidden");

    document
      .getElementById("notes-search-input")
      .value = "";

  }

  /* SEARCH */

function _parseSearchQuery(query) {
  const dateTokens = query.match(/\d{4}-\d{2}-\d{2}/g) || [];
  const validDates = dateTokens.filter(date => {
    const parsed = Utils.parseDate(date);
    return Utils.dateStr(parsed) === date;
  });
  const dates = [...new Set(validDates)].sort();
  const keyword = query
    .replace(/\d{4}-\d{2}-\d{2}/g, '')
    .replace(/\b(?:date|from|to|through)\s*:/gi, '')
    .replace(/\b(?:to|through)\b/gi, ' ')
    .trim();

  if (dates.length > 1) {
    return { dateFrom: dates[0], dateTo: dates[dates.length - 1], keyword };
  }
  if (dates.length === 1) return { date: dates[0], keyword };
  return { keyword: query.trim() };
}

async function _search(query){

  const filters = _parseSearchQuery(query);
  if(!filters.keyword && !filters.date && !filters.dateFrom && !filters.dateTo){

    document
      .getElementById("notes-results-wrap")
      .classList.add("hidden");

    return;
  }

  try {
    const data = await DB.searchNotes(_userId, filters);
    const results = (data || []).map(note => ({
      dateStr: note.note_date.replaceAll("-", ""),
      text: note.text,
      time: note.updated_at
    }));

    _displayResults(results);
  } catch(error){
    console.error("[Notes Search]", error);
    return;
  }

}

  function _displayResults(results){

    const resultsWrap =
      document.getElementById("notes-results-wrap");

    const resultsContainer =
      document.getElementById("notes-results");

    if(results.length === 0){

      resultsContainer.innerHTML =
        '<div style="color:#8f8a82;text-align:center;padding:20px">No notes found</div>';

      resultsWrap.classList.remove("hidden");

      return;

    }

    resultsContainer.innerHTML = results.map((result, idx) => `

      <div class="notes-result-item" data-idx="${idx}">

        <div class="notes-result-date">${_formatDate(result.dateStr)}</div>

        <div class="notes-result-text">${Utils.escHtml(result.text)}</div>

      </div>

    `).join("");

    resultsWrap.classList.remove("hidden");

    document.querySelectorAll(".notes-result-item").forEach((item, idx) => {

      item.addEventListener("click", () => _loadOldNote(results[idx]));

    });

  }

  function _formatDate(dateStr){

    if(!dateStr) return "Unknown";

    const year = parseInt(dateStr.slice(0, 4));

    const month = parseInt(dateStr.slice(4, 6));

    const day = parseInt(dateStr.slice(6, 8));

    const d = new Date(year, month - 1, day);

    return d.toLocaleDateString("en-US", {

      month: "short",

      day: "numeric",

      year: year !== new Date().getFullYear() ? "numeric" : undefined

    });

  }

  function _loadOldNote(noteData){

    _exitSearchMode();

    document
      .getElementById("notes-input")
      .value = noteData.text;

  }

  function newDay(date){

    _exitSearchMode();

    _loadToday();

  }

  return { init, newDay };

})();