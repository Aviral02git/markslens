// Reconciliation: identity first, names only when identity fails, and a
// uniqueness plus margin rule so a variant spelling auto-matches exactly once
// and two real candidates never do.

export function normaliseName(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Letters only, repeated letters collapsed, so "RITIKA", "ritikaa" and "Ritika"
// compare equal. Used for scoring, never on its own for a decision.
export function nameKey(s) {
  return normaliseName(s).replace(/ /g, "").replace(/(.)\1+/g, "$1");
}

export function tokens(s) {
  return normaliseName(s).split(" ").filter(Boolean);
}

function levenshtein(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = new Array(n + 1);
  let cur = new Array(n + 1);
  for (let j = 0; j <= n; j += 1) prev[j] = j;
  for (let i = 1; i <= m; i += 1) {
    cur[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, cur] = [cur, prev];
  }
  return prev[n];
}

export function similarity(sheetName, rosterName) {
  const a = nameKey(sheetName);
  const b = nameKey(rosterName);
  if (!a || !b) return 0;
  if (a === b) return 1;

  // The words, in any order. A register often writes a surname first, or puts a
  // middle name last, and neither changes who the child is.
  const st0 = tokens(sheetName);
  const rt0 = tokens(rosterName);
  if (st0.length > 1 && rt0.length > 1 &&
      [...st0].sort().join(" ") === [...rt0].sort().join(" ")) return 1;

  // Every word of the shorter name appears in the longer one, again in any
  // order: "Rao Asha" against "Asha Kumari Rao", or a single name against the
  // full one. Close enough to be a candidate, not close enough to be a decision.
  if (st0.length && rt0.length) {
    const [short, long] = st0.length <= rt0.length ? [st0, rt0] : [rt0, st0];
    const allThere = short.every((w) => long.some((x) => x === w ||
      (w.length === 1 && x.startsWith(w)) || (x.length === 1 && w.startsWith(x))));
    if (allThere && long.length > short.length) return 0.9;
  }

  // full-name similarity on the collapsed form
  const maxLen = Math.max(a.length, b.length);
  const edit = 1 - levenshtein(a, b) / maxLen;

  // token containment with an initial: "Ritika S." against "Ritika Sharma"
  const st = tokens(sheetName);
  const rt = tokens(rosterName);
  let tokenScore = 0;
  if (st.length && rt.length) {
    const firstMatch = st[0] === rt[0] || st[0].replace(/(.)\1+/g, "$1") === rt[0].replace(/(.)\1+/g, "$1");
    const lastS = st[st.length - 1];
    const lastR = rt[rt.length - 1];
    const initialOk = lastS.length === 1 && lastR.startsWith(lastS);
    const surnameOk = st.length > 1 && lastS === lastR;
    if (st.length === 1 && firstMatch) tokenScore = 0.8;             // "Ritika" alone
    else if (firstMatch && (surnameOk || initialOk)) tokenScore = 0.95;
    else if (firstMatch && st.length === 1) tokenScore = 0.8;
    else if (firstMatch) tokenScore = 0.7;
  }
  return Math.max(edit, tokenScore);
}

export const PLAUSIBLE = 0.62;   // below this a name is not a candidate at all
export const ACCEPT = 0.86;      // with a runner-up present, the best must clear this and the margin
export const SINGLE_ACCEPT = 0.75; // alone in the roster, a variant this close is the same person
export const MARGIN = 0.15;      // the gap the best candidate must hold

export function candidatesFor(sheetRow, roster) {
  const scored = roster.map((r, i) => ({
    index: i,
    roster: r,
    score: similarity(sheetRow.name || "", r.name || "")
  })).filter((c) => c.score >= PLAUSIBLE);
  scored.sort((x, y) => (y.score - x.score) || (x.index - y.index));
  return scored;
}

export function reconcile(sheetRows, roster, options = {}) {
  const taken = new Map();          // roster index -> sheet row index
  const decisions = [];

  for (const row of sheetRows) {
    const decision = {
      sheetRow: row,
      rosterIndex: null,
      status: "exception",
      method: "none",
      exception: null,
      candidates: []
    };

    const adm = String(row.admNo || "").trim();

    // Admission number first, then a name searched across the whole roster. The
    // roll number is deliberately not used: a register written by hand puts a
    // late-admitted child at the bottom, so a roll number on the sheet and a
    // roll number in the ERP are not the same fact, and matching on it would
    // quietly hand one child's marks to another.
    let idx = -1;
    if (adm) idx = roster.findIndex((r) => String(r.admissionNo).trim() === adm);
    if (idx !== -1) {
      decision.rosterIndex = idx;
      decision.method = "adm_exact";
    } else {
      const cands = candidatesFor(row, roster);
      decision.candidates = cands.slice(0, 4).map((c) => ({
        index: c.index, name: c.roster.name, admissionNo: c.roster.admissionNo,
        rollNo: c.roster.rollNo, score: Number(c.score.toFixed(3))
      }));
      const best = cands[0];
      const second = cands[1];
      // One plausible candidate: a spelling or case variant of the same person,
      // so it may auto-match. Two or more: only a clear margin may auto-match.
      const single = best && !second && best.score >= SINGLE_ACCEPT;
      const clearMargin = best && second && best.score >= ACCEPT && best.score - second.score >= MARGIN;
      const clear = Boolean(single || clearMargin);
      if (clear) {
        decision.rosterIndex = best.index;
        decision.method = "name_variant";
        decision.score = Number(best.score.toFixed(3));
      } else if (cands.length) {
        decision.exception = "ambiguous_name";
      } else {
        decision.exception = "left_school";
      }
    }

    if (decision.rosterIndex !== null) {
      if (taken.has(decision.rosterIndex)) {
        decision.exception = "duplicate";
        decision.rosterIndex = null;
        decision.method = "none";
      } else {
        taken.set(decision.rosterIndex, row.index);
        decision.status = "matched";
      }
    }
    decisions.push(decision);
  }

  // roster rows nobody matched
  const unmatchedRoster = roster
    .map((r, i) => ({ index: i, roster: r }))
    .filter((r) => !taken.has(r.index));

  return { decisions, unmatchedRoster, taken };
}

export function metrics(decisions, unmatchedRoster, roster, truthByAdm) {
  let matched = 0, correct = 0, autoName = 0, falseAuto = 0, ambiguous = 0, leavers = 0;
  for (const d of decisions) {
    if (d.status === "matched") {
      matched += 1;
      const truthAdm = d.sheetRow.admNo;
      const target = roster[d.rosterIndex];
      if (target && String(target.admissionNo) === String(truthAdm)) correct += 1;
      else falseAuto += 1;
      if (d.method === "name_variant") autoName += 1;
    }
    if (d.exception === "ambiguous_name") ambiguous += 1;
    if (d.exception === "left_school") leavers += 1;
  }
  return {
    matched,
    match_precision: matched ? Number((correct / matched).toFixed(3)) : 1,
    false_auto_match_rate: matched ? Number((falseAuto / matched).toFixed(3)) : 0,
    name_variant_matches: autoName,
    ambiguous,
    left_school: leavers,
    unmatched_roster: unmatchedRoster.length
  };
}
