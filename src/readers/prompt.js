// The instruction both readers get. It is deliberately strict about the shape:
// the contract is what makes two different models comparable at all.

export function extractionPrompt(sheetHint = {}) {
  const subject = sheetHint.subject || "the subject printed on the sheet";
  const photo = sheetHint.photo === true;
  return [
    photo
      ? "You are reading a phone photo of a real school marks register: uneven light, a slight skew, ruled columns, and handwriting that may be crossed out or overwritten."
      : "You are reading a photograph of a school marks sheet.",
    "Return only JSON, no prose, matching this shape exactly:",
    '{"header":{"session":"","subject":"","section":""},',
    '"components":[{"key":"c1","header_text":"","max_marks":5}],',
    '"rows":[{"adm_no":{"value":"","confidence":0.0},"student_name":{"value":"","confidence":0.0},',
    '"marks":{"c1":{"value":0,"confidence":0.0,"raw":"","dash":false,"blank":false,"crossed_out":false}}}]}',
    "Rules:",
    "- One components entry per marks column, in the order they appear left to right. key is c1, c2, c3 and so on.",
    "- A dash means absent: value null and dash true. Do not turn a dash into 0.",
    "- An empty cell: value null and blank true. Do not guess a number.",
    "- If a number is struck through or overwritten, report the legible final value and set crossed_out true.",
    "- confidence is your own 0 to 1 estimate for that single value. Be honest: a low number is more useful than a wrong one.",
    "- Never invent a row, a name or a number. If a cell cannot be read, value null and confidence 0.",
    "- header.subject should be " + subject + " when it is printed.",
    "- Every row needs an admission number, a student name, or both.",
    photo
      ? "- This is a real sheet, not a generated one. If a cell is genuinely unreadable, say so with value null and confidence 0; never guess a number to fill the gap."
      : "- Never invent a value that is not on the sheet."
  ].join("\n");
}
