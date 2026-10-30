const Notes = (() => {

  let _userId = null;
  let _searchMode = false;
  let _activeDate = Utils.todayStr();
  let _attachments = [];

  function init(userId){
    _userId = userId;
    _activeDate = Utils.todayStr();
    _bind();
    _loadToday();
  }

  function _bind(){
    const notesOpen = document.getElementById("notes-open");
    const notesOverlay = document.getElementById("notes-overlay");
    const notesClose = document.getElementById("notes-close");
    const notesSearchBtn = document.getElementById("notes-search-btn");
    const notesSearchInput = document.getElementById("notes-search-input");
    const notesInput = document.getElementById("notes-input");

    notesOpen.addEventListener("click", () => {
      notesOverlay.classList.add("show");
      _exitSearchMode();
      // Ensure we are viewing today
      if (_activeDate !== Utils.todayStr()) {
        _activeDate = Utils.todayStr();
        _loadToday();
      } else {
        _loadAttachments(_activeDate);
      }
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

    notesInput.addEventListener("input", _autoSave);
    notesInput.addEventListener("blur", () => { void _saveNow(); });

    _bindAttachments();
  }

  /* ── ATTACHMENTS (POCKET DROP) ── */

  function _bindAttachments() {
    const uploadBtn = document.getElementById("notes-upload-btn");
    const fileInput = document.getElementById("notes-file-input");
    const dropzone = document.getElementById("notes-dropzone");
    const modal = document.getElementById("notes-modal");

    if (uploadBtn && fileInput) {
      uploadBtn.addEventListener("click", () => fileInput.click());
      fileInput.addEventListener("change", (e) => {
        if (e.target.files && e.target.files.length > 0) {
          _handleFiles(Array.from(e.target.files));
          fileInput.value = "";
        }
      });
    }

    // Drag and Drop support
    if (dropzone) {
      const highlight = (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.add("drag-over");
      };

      const unhighlight = (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.remove("drag-over");
      };

      ['dragenter', 'dragover'].forEach(name => {
        dropzone.addEventListener(name, highlight, false);
        if (modal) modal.addEventListener(name, highlight, false);
      });

      ['dragleave', 'drop'].forEach(name => {
        dropzone.addEventListener(name, unhighlight, false);
        if (modal) modal.addEventListener(name, unhighlight, false);
      });

      dropzone.addEventListener("drop", (e) => {
        unhighlight(e);
        const dt = e.dataTransfer;
        if (dt && dt.files && dt.files.length > 0) {
          _handleFiles(Array.from(dt.files));
        }
      });
    }
  }

  function _setStatus(text, showSpinner = false) {
    const statusWrap = document.getElementById("notes-upload-status");
    const statusText = document.getElementById("notes-upload-status-text");
    const spinner = statusWrap?.querySelector(".notes-spinner");

    if (!statusWrap || !statusText) return;

    if (!text) {
      statusWrap.classList.add("hidden");
      return;
    }

    statusText.textContent = text;
    if (spinner) spinner.style.display = showSpinner ? "block" : "none";
    statusWrap.classList.remove("hidden");
  }

  function _fmtSize(bytes) {
    if (!bytes || bytes <= 0) return "0 B";
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  }

  async function _compressImage(file, maxDimension = 1600, quality = 0.82) {
    if (!file.type.startsWith("image/") || file.type === "image/gif" || file.type === "image/svg+xml") {
      return file;
    }
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          let { width, height } = img;
          if (width > maxDimension || height > maxDimension) {
            if (width > height) {
              height = Math.round((height * maxDimension) / width);
              width = maxDimension;
            } else {
              width = Math.round((width * maxDimension) / height);
              height = maxDimension;
            }
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, width, height);

          canvas.toBlob(
            (blob) => {
              if (!blob || blob.size >= file.size) {
                resolve(file);
              } else {
                const baseName = (file.name || "image").replace(/\.[^/.]+$/, "");
                const compressedFile = new File([blob], `${baseName}.jpg`, {
                  type: "image/jpeg",
                  lastModified: Date.now()
                });
                resolve(compressedFile);
              }
            },
            "image/jpeg",
            quality
          );
        };
        img.onerror = () => resolve(file);
        img.src = e.target.result;
      };
      reader.onerror = () => resolve(file);
      reader.readAsDataURL(file);
    });
  }

  async function _handleFiles(files) {
    if (!_userId) return;

    for (const file of files) {
      const isImg = file.type.startsWith("image/");
      const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");

      if (!isImg && !isPdf) {
        _setStatus(`Skipped "${file.name}": Only images and PDFs are supported.`, false);
        setTimeout(() => _setStatus(""), 4000);
        continue;
      }

      if (isPdf && file.size > 10 * 1024 * 1024) {
        _setStatus(`"${file.name}" exceeds 10MB limit.`, false);
        setTimeout(() => _setStatus(""), 4000);
        continue;
      }

      try {
        let uploadFile = file;
        if (isImg) {
          _setStatus(`Optimizing ${file.name}…`, true);
          uploadFile = await _compressImage(file);
        }

        _setStatus(`Uploading ${uploadFile.name} to cloud…`, true);
        const { filePath } = await DB.uploadPocketFile(_userId, _activeDate, uploadFile);

        _setStatus(`Saving attachment…`, true);
        const savedRecord = await DB.addAttachmentRecord(_userId, _activeDate, {
          fileName: uploadFile.name,
          filePath,
          fileSize: uploadFile.size,
          fileType: uploadFile.type || (isPdf ? 'application/pdf' : 'image/jpeg')
        });

        _attachments.push(savedRecord);
        _renderAttachments();

        _setStatus(`Uploaded ${uploadFile.name} ✨`, false);
        setTimeout(() => _setStatus(""), 2500);

      } catch (err) {
        console.error("[Pocket Drop Upload]", err);
        _setStatus(`Upload failed: ${err.message || "Ensure 'pocket_files' bucket exists in Supabase."}`, false);
        setTimeout(() => _setStatus(""), 6000);
      }
    }
  }

  async function _loadAttachments(dateStr) {
    if (!_userId) return;
    try {
      _attachments = await DB.getAttachmentsForDate(_userId, dateStr);
      _renderAttachments();
    } catch (err) {
      console.error("[Pocket Drop Load]", err);
      _attachments = [];
      _renderAttachments();
    }
  }

  function _renderAttachments() {
    const list = document.getElementById("notes-attachments-list");
    if (!list) return;

    if (!_attachments || _attachments.length === 0) {
      list.innerHTML = "";
      return;
    }

    list.innerHTML = _attachments.map((att, idx) => {
      const isImg = (att.file_type || "").startsWith("image/");
      const icon = isImg ? "🖼️" : "📄";
      const sizeStr = _fmtSize(att.file_size);

      return `
        <div class="notes-att-chip" id="att-chip-${att.id}">
          <div class="notes-att-left">
            <div class="notes-att-icon">${icon}</div>
            <div class="notes-att-info">
              <span class="notes-att-name" title="${Utils.escHtml(att.file_name)}">${Utils.escHtml(att.file_name)}</span>
              <span class="notes-att-size">${sizeStr}</span>
            </div>
          </div>
          <div class="notes-att-actions">
            <button 
              type="button" 
              class="notes-att-dl" 
              onclick="Notes.downloadAttachment('${att.file_path}', '${Utils.escHtml(att.file_name)}')"
              title="Download to this device"
            >
              ↓ Get
            </button>
            <button 
              type="button" 
              class="notes-att-del" 
              onclick="Notes.deleteAttachment('${att.id}', '${att.file_path}', ${idx})"
              title="Delete attachment"
            >
              ×
            </button>
          </div>
        </div>
      `;
    }).join("");
  }

  async function downloadAttachment(filePath, fileName) {
    try {
      _setStatus(`Downloading ${fileName}…`, true);
      await DB.downloadAttachment(filePath, fileName);
      _setStatus("");
    } catch (err) {
      console.error("[Notes Download]", err);
      _setStatus(`Download error: ${err.message}`, false);
      setTimeout(() => _setStatus(""), 4000);
    }
  }

  async function deleteAttachment(attachmentId, filePath, index) {
    try {
      // Optimistic removal from UI
      _attachments.splice(index, 1);
      _renderAttachments();

      await DB.deleteAttachment(attachmentId, filePath);
    } catch (err) {
      console.error("[Notes Delete Attachment]", err);
      // Reload attachments on failure
      await _loadAttachments(_activeDate);
    }
  }

  /* ── AUTO-SAVE LOGIC ── */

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
    const dateStr = _activeDate || Utils.todayStr();

    saveInFlight = (async () => {
      const { error } = await supabaseClient
        .from("notes")
        .upsert({
          userId: _userId,
          note_date: dateStr,
          text,
          updated_at: new Date().toISOString()
        }, {
          onConflict: "userId,note_date"
        });

      if (error) {
        console.error(`[Notes Save] Could not save note: ${error.message}`, error);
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

  /* ── LOAD TODAY ── */

  async function _loadToday() {
    _activeDate = Utils.todayStr();

    const { data, error } = await supabaseClient
      .from("notes")
      .select("*")
      .eq("userId", _userId)
      .eq("note_date", _activeDate)
      .maybeSingle();

    if(error && error.code !== "PGRST116"){
      console.error(`[Notes Load] Could not load today's note: ${error.message}`, error);
      return;
    }

    document.getElementById("notes-input").value = data?.text || "";
    saveVersion = 0;
    persistedVersion = 0;
    clearTimeout(saveTimeout);
    saveTimeout = null;

    // Load attachments for today
    await _loadAttachments(_activeDate);
  }

  /* ── SEARCH TOGGLE & PARSING ── */

  function _toggleSearchMode(){
    _searchMode = !_searchMode;

    const searchWrap = document.getElementById("notes-search-input-wrap");
    const editorWrap = document.getElementById("notes-editor-wrap");
    const resultsWrap = document.getElementById("notes-results-wrap");

    if(_searchMode){
      searchWrap.classList.remove("hidden");
      editorWrap.classList.add("hidden");
      resultsWrap.classList.add("hidden");
      document.getElementById("notes-search-input").focus();
    } else {
      _exitSearchMode();
    }
  }

  function _exitSearchMode(){
    _searchMode = false;

    const searchWrap = document.getElementById("notes-search-input-wrap");
    const editorWrap = document.getElementById("notes-editor-wrap");
    const resultsWrap = document.getElementById("notes-results-wrap");

    searchWrap.classList.add("hidden");
    editorWrap.classList.remove("hidden");
    resultsWrap.classList.add("hidden");

    document.getElementById("notes-search-input").value = "";
  }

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
      document.getElementById("notes-results-wrap").classList.add("hidden");
      return;
    }

    try {
      const data = await DB.searchNotes(_userId, filters);
      const results = (data || []).map(note => ({
        dateKey: note.note_date,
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
    const resultsWrap = document.getElementById("notes-results-wrap");
    const resultsContainer = document.getElementById("notes-results");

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

  async function _loadOldNote(noteData){
    _exitSearchMode();
    _activeDate = noteData.dateKey || Utils.todayStr();
    document.getElementById("notes-input").value = noteData.text;
    await _loadAttachments(_activeDate);
  }

  function newDay(date){
    _exitSearchMode();
    _loadToday();
  }

  return { init, newDay, downloadAttachment, deleteAttachment };

})();