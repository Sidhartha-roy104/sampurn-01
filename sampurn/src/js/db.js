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

  return { getHabitsForDate, getHabitsForDates, getAllDates, addHabit, toggleHabit, deleteHabit, searchNotes, calcStreak };
})();
