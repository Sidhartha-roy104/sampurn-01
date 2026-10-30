/** Supabase data layer for Sampūrṇ. */
const DB = (() => {
  function mapHabit(h) {
    if (!h) return h;
    return {
      ...h,
      addedAt: h.added_at,
      doneAt: h.done_at,
      updatedAt: h.updated_at,
      userId: h.userId
    };
  }

  async function getHabitsForDate(userId, dateStr) {
    const { data, error } = await supabaseClient.from('habits').select('*')
      .eq('userId', userId).eq('date', dateStr).order('added_at', { ascending: true });
    if (error) throw error;
    return (data || []).map(mapHabit);
  }

  async function getHabitsForDates(userId, dates) {
    if (!dates.length) return {};
    const { data, error } = await supabaseClient.from('habits').select('*')
      .eq('userId', userId).in('date', dates).order('added_at', { ascending: true });
    if (error) throw error;
    const grouped = {};
    (data || []).map(mapHabit).forEach(h => {
      if (!grouped[h.date]) grouped[h.date] = [];
      grouped[h.date].push(h);
    });
    return grouped;
  }

  async function getAllDates(userId) {
    const { data, error } = await supabaseClient.from('habits').select('date')
      .eq('userId', userId).order('date', { ascending: false });
    if (error) throw error;
    return [...new Set((data || []).map(h => h.date))];
  }

  async function addHabit(userId, dateStr, name, emoji) {
    const { data, error } = await supabaseClient.from('habits').insert({
      userId, date: dateStr, name: name.trim(), emoji, done: false, done_at: null
    }).select('*').single();
    if (error) throw error;
    return mapHabit(data);
  }

  async function toggleHabit(habitId, done) {
    const { data, error } = await supabaseClient.from('habits').update({
      done, done_at: done ? new Date().toISOString() : null
    }).eq('id', habitId).select('*').single();
    if (error) throw error;
    return mapHabit(data);
  }

  async function deleteHabit(habitId) {
    const { error } = await supabaseClient.from('habits').delete().eq('id', habitId);
    if (error) throw error;
  }

  async function searchNotes(userId, { date, dateFrom, dateTo, keyword } = {}) {
    let query = supabaseClient.from('notes').select('*').eq('userId', userId);
    if (date) query = query.eq('note_date', date);
    else {
      if (dateFrom) query = query.gte('note_date', dateFrom);
      if (dateTo) query = query.lte('note_date', dateTo);
    }
    if (keyword) {
      const escaped = keyword.replace(/[\\%_]/g, '\\$&');
      query = query.ilike('text', `%${escaped}%`);
    }
    const { data, error } = await query.order('note_date', { ascending: false });
    if (error) throw error;
    return data || [];
  }

  function calcStreak(habitsByDate, today = Utils.todayStr()) {
    let streak = 0;
    const d = Utils.parseDate(today);
    while (true) {
      const key = Utils.dateStr(d);
      const habits = habitsByDate[key] || [];
      if (habits.length > 0 && habits.every(habit => habit.done === true)) {
        streak++;
        d.setDate(d.getDate() - 1);
      } else break;
    }
    return streak;
  }

  /* ── Pocket Attachments (Images & PDFs) ── */
  async function getAttachmentsForDate(userId, dateStr) {
    const { data, error } = await supabaseClient
      .from('note_attachments')
      .select('*')
      .eq('userId', userId)
      .eq('note_date', dateStr)
      .order('created_at', { ascending: true });
    if (error) {
      // If table doesn't exist yet, warn gracefully rather than breaking notes
      console.warn('[DB] note_attachments fetch notice:', error.message);
      return [];
    }
    return data || [];
  }

  async function uploadPocketFile(userId, dateStr, file) {
    const safeName = (file.name || 'file').replace(/[^a-zA-Z0-9._-]/g, '_');
    const filePath = `${userId}/${dateStr}/${Date.now()}_${safeName}`;
    const { data, error } = await supabaseClient.storage
      .from('pocket_files')
      .upload(filePath, file, { cacheControl: '3600', upsert: false });
    if (error) throw error;
    return { filePath: data?.path || filePath, safeName };
  }

  async function addAttachmentRecord(userId, dateStr, meta) {
    const { data, error } = await supabaseClient
      .from('note_attachments')
      .insert({
        userId,
        note_date: dateStr,
        file_name: meta.fileName,
        file_path: meta.filePath,
        file_size: meta.fileSize || 0,
        file_type: meta.fileType || 'application/octet-stream'
      })
      .select('*')
      .single();
    if (error) throw error;
    return data;
  }

  async function deleteAttachment(attachmentId, filePath) {
    // Delete record from DB
    if (attachmentId) {
      const { error: dbErr } = await supabaseClient
        .from('note_attachments')
        .delete()
        .eq('id', attachmentId);
      if (dbErr) console.warn('[DB] attachment delete db warning:', dbErr.message);
    }
    // Delete physical file from Supabase Storage
    if (filePath) {
      const { error: stErr } = await supabaseClient.storage
        .from('pocket_files')
        .remove([filePath]);
      if (stErr) console.warn('[DB] storage remove warning:', stErr.message);
    }
  }

  async function downloadAttachment(filePath, fileName) {
    try {
      const { data, error } = await supabaseClient.storage
        .from('pocket_files')
        .download(filePath);
      if (error) throw error;

      const blobUrl = URL.createObjectURL(data);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = fileName || 'download';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 20000);
    } catch (err) {
      console.warn('[DB] direct download failed, falling back to signed URL:', err);
      // Fallback: create signed URL (valid for 60 seconds)
      const { data: signed, error: signErr } = await supabaseClient.storage
        .from('pocket_files')
        .createSignedUrl(filePath, 60);
      if (signErr) throw signErr;
      if (signed?.signedUrl) {
        window.open(signed.signedUrl, '_blank');
      }
    }
  }

  async function getAttachmentPreviewUrl(filePath) {
    try {
      const { data, error } = await supabaseClient.storage
        .from('pocket_files')
        .createSignedUrl(filePath, 3600);
      if (error) return null;
      return data?.signedUrl || null;
    } catch (e) {
      return null;
    }
  }

  return {
    getHabitsForDate,
    getHabitsForDates,
    getAllDates,
    addHabit,
    toggleHabit,
    deleteHabit,
    searchNotes,
    calcStreak,
    getAttachmentsForDate,
    uploadPocketFile,
    addAttachmentRecord,
    deleteAttachment,
    downloadAttachment,
    getAttachmentPreviewUrl
  };
})();

