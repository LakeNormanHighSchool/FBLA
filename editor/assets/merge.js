// Save-time merging, so two people editing the same file can't clobber each
// other. On Save we re-fetch the file; if it changed since it was loaded, we
// three-way merge: `base` (what this editor loaded), `mine` (the form now),
// `theirs` (what's on GitHub now). Only my edits are applied on top of
// theirs; where we both edited the same thing, mine wins and is counted as a
// conflict. Callers pass all three already normalized to the form's shape, so
// unchanged values compare equal.

function sameValue(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

// Single-object files (record-editor.js), merged field by field. Keys the
// form doesn't know about come along from theirs.
function mergeRecord(base, mine, theirs) {
  const result = { ...theirs };
  let theirChanges = 0, conflicts = 0;
  for (const key of Object.keys(mine)) {
    const theyChanged = !sameValue(theirs[key], base[key]);
    if (sameValue(mine[key], base[key])) {
      result[key] = theirs[key];
      if (theyChanged) theirChanges++;
    } else {
      result[key] = mine[key];
      if (theyChanged && !sameValue(theirs[key], mine[key])) conflicts++;
    }
  }
  return { result, theirChanges, conflicts };
}

// Lists of records (list-editor.js). Records are matched by `idKey` when the
// template has one (calendar UIDs); otherwise by content, where an edit is a
// remove + add and the nth copy of a duplicate matches the nth copy. The
// result follows my order; records only they added are slotted in after
// whatever preceded them in their version.
function mergeList(base, mine, theirs, idKey) {
  const B = keyedRecords(base, idKey);
  const T = keyedRecords(theirs, idKey);
  const M = keyedRecords(mine, idKey);
  const result = [];
  const entryById = new Map();
  let theirChanges = 0, conflicts = 0;

  for (const [id, m] of M) {
    const b = B.get(id), t = T.get(id);
    let rec = m;
    if (!b) {
      // New on my side. Only an id-keyed list can collide with a new record of theirs.
      if (t && !sameValue(t, m)) conflicts++;
    } else if (sameValue(m, b)) {
      if (!t) { theirChanges++; continue; } // untouched by me, deleted by them
      if (!sameValue(t, b)) theirChanges++;
      rec = t;
    } else if (!t || (!sameValue(t, b) && !sameValue(t, m))) {
      conflicts++; // I edited it; they deleted or also edited it
    }
    const entry = { rec };
    result.push(entry);
    entryById.set(id, entry);
  }

  // Records I removed stay removed — a conflict if they'd edited them.
  for (const [id, b] of B) {
    if (!M.has(id) && T.has(id) && !sameValue(T.get(id), b)) conflicts++;
  }

  let anchor = null;
  for (const [id, t] of T) {
    if (entryById.has(id)) { anchor = entryById.get(id); continue; }
    if (B.has(id) || M.has(id)) continue; // I removed it, or an id collision already counted
    const entry = { rec: t };
    result.splice(anchor ? result.indexOf(anchor) + 1 : 0, 0, entry);
    anchor = entry;
    theirChanges++;
  }

  return { result: result.map((e) => e.rec), theirChanges, conflicts };
}

// Ordered Map of identity -> record. Without an idKey the identity is the
// record's JSON plus which copy of that JSON it is.
function keyedRecords(records, idKey) {
  const counts = {};
  return new Map(records.map((r) => {
    if (idKey) return [r[idKey], r];
    const json = JSON.stringify(r);
    counts[json] = (counts[json] || 0) + 1;
    return [`${json}#${counts[json]}`, r];
  }));
}

// Fetches the current file, merges if it moved since `file` was loaded, and
// commits — retrying if someone else commits in between our read and write.
// `parse` must return the same normalized shape as `base` and `mine`.
// Resolves to { file, saved, merged, theirChanges, conflicts }.
async function saveWithMerge({ github, dataPath, file, base, mine, parse, serialize, merge, commitMessage }) {
  for (let attempt = 1; ; attempt++) {
    const latest = await github.getFile(dataPath);
    const merged = !!latest && (!file || latest.sha !== file.sha);
    const { result: saved, theirChanges, conflicts } = merged
      ? merge(base, mine, parse(latest.text))
      : { result: mine, theirChanges: 0, conflicts: 0 };
    const text = serialize(saved);
    try {
      const res = await github.putFile(dataPath, text, latest ? latest.sha : undefined, commitMessage);
      return { file: { text, sha: res.content.sha }, saved, merged, theirChanges, conflicts };
    } catch (err) {
      if (err.status !== 409 || attempt >= 3) throw err;
    }
  }
}

function saveStatusText({ merged, theirChanges, conflicts }) {
  let text = "Saved. GitHub Pages will redeploy shortly.";
  if (merged && theirChanges) text += ` Also kept ${theirChanges} change${theirChanges === 1 ? "" : "s"} someone else saved meanwhile.`;
  if (conflicts) text += ` ${conflicts} item${conflicts === 1 ? "" : "s"} you both edited ${conflicts === 1 ? "was" : "were"} saved with your version.`;
  return text;
}
